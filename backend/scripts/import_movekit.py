"""Refresh backend/app/modules/training/data/movekit/exercises.json from a MoveKit release.

    git clone --depth 1 https://github.com/movekit-dev/exercise-database /tmp/movekit
    python3 scripts/import_movekit.py /tmp/movekit

Keeps only the structured data, which is CC BY 4.0. The preview and poster URLs are left
out on purpose: they point to watermarked media licensed for evaluation only.
"""
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'app/modules/training/data/movekit/exercises.json'


def main(repo):
    data = Path(repo) / 'data'
    catalog = json.loads((data / 'exercises.json').read_text(encoding='utf-8'))
    pt = json.loads((data / 'i18n/pt-BR.json').read_text(encoding='utf-8'))['exercises']
    rows = []
    for item in catalog['exercises']:
        translation = pt.get(item['slug'], {})
        rows.append({
            'slug': item['slug'],
            'name_en': item['name'],
            'name_pt': translation.get('name'),
            'aliases_pt': translation.get('aliases') or [],
            'aliases_en': item.get('aliases') or [],
            'description_pt': translation.get('description'),
            'primary': item['primaryMuscles'],
            'secondary': item.get('secondaryMuscles') or [],
            'equipment': item.get('equipment') or [],
            'patterns': item.get('movementPattern') or [],
            'difficulty': item['difficulty'],
            'met': item.get('met'),
            'mechanic': item.get('mechanic'),
            'force': item.get('forceType'),
            'unilateral': bool(item.get('isUnilateral')),
            'starter': 'Starter Pack' in (item.get('packs') or []),
        })
    OUT.write_text(json.dumps({
        'source': 'https://github.com/movekit-dev/exercise-database',
        'license': 'CC BY 4.0',
        'attribution': 'Exercise data by MoveKit (https://movekit.com), CC BY 4.0',
        'exercises': rows,
    }, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{len(rows)} exercícios gravados em {OUT}')


if __name__ == '__main__':
    main(sys.argv[1])
