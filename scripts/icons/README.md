# Game icons

The icons in `ui/lib/icons.ts` were generated with ElevenLabs image generation (gpt-image-2, black glyphs
on white, one sheet per row of prompts) and traced to single SVG paths on a 24x24 grid. `sheets/` holds the
generated sheets. The UI draws every path in `currentColor`, so icons take the text, seat or role color in
light and dark mode.

To add or redo icons: generate a sheet in the same style, then trace it (needs `pip install potracer pillow numpy`):

    python3 scripts/icons/trace.py sheets/X.jpg <rows> <cols> out name1,name2,...   # "-" skips a cell

and copy each `out/<name>.svg` path into `ui/lib/icons.ts` (paths there are rounded to one decimal).

| Sheet | Icons, row by row |
| --- | --- |
| 1-sample | role-werewolf, role-seer, role-witch · badge, lock, ai · scratch, check-good, seat-star |
| A | role-villager, role-hunter, (unused), role-idiot · role-wolf_king, role-white_wolf_king, role-hidden_wolf, role-knight · role-gravekeeper, role-cupid, role-jester, check-bad |
| B | term-good_side, term-gods, term-side_kill, term-claim · (unused), role-guard, term-wolf_chat, term-vote_out · term-abstain, term-last_words, term-peaceful_night, term-lovers |
| C | term-run_for_sheriff, term-withdraw, term-self_destruct, term-no_kill · term-self_knife, person, seat-moon, seat-sun · seat-heart, seat-spade, seat-club, seat-diamond |
| D | seat-flower, seat-leaf, seat-key, seat-bell · seat-feather, seat-acorn, seat-mushroom, seat-anchor · seat-drop, seat-tree, arrow-down, seat-bolt |
| E | death-night, death-poison, (unused), death-heartbreak · death-vote, death-duel, death-explode, (unused) · death-out, (unused), (unused), death-shot |
