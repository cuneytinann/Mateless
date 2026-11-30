# Results

Measured on a shared cloud machine (2 vCPU Xeon 2.8 GHz, Node 22, rustc 1.97, one thread);
separate runs move by ±5–10%, so ranges are given where runs differed. How the engine works is in
[DESIGN.md](DESIGN.md).

## The arbiter judges in WebAssembly (28 November 2026)

The arbiter page judges its positions in WebAssembly by default: the version's `mateless.wasm`
with its wrapper, the ones the Engine tab packs, compiled the first time a run needs them. It reads
the FEN and climbs the ladder for both sides there; a line it refuses, or with a castling field, goes
to `mateless.js`, which says why. The detail view, the board editor and the games' moves stay in
JavaScript; a game's final position is judged in WebAssembly. A box switches the positions back to
JavaScript.

Headless Chrome 153 on a cloud machine (2 vCPU Xeon 2.1 GHz), in one page, JavaScript and
WebAssembly in turn: the first two rows are the second of two runs each, the others came after them;
time per position, the page included:

| | positions | JavaScript | WebAssembly | |
|---|---|---|---|---|
| fast version: chasolver's list of 19 November, `lichess.txt`, `positions.txt` | 273,436 | 13 µs (3.5 s) | 4.8 µs (1.3 s) | 2.7× |
| full version, the 75-move rule and fivefold repetition, the same | 273,436 | 16 µs (4.4 s) | 6.5 µs (1.8 s) | 2.5× |
| fast, 6 plies and 100 nodes, both flags (`lichess.txt`, `positions.txt`) | 137,904 | 16 µs | 6.3 µs | 2.5× |
| full, both flags, the 50-move rule and threefold repetition | 137,904 | 22 µs | 9.1 µs | 2.4× |
| full, a third tier of 20 plies and 20,000 nodes | 68,952 | 38 µs | 16 µs | 2.4× |
| the lock detector alone, both flags (fast; full) | 137,904 | 12; 11 µs | 4.8; 4.7 µs | 2.4× |
| full, Chess960 | 68,952 | 22 µs | 11 µs | 2.0× |
| 2,000 random games replayed (fast; full, 75 + fivefold; full, 50 + threefold) | 2,000 | 1.1; 1.8; 2.2 s | 1.0; 1.9; 2.0 s | — |

