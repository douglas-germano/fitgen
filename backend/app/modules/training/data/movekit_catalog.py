"""MoveKit data merged into the FitGen catalog (see data/movekit/NOTICE.md for the licence).

Two jobs:
  * `enrich()` adds MoveKit's data (MET, mechanic, force, laterality, movement pattern,
    aliases) to the FitGen exercises that have a MoveKit equivalent (MATCH). Their names,
    muscles, equipment and texts stay FitGen's.
  * `new_exercises()` builds the MoveKit exercises FitGen did not have. Names, muscles
    (in FitGen's vocabulary), steps, tips and mistakes come from movekit_fitgen.txt, written
    by FitGen; description, difficulty and the data fields come from MoveKit.
"""
import json
import re
from pathlib import Path

DATA = Path(__file__).parent
MOVEKIT = {row['slug']: row for row in json.loads(
    (DATA / 'movekit' / 'exercises.json').read_text(encoding='utf-8'))['exercises']}

# FitGen name -> MoveKit slug, checked one by one. Exercises missing here have no MoveKit equivalent.
MATCH = {
    'Supino Reto com Barra': 'barbell-bench-press',
    'Supino Reto com Halteres': 'dumbbell-bench-press',
    'Supino Inclinado com Barra': 'barbell-incline-bench-press',
    'Supino Inclinado com Halteres': 'dumbbell-incline-bench-press',
    'Supino Declinado com Barra': 'decline-barbell-bench-press',
    'Supino na Máquina': 'machine-chest-press',
    'Crucifixo Reto com Halteres': 'dumbbell-chest-fly',
    'Crucifixo Inclinado com Halteres': 'dumbbell-incline-chest-fly',
    'Peck Deck (Voador)': 'machine-pec-fly',
    'Crossover na Polia Alta': 'cable-high-to-low-fly',
    'Crossover na Polia Baixa': 'cable-low-to-high-fly',
    'Flexão de Braço': 'push-up',
    'Flexão com Joelhos Apoiados': 'bodyweight-knee-push-ups',
    'Flexão Inclinada (Mãos Elevadas)': 'incline-push-up',
    'Flexão Declinada (Pés Elevados)': 'decline-push-up',
    'Mergulho nas Paralelas (Peito)': 'parralel-bar-dips',
    'Pullover com Halter': 'dumbbell-pullover',
    'Barra Fixa Pronada': 'pull-ups',
    'Barra Fixa Supinada': 'chin-ups',
    'Barra Fixa Assistida (Máquina)': 'machine-assisted-pull-up',
    'Puxada Frontal Aberta': 'wide-grip-lat-pulldown',
    'Puxada com Triângulo': 'narrow-pulldown',
    'Remada Curvada com Barra': 'barbell-bent-over-row-overhand',
    'Remada Unilateral com Halter (Serrote)': 'dumbbell-single-arm-row',
    'Remada Baixa na Polia': 'machine-seated-cable-row',
    'Remada Cavalinho (T-Bar)': 'landmine-t-bar-rows',
    'Remada na Máquina': 'machine-neutral-row',
    'Pulldown com Braços Estendidos': 'straight-arm-lat-pulldown',
    'Levantamento Terra': 'barbell-deadlift',
    'Remada Invertida': 'inverted-row',
    'Remada com Elástico': 'band-row',
    'Hiperextensão Lombar': 'back-extension',
    'Encolhimento com Halteres': 'dumbbell-shrug',
    'Encolhimento com Barra': 'barbell-shrug',
    'Desenvolvimento Militar com Barra': 'barbell-overhead-press',
    'Desenvolvimento com Halteres Sentado': 'dumbbell-seated-overhead-press',
    'Desenvolvimento na Máquina': 'selectorized-overhead-press-machine',
    'Desenvolvimento Arnold': 'arnold-press',
    'Elevação Lateral com Halteres': 'dumbbell-lateral-raise',
    'Elevação Lateral na Polia': 'cable-low-single-arm-lateral-raise',
    'Elevação Frontal com Halteres': 'dumbbell-front-raise',
    'Crucifixo Inverso com Halteres': 'dumbbell-rear-delt-fly',
    'Voador Inverso': 'reverse-pec-deck',
    'Face Pull': 'machine-face-pulls',
    'Remada Alta': 'barbell-upright-row',
    'Flexão Pike': 'pike-push-up',
    'Rosca Direta com Barra': 'barbell-curl',
    'Rosca Alternada com Halteres': 'dumbbell-curl',
    'Rosca Martelo': 'dumbbell-hammer-curl',
    'Rosca Concentrada': 'dumbbell-concentration-curl',
    'Rosca Scott': 'ez-bar-preacher-curl',
    'Rosca na Polia': 'cable-bar-curl',
    'Rosca Inclinada com Halteres': 'dumbbell-incline-curl',
    'Rosca com Elástico': 'band-curl',
    'Rosca Inversa': 'reverse-grip-barbell-curl',
    'Rosca de Punho': 'barbell-wrist-curl',
    'Tríceps Pulley com Barra': 'cable-bar-pushdown',
    'Tríceps Corda': 'cable-rope-pushdown',
    'Tríceps Testa com Barra W': 'ez-bar-skullcrusher',
    'Tríceps Francês com Halter': 'dumbbell-seated-overhead-tricep-extension',
    'Tríceps Coice com Halter': 'dumbbell-tricep-kickback',
    'Mergulho no Banco': 'bench-dips',
    'Supino Fechado': 'barbell-close-grip-bench-press',
    'Flexão Diamante': 'diamond-push-ups',
    'Agachamento Livre com Barra': 'barbell-squat',
    'Agachamento Frontal': 'front-squat',
    'Agachamento Goblet': 'dumbbell-goblet-squat',
    'Agachamento com Peso do Corpo': 'bodyweight-squat',
    'Agachamento no Smith': 'smith-machine-squat',
    'Leg Press 45°': 'machine-leg-press',
    'Agachamento Hack': 'machine-hack-squat',
    'Cadeira Extensora': 'machine-leg-extension',
    'Afundo Reverso': 'bodyweight-reverse-lunge',
    'Agachamento Búlgaro': 'bulgarian-split-squat',
    'Subida no Banco (Step-up)': 'bodyweight-step-up',
    'Agachamento Sumô': 'dumbbell-sumo-squat',
    'Agachamento Isométrico na Parede': 'wall-sit',
    'Avanço Caminhando': 'lunge-walking',
    'Stiff com Barra': 'barbell-stiff-leg-deadlifts',
    'Mesa Flexora': 'lying-leg-curl',
    'Cadeira Flexora': 'seated-leg-curl',
    'Flexão Nórdica': 'nordic-hamstring-curl',
    'Elevação Pélvica com Barra': 'barbell-hip-thrust',
    'Ponte de Glúteo': 'glute-bridge',
    'Glúteo na Polia (Coice)': 'cable-kickback',
    'Cadeira Abdutora': 'machine-hip-abduction',
    'Cadeira Adutora': 'machine-hip-adduction',
    'Caminhada Lateral com Elástico': 'banded-monster-walk',
    'Coice em Quatro Apoios': 'quadruped-bent-knee-hip-extension',
    'Kettlebell Swing': 'kettlebell-swing',
    'Panturrilha em Pé na Máquina': 'standing-calf-raise-machine',
    'Panturrilha Sentado': 'calf-raise-seated',
    'Panturrilha Unilateral no Degrau': 'single-leg-standing-calf-raise',
    'Prancha Frontal': 'front-plank',
    'Prancha Lateral': 'elbow-side-plank',
    'Abdominal Supra (Crunch)': 'crunches',
    'Abdominal Infra': 'reverse-crunch',
    'Elevação de Pernas na Barra': 'hanging-leg-raise',
    'Abdominal Bicicleta': 'bicycle-crunches',
    'Giro Russo': 'bodyweight-russian-twist',
    'Dead Bug': 'dead-bug',
    'Perdigueiro (Bird Dog)': 'bird-dog',
    'Abdominal na Polia': 'kneeling-cable-crunch',
    'Escalador (Mountain Climber)': 'mountain-climber',
    'Pallof Press': 'cable-pallof-press',
    'Canoinha (Hollow Hold)': 'hollow-body-hold',
    'Thruster com Halteres': 'dumbbell-thruster',
    'Caminhada do Fazendeiro': 'dumbbell-farmer-carry',
    'Burpee': 'burpee',
    'Levantamento Turco (Turkish Get-up)': 'turkish-get-up',
    'Corrida na Esteira': 'treadmill-run',
    'Caminhada Inclinada': 'incline-treadmill-walk',
    'Bicicleta Ergométrica': 'indoor-cycling-spin',
    'Elíptico': 'elliptical',
    'Remo Ergômetro': 'rowing-machine-steady-state',
    'Pular Corda': 'jump-rope',
    'Polichinelo': 'jumping-jack',
    'Corrida Estacionária com Joelhos Altos': 'high-knees-running',
    'Simulador de Escada': 'stair-climber',
    'Salto no Caixote': 'box-jump',
    'Agachamento com Salto': 'jump-squats',
    'Salto Lateral (Patinador)': 'skater-bound',
    'Gato-Camelo': 'cat-camel',
    'Rotação Torácica': 'quadruped-thoracic-rotation',
    'Alongamento de Peitoral na Parede': 'standing-wall-shoulder-opening-stretch',
    'Mobilidade de Tornozelo': 'knee-to-wall-ankle-dorsiflexion-test',
    'Mobilidade de Quadril 90/90': '90-90-hip-switches',
    'Equilíbrio Unipodal': 'single-leg-balance',
    'Stiff Unilateral': 'single-legged-romanian-deadlifts',
}

