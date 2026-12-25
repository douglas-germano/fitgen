"""Yoga, pilates, meditation and short pauses: which ones belong in a person's week.

The guided sessions themselves live in the app (mobile/src/lib/sessions.ts); the server knows their ids, so a
finished one can enter the history, and picks which one fits each day without a planned workout. The pick comes
from the sign-up answers alone, so it is the same on every read and needs no column of its own.
"""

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

WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
MAX_PRACTICE_DAYS = 3  # the rest of the free days stay free: rest is part of the week


def suggested_practices(answers):
    """The sessions that suit these answers, the best fit first (at least two, never repeated)."""
    answers = answers if isinstance(answers, dict) else {}
    liked = answers.get('practices') or []
    tense = answers.get('stress') == 'high'
    sleeps_badly = answers.get('sleep') == 'poor'

    picks = []
    if sleeps_badly:
        picks.append('meditarnoite' if 'meditation' in liked and 'yoga' not in liked else 'yoganoite')
    if tense:
        picks.append('meditar')
    if 'yoga' in liked:
        picks.append('yoga')
    if 'pilates' in liked:
        picks.append('postura' if answers.get('injuries') else 'pilates')
    if 'meditation' in liked:
        picks.append('meditar')
    # Someone who likes a single practice still gets some variety; nobody gets an empty list.
    picks += ['mobilidade', 'alongamento'] if 'practices' in answers else ['yoga', 'mobilidade']
    picks = list(dict.fromkeys(picks))
    return picks[:max(2, len(picks) - 2)]


def practices_for_week(answers, workout_days):
    """{weekday: session id} for up to three days without a planned workout, spread over the week."""
    if not workout_days:
        return {}  # an empty or hand-made plan has no week to complete
    free = [day for day in WEEK if day not in set(workout_days)]
    if len(free) > MAX_PRACTICE_DAYS:
        free = [free[round(i * (len(free) - 1) / (MAX_PRACTICE_DAYS - 1))] for i in range(MAX_PRACTICE_DAYS)]
    picks = suggested_practices(answers)
    return {day: picks[i % len(picks)] for i, day in enumerate(free)}
