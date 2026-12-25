"""Yoga, pilates, meditation and short pauses: which one belongs on each free day of a person's week.

The guided sessions themselves live in the app (mobile/src/lib/sessions.ts); the server knows their ids, so a
finished one can enter the history, and picks which one fits each day without a planned workout.

How the pick works: every allowed session gets a score for each free day and the best one wins, day by day,
in week order. The score adds up what is known about the person and the day:
  - what they asked for (yoga, pilates and meditation only enter when picked at sign-up);
  - the workout of the day before (legs yesterday → stretch the legs; a hard day → something gentle) and of the
    day after (wake the body up, sleep well);
  - sleep, stress, goal, level and injuries from the sign-up;
  - what they actually finished in the last weeks (a session done is a session liked);
  - variety: the same session twice in a week costs a lot, the same kind costs a little.
Each week one of the allowed sessions is "the session of the week" and gets a bonus, and a small jitter breaks
ties; both are seeded by person + week, so the week changes from one week to the next but stays the same on every
read inside one week.
"""
import hashlib

SESSION_NAMES = {
    'respiracao': 'Respirar',
    'mobilidade': 'Mobilidade',
    'alongamento': 'Alongamento',
    'despertar': 'Despertar',
    'yoga': 'Yoga fluxo',
    'yoganoite': 'Yoga para dormir',
    'pilates': 'Pilates de solo',
    'postura': 'Pilates para a postura',
    'meditar': 'Meditar',
    'meditarnoite': 'Meditar para dormir',
}

# kind: which sign-up choice unlocks it (None = always allowed).
# active: makes the body work; calm: slows it down; night: made for the evening.
# legs / upper: the regions it stretches or loosens; minutes: rough length.
SESSIONS = {
    'respiracao':   dict(kind=None, calm=True, minutes=5),
    'mobilidade':   dict(kind=None, legs=True, upper=True, minutes=10),
    'alongamento':  dict(kind=None, legs=True, upper=True, calm=True, minutes=8),
    'despertar':    dict(kind=None, active=True, minutes=5),
    'yoga':         dict(kind='yoga', active=True, legs=True, upper=True, minutes=14),
    'yoganoite':    dict(kind='yoga', calm=True, night=True, legs=True, minutes=10),
    'pilates':      dict(kind='pilates', active=True, minutes=10),
    'postura':      dict(kind='pilates', upper=True, minutes=8),
    'meditar':      dict(kind='meditation', calm=True, minutes=10),
    'meditarnoite': dict(kind='meditation', calm=True, night=True, minutes=12),
}

WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
MAX_PRACTICE_DAYS = 3  # the rest of the free days stay free: rest is part of the week

LEG_WORDS = ('leg', 'quad', 'hamstring', 'glute', 'calf', 'calves', 'perna', 'gluteo', 'glúteo', 'posterior', 'panturrilha', 'lower')
UPPER_WORDS = ('chest', 'back', 'shoulder', 'arm', 'bicep', 'tricep', 'peito', 'costas', 'ombro', 'braço', 'braco', 'upper')


def _regions(muscles):
    text = ' '.join(str(m).lower() for m in (muscles or []))
    return {'legs': any(w in text for w in LEG_WORDS), 'upper': any(w in text for w in UPPER_WORDS)}


def allowed_sessions(answers):
    liked = set((answers or {}).get('practices') or [])
    return [key for key, s in SESSIONS.items() if s['kind'] is None or s['kind'] in liked]


def _jitter(seed, day, key):
    digest = hashlib.sha256(f'{seed}:{day}:{key}'.encode()).digest()
    return digest[0] / 255  # a nudge of at most one point