# FitGen exercises with no MoveKit twin: the same data, filled in by hand.
# MET values follow the Compendium of Physical Activities for the closest activity.
MANUAL = {
    'Rosca Direta com Barra W': dict(met=3.5, mechanic='isolation', force_type='pull', is_unilateral=False, movement_patterns=['Isolation']),
    'Mergulho nas Paralelas (Tríceps)': dict(met=5.0, mechanic='compound', force_type='push', is_unilateral=False, movement_patterns=['Push']),
    'Afundo com Halteres': dict(met=5.0, mechanic='compound', force_type='push', is_unilateral=True, movement_patterns=['Lunge']),
    'Levantamento Terra Romeno com Halteres': dict(met=5.0, mechanic='compound', force_type='hinge', is_unilateral=False, movement_patterns=['Hinge']),
    'Good Morning': dict(met=5.0, mechanic='compound', force_type='hinge', is_unilateral=False, movement_patterns=['Hinge']),
    'Roda Abdominal': dict(met=3.8, mechanic='compound', force_type='static', is_unilateral=False, movement_patterns=['Core']),
    'Afundo com Salto': dict(met=8.0, mechanic='compound', force_type='push', is_unilateral=True, movement_patterns=['Plyometric', 'Lunge']),
    'Alongamento de Posterior de Coxa': dict(met=2.3, mechanic=None, force_type='static', is_unilateral=True, movement_patterns=['Stretch']),
    'Alongamento do Flexor do Quadril': dict(met=2.3, mechanic=None, force_type='static', is_unilateral=True, movement_patterns=['Stretch']),
    'Postura da Criança': dict(met=2.3, mechanic=None, force_type='static', is_unilateral=False, movement_patterns=['Stretch']),
    'Alongamento de Quadríceps em Pé': dict(met=2.3, mechanic=None, force_type='static', is_unilateral=True, movement_patterns=['Stretch']),
}

