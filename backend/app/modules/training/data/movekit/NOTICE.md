# MoveKit exercise data

`exercises.json` comes from the MoveKit Exercise Database
(https://github.com/movekit-dev/exercise-database), licensed under CC BY 4.0.

Attribution, shown in the app under Perfil → Sobre:

> Exercise data by MoveKit (https://movekit.com), CC BY 4.0.

Only the structured data is kept here (names, translations, descriptions, muscles,
equipment, movement pattern, difficulty, MET, mechanic, force and laterality).
The `poster` and `preview` URLs are left out: they point to watermarked media that
MoveKit licenses for evaluation only. Clean videos need a paid MoveKit license.

FitGen changes the data: names are rewritten in FitGen's style, muscles and equipment
are mapped to FitGen's vocabulary, and the how-to steps, tips and common mistakes in
`movekit_fitgen.txt` were written by FitGen (MoveKit's coaching text is not under CC BY
and is not used).

Refresh with `python3 scripts/import_movekit.py <clone of the MoveKit repo>`.
