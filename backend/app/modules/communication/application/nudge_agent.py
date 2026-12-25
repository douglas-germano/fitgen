"""Otto's notification agent.

Instead of fixed reminders, Otto looks at the user's day (plan, workouts, water, meals, streak) and decides
which notifications are worth sending, and when. The same plan feeds two deliveries:

* the iPhone, which schedules the plan as local notifications and asks again whenever the user logs something
  (GET /api/notifications/agent), so a reminder disappears as soon as it stops being true;
* a server tick (POST /api/notifications/agent/tick or `flask agent-tick`, every ~30 min) that sends the due
  ones as push to users with a push device. Until push is configured the tick sends nothing.

`plan_nudges` is pure (state + preferences in, nudges out) so the rules are unit tested without a database.
"""
from __future__ import annotations

import logging
import os
import re
import statistics
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta

log = logging.getLogger(__name__)

# Minutes after midnight
DEFAULT_WORKOUT_MINUTES = 18 * 60
WATER_SLOTS = [10 * 60, 12 * 60, 14 * 60, 16 * 60, 18 * 60, 20 * 60]
WATER_DAY = (8 * 60, 21 * 60)  # intake is expected to spread evenly across this window
LUNCH_CHECK = 13 * 60 + 30
DINNER_CHECK = 20 * 60
PROTEIN_CHECK = 20 * 60 + 30
WORKOUT_LATE = 20 * 60
SUMMARY_SUNDAY = 19 * 60
MAX_PER_DAY = 6
MIN_GAP = 45  # minutes between two notifications

WEEKDAYS = {
    0: ("monday", "segunda", "segunda-feira"),
    1: ("tuesday", "terca", "terça", "terça-feira", "terca-feira"),
    2: ("wednesday", "quarta", "quarta-feira"),
    3: ("thursday", "quinta", "quinta-feira"),
    4: ("friday", "sexta", "sexta-feira"),
    5: ("saturday", "sabado", "sábado"),
    6: ("sunday", "domingo"),
}

# Category ids the iPhone registers actions for.
CATEGORY = {"workout": "WORKOUT", "water": "WATER", "nutrition": "MEAL", "streak": "WORKOUT", "summary": "GENERIC"}


@dataclass
class DayState:
    now: datetime                      # the person's local time (aware when it comes from build_state)
    first_name: str = ""
    plan_day: str | None = None        # today's workout name, None on rest days / no plan
    trained_today: bool = False
    session_active: bool = False
    learned_workout_minutes: int | None = None
    water_ml: int = 0
    water_goal_ml: int = 2500
    meals_today: int = 0
    protein: float = 0
    protein_goal: float | None = None
    streak: int = 0
    week_done: int = 0
    week_planned: int = 0


@dataclass
class Prefs:
    enabled: bool = True
    workout: bool = True
    water: bool = True
    nutrition: bool = True
    streak: bool = True
    quiet_start: int = 22 * 60
    quiet_end: int = 7 * 60
    workout_minutes: int | None = None


@dataclass
class Nudge:
    key: str            # stable id for the day, e.g. "water-14"
    kind: str           # workout | water | nutrition | streak | summary
    voice: str          # copy template key
    fire_at: datetime   # the person's local time, same tzinfo as DayState.now
    reason: str         # why Otto sends it, shown in the app
    values: dict = field(default_factory=dict)
    title: str = ""
    body: str = ""

    @property
    def category(self):
        return CATEGORY.get(self.kind, "GENERIC")

    def to_dict(self):
        return {
            "key": self.key, "kind": self.kind, "category": self.category,
            "fire_at": self.fire_at.isoformat(),
            "title": self.title, "body": self.body, "reason": self.reason,
        }


# --------------------------------------------------------------------------- rules

def _at(now: datetime, minutes: int) -> datetime:
    return datetime.combine(now.date(), time(0, 0), tzinfo=now.tzinfo) + timedelta(minutes=minutes)