In every run the exported `all-verdicts.csv` (or `games.csv`) is the same as JavaScript's, byte
for byte: verdicts, dead positions, reasons, stopping reasons, clocks and nodes. The games gain
nothing: their time is the moves, played in JavaScript. Most of a position's time in JavaScript is
reading the FEN (in Node, 7.3 µs of the fast version's ~12: the checks that a game can reach it),
which WebAssembly does in ~1.2 µs. `test/page_check.js` judges its batch and its games in both
languages and compares the exports.

## A game's own rules, and the engine as a package (26 November 2026, night)

A `Game` now takes a platform's own rules (DESIGN.md, section 9): where the game ends by itself
(the 75- or the 50-move rule, fivefold or threefold repetition), when a draw may be claimed, how
much of the ladder runs, and whether the search waits for a flag fall or a resignation. The same
`Game` is in Rust (`game.rs`) and in WebAssembly (`W.Game`, with legal moves and the FEN).

| | games | plies | JS = WebAssembly | JS = Rust |
|---|---|---|---|---|
| the fast version, random games under random options (`test/game_check.js`) | 3,000 | 202,072 | yes | yes |
| the full version, the same | 3,000 | 201,561 | yes | yes |

Every ending occurs: in the fast version's run 567 threefold repetitions, 60 games at the 75-move
rule, 54 fivefold repetitions, 37 at the 50-move rule, 101 checkmates, 27 stalemates and 25 dead
positions. Without options a game plays as before: the comparisons of the ladder (`rust_compare.js`
layers, labels, games, fen; `wasm_check.js`, `twosided_check.js`, `trigger_check.js`,
`game_flags_check.js`) print the same lines.

The site's Engine tab makes a package of one version in one language with these options in a
settings file. `test/package_check.js` built 20 (both versions in JavaScript and WebAssembly under
four settings each, in Rust under two), and every self-test passed (the WebAssembly and Rust ones
check the port against answers computed in JavaScript); the page's packages are the same as Node's,
byte for byte. The package data (both versions' type declarations, WebAssembly modules and
wrappers, Rust sources and the licence, gzipped) makes index.html 1.53 MB instead of 1.09.

## The search at 3 plies and 10 nodes (26 November 2026)

The figures below were measured with the Domino search at 6 plies and 100 nodes, its default
until 26 November 2026. Since then it is 3 plies and 10 nodes, in both versions; the full version
(the `second-version` branch) adds after it, where it fails without a mate, the stuck mater move by
move and a second tier (9 plies, 5,000 nodes). A third tier (150 plies, 5,000,000 nodes) is the
arbiter page's own, for analysis after the game, off by default and in no engine. On chasolver's
list of 19 November 2026 (204,484 rows), the flagged side's opponent:

| | unproven | Rust, the ladder (ns a row) |
|---|---|---|
| this version, 6 plies / 100 nodes | 172 | 149 |
| this version, 3 plies / 10 nodes | 803 | 157 |
| the full version (the stuck mater, a second tier of 9 plies / 5,000 nodes), with the 75-move rule or without it | 2 | |
| the same in the arbiter page with its third tier (150 / 5,000,000) ticked, under the 75-move rule | 0 | |

On real game positions (chasolver's `lichess.txt`, 65,536) the ladder takes 320 ns a position at
3 plies and 10 nodes against 625 at 6 and 100, with the same 10 proofs: a search that cannot prove
fails on its first line, at its ply ceiling. In the arbiter page (Chrome, page included) the
204,484 rows take 3.2–3.3 s with this version, 3.8–4.0 s with the full one, 3.1–3.4 s with the
full one and its third tier ticked (runs move by ±10%).

## 1. The Lichess data

Miguel Ambrona's [chasolver](https://github.com/miguel-ambrona/chasolver) project scans the Lichess
open database for rated games lost on time although the opponent could never have mated. Its list
of 19 November 2026 holds 204,484 games up to 31 October 2026, every one of them wrongly scored
(the flagged side should have drawn). Each row gives the game id, date, players, time control,
last move and the final FEN, with the flagged side to move.

| class | rows | |
|---|---|---|
| material | 8,139 | 2013–2020, most in 2016–2019; none after 2020: Lichess fixed its material rule around then |
| server stalemates | 464 | the flagged side had no legal move and was not in check: the game had ended in stalemate |
| the rest | 195,881 | |

**August and September 2026** we also scanned ourselves, in Lichess's monthly databases
(`lichess_db_standard_rated_2026-08` and `-09`: 91,912,325 and 89,616,462 rated games), every game
replayed move by move. A game counts when it was won other than by mate although the winner could
never have mated, and both chasolver and Mateless prove it; games won by a rules infraction are left
out. That gives 3,000 games: 2,830 lost on time, game for game chasolver's rows of those two months,
and 170 resigned (below).

### Classification

The class is the first rung that proves the flagged side's opponent can never mate, the search at
its default (3 plies, 10 nodes); all 204,484 rows, the material rows and the server stalemates (in
the forced lines) among them. JS, Rust and WebAssembly give the same class, node count and failure
on every row.

| class | rows | share | Lichess today | with the lock patch (in-game) | at the flag (a-lock) | with the whole ladder |
|---|---|---|---|---|---|---|
| material | 8,139 | 4.0% | 8,139 | 8,139 | 8,139 | 8,139 |
| locked positions | 52,333 | 25.6% | 0 | 52,317 | 52,333 | 52,333 |
| forced lines (Domino) | 143,209 | 70.0% | 138,128 | 138,128 | 138,353 | 143,209 |
| unproven | 803 | 0.39% | 444 | 444 | 444 | 0 |
| **all** | **204,484** | | **146,711 (71.7%)** | **199,028 (97.3%)** | 199,269 (97.4%) | **203,681 (99.61%)** |

- *Lichess today*: scalachess 18.0.1's `opponentHasInsufficientMaterial` (unchanged in 18.1.0,
  which Lichess uses now), which lila asks when a flag falls (`Finisher.outOfTime`), with the
  one-move lookahead of #821 (merged in August 2026; on Lichess from 6 September, judging by the
  data). The data up to July predates #821: scalachess would have drawn ~70% of the rows of every
  month from 2017 to 2026, material aside.
