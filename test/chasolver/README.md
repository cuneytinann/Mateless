# chasolver's test positions

Copied from Miguel Ambrona's [chasolver](https://github.com/miguel-ambrona/chasolver) (MIT; its
licence is in `LICENSE` here), so that Mateless's tests run from this repository alone:

- `lichess.txt`: 65,536 positions of real Lichess games, from chasolver's `v3.0.0` tag
  (`tests/lichess.txt`; the main branch dropped it on 11 November 2026).
- `positions.txt`: 3,416 positions submitted to chasolver.org (many composed), from chasolver's
  commit `b28469f` (29 August 2026, `tests/positions.txt`).

Each line is chasolver's label (`WB`, `W-`, `-B` or `--`: which sides can still mate) and a FEN.