def _quiet(minutes: int, prefs: Prefs) -> bool:
    start, end = prefs.quiet_start, prefs.quiet_end
    if start == end:
        return False
    if start < end:
        return start <= minutes < end
    return minutes >= start or minutes < end


def _round(minutes: int, step: int = 15) -> int:
    return int(round(minutes / step) * step)


def plan_nudges(s: DayState, prefs: Prefs) -> list[Nudge]:
    """Every notification Otto would still send today, given what is true right now."""
    if not prefs.enabled:
        return []
    now_min = s.now.hour * 60 + s.now.minute
    out: list[Nudge] = []

    def add(minutes, **kw):
        if minutes > now_min and not _quiet(minutes, prefs):
            out.append(Nudge(fire_at=_at(s.now, minutes), **kw))

    # Workout: on plan days, at the time the user usually trains, unless already done or under way.
    if s.plan_day and not s.trained_today and not s.session_active:
        when = prefs.workout_minutes
        if when is None:
            when = s.learned_workout_minutes if s.learned_workout_minutes is not None else DEFAULT_WORKOUT_MINUTES
        learned = prefs.workout_minutes is None and s.learned_workout_minutes is not None
        if prefs.workout:
            add(when, key="workout", kind="workout", voice="workout",
                reason=("Dia de treino no seu plano, no horário em que você costuma treinar."
                        if learned else "Dia de treino no seu plano."),
                values={"treino": s.plan_day})
        late = max(WORKOUT_LATE, when + 90)
        if late < 22 * 60:
            if s.streak >= 2 and prefs.streak:
                add(late, key="streak", kind="streak", voice="streak",
                    reason=f"Você ainda não treinou hoje e tem {s.streak} dias de sequência.",
                    values={"treino": s.plan_day, "sequencia": s.streak})
            elif prefs.workout:
                add(late, key="workout-late", kind="workout", voice="workout_late",
                    reason="O treino de hoje ainda não foi feito.", values={"treino": s.plan_day})

    # Water: only for the slots where the user would be behind the pace to the goal.
    if prefs.water and s.water_goal_ml > 0 and s.water_ml < s.water_goal_ml:
        start, end = WATER_DAY
        sent = 0
        for slot in WATER_SLOTS:
            if slot <= now_min or sent >= 3:
                continue
            expected = s.water_goal_ml * min(1, max(0, (slot - start) / (end - start)))
            if s.water_ml < expected - 300:
                remaining = s.water_goal_ml - s.water_ml
                add(slot, key=f"water-{slot // 60}", kind="water", voice="water",
                    reason=f"Você bebeu {s.water_ml} ml de {s.water_goal_ml} ml e está abaixo do ritmo para a meta.",
                    values={"agua_restante": _liters(remaining)})
                sent += 1

    # Food: a forgotten lunch, a near-empty day at dinner, protein well short at night.
    if prefs.nutrition:
        if s.meals_today == 0:
            add(LUNCH_CHECK, key="lunch", kind="nutrition", voice="lunch",
                reason="Nenhuma refeição registrada hoje até agora.")
        if s.meals_today <= 1:
            add(DINNER_CHECK, key="dinner", kind="nutrition", voice="dinner",
                reason=("Nenhuma refeição registrada hoje." if s.meals_today == 0
                        else "Só uma refeição registrada hoje."))
        elif s.protein_goal and s.protein < 0.7 * s.protein_goal:
            missing = int(round(s.protein_goal - s.protein))
            add(PROTEIN_CHECK, key="protein", kind="nutrition", voice="protein",
                reason=f"Proteína em {int(s.protein)} g de {int(s.protein_goal)} g.",
                values={"proteina_restante": f"{missing} g"})

    # Weekly summary, Sunday evening.
    if prefs.streak and s.now.weekday() == 6 and (s.week_done or s.week_planned):
        add(SUMMARY_SUNDAY, key="summary", kind="summary", voice="summary",
            reason="Resumo da sua semana.",
            values={"treinos_semana": f"{s.week_done} de {s.week_planned}" if s.week_planned else str(s.week_done)})

    return _thin(out)


