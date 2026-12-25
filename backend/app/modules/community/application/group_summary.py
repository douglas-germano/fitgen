"""The club's week in two sentences, using only the requesting member's visible ranking."""
from app.shared.user_timezone import today_for
from app.modules.community.application import metrics
from app.modules.community.application.serializers import users_by_id

def _text(name, ranking, users):
    total = sum(r['workouts'] for r in ranking)
    active = sum(1 for r in ranking if r['active_days'])
    if not total:
        return f'Semana começando no {name}! Bora fazer o primeiro treino e puxar o grupo?'
    leader = users.get(ranking[0]['user_id'], {}).get('name', 'Alguém')
    first = leader.split()[0] if leader else 'Alguém'
    return (f'O {name} já soma {total} {"treino" if total == 1 else "treinos"} nesta semana, '
            f'com {active} {"pessoa ativa" if active == 1 else "pessoas ativas"}. '
            f'{first} está puxando o ranking — quem vem junto?')


def summary(group, viewer_id=None):
    from app.modules.community.application.graph import blocked_ids
    blocked = blocked_ids(viewer_id) if viewer_id else set()
    ranking = metrics.weekly_ranking([m.user_id for m in group.members if m.user_id not in blocked],
                                     today_for(viewer_id) if viewer_id else None)
    users = users_by_id(r['user_id'] for r in ranking)
    return _text(group.name, ranking, users)
