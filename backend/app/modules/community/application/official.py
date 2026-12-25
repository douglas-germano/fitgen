"""Official FitGen clubs, created on deploy (idempotent) and owned by a non-login team account.

Clubs keep fixed ids (uuid5 of their slug) so a re-run never duplicates them and the app can
recognise the PRO club. Admin edits (name, photo, description) are never overwritten.

The PRO club is private: it does not take invite codes from free users and is joined from the
app's Clubes tab only while the person has Premium (`is_premium`).
"""
import calendar
import logging
import uuid

from sqlalchemy import text

from app.shared.extensions import db
from app.shared.utils.timezone import get_today_cuiaba

log = logging.getLogger(__name__)

NAMESPACE = uuid.UUID('6f1d3c2a-9b4e-4d1a-8c7f-2e5a0b9d4c11')
OWNER_EMAIL = 'clubes-oficiais@fitgen.pro'
OWNER_NAME = 'Equipe FitGen'


def club_id(slug: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f'club:{slug}')


PRO_CLUB_ID = club_id('pro')

OFFICIAL_CLUBS = [
    {'slug': 'pro', 'name': 'FitGen PRO · Assinantes', 'is_public': False,
     'description': 'Clube exclusivo de quem assina o FitGen PRO: desafios, novidades em primeira mão e troca com quem leva o treino a sério.'},
    {'slug': 'corrida', 'name': 'Corrida e Caminhada', 'is_public': True,
     'description': 'Para quem corre, caminha ou está começando. Compartilhe seus quilômetros e incentive a turma.'},
    {'slug': 'treino-em-casa', 'name': 'Treino em Casa', 'is_public': True,
     'description': 'Sem academia, sem desculpa. Treinos com o peso do corpo e pouco equipamento.'},
    {'slug': 'hipertrofia', 'name': 'Hipertrofia', 'is_public': True,
     'description': 'Ganho de massa muscular: treino de força, progressão de carga e muita proteína.'},
    {'slug': 'emagrecimento', 'name': 'Emagrecimento Saudável', 'is_public': True,
     'description': 'Perder peso com constância: treino, alimentação equilibrada e água em dia.'},
]
OFFICIAL_IDS = {club_id(c['slug']) for c in OFFICIAL_CLUBS}


def is_pro_club(group_id) -> bool:
    return group_id == PRO_CLUB_ID


def official_owner():
    """The team account that owns the official clubs; it cannot sign in (no password, no social login)."""
    from app.modules.identity.domain.models import User
    owner = User.query.filter_by(email=OWNER_EMAIL).first()
    if not owner:
        owner = User(email=OWNER_EMAIL, name=OWNER_NAME, password_hash=None, role='user', onboarding_completed=True)
        db.session.add(owner)
        db.session.flush()
    return owner


def seed_official_clubs() -> int:
    """Create the official clubs that are missing; returns how many were created."""
    from app.modules.community.domain.models import CommunityGroup, GroupMember
    owner = official_owner()
    created = 0
    for club in OFFICIAL_CLUBS:
        gid = club_id(club['slug'])
        if db.session.get(CommunityGroup, gid):
            continue
        group = CommunityGroup(id=gid, name=club['name'], description=club['description'],
                               is_public=club['is_public'], owner_id=owner.id)
        group.members.append(GroupMember(user_id=owner.id, role='admin'))
        db.session.add(group)
        created += 1
    db.session.commit()
    return created


OFFICIAL_CHALLENGES = [
    {"title": "12 treinos no mês", "description": "Treine 12 vezes até o fim do mês. Três por semana já resolve!", "metric": "workouts", "target": 12},
    {"title": "20 dias ativos", "description": "Registre treino, refeição ou água em 20 dias do mês.", "metric": "active_days", "target": 20},
    {"title": "Hidratação em dia", "description": "Bata sua meta de água em 15 dias do mês.", "metric": "hydration_days", "target": 15},
    {"title": "600 minutos de treino", "description": "Some 10 horas de treino no mês: cerca de 20 minutos por dia.", "metric": "workout_minutes", "target": 600},
    {"title": "Diário alimentar", "description": "Registre 60 refeições no mês: duas por dia já chegam lá.", "metric": "meals", "target": 60},
]
_seeded_month = None  # this process already saw the month's challenges


def seed_official_challenges() -> int:
    """This month's public FitGen challenges; returns how many were created (idempotent)."""
    from app.modules.community.domain.models import Challenge
    start = get_today_cuiaba().replace(day=1)
    end = start.replace(day=calendar.monthrange(start.year, start.month)[1])
    if db.engine.dialect.name == 'postgresql':
        # Two people opening the list at midnight on the 1st must not create two sets.
        db.session.execute(text('SELECT pg_advisory_xact_lock(2026122501)'))
    existing = {title for (title,) in db.session.query(Challenge.title).filter_by(is_public=True, start_date=start)}
    missing = [data for data in OFFICIAL_CHALLENGES if data['title'] not in existing]
    db.session.add_all([Challenge(is_public=True, start_date=start, end_date=end, **data) for data in missing])
    db.session.commit()
    return len(missing)


def ensure_month_challenges() -> None:
    """A new month starts without waiting for a deploy. Cheap: one check per process and month."""
    global _seeded_month
    month = get_today_cuiaba().replace(day=1)
    if _seeded_month == month:
        return
    try:
        seed_official_challenges()
        _seeded_month = month
    except Exception:  # noqa: BLE001 - the list still opens with what exists
        db.session.rollback()
        log.exception('could not create the month challenges')