PRIORITY = {"workout": 0, "streak": 0, "nutrition": 1, "summary": 2, "water": 3}


def _thin(nudges: list[Nudge]) -> list[Nudge]:
    """At most MAX_PER_DAY, never two within MIN_GAP minutes; the more important one wins a clash."""
    kept: list[Nudge] = []
    for n in sorted(nudges, key=lambda n: (PRIORITY.get(n.kind, 9), n.fire_at)):
        if len(kept) >= MAX_PER_DAY:
            break
        if all(abs((n.fire_at - k.fire_at).total_seconds()) >= MIN_GAP * 60 for k in kept):
            kept.append(n)
    return sorted(kept, key=lambda n: n.fire_at)


def _liters(ml: int) -> str:
    if ml < 1000:
        return f"{int(round(ml / 50) * 50)} ml"
    return f"{ml / 1000:.1f} L".replace(".", ",")


def learned_minutes(starts: list[datetime]) -> int | None:
    """Median local start time of recent workouts, to the quarter hour; needs 3 sessions."""
    if len(starts) < 3:
        return None
    return _round(int(statistics.median(d.hour * 60 + d.minute for d in starts))) % (24 * 60)


# --------------------------------------------------------------------------- copy

TEMPLATES = {
    "workout": ("Hora do treino, {nome}", "{treino} está te esperando. Bora?"),
    "workout_late": ("Ainda dá tempo", "{treino} cabe antes de dormir. Até um treino curto conta."),
    "streak": ("Sua sequência de {sequencia} dias", "Falta só o treino de hoje para manter. {treino} te espera."),
    "water": ("Um copo agora?", "Faltam {agua_restante} para a sua meta de água."),
    "lunch": ("O que teve no almoço?", "Registre com uma foto e eu calculo para você."),
    "dinner": ("Como foi a comida hoje?", "Registre suas refeições para fechar o dia com os números certos."),
    "protein": ("Sua meta de proteína", "Pelos registros de hoje, faltam {proteina_restante} para a sua meta."),
    "summary": ("Sua semana", "Você fez {treinos_semana} treinos. Abra para ver o resumo e o plano da próxima."),
}
PLACEHOLDERS = {"nome", "treino", "agua_restante", "proteina_restante", "sequencia", "treinos_semana"}


def render(nudge: Nudge, state: DayState, voice: dict | None) -> Nudge:
    values = {"nome": state.first_name or "", **{k: str(v) for k, v in nudge.values.items()}}
    custom = (voice or {}).get(nudge.voice) or {}
    for source in (custom, None):
        title, body = (source.get("title"), source.get("body")) if source else TEMPLATES[nudge.voice]
        try:
            if not title or not body or not _only_known(title + body):
                raise KeyError
            nudge.title = _fill(title, values)
            nudge.body = _fill(body, values)
            return nudge
        except (KeyError, IndexError, ValueError):
            continue
    return nudge


def _only_known(text: str) -> bool:
    return all(p in PLACEHOLDERS for p in re.findall(r"\{(\w+)\}", text))


def _fill(text: str, values: dict) -> str:
    out = text.format_map(_Defaults(values))
    return re.sub(r"\s+([,.!?])", r"\1", out.replace(" ,", ",")).strip().strip(",").strip()


class _Defaults(dict):
    def __missing__(self, key):
        return ""