def score(key, answers, context, used, done):
    """How well session `key` fits one day. `context`: what surrounds the day; `used`: picks already made this week."""
    s, a = SESSIONS[key], answers
    liked = set(a.get('practices') or [])
    points = 0.0

    if s['kind'] in liked:
        points += 3  # they asked for it

    before, after = context['before'], context['after']
    if before is not None:  # trained yesterday: recover what was worked
        if before['legs'] and s.get('legs'):
            points += 2
        if before['upper'] and s.get('upper'):
            points += 1.5
        if not before['legs'] and not before['upper'] and (s.get('legs') or s.get('upper')):
            points += 1  # muscles unknown: loosening up still helps
        if s.get('active'):
            points -= 1
    if after is not None:  # trains tomorrow: arrive loose and rested
        if key in ('mobilidade', 'despertar'):
            points += 1
        if s.get('night'):
            points += 0.5
    if before is None and after is None and s.get('active'):
        points += 1.5  # in the middle of a long rest: keep the body moving

    # One evening session is enough for poor sleep, and one calm one for stress: after that, variety wins.
    if a.get('sleep') == 'poor' and s.get('night') and not any(SESSIONS[o].get('night') for o in used):
        points += 2.5
    if a.get('stress') == 'high' and s.get('calm'):
        points += 2 if not any(SESSIONS[o].get('calm') for o in used) else 0.5
    goal = a.get('goal')
    if goal == 'lose_weight' and s.get('active'):
        points += 1
    if goal in ('gain_muscle', 'gain_strength') and key in ('mobilidade', 'alongamento'):
        points += 1
    if goal in ('improve_health', 'maintain') and s.get('calm'):
        points += 0.5
    if a.get('experience') == 'beginner' and s['minutes'] <= 8:
        points += 0.5
    if a.get('injuries'):
        if key in ('postura', 'mobilidade'):
            points += 1.5
        if key in ('pilates', 'yoga', 'despertar'):
            points -= 1
    if context['weekend'] and s['minutes'] >= 10:
        points += 0.5  # more time on the weekend

    points += min(done.get(key, 0), 3) * 0.5  # finished before: they like it

    points -= 4 * used.count(key)
    points -= 1 * sum(1 for other in used if s['kind'] and SESSIONS[other]['kind'] == s['kind'])
    if key == context['featured']:
        points += 1.5  # the session of the week, so the weeks are not all alike
    return points + _jitter(context['seed'], context['day'], key)


def _practice_days(free, workout_days):
    """Which free days get a session: up to three, never two in a row when it can be helped, and the day after a
    workout first, since that is when a session helps the most."""
    trained = set(workout_days)
    after_workout = {d for d in free if WEEK[(WEEK.index(d) - 1) % 7] in trained}
    chosen = []
    while len(chosen) < min(MAX_PRACTICE_DAYS, len(free)):
        def fit(day):
            gap = min((abs(WEEK.index(day) - WEEK.index(o)) for o in chosen), default=7)
            return (min(gap, 2), day in after_workout, gap)
        chosen.append(max((d for d in free if d not in chosen), key=fit))
    return [d for d in WEEK if d in chosen]


def practices_for_week(answers, workout_days, muscles_by_day=None, done=None, seed=''):
    """{weekday: session id} for up to three days without a planned workout.

    `muscles_by_day`: {weekday: muscle groups of that workout}; `done`: {session id: times finished lately};
    `seed`: person + week, so ties change from one week to the next.
    """
    if not workout_days:
        return {}  # an empty or hand-made plan has no week to complete
    answers = answers if isinstance(answers, dict) else {}
    muscles_by_day, done = muscles_by_day or {}, done or {}
    trained = set(workout_days)
    free = [day for day in WEEK if day not in trained]
    allowed = allowed_sessions(answers)
    featured = allowed[int(hashlib.sha256(f'{seed}:featured'.encode()).hexdigest(), 16) % len(allowed)]

    week, used = {}, []
    for day in _practice_days(free, workout_days):
        i = WEEK.index(day)
        yesterday, tomorrow = WEEK[(i - 1) % 7], WEEK[(i + 1) % 7]
        context = {
            'day': day, 'seed': seed, 'featured': featured, 'weekend': day in ('saturday', 'sunday'),
            'before': _regions(muscles_by_day.get(yesterday)) if yesterday in trained else None,
            'after': {} if tomorrow in trained else None,
        }
        pick = max(allowed, key=lambda key: score(key, answers, context, used, done))
        week[day] = pick
        used.append(pick)
    return week