# MoveKit entries left out: near-duplicates of another entry, or a clinical test rather than training.
EXCLUDED = {
    'wide-push-ups',            # same as wide-push-up
    'open-book-rotations',      # same as open-book-rotation
    'cable-straight-bar-reverse-curl',  # same as cable-bar-reverse-grip-curl
    'machine-pulldown',         # same as lat-pulldown
    'leg-swings',               # same as leg-swings-front-to-back
    'machine-seated-lateral-raise',     # same as machine-lateral-raise
    'seated-machine-lateral-raise-elbow-pads',  # same as machine-lateral-raise
    'barbell-lunge',            # same as barbell-forward-lunges
    'thomas-test-hip-extension',  # a clinical test
}

EQUIPMENT_MAP = {
    'Bodyweight': 'bodyweight', 'Dumbbell': 'dumbbells', 'Barbell': 'barbell', 'Kettlebell': 'kettlebell',
    'Machine': 'machine', 'Cable Machine': 'cable', 'Bench': 'bench', 'Pull-up Bar': 'pull_up_bar',
    'Dip Bars': 'parallel_bars', 'Band': 'resistance_band', 'Box': 'box', 'Weight Plate': 'weight_plate',
    'Suspension Straps': 'suspension_straps', 'Squat Rack': 'squat_rack', 'Landmine': 'landmine',
    'Stability Ball': 'stability_ball', 'Medicine Ball': 'medicine_ball', 'Sled': 'sled', 'Slider': 'slider',
    'Foam Roller': 'foam_roller', 'Towel': 'towel', 'Chair': 'chair', 'Backpack': 'backpack',
    'Bicycle': 'bicycle', 'Battle Ropes': 'battle_rope', 'Dowel': 'dowel', 'Wrist Roller': 'wrist_roller',
    # A wall or a pole to hold on to is everywhere: not listed as equipment.
    'Wall': None, 'Pole': None,
}
BALANCE = {'single-leg-balance-reach', 'step-down-to-balance'}