VOICE_PROMPT = """Você é o Otto, coach de treino e nutrição do app FitGen. Escreva as notificações do dia de {nome}.
Contexto: objetivo "{objetivo}"; treino de hoje: {treino}; sequência: {sequencia} dias; meta de água {agua_meta} ml.

Para cada chave abaixo, escreva um título (até 40 caracteres) e um corpo (até 110 caracteres), em português do
Brasil, tom de treinador próximo, direto e encorajador, sem culpa, no máximo um emoji por notificação.
Você pode usar somente estes marcadores, que o app preenche: {{nome}}, {{treino}}, {{agua_restante}},
{{proteina_restante}}, {{sequencia}}, {{treinos_semana}}.

Chaves e o que cada uma significa:
- workout: lembrete do treino do dia (use {{treino}}).
- workout_late: o treino ainda não foi feito à noite.
- streak: a sequência de {{sequencia}} dias está em risco, falta o treino de hoje.
- water: está atrás da meta de água (use {{agua_restante}}).
- lunch: nenhuma refeição registrada até o almoço.
- dinner: quase nada registrado no dia.
- protein: proteína baixa à noite (use {{proteina_restante}}).
- summary: resumo da semana no domingo (use {{treinos_semana}}).

Responda em JSON: {{"workout": {{"title": "...", "body": "..."}}, ...}} com as 8 chaves."""


def generate_voice(state: DayState, goal: str | None) -> dict | None:
    """Otto writes the day's copy (Premium). None when AI is off or the answer is unusable."""
    if os.environ.get("NUDGE_AI_COPY_ENABLED") != "1" or not os.environ.get("OPENROUTER_API_KEY"):
        return None
    try:
        from app.modules.coach.infrastructure.ai_service import AIService
        prompt = VOICE_PROMPT.format(nome=state.first_name or "o usuário", objetivo=goal or "saúde",
                                     treino=state.plan_day or "descanso", sequencia=state.streak,
                                     agua_meta=state.water_goal_ml)
        data = AIService().generate_json(prompt, feature="nudges")
    except Exception as e:  # noqa: BLE001 - copy is optional; templates cover it
        log.warning("nudge voice failed: %s", e)
        return None
    if not isinstance(data, dict):
        return None
    voice = {}
    for key in TEMPLATES:
        item = data.get(key)
        if isinstance(item, dict) and isinstance(item.get("title"), str) and isinstance(item.get("body"), str):
            title, body = item["title"].strip()[:60], item["body"].strip()[:160]
            if title and body and _only_known(title + body):
                voice[key] = {"title": title, "body": body}
    return voice or None


# --------------------------------------------------------------------------- database side