- *The lock patch*: [`scalachess/`](../scalachess/)'s
  `in-game`, the first half of the patch proposed for Lichess
  ([#916](https://github.com/lichess-org/scalachess/pull/916)): the lock detector as a dead-position
  check (FIDE 5.2.2) in scalachess's `autoDraw`, asked for both sides when the halfmove clock is 0
  or 1. A lock can appear only then: right after a capture or a pawn move, or one move later, once
  an en passant right has lapsed or a king has stepped out of a pawn's check. A row counts when
  Lichess draws it today or when its final position is a lock for both sides: the game would have
  ended, drawn, the moment it locked. That adds 52,317 rows, every one a locked position that ends
  before the flag falls. It leaves 16 locks of one side only (not dead: the flagged side could still
  mate) and the 225 rows that come through `a-lock`'s lookahead (the lock comes one move after the
  flag).
- *At the flag*: `a-lock`, the second half of #916: the same detector asked when a flag falls, at
  the position and in #821's lookahead. Of the 52,558 rows it adds, 52,333 are locks at the position
  itself, 225 come through the lookahead (217 kings stepping out of a check into a lock, 8 locks
  after a forced capture of the last rook or queen). Asked alone, it lets a dead game be played on
  until it ends.
- *The whole ladder*: Mateless itself, at its default. 444 of its 803 unproven rows are ones that
  scalachess's lookahead draws, where 10 nodes do not finish the search. At 6 plies and 100 nodes,
  as in `c-ladder`, it draws 204,312 rows (99.92%), and no row that scalachess draws is missed.
- What the lock patches leave: 4,392 forced lines of more than one move, the 464 server
  stalemates and 359 unproven rows; with `in-game` alone also those 241 (5,456 in all), with
  `a-lock` (and #916, which does both) 5,215.
- The Lichess today and `a-lock` columns came from scalachess itself on the earlier set (195,287
  rows, up to September), built with and without the patch (`scalachess/check/`). Here
  the same two rules are written over `mateless.js`, and on every one of those 195,287 rows they
  give scalachess's answer. The `in-game` column is Lichess today plus the rows whose final
  position the lock detector proves for both sides (`mateless.js`; #916's `Lock.scala` gives the
  same answers on 248,178 positions). On this list #916's branch itself, with its sixth commit, built
  and run (`scalachess/`), draws 199,269 rows at the flag and finds 52,317 final positions locked
  for both sides: the same.

By year, newest first. Up to August the lock class is about a quarter of every period, material
aside. From 7 September, with #821 in use, the list holds only the games Lichess still scored
wrongly: of those 1,054 (to 31 October), 979 (93%) are locks, and both lock patches draw all of
them (`in-game` before the flag falls).

| year | rows | material | locked | forced lines | unproven | Lichess today | in-game | a-lock |
|---|---|---|---|---|---|---|---|---|
| 2026 October | 594 | 0 | 557 | 34 | 3 | 0 | 557 | 559 |
| 2026 September | 864 | 0 | 533 | 330 | 1 | 282 | 815 | 816 |
| 2026 August | 1,966 | 0 | 544 | 1,405 | 17 | 1,377 | 1,921 | 1,923 |
| 2026 (to 31 July) | 13,962 | 0 | 3,728 | 10,178 | 56 | 9,901 | 13,628 | 13,649 |
| 2025 | 26,417 | 0 | 7,438 | 18,875 | 104 | 18,367 | 25,802 | 25,846 |
| 2024 | 26,669 | 0 | 7,328 | 19,232 | 109 | 18,739 | 26,065 | 26,093 |
| 2023 | 28,261 | 0 | 7,544 | 20,584 | 133 | 19,938 | 27,480 | 27,510 |
| 2022 | 26,214 | 0 | 6,771 | 19,337 | 106 | 18,730 | 25,498 | 25,529 |
| 2021 | 27,267 | 0 | 6,386 | 20,776 | 105 | 19,767 | 26,151 | 26,179 |
| 2020 | 20,562 | 9 | 5,136 | 15,331 | 86 | 14,884 | 20,020 | 20,044 |
| 2019 | 12,097 | 1,271 | 2,796 | 7,995 | 35 | 9,015 | 11,809 | 11,821 |
| 2018 | 9,522 | 3,124 | 1,611 | 4,762 | 25 | 7,748 | 9,359 | 9,369 |
| 2017 | 5,663 | 2,154 | 923 | 2,571 | 15 | 4,656 | 5,579 | 5,583 |
| 2013–2016 | 4,426 | 1,581 | 1,038 | 1,799 | 8 | 3,307 | 4,344 | 4,348 |

By the move number at the flag fall:

| move | material | forced lines | locked | unproven |
|---|---|---|---|---|
| < 20 | 1 | 17 | 0 | 0 |
| 20–29 | 23 | 412 | 3 | 0 |
| 30–39 | 220 | 5,325 | 845 | 51 |
| ≥ 40 | 7,895 | 137,455 | 51,485 | 752 |

**Dead before the flag fell.** In 118,048 rows (57.7%) the final position is already dead: the
ladder proves that neither side can mate. Under FIDE 5.2.2 those games had ended, drawn, before
the flag fell, and a check after every move would have ended them then. The `in-game` patch is that
check for locks: it ends the 52,317 locked ones that Lichess misses today. In the other 86,436 only
the flagged side's opponent cannot mate; the flagged side still could, so only the flag-fall rule
(FIDE 6.9) draws them.

**Dead games played on.** Not only timeouts: in August and September, 8,693 drawn games (mostly
threefold repetitions and agreed draws) went on for a median of 14 plies after their position had
become a lock for both sides, about 41 hours of clock time in all. `in-game` ends each of them the
moment the lock appears; `a-lock`, asked only at a flag, does not.

**Resignations.** Of the 3,000 scanned games, 170 were resigned in a position where the opponent
could never mate: under FIDE 5.1.2 a draw, on Lichess scored as a loss. 94 are locks and 76
forced lines; in 158 the position was already dead. In all 94 locks the final position is a lock
for both sides: `in-game` would have ended those games, drawn, before the resignation.

**The unproven rows.** At the default, 803: the search runs out of its 10 nodes in 623 and reaches
its ceiling of 3 plies in 180; 444 of them scalachess's lookahead draws, 21 are from August to
October. At 6 plies and 100 nodes 172 are left (21 by the budget, 151 by the ply ceiling):
- 136 are locks around a king that can never move, mostly shut in a corner (`VRRt9SmP`,
  `1YPTXelG`): only the full version's frozen-king rule, which the fast version leaves out, proves
  them. The search cannot close them: the other king, and often a bishop, can move for ever.

The other 36, all up to July 2026:
- 32 are cages whose reachable positions include stalemates: mostly a king shut in a corner, where
  taking the last pawn gives stalemate (`FKr42ZRT`, `RwnQJq1k`); 6 of them have a queen or a rook.
- 3 hold an open pawn pair: a white and a black pawn on one file with one empty square between
  them, the rest locked (`GyWj6Ymz`, `azjorRHB`, `lBSDAx07`). The lock detector does not take the
  pair as fixed (DESIGN.md, section 7).
- 1 has a knight boxed in by its own pawns (`hPiwD75i`; DESIGN.md, section 7).

An exhaustive enumeration of the positions reachable from each (move clocks ignored) closes every
one without a mate, the largest at 7,950 positions (under 0.1 s in JavaScript). Their halfmove
clocks run from 0 to 70: none is lost to a move-count rule. chasolver's full search proves all of
them; a refund after the game would cover them.

**Files** ([data/](../data)), newest game first: `timeouts_classified.tsv` (every row: game id,
date, class, Lichess today, at the flag with `a-lock`, dead position, with `in-game`),
`locked_positions.tsv` (the 51,776 locked positions up to 30 September, with the side that cannot
mate and the game id), `lichess_2026-08_09.tsv` (the 3,000 scanned games with their final
positions, resignations included) and `lichess_late_ends_2026-08_10.tsv` (the 16,061 drawn games
of August to October played on after their position had died, 13,312 of them in a lock).

## 2. Speed against chasolver

**Rust against Rust.** Mateless's Rust port and the official chasolver 3.0.0 in one binary, with
chasolver's own build settings (LTO, one codegen unit). Positions are read beforehand and only the
decision is timed; positions run in chunks of 64, every chunk by both engines in an order that
rotates from chunk to chunk; the median of 7 rounds, two runs (`rust/examples/vs_chasolver.rs`).
The slowest position: the shortest of three calls on each. The sets are chasolver's rows up to
31 July 2026; the speeds were measured before the August and September rows were added.

| set | positions | chasolver fast check | Mateless (static + Domino 6/100) | ratio | slowest position (chasolver / Mateless) |
|---|---|---|---|---|---|
| **locked** | 50,970 | 6.46–6.52 µs | 0.093 µs | **~70×** | 19–34 µs / 0.2 µs |
| locked, computation only (512, hot cache) | 512 | 5.70–5.77 µs | 0.058–0.062 µs | ~93–100× | |
| material | 8,139 | 0.30 µs | 0.011 µs | ~27× | 0.5 µs / 0.1 µs |
| forced lines | 141,941 | 0.90–0.91 µs | 0.237 µs | ~3.8× | 580 µs / 13 µs |
| **all 201,060 rows** | 201,060 | 3.97–4.05 µs | 0.224–0.235 µs | **~17–18×** | 302–308 ms / 13–20 µs |
| real game positions (chasolver's `lichess.txt`, both sides) | 131,072 | 2.41 µs | 0.563 µs | ~4.3× | 522–861 µs / 5–34 µs |

Both sides at once (a dead position, a game's two flags): chasolver's fast check answers for one
colour and was called twice; Mateless answers both in one pass (`BOTH=1`, 5 rounds):

| set | positions | chasolver (two calls) | Mateless (each side alone) | Mateless (both at once) | ratio |
|---|---|---|---|---|---|
| **all 201,060 rows** | 201,060 | 6.52 µs | 0.54 µs | 0.41 µs | **~16×** |
| `lichess.txt` | 131,072 | 3.90 µs | 0.95 µs | 0.54 µs | ~7.3× |
| game positions (1,500 games, every ply) | 136,000 | 3.81 µs | 0.56 µs | 0.34 µs | ~11× |

- **Coverage:** chasolver proves all 201,060 rows, Mateless 201,024. Coverage is counted on
  chasolver's list alone: the 3,000 scanned rows were chosen as rows both prove. On `lichess.txt` both prove
  all 2,410 side-positions labelled "cannot mate".
- **Cold and hot:** Mateless's lock test is so short that on 50,970 positions reading them from
  memory is ~30% of its time. 512 positions run again and again in a hot cache time the
  computation alone. In a game the position is already in the cache, closer to the hot figure.
- **The total:** most of the difference comes from 10 hard rows. chasolver proves each in ~29 ms on
  average (~0.3 s at worst); Mateless gives up on them in a few µs. Without those 10: chasolver
  2.06 µs, Mateless 0.17 µs, ~12×.
- **No equal budget exists:** chasolver's fast check has no node budget but fixed depths (4 or 7
  plies full width without memory, 15 plies on blocked structures, a closure of at most 3,000
  positions). With a budget 20 times larger (9 plies / 2,000 nodes) Mateless runs as fast on the
  data (~0.2 µs) and leaves 10 rows unproven.
- chasolver's README gives 1.4 µs on average for its fast check over 10 million real timeouts
  (Xeon w3-2435); those are mostly games really won, closer to the `lichess.txt` line here.

**Why the gap on locks is structural.** chasolver's fast check spends its time on a locked row
(measured on its JavaScript port, ~46 µs a row): forced moves 1.9 µs, a 7-ply search that finds
nothing 7.7 µs, **the static analysis 32.3 µs**, the rest 4.0 µs. Without the search, its static
analysis alone is ~45× slower than Mateless's lock test. On the 51,058 rows of chasolver's own
"blocked" list, 99.6% are proven by that static analysis.

**JavaScript against JavaScript** (`test/fair_lock_bench.js`, chasolver's JavaScript port from `site/chasolver/engine.js`):
~85–95× on locks, ~5× on forced lines. These ratios flatter Mateless: the JavaScript port of
chasolver runs 5–9× slower than the official Rust build, Mateless's JavaScript 3–5× slower than its
own Rust. Rust against Rust is the comparison to quote.

## 3. Other speeds

| | JS | WebAssembly | Rust |
|---|---|---|---|
| both proofs, `lichess.txt` (positions read beforehand) | 2,313 ns | 847 ns | 448 ns |
| the same, the FEN read in the call | 4,806 ns | 1,909 ns | |
| a game's flags, per ply (600 games) | ~1,700 ns | ~555 ns | 381 ns |
| the static tests (`cannotMate2`) | 74 ns | 72 ns | 14 ns |

(Node; in Chromium the ratios are alike: ~3.1× for both proofs.) The lock detector alone, per
call: Rust ~9 ns when a knight, rook or queen stands (most positions of a game), ~105 ns on a lock;
the scalachess port ~30–35 ns and ~150–190 ns. In scalachess's `autoDraw`, which lila asks after
every move, `in-game` adds ~7 ns per move on a mix of positions from games' openings and ~10 ns on
a mix from their endgames (medians on JVM 21: 10.1 → 16.9 and 13.8 → 23.9 ns); the detector runs
only at halfmove clock 0 or 1, and with a knight, rook or queen on the board it stops at once.

## 4. Soundness

There is no written proof; this is the test evidence.

**Verdicts.**
- chasolver's labelled positions (`positions.txt`, `lichess.txt`: 68,950 positions, both sides):
  no false draw (`test/classify.js 6 100 1`). Three positions labelled as mates are skipped: in all
  three a king stands in a double check by two bishops of one colour, which no game can reach (the
  page rejects them as invalid FENs). The material test, like scalachess's, makes no promise for
  unreachable positions.
- Games played move by move with `Game`, from chasolver's positions and from the last positions of
  the Lichess data: at every flag that came down, chasolver's full solver was asked
  (`test/game_flags_check.js`). 7,000 games and 5,338 flags with this engine, 10,300 games and
  5,706 flags with the engine before; no mate found, no undecided answer.
- On chasolver's hard set (`positions.txt`, composed positions) Mateless proves 1,368 of the 2,877
  side-positions labelled "cannot mate"; for the rest the flag stays up. That set is not its aim.

**Lock certificates against chasolver's full search.** Positions the lock detector certifies,
built by mutating chasolver's positions and as random locked structures (bishops, kings side by
side), fed to chasolver's `winnability` (`test/fuzz_lock_gen.js`, `rust/examples/oracle.rs`):
50,000 of 50,000 unwinnable in a fresh run with this build (30 November 2026, seed 30); 23,001 and
54,587 in earlier runs (with earlier detectors, whose certificates include all of today's). All 50,970 locked rows of the data:
unwinnable.

**The invariant check** (`test/lock_invariant.js`) tests the reasoning, not the verdict. The fixed
point of a certificate states an invariant: in every position reachable from it,
1. every pawn stands in its side's cone;
2. every fixed pawn stands on its square;
3. each king stands in its reach;
4. every bishop stands in its side's bishop reach;
5. no knight, rook or queen appears;
6. no piece count grows (no promotion);
7. the flagged king is not checkmated.

From each certificate the check enumerates every reachable position (move clocks ignored), up to
a cap per certificate, and tests the seven points in each. A hole in the reasoning shows up as a
violated point even before it could lead to a false draw. The check itself was tested on two
deliberately broken detectors: without the twin-bishop guard it found 9 real mates; with a rule
"an immobile bishop protects" it caught a fixed pawn falling before any mate arose.

| set | certificates | reachable set enumerated completely | positions visited | violations |
|---|---|---|---|---|
| the locked rows of the data up to July 2026 (cap 200,000) | 50,699 | 50,421 | 267.6 million | 0 |
| the locks of August and September 2026, timeouts and resignations (cap 200,000) | 1,171 | 1,167 | 5.7 million | 0 |
| locks of chasolver's hard set (earlier run) | 636 | 538 | 15.4 million | 0 |

A certificate whose reachable set is enumerated completely is a proof for that position (no mate
anywhere in it); the rest are checked up to the cap. The general proof (the invariant holds at the
root, every legal move keeps it, no position that keeps it is a mate) is still to be written, and
then to be checked by machine.

**Equal answers across ports.**
- JS = Rust, byte for byte with node counts: the 204,060 rows (chasolver's list and the scan), chasolver's labelled positions, the
  flags of thousands of games (`test/rust_compare.js`).
- JS = WebAssembly: chasolver's positions and the 192,457 rows (every field, both sides), the flags
  of games ply by ply (`test/wasm_check.js`).
- Both sides in one pass = each side alone: 929,595 positions, every field (`test/twosided_check.js`,
  `rust/examples/twosided.rs`).
- Rust's fast lock loop = the plain loop: 14.1 million side-positions (`rust/examples/lockcheck.rs`).
- The scalachess port (`scalachess/`): #916's `Lock.scala` (sixth commit) = `mateless.js` on
  248,178 positions, both sides. The earlier ports, written while the detector still had its
  frozen-king levels, matched the engine of their day: the whole ladder (`c-ladder`) = Rust byte
  for byte; the first `Lock.scala` (one file, in `in-game` and in `a-lock`) = `mateless.js` on
  3,643,939 positions, both sides. On the same positions `in-game`'s `autoDraw` is today's, or the halfmove clock at 0 or 1 and the
  lock for both sides, without exception.