def movekit_fields(slug):
    """The MoveKit data columns for one entry."""
    row = MOVEKIT[slug]
    aliases = []
    for alias in [*row['aliases_pt'], row['name_en'], *row['aliases_en']]:
        if alias and alias.lower() not in {a.lower() for a in aliases}:
            aliases.append(alias)
    return {
        'movekit_slug': slug,
        'met': row['met'],
        'mechanic': row['mechanic'],
        'force_type': row['force'],
        'is_unilateral': row['unilateral'],
        'movement_patterns': row['patterns'],
        'aliases': aliases,
    }


def equipment_for(row):
    slug = row['slug']
    keys = []
    for name in row['equipment']:
        key = EQUIPMENT_MAP[name]
        if key == 'machine' and slug.startswith('smith-machine'):
            key = 'smith_machine'
        elif key == 'machine' and 'Cardio' in row['patterns']:
            key = 'cardio_machine'
        elif key == 'barbell' and slug.startswith('ez-bar'):
            key = 'ez_bar'
        if key and key not in keys:
            keys.append(key)
    if slug == 'jump-rope':
        keys = ['jump_rope']
    return keys or ['bodyweight']


def category_for(row):
    patterns = row['patterns']
    if row['slug'] in BALANCE:
        return 'balance'
    first = patterns[0]
    if first in ('Stretch', 'Mobility') or patterns == ['Rotation', 'Mobility']:
        return 'flexibility'
    if first == 'Cardio':
        return 'cardio'
    if first == 'Plyometric':
        return 'plyometric'
    return 'strength'


def parse_fitgen_text():
    """movekit_fitgen.txt: one exercise per line, fields split by ' :: '.

    slug :: Name :: muscles :: steps :: tips :: mistakes [:: description]
    Lists inside a field are split by ' | '. Lines starting with # are comments.
    """
    entries = {}
    for number, line in enumerate((DATA / 'movekit_fitgen.txt').read_text(encoding='utf-8').splitlines(), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = [part.strip() for part in line.split(' :: ')]
        assert len(parts) in (6, 7), f'movekit_fitgen.txt:{number}: {len(parts)} fields'
        slug = parts[0]
        assert slug in MOVEKIT, f'movekit_fitgen.txt:{number}: unknown slug {slug}'
        assert slug not in entries, f'movekit_fitgen.txt:{number}: duplicate {slug}'
        entries[slug] = parts
    return entries


def _lines(text):
    return '\n'.join(part.strip() for part in text.split('|') if part.strip())


def enrich(exercises):
    for item in exercises:
        slug = MATCH.get(item['name'])
        if slug:
            item.update(movekit_fields(slug))
        else:
            item.update({'movekit_slug': None, 'aliases': [], **MANUAL[item['name']]})
        item['featured'] = True
    return exercises


def new_exercises():
    matched = set(MATCH.values())
    texts = parse_fitgen_text()
    items = []
    for slug, row in MOVEKIT.items():
        if slug in matched or slug in EXCLUDED:
            continue
        assert slug in texts, f'movekit_fitgen.txt is missing {slug}'
        _, name, muscles, steps, tips, mistakes, *description = texts[slug]
        items.append({
            'name': name,
            'category': category_for(row),
            'difficulty_level': row['difficulty'],
            'muscle_groups': muscles.split(),
            'equipment_needed': equipment_for(row),
            'description': (description[0] if description else None) or row['description_pt'],
            'instructions': _lines(steps),
            'tips': _lines(tips),
            'common_mistakes': _lines(mistakes),
            **movekit_fields(slug),
            # Beginner-friendly essentials also go to the AI plan generator; the rest stay in the library.
            'featured': row['starter'],
        })
    return items