def build_state(user, now: datetime | None = None) -> DayState:
    """`now` is on the app clock; the day around it is the person's own."""
    from sqlalchemy import func
    from app.shared.user_timezone import timezone_for
    from app.shared.utils.timezone import app_clock_to_utc, day_bounds, local_date, now_cuiaba, to_local, utc_to_app_clock
    from app.modules.gamification.domain.user_streak import UserStreak
    from app.modules.gamification.interface.routes import live_streak
    from app.modules.nutrition.domain.diet import DietPlan
    from app.modules.nutrition.domain.hydration import HydrationGoal, HydrationLog
    from app.modules.nutrition.domain.models import Meal
    from app.modules.training.domain.models import OutdoorSession, WorkoutDay, WorkoutPlan, WorkoutSession

    uid = user.id
    tz = timezone_for(uid)
    now = to_local(now or now_cuiaba(), tz)
    today = now.date()
    day_start, day_end = day_bounds(today, today, tz)

    s = DayState(now=now, first_name=(user.name or "").split(" ")[0])

    plan = WorkoutPlan.query.filter_by(user_id=uid, is_active=True).order_by(WorkoutPlan.created_at.desc()).first()
    plan_days = WorkoutDay.query.filter_by(workout_plan_id=plan.id).all() if plan else []
    names = WEEKDAYS[today.weekday()]
    for d in plan_days:
        if (d.day_of_week or "").strip().lower() in names:
            s.plan_day = d.name or "o treino de hoje"
            break

    sessions = WorkoutSession.query.filter(
        WorkoutSession.user_id == uid, WorkoutSession.started_at >= day_start - timedelta(days=35)).order_by(WorkoutSession.started_at).all()
    outdoor = OutdoorSession.query.filter(
        OutdoorSession.user_id == uid, OutdoorSession.started_at >= app_clock_to_utc(day_start) - timedelta(days=35)).all()
    done = [x for x in sessions if x.status == "completed" and x.completed_at]
    # Outdoor sessions are stored in UTC; indoor ones on the app clock.
    trained_at = [x.completed_at for x in done] + [utc_to_app_clock(x.completed_at) for x in outdoor]
    s.trained_today = any(day_start <= at < day_end for at in trained_at)
    s.session_active = any(x.status in ("in_progress", "paused") and x.started_at >= day_start - timedelta(hours=6)
                           for x in sessions)
    s.learned_workout_minutes = learned_minutes([to_local(x.started_at, tz) for x in done[-12:]])

    monday = today - timedelta(days=today.weekday())
    s.week_done = len({day for day in (local_date(at, tz) for at in trained_at) if monday <= day <= today})
    s.week_planned = len(plan_days)

    goal = HydrationGoal.query.filter_by(user_id=uid).first()
    s.water_goal_ml = goal.daily_goal_ml if goal else 2500
    s.water_ml = int(HydrationLog.query.with_entities(func.coalesce(func.sum(HydrationLog.amount_ml), 0)).filter(
        HydrationLog.user_id == uid, HydrationLog.logged_at >= day_start, HydrationLog.logged_at < day_end).scalar() or 0)

    meals = Meal.query.filter(Meal.user_id == uid, Meal.consumed_at >= day_start, Meal.consumed_at < day_end).all()
    s.meals_today = len(meals)
    s.protein = sum(m.protein_g or 0 for m in meals)
    diet = DietPlan.query.filter_by(user_id=uid, is_active=True).order_by(DietPlan.created_at.desc()).first()
    macros = (diet.macro_targets or {}) if diet else {}
    try:
        s.protein_goal = float(macros.get("protein")) if macros.get("protein") else None
    except (TypeError, ValueError):
        pass

    streak = UserStreak.query.filter_by(user_id=uid).first()
    s.streak = live_streak(streak.current_workout_streak, streak.last_workout_date, today) if streak else 0
    return s


def prefs_from(row) -> Prefs:
    return Prefs(enabled=row.enabled, workout=row.workout, water=row.water, nutrition=row.nutrition, streak=row.streak,
                 quiet_start=row.quiet_start, quiet_end=row.quiet_end, workout_minutes=row.workout_minutes)


def voice_for(user, state: DayState, row) -> dict | None:
    """Today's copy: cached on the preferences row; written by Otto once a day for Premium users."""
    from app.shared.extensions import db
    from app.shared.subscription_access import is_premium
    if os.environ.get("NUDGE_AI_COPY_ENABLED") != "1":
        return None
    if row.voice_day == state.now.date():
        return row.voice
    if not is_premium(user):
        return None
    profile_goal = None
    try:
        from app.modules.identity.domain.models import UserProfile
        profile = UserProfile.query.filter_by(user_id=user.id).first()
        profile_goal = profile.fitness_goal if profile else None
    except Exception:  # noqa: BLE001
        pass
    voice = generate_voice(state, profile_goal)
    row.voice_day, row.voice = state.now.date(), voice
    if db.session.get(type(row), row.user_id) is None:
        db.session.add(row)
    db.session.commit()
    return voice


def agent_plan(user, now: datetime | None = None):
    """(preferences row, state, rendered nudges) for one user."""
    from app.modules.communication.domain.notification_preference import NotificationPreference
    row = NotificationPreference.for_user(user.id)
    state = build_state(user, now)
    nudges = plan_nudges(state, prefs_from(row))
    voice = voice_for(user, state, row) if nudges else None
    return row, state, [render(n, state, voice) for n in nudges]


def push_ready(user_id, platform: str | None = None) -> bool:
    """True when the server pushes Otto's nudges to this user's device, so the phone stops scheduling locally.

    `platform` is the asking device (ios_apns, android); without it, any of the user's devices counts.
    """
    from app.modules.communication.application import push_service
    from app.modules.communication.domain.device_token import DeviceToken
    if os.environ.get("NUDGE_PUSH_ENABLED") != "1":
        return False
    ready = push_service.ready_platforms()
    if platform is not None:
        ready = ready & {platform}
    if not ready:
        return False
    return DeviceToken.query.filter(DeviceToken.user_id == str(user_id), DeviceToken.is_active.is_(True),
                                    DeviceToken.platform.in_(ready)).first() is not None


def tick(now: datetime | None = None, window_minutes: int = 35) -> int:
    """Send, as push, the nudges that came due in the last window. Returns how many were sent.

    Safe to run often (and from several processes one after the other): a nudge already saved today is skipped.
    """
    from app.shared.utils.timezone import day_bounds, now_cuiaba, to_local
    from app.shared.user_timezone import timezone_for
    from app.modules.communication.application import push_service
    from app.modules.communication.application.notification_service import NotificationService
    from app.modules.communication.domain.device_token import DeviceToken
    from app.modules.communication.domain.notification import Notification
    from uuid import UUID
    from app.shared.extensions import db
    from app.modules.identity.domain.models import User

    if os.environ.get("NUDGE_PUSH_ENABLED") != "1":
        return 0
    ready = push_service.ready_platforms()
    if not ready:
        return 0
    now = now or now_cuiaba()
    since = now - timedelta(minutes=window_minutes)
    user_ids = {d.user_id for d in DeviceToken.query.filter(DeviceToken.is_active.is_(True),
                                                             DeviceToken.platform.in_(ready)).all()}
    sent = 0
    for uid in user_ids:
        try:
            user = db.session.get(User, UUID(str(uid)))
            if not user or not user.is_active:
                continue
            tz = timezone_for(user.id)
            first, last = to_local(since, tz), to_local(now, tz)
            _, _, nudges = agent_plan(user, since)
            day_start, _ = day_bounds(first.date(), first.date(), tz)
            for n in nudges:
                if not (first < n.fire_at <= last):
                    continue
                link = f"nudge:{n.key}"[:50]
                if Notification.query.filter(Notification.user_id == user.id, Notification.link_type == link,
                                             Notification.created_at >= day_start).first():
                    continue
                if NotificationService.trigger_notification(
                        user.id, "reminder", n.title, n.body, link_type=link, category=n.category, dedupe=False,
                        channel="otto", collapse_id=f"otto.{n.key}", extra_data={"otto_key": n.key, "kind": n.kind}):
                    sent += 1
        except Exception as e:  # noqa: BLE001 - one user's bad data must not stop everyone else's reminders
            db.session.rollback()
            log.warning("nudge tick failed for %s: %s", uid, e)
    return sent


# --------------------------------------------------------------------------- in-process scheduler

TICK_LOCK = 2026120901


def run_scheduled_tick(app) -> int | None:
    """One tick under a Postgres advisory lock, so only one worker/replica sends at a time. None = skipped."""
    from sqlalchemy import text
    from app.shared.extensions import db
    with app.app_context():
        with db.engine.connect() as conn:
            with conn.begin():
                if not conn.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": TICK_LOCK}).scalar():
                    return None
                try:
                    return tick()
                finally:
                    db.session.remove()


def start_scheduler(app, every_seconds: int | None = None):
    """Runs the tick every few minutes inside the web worker (NUDGE_SCHEDULER=1). No external cron needed."""
    import threading
    import time as _time
    every = every_seconds or int(os.environ.get("NUDGE_SCHEDULER_SECONDS", "300"))

    def loop():
        _time.sleep(30)  # let the worker finish booting
        while True:
            try:
                sent = run_scheduled_tick(app)
                if sent:
                    log.info("Otto tick: %s notificações enviadas", sent)
            except Exception as e:  # noqa: BLE001
                log.warning("Otto tick failed: %s", e)
            _time.sleep(every)

    threading.Thread(target=loop, name="otto-nudge-scheduler", daemon=True).start()
