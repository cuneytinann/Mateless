# Mateless

**Can this side still mate?** Mateless answers that question after every move of a chess game,
for both sides, and keeps the answer: a side proven unable to mate stays so for the rest of the
game. That is what FIDE's rules ask at three moments:

- **flag fall** (FIDE 6.9): a player whose time runs out loses, unless the opponent cannot mate
  by any series of legal moves; then the game is drawn;
- **resignation** (FIDE 5.1.2): the same question, the same answer;
- **dead position** (FIDE 5.2.2): when neither side can mate, the game ends in a draw at once.

Mateless is a library (JavaScript, Rust, WebAssembly; no dependencies) and an arbiter page.
It is **sound but incomplete**: it never declares a draw without a proof, and what it cannot
prove it leaves to the platform's rule (the flag loses) and to a complete solver after the game.

**[The site](https://cuneytinann.github.io/Mateless/)** · [Türkçe](README.tr.md) ·
[Design](docs/DESIGN.md) · [Results](docs/RESULTS.md) ·
[for Lichess: scalachess/](scalachess/)

## Why it matters: the proposed model

Two layers, one in the game and one after it.

**In the game: the fast version** (or the full one with its two tiers), after every move, for both
sides. It costs under a microsecond a move in Rust and one or two in JavaScript (~0.35 and ~1.6 µs
for a game's two flags, below). The arbiter page, warm, judged the 270,020 positions of chasolver's
list and `lichess.txt` (204,484 timeouts and 65,536 positions of real games) in 1.8 s on a desktop
browser in JavaScript: 6.8 µs a position, reading the FEN and the page included; it now judges in
WebAssembly by default, two to three times faster ([docs/RESULTS.md](docs/RESULTS.md)). The proof alone is a fraction of
that, and Rust and WebAssembly are several times faster than JavaScript (fast version, one core of a
2-vCPU cloud machine, the same 270,020 positions):

| | JavaScript | WebAssembly | Rust |
|---|---|---|---|
| the proof, the position already read | 0.78 µs | 0.34 µs | 0.16 µs |
| with reading the FEN | 4.4 µs | | 1.0 µs |

What that buys is not only the results put right:
- **Dead positions end at once** (FIDE 5.2.2), so no game is played on after it has died. On
  Lichess about 5,200–5,600 rated games a month (August–October 2026) were drawn only after their
  position had died, a median of 11–12 plies later, some 23–25 hours of clock time a month; 4,300–4,600
  of them were locks, which the check ends the moment they lock instead of at a repetition, an
  agreement or a flag much later.
- **Results put right.** A flag that falls, or a resignation, against a side that can never mate is
  a draw (FIDE 6.9, 5.1.2). chasolver's list holds 204,484 Lichess games scored as wins instead; since
  scalachess #821 there are still about 19 a day (1,054 from 7 September to 31 October 2026), 93% of
  them locks, and 170 resignations of this kind in August and September.

**After the game: the full version, without limits, month by month.** What the game's check
leaves unproven (on chasolver's list 803 for the fast version, 2 for the full one) a pass over the
month's games catches: the full version with its third tier and as large a budget as needed, and
chasolver, the complete solver, behind it. A game found wrongly scored gets its rating points back,
as platforms already do after a cheating ban. The cost, from the measurements here: a month of
Lichess is about 90 million rated games (181.5 million in August and September 2026). The full
version with its third tier takes ~15 µs a position in Rust (~51 µs in JavaScript) on real game
positions, so the final positions of a whole month, more than the pass needs (only games won on
time or by resignation ask), take under half an hour of one core. With the move counters, the
75-move and fivefold rules, whose search then reaches 150 plies, ~0.95 ms a position: ~24 core-hours,
a few hours on a server's cores. Reading the month's PGN comes on top.

So the microseconds paid on every move buy back far more: games that end when they are over, and
results that are right, in play or, for the very rare position the game's check leaves, after it.

## Bit-level detection of the whole structure

The centre of Mateless is a **lock detector**: it recognises structures of pawns, kings and
bishops that no series of legal moves can open, without generating a single move, in about 90
nanoseconds.

It looks at the whole structure at once, at the level of bits: all the pawns of a side form one
cone, a king has one reach, and a few operations on 64-bit sets take the whole structure to a
fixed point. As far as we know that makes it the fastest method of its kind: with the short
search behind the detector, Mateless covers **99.92%** of the Lichess data below **~17–18×
faster** than the nearest known method (Rust against Rust), measured with the search at 6 plies and
100 nodes. Since 26 November 2026 the search is 3 plies and 10 nodes: about twice as fast in real
game positions, as fast on the timeouts, and it proves 99.61% of chasolver's list of 19 November
(203,681 of 204,484 rows; at 6 and 100, 204,312); the full version, below, all but 2, and with
the arbiter page's third tier, for analysis after the game, all of them.

[chasolver](https://github.com/miguel-ambrona/chasolver) (Miguel Ambrona, FUN 2022) is the
reference in this field, and a complete solver: it settles composed problems that Mateless does
not try to. Mateless is the fast layer in front of such a solver, small enough to run inside a
game server on every move.

## Speed

A locked position is proven in **about 90 nanoseconds** (Rust; ~60 ns with the position already in
the cache). A position from a real game, with a knight, rook or queen on the board, is set aside
by the lock detector in **~9 ns**. The whole ladder averages **~0.23 µs** per Lichess timeout,
and following a game costs **~0.35 µs per move** for both sides' flags. The speeds were
measured on chasolver's list up to July 2026 (201,060 rows, 50,970 locks), before the rows of the
August–September scan were added.

| | Rust | JavaScript |
|---|---|---|
| a locked position, proven | ~60–90 ns | ~0.2–0.8 µs |
| a real-game position, lock detector (knight, rook or queen on the board) | ~9 ns | |
| the whole ladder, per Lichess timeout (201,060 rows) | ~0.23 µs | ~0.9 µs |
| a game's two flags, per move | ~0.35 µs | ~1.6 µs |

Against chasolver's fast check, both in Rust, in one binary with chasolver's own build settings
(positions read beforehand, chunks of 64 in rotating order, median of 7 rounds;
`rust/examples/vs_chasolver.rs`):

| set | positions | chasolver fast check | Mateless | ratio |
|---|---|---|---|---|
| **locked** | 50,970 | 6.46–6.52 µs | 0.093 µs | **~70×** |
| locked, computation only (512, hot cache) | 512 | 5.70–5.77 µs | 0.058–0.062 µs | **~93–100×** |
| forced lines | 141,941 | 0.90–0.91 µs | 0.237 µs | ~3.8× |
| material | 8,139 | 0.30 µs | 0.011 µs | ~27× |
| **all 201,060 Lichess rows** | 201,060 | 3.97–4.05 µs | 0.224–0.235 µs | **~17–18×** |
| both sides at once, all rows | 201,060 | 6.52 µs (two calls) | 0.41 µs | **~16×** |
| real game positions (chasolver's `lichess.txt`, both sides) | 131,072 | 2.41 µs | 0.563 µs | ~4.3× |

chasolver proves all 201,060 rows, Mateless 201,024 (at 6 plies and 100 nodes, as the whole table). Coverage is counted on chasolver's list
alone: the 3,000 rows of the August–September scan were chosen as rows that both chasolver and
Mateless prove. The browser runs the same engine: the
arbiter page proves a locked position in under a microsecond, and WebAssembly is 2.5–4× faster
than JavaScript for whole proofs. Details, and why a JavaScript-against-JavaScript comparison
flatters Mateless (~85–95×), in [docs/RESULTS.md](docs/RESULTS.md).

## The ladder

After every move each side whose flag is still up climbs a ladder. The first rung that proves the
side can never mate brings its flag down, for good.

| rung | asked | what it proves | cost (JS; Rust 3–5× less) |
|---|---|---|---|
| **1. material test** | after a capture or a pawn move (in the search: after a capture or a promotion) | the side lacks the material to mate at all | ~0.1 µs |
| **2. lock detector** | after a capture, a pawn move, the lapse of an en passant right, or a king's step out of a pawn's check | pawns, kings and bishops form a structure no series of legal moves can open (any knight, rook or queen fails it at once) | ~0.3–0.8 µs |
| **3. Domino search** | after every move | a helpmate search of 3 plies and 10 nodes (6 and 100 until 26 November 2026) finds no mate, and every line ends in a position already seen, a static proof or a stalemate | ~1–5 µs |

- **Both flags down** means a dead position (FIDE 5.2.2): the game ends in a draw.
- **When a flag falls, or a player resigns,** nothing is computed: if the opponent's flag is
  down the game is drawn (FIDE 6.9, 5.1.2), otherwise it is lost.
- Both sides are examined in one pass: the side-independent part of the lock detector and the
  walk of the two searches are shared.
- The static tests are asked only after a move that can have changed their answer
  (`testsAfter`). For that the flags remember two facts of the ply before: whether an en passant
  square stood, and whether the side to move was in a pawn's check. After plies left out or a
  takeback, the position alone decides (both tests when the halfmove clock is at most 1).
- **No move-count rule takes part in a proof:** the 50- and 75-move rules and repetitions only cut
  lines short, so leaving them out can cost a proof but never make a false one.

> **Takebacks.** A flag that is down holds for every position reached from that one. A platform
> that lets moves be taken back calls `flags.rewind(ply)` with the ply the game is back at
> (`game.flags.rewind(ply)` in a `Game`; the same in JS, Rust and WebAssembly): the flags that
> came down after it go up again.

**End-of-game rules.** Mateless decides only the endings that need no claim: checkmate,
stalemate, the 75-move rule, fivefold repetition and dead position, in that order (FIDE 9.6). Threefold
repetition (9.2) and the 50-move rule (9.3) are claims, a draw by agreement an agreement: those
are the platform's. `Game` keeps the repetition count and every position its halfmove clock.

## Results

**The data.** Miguel Ambrona's chasolver project collects the rated Lichess games lost on time
although the opponent could never have mated, and publishes them as CSV files at
[chasolver.org/unfair-games](https://chasolver.org/unfair-games): its list of 19 November 2026 holds
204,484 games up to 31 October 2026, all of them wrongly scored. Two classes no longer occur on
Lichess: material (8,139 rows, the last in 2020; Lichess fixed that around then) and server
stalemates (464 rows; a short-lived bug: the flagged side had no legal move, the game had already
ended). Its August and September rows are, game for game, the 2,830 timeouts of our own
scan of Lichess's monthly databases (181.5 million rated games). The 204,484 rows, classified by
Mateless with its search at the default, 3 plies and 10 nodes (JS, Rust and WebAssembly give the
same answer on every row):

| class | rows | share | drawn by Lichess today (scalachess 18.1.0) | lock check in the game (in-game) | lock check at the flag (a-lock) |
|---|---|---|---|---|---|
| material | 8,139 | 4.0% | 8,139 | 8,139 | 8,139 |
| **locked positions** (the lock detector) | **52,333** | 25.6% | 0 | **52,317** | 52,333 |
| forced lines (the Domino search; the server stalemates among them) | 143,209 | 70.0% | 138,128 | 138,128 | 138,353 |
| unproven | 803 | 0.39% | 444 | 444 | 444 |
| **all** | **204,484** | | **146,711** (71.7%) | **199,028** (97.3%) | 199,269 (97.4%) |

Lichess today draws most forced lines: scalachess #821 (merged in August 2026; on Lichess from
6 September, judging by the data) added a one-move lookahead to the test that lila asks when a
flag falls. What it still misses is, almost entirely, **locked positions**: 52,333 of its 57,773
misses. From 7 September to 31 October, with #821 in use, 1,054 games were still lost on time this
way; 979 of them (93%) were locks.

The lock patch proposed for Lichess,
[lichess-org/scalachess#916](https://github.com/lichess-org/scalachess/pull/916) (it replaced
#907), asks the lock detector alone (148 lines of Scala) in two places, in Standard, Chess960 and
From Position games. **In the game** it is
[`scalachess/`](scalachess/)'s `in-game`: a
dead-position check (FIDE 5.2.2) in scalachess's `autoDraw`, asked for both sides when the
halfmove clock is 0 or 1, right after a capture or a pawn move and one move later: a lock can
appear only then. The game ends in a draw the moment it locks, so 52,317 of the rows above would
have ended before the flag fell, all of them scored as wins by Lichess today, the 979 since
7 September among them. **When a flag falls or a player resigns** it is
`a-lock`: the same detector asked once more, at the position and in #821's lookahead. That draws
what the game check cannot see: 16 locks of one side only (not dead: the flagged side could still
mate, so it is the flag's question, FIDE 6.9) and 225 rows where the lock comes one move after the
flag. Together: 199,269 rows (97.4%). Asked only at the flag, a dead game would still be played on
until it ended some other way: in August and September, 8,693 drawn games went on for a median of
14 plies after such a lock had appeared. The whole ladder, Mateless itself, draws 203,681 rows
(99.61%); with its search at 6 plies and 100 nodes, the default until 26 November 2026, as in that
repository's `c-ladder` patch, 204,312 (99.92%).

In 118,048 rows (58%) the final position was already dead, neither side able to mate: under
FIDE 5.2.2 those games had ended in a draw before the flag fell.

The classification is in [`data/`](data), newest game first: `timeouts_classified.tsv` (every row:
game id, date, class, Lichess today, at the flag with `a-lock`, dead position, with `in-game`),
`locked_positions.tsv` (the 51,776 locked positions up to 30 September, with the side that cannot
mate), `lichess_2026-08_09.tsv` (our scan's rows with their final positions; with them 170 games
resigned where the opponent could never mate, a draw under FIDE 5.1.2 that Lichess scores as a
loss) and `lichess_late_ends_2026-08_10.tsv` (the 16,061 games of August to October drawn only
after their position had died, 13,312 of them in a lock). Of the 803 unproven rows the search runs
out of its 10 nodes in 623 and reaches its ceiling of 3 plies in 180. At 6 plies and 100 nodes 172
are left. 136 of them are locks around a king that can never move, mostly shut in a corner: only
the full version's frozen-king rule proves them. The
other 36, all from the list up to July, are 32 cages whose reachable positions include stalemates
(mostly a king shut in a corner, where taking the last pawn gives stalemate; 6 of them with a queen
or a rook), 3 with an open pawn pair (one empty square between a white and a black pawn on a file,
the rest locked) and 1 with a knight boxed in by its own pawns. They, and whatever a platform's own
rules leave, are what a refund after the game would cover: a complete solver (chasolver) judges them
once the game is over. With the whole ladder that is 803 rows of 204,484 (172 at 6 plies and 100
nodes); with the lock detector alone on top of today's Lichess, 5,456 (`in-game` alone) or 5,215
(`a-lock`, and #916, which does both).

**Soundness.** There is no written proof yet; there is strong test evidence.
- No false draw against chasolver's labels (its 68,950 labelled positions, both sides;
  `test/classify.js`), and in ~10,000 games played move by move, chasolver's full solver found no
  mate at any of the ~5,700 flags that came down (`test/game_flags_check.js`).
- The lock detector's certificates on fuzzed positions (mutations of chasolver's positions and
  random locked structures) all come back unwinnable from chasolver's full search: 50,000 of
  50,000 in a fresh run (30 November 2026), 23,001 and 54,587 in earlier ones (`test/fuzz_lock_gen.js`,
  `rust/examples/oracle.rs`).
- **The invariant check** (`test/lock_invariant.js`) tests the reasoning, not the verdict: from
  every lock certificate it enumerates the reachable positions and checks that each one keeps
  what the certificate claims (pawns in their cones, fixed pawns in place, kings and bishops in
  their reaches, no promotion, no mate). On all 50,699 locked positions up to July 2026: no
  violation in 267.6 million positions visited; for 50,421 of them the reachable set was
  enumerated completely, which is a proof for that position. On the 1,171 locks of August and
  September (timeouts and resignations): no violation in 5.7 million positions, 1,167 enumerated
  completely.

## Usage

**The page.** One file, `index.html`, holds the whole site: open it in a browser, nothing to
install. It is the site's front page,
[cuneytinann.github.io/Mateless](https://cuneytinann.github.io/Mateless/), and its Download link
saves the same file, which runs offline (only the fonts come from the internet). English by default,
Turkish to choose. Seven tabs:
- **Arbiter**: a board on top, set up by hand (pieces dragged on and off, the side to move, castling,
  en passant, the halfmove clock): above and below it, at once, whether each side can still mate,
  with the engine's settings beside it. Under the board, PGN games are replayed with those settings
  (the version, the move and repetition rules, Chess960): the game comes onto the board at the ply
  where the rules end it, to be stepped through move by move, and a colour says what the arbiter
  makes of it: green, the result is right; yellow, the result is right but the rules end the game
  earlier (a dead position, the move rule or a repetition, and how many plies were played after);
  red, the result is wrong (a win on time or by resignation that is a draw, or a game played on
  after the rules ended it to another result); grey, a PGN that cannot be replayed, or an
  unfinished game no rule ends. Pasted games are replayed as they are typed; several games make a
  list, one row each, to be filtered by colour. Below, a FEN, CSV or TXT files of positions. Each verdict is
  shown as a score with its reason (insufficient material, locked position, Domino effect, mate
  found, no proof) and the rungs that led to it; dead positions are marked; results download as
  CSV. chasolver's lists of the Lichess games lost on time that should have been drawn,
  [chasolver.org/unfair-games](https://chasolver.org/unfair-games), drop straight in. Two versions
  to choose from: the fast one (this library, the rules proposed to Lichess) and the full one
  (the `second-version` branch, below), with a move rule (75 or 50 moves) and a repetition rule
  (fivefold or threefold) to choose, and Chess960 (castling by its rules, the board's castling
  files from a start position's number, 0–959); a box runs the chosen version's lock detector alone, to see which
  positions it catches. The search's limits are in the engine's settings beside the board: the
  first search is 3 plies and 10 nodes in both versions; the full one adds, where it fails without
  a mate, the stuck mater move by move and a second tier of 9 plies and 5,000 nodes, both adjustable.
  A third tier, 150 plies and 5,000,000 nodes, is the page's own, for analysis after the game: off
  unless its box is ticked, it runs after a ladder that fails without a mate, and it is in no
  engine the page downloads or the repository holds. The positions are judged in WebAssembly by
  default (the version's Rust port, built for the browser): the same answers, node counts
  included, two to three times faster a position than in JavaScript, reading the FEN included; a
  choice beside the version judges them in JavaScript (`mateless.js`).
- **Lock detector**: rung 2, first as slides that play the games and draw each test on the board:
  what triggers the question (the halfmove clock, a flag or a resignation), what it covers, the
  structure, the answer, the one-sided locks and the speed. Then an explorer that
  steps through the passes for any FEN; its boards are computed in the browser and checked against
  mateless.js as they are drawn. The detector alone, in 20 languages, downloads from there as
  `mateless-lock.zip`.
- **How it works**: the algorithm, written out, with boards and the Rust code the page's
  WebAssembly is built from (drawn from `rust/src/` when the page is built). Its first chapter is
  the lock detector: what the Lichess locks hold, and why knights, rooks, queens and twin bishops
  are left out; pawns and kings on bitboards (a capture means no lock; the cones; the fixed point
  of walls, fixed pawns, king reaches and take squares; one wall and two halves);
  bishops (contact, the mating net), en passant and a move that mates; every assumption and why it
  is safe. The material test, the Domino effect and the full version will follow.
- **Rules**: FIDE 5.2.2, 6.9 and 5.1.2, what the book says and how an algorithm can read it.
- **Lichess scan**: drop one of Lichess's monthly databases (`.pgn.zst`) and it is scanned in
  the browser, on every core, without unpacking it first: the games won although the winner could
  never mate, and the draws played on after the position had died, by Mateless and by chasolver,
  as CSV files.
- **chasolver**: a JavaScript port of Miguel Ambrona's chasolver 3.0.0 (not official; MIT), with
  the stalemate-filter fix of its main branch (11 November 2026) and one more fix of ours to that
  filter, not yet in chasolver: pieces the enemy king can capture no longer count as its walls. That
  ends the 44 wrong "cannot win" claims main still made on 57 Lichess games we reported. It is the
  complete solver, with a mating line for every winnable position. Against the Rust build with the
  same fix it gave the same answer on every row: the fast check on 342,559 inputs, the full
  analysis, mating lines included, on 138,075. The arbiter's "Ask chasolver" button hands a
  position over to it.
- **Engine**: the engine for a platform, as a .zip made in the browser: the language (JavaScript,
  Rust or WebAssembly), the version (fast or full; the full one without the third tier) and the
  platform's own rules: how much of the ladder runs (the material test; with the lock detector;
  the whole ladder), whether the search runs after every move or only when a flag falls or a side
  resigns, and the move and repetition rules (a claim at 50 moves and the automatic end at 75, as
  FIDE has it; the automatic end at 50; no claim; and the same for threefold and fivefold
  repetition). The engine is never cut down: the choices go into a settings file, beside a README,
  the licence, a self-test and SHA256SUMS (`site/download/builder.js`; `test/package_check.js`
  builds and runs packages of every language and version). The search's budget is not a choice;
  the README says where to change it.

The page is built from `site/` (one folder per tab, see [site/README.md](site/README.md)) and
embeds the engine; after changing `src/` or `site/`:

```sh
node tools/build.js && node tools/build-site.js
```

**Node:**

```js
const E = require('./mateless.js');
const { position } = E.fromFen('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');

E.cannotMate(position, E.BLACK);          // true: Black's flag may fall, White can never mate (static)
E.lockCannotMate(position, E.BLACK);      // true: the lock detector proves it
E.proveCannotBeMated(position, E.BLACK);  // { proven: true, staticProof: true, failure: null, foundBy: null, nodes: 0 }
E.cannotMate2(position, E.FLAGGED_WHITE | E.FLAGGED_BLACK);   // 3: neither side can be mated (both in one pass)
E.proveBoth(position);                    // [White flagged, Black flagged]: the two proofs in one pass
E.RESULT_NAMES[E.flagVerdict(position, E.BLACK)];   // 'draw on time'
E.RESULT_NAMES[E.gameStatus(position)];             // 'dead position': the game is already over

// A game played move by move: the flags follow every move, a flag fall is read from them.
const game = new E.Game(E.fromFen('7k/8/8/8/3q4/8/8/7K w - - 0 60').position);
E.RESULT_NAMES[game.status()];                      // 'ongoing'
game.neverMates(E.WHITE);                           // true: White has a bare king, its flag is down
game.neverMates(E.BLACK);                           // false
E.RESULT_NAMES[game.flagVerdict(E.BLACK)];          // 'draw on time': if Black's time runs out
E.RESULT_NAMES[game.flagVerdict(E.WHITE)];          // 'black wins on time': if White's runs out
E.RESULT_NAMES[game.flagVerdict(E.BLACK, { resigned: true })];   // 'draw on resignation' (FIDE 5.1.2)
game.play(E.parseSquare('h1'), E.parseSquare('g2'));   // White is never examined again

// A platform's own rules: when the game ends by itself, when a draw may be claimed, how much of
// the ladder runs (the defaults are FIDE's and the whole ladder).
const g2 = new E.Game(position, { moveRule: 100, repetition: 3, claimMoves: 0, claimRepetition: 0, rungs: 2 });
g2.claimable() & E.Claim.THREEFOLD;                 // a claim the player may make now (here: none, it ends by itself)
new E.Game(position, { dominoAtEnd: true });        // the search only when a flag falls or a side resigns

// A platform with its own game object keeps only the flags: the new position and its ply.
const flags = new E.Flags();
flags.update(position, 0);                          // the first position (ply 0): both sides locked
flags.neverMates(E.WHITE) && flags.neverMates(E.BLACK);   // true: a dead position
```

`mateless.js` runs as a classic `<script>` (`globalThis.Mateless`) and as a Node module;
`mateless.mjs` is the same single file as an ES module (`import { fromFen, proveBoth } from
'./mateless.mjs'`, or `import Mateless from './mateless.mjs'`). The source modules
(`./src/index.js`) give the same answers but run ~10–30% slower in V8.

**WebAssembly.** The Rust port compiled to `mateless.wasm` (136 KB), with `mateless-wasm.js` as
its dependency-free bridge: the whole ladder (static tests, Domino, both proofs, a game's flags,
perft) and a whole game (`W.Game`: the same options, results and claims, legal moves, FEN), with
`mateless.js`'s answers to the node count (`test/game_check.js` plays both side by side). Proofs run ~2.5–4× faster than in JS, a
game's flags ~3.2× per ply; native Rust is another ~1.5–1.9× faster. Rebuild with
`node tools/build-wasm.js`.

```js
const W = require('./mateless-wasm.js').instantiate(require('fs').readFileSync('mateless.wasm'));   // browser: await MatelessWasm.load('mateless.wasm')
W.proveBoth('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');   // [White flagged, Black flagged], as in mateless.js
const flags = new W.Flags();                                // a game's flags
flags.update(fen, ply);                                     // after every move, with a FEN or W.fromFen(fen).position
```

**Rust** ([rust/README.md](rust/README.md)):

```rust
let pos = mateless::from_fen("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92").unwrap();
let mut search = mateless::Domino::new();
let proof = mateless::prove_cannot_be_mated(&mut search, &pos, mateless::BLACK, mateless::DOMINO_PLY, mateless::DOMINO_BUDGET);
assert!(proof.proven && proof.static_proof);    // the lock detector: White can never mate

// A game under a platform's own rules (GameOptions::DEFAULT: FIDE's, the whole ladder).
let mut game = mateless::Game::new(&pos, mateless::GameOptions::DEFAULT).unwrap();
let result = game.flag_verdict(mateless::BLACK, false);   // 11: a draw on time
```

**TypeScript.** The types are in `mateless.d.ts`, beside the engine, so TypeScript finds them:

```ts
import Mateless = require('./mateless');      // or: import { fromFen, proveBoth } from './mateless';
const r = Mateless.fromFen('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');
if (r.error === undefined) Mateless.proveCannotBeMated(r.position, Mateless.BLACK);   // Proof
```

**Reading a FEN.** `fromFen` (`src/fen.js`) is the outer layer every position from outside comes
in through; the ladder never calls it, and a position reached by legal moves from one it let in
needs no second look. It returns `{ position, halfmoveGiven, fullmove, fixed, fen }` or
`{ error, detail }`, and refuses a position no game of chess or Chess960 can reach, by the known
necessary conditions:

| error | the position |
|---|---|
| `syntax`, `kings`, `pawnrank` | not a FEN; not one king a side; a pawn on the first or last rank |
| `oppcheck` | the side not to move is in check (two kings side by side are this too) |
| `pawns`, `pieces` | more than 8 pawns, or more than 16 men, a side |
| `promo` | more men than the starting set (one queen, two rooks, two knights, one bishop on each colour: a bishop never changes colour) than missing pawns could have become |
| `captures` | pawns off their files: each from a file of its own, they need more captures than the other side has men missing |
| `checks` | no last move of the other side gives the checks: made back, every move (a move, a capture, a promotion, an en passant capture, castling) leaves the side to move in check, or needs a man that is not there (a captured man comes back only if its side has fewer than 16, a promotion is made back only if the mover has fewer than 8 pawns). So three checks, every double check no single move gives (two knights, two men on one line through the king, a discovered check whose line the moved man never stood on, two rooks without a capturing promotion), a pawn checking from its starting rank, a piece that came from nowhere |

What can be read only one way is put right instead, and named in `fixed`: castling rights the
board does not allow (`castling`); an en passant square no two-square advance left: the wrong
rank, the squares not empty, a halfmove clock above 0, or a check the advance cannot give
(`en passant`); a halfmove clock above 0 where only a capture or a pawn move can have given the
check (`halfmove`, set to 0); a move number below what the halfmove clock needs (`fullmove`).
`fen` is the FEN with these put right. These are necessary conditions only: a position that
passes them all may still be unreachable (that takes a retrograde analysis further back).
`fromFen(fen, { strict: false })` keeps only `syntax`, `kings`, `pawnrank` and `oppcheck`, for
composed positions and test sets.

No legal position is refused or changed: every position of python-chess's random games, standard
and Chess960, check-heavy, with every double check, castling, en passant and promotion check they
offer, in both forms of the en passant field (`test/fen_check.js`; 2.17 million FENs in longer
runs); and every random board python-chess finds invalid is refused. The Rust port (`from_fen`,
`from_fen_with`) and `mateless.wasm` (`W.fromFen(fen, { strict })`) read the same, on 2.27
million FENs. On the page, the positions box and the board editor write a FEN as the engine put
it right once the box is left.

**scalachess (Lichess)** has its own repository,
[`scalachess/`](scalachess/), with patch sets on
scalachess 18.0.1: the lock detector alone as a dead-position check in `autoDraw` (`in-game`),
the same detector when a flag falls (`a-lock`), and the whole ladder (`c-ladder`, for reference).
The patch proposed for Lichess, #916, is `in-game` and `a-lock` together.

## Taking only the lock detector

For a platform that wants the lock detector without the rest of the ladder.

**The simplest way:** [`mateless-lock.zip`](mateless-lock.zip) (the folder [`lock/`](lock/)) holds
the detector alone, in its simplest form, in 20 languages: C, C++, C#, Crystal, Go, Haskell, Java,
JavaScript, Kotlin, Lua, Nim, OCaml, Pascal, PHP, Python, Ruby, Rust, Scala, TypeScript, Zig. Each
is about two hundred lines on its language's standard library, and all give the same answers on the
same 36,291 test positions ([lock/README.md](lock/README.md)). The table below is the fast versions
inside Mateless.

**What it needs:** the bitboards of the pawns, kings and bishops (by colour), whether any knight,
rook or queen is on the board, and the en passant square (only when a legal capture onto it
exists). It generates no move and searches nothing.

| language | function |
|---|---|
| JS | `lockCannotMate(pos, flagged)` (`src/lock.js`) |
| WebAssembly | `lockCannotMate(fen or Position, flagged)` (`mateless-wasm.js`) |
| Rust | `lock_test(&pos, flagged)` (`rust/src/lock.rs`) |
| Scala (scalachess) | `chess.mateless.Lock.cannotBeMated(position, flagged)` (`scalachess/`: `in-game`, `a-lock`) |

**Cost** per call:

| | Rust | JS | Scala (scalachess) |
|---|---|---|---|
| a knight, rook or queen on the board (most of a game): it returns at once | ~9 ns | | ~30–35 ns |
| a locked position (the whole fixed point) | ~105 ns | ~0.3–0.8 µs | ~150–190 ns |

**What it sees on its own:** a lock standing in the position itself: 52,333 of the 204,484 Lichess
rows above, all of them missed by Lichess today.

**What it does not see:** a lock one move away.
1. **A step out of a pawn's check.** A king in a pawn's check stands on a square a pawn attacks,
   and its reach floods from there, through squares it could not enter otherwise; stepping out
   can complete the lock. `8/8/1k6/p2p2p1/PK1P2Pp/7P/8/8 w`: every king move of White enters a
   lock.
2. **A forced capture.** When taking the last knight, rook or queen is the only move, a lock (or
   bare material) follows it. `8/8/6R1/1p1p1k2/1P1Pp3/4P1p1/6P1/6K1 b`: Kxg6 is the only move.
3. **The lapse of an en passant right.** The detector fails while the right stands; any next move
   ends it.

**Three ways to ask it:**
- **A dead-position check after every move** (`in-game`, the first half of #916, in
  scalachess's `autoDraw`): when the halfmove clock is 0 or 1, ask the lock for both sides; if
  neither side can be mated, the position is dead (FIDE 5.2.2) and the game ends at once. A lock
  appears only after a capture or a pawn move, at once or one move later: a pawn's check and an en
  passant right both come from the pawn move just played, so the ply after covers their end. The
  clock alone says when to ask; nothing has to be remembered. All three cases above are caught when
  the move is played. It does not see a lock of one side only (that is the flag's question, FIDE
  6.9), nor a lock that only the move after the flag fall would have completed. On the Lichess
  data: 199,028 rows (97.3%); 52,317 of them would have ended before the flag fell, all of them
  lost on time today.
  ```
  dead by lock  ⇔  halfmove clock ≤ 1  and  lock(position, White)  and  lock(position, Black)
  ```
- **At the flag, with a one-move lookahead** (`a-lock`, the second half of #916; scalachess #821
  looks at every move of the flagged side): ask the lock at the position and at every child. All
  three cases come by themselves; in a child no en passant right is left. On the Lichess data the
  children added 225 rows: 217 kings stepping out of a check and 8 forced captures of the last rook
  or queen. A dead
  game, though, goes on until a flag falls or it ends some other way.
  ```
  drawn on time  ⇔  lock(position)
                    or, after every legal move of the flagged side: a checkmate it gave, a
                    stalemate, too little material for the opponent, or lock(that position)
  ```
- **A platform that follows the game move by move:** ask the lock after a capture, a pawn move, a
  move made while an en passant right stood and a step out of a pawn's check, and keep the proof
  for the rest of the game. That is exactly Mateless's trigger and flags (`testsAfter`, `Flags`).
  It catches all three cases when the move is played; but if the flag falls just before it (the
  king still in the pawn's check, the capture not yet made, the right still standing), only a
  lookahead or the Domino search sees it.

**Beyond:** forced lines of more than one move (4,532 rows of the data) need a short search: the
Domino search.

## Layers

The source is in `src/`, one ES module per layer. Mateless itself is four of them; the rest is
standard infrastructure it stands on. Each layer's `import` lines say exactly what it takes from
the board.

| file | layer | what it needs from the board |
|---|---|---|
| `src/material.js` | **rung 1:** the material test | the piece sets; no move generation |
| `src/lock.js` | **rung 2:** the lock detector; the two static tests together | the piece sets, the en passant square, a few shifts; no move generation |
| `src/domino.js` | **rung 3:** the Domino search (3 plies / 10 nodes) | legal moves piece by piece in a fixed order, made and taken back in place, "is there a legal move?", an exact code of a position |
| `src/ladder.js` | **the ladder:** when each rung is asked, the proofs for one position, a game's two flags (`Flags`) | the halfmove clock and the en passant square |
| `src/board.js` | a reference board: bitboards, magic bitboards, legal moves, FEN, Chess960 | — |
| `src/fen.js` | **the outer layer:** reading a FEN into a position some game can reach (`fromFen`): what it puts right, what it refuses | the board's FEN reader and attack test |
| `src/game.js` | a reference game: result codes, repetitions, the 75-move rule, fivefold repetition, `Game` | — |
| `src/index.js` | the public API | |

`tools/build.js` joins the layers into one file, `mateless.js` (and `mateless.mjs`): the same
code, line for line, with the import lines and `export` keywords taken out. The Rust port has the
same layers (`rust/src/board.rs`, `material.rs`, `lock.rs`, `domino.rs`, `ladder.rs`).

## Files

```
src/                 the source: board, fen, material, lock, domino, ladder, game, index (ES modules)
mateless.js          the engine, one file (built from src/ by tools/build.js; never edited by hand)
mateless.mjs         the same file as an ES module (also from tools/build.js)
mateless.d.ts        TypeScript types
mateless.wasm        the Rust port as WebAssembly (tools/build-wasm.js); bridge: mateless-wasm.js
index.html           the whole site in one page: arbiter, lock detector, rules, Lichess scan, chasolver
lock/                the lock detector alone, in its simplest form, in 20 languages, and the
                     positions that test them all (lock/README.md)
mateless-lock.zip    lock/ as one download (tools/build-lock-zip.js)
site/                its sources, one folder per tab; tools/build-site.js joins them (site/README.md)
rust/                the Rust port: library, command-line tool, comparisons with chasolver;
                     rust/wasm: a thin C ABI for WebAssembly
tools/               build.js, build-wasm.js, build-site.js, build-lock-zip.js, lock-positions.js
test/                the test suite (test/README.md)
data/                the classification of the Lichess data (data/README.md)
docs/                DESIGN.md (how it works and why), RESULTS.md (measurements)
README.tr.md         this file in Turkish
LICENSE              MIT
```

## Tests

Details in [test/README.md](test/README.md). The most used, from `test/` (chasolver's test files
with `CHASOLVER=<chasolver>/tests`):

```sh
node smoke.js                                    # perft
node perft_cpw.js 5                              # the six Chess Programming Wiki positions
python3 perft_python.py | node perft960.js -     # Chess960 moves = python-chess's (every start, ~780,000 positions)
python3 fen_python.py | node fen_check.js -      # fromFen: python-chess's legal games read as they are, its invalid boards refused
node classify.js 6 100 1                         # against chasolver's labels: FALSE DRAWS must be 0
node game_flags_check.js 1 3000 200              # every flag that comes down, against chasolver's full solver
node twosided_check.js <files>                   # both sides in one pass = each side alone, every field
node trigger_check.js                            # testsAfter = the clock rule, takebacks included
node build_check.js                              # mateless.js and .mjs = a build of src/, the page carries the same engine,
                                                 # lock/positions.tsv and mateless-lock.zip are up to date
(cd ../lock && sh test-all.sh)                   # the lock detector alone, every language, on lock/positions.tsv
node page_check.js                               # the page, every tab, in headless Chromium
node wasm_check.js                               # mateless.wasm = mateless.js
node types_check.js                              # mateless.d.ts against the engine (npm i --no-save typescript)
node lock_invariant.js ../data/locked_positions.tsv 50   # the invariant check, every 50th lock
```

## What comes next

This version, the fast one, is the layer for a game server: sound, small, and meant to run after
every move. The full version stands beside it, on the `second-version` branch, and the arbiter page
runs it when it is chosen. It is not complete either; "full" names its goal, and it keeps growing as
new rules are added: a king frozen on its square, as a wall for both sides; open pawn pairs, boxed knights, rooks and queens (walled in by their own pawns
and pieces, a still bishop or their frozen king among them), twin bishops, four rules for
the ways a game of kings and pawns runs into a stalemate, the stalemated flagged side (whatever the
mater plays, the flagged side, left with its king and pawns, has no move and stands in no check,
now or after the one move it has), and, where the Domino search fails
without a mate, the stuck mater move by move (whatever the flagged side plays, the other side, left
with its king and pawns, has no move) and a second tier of the search (9 plies and 5,000 nodes),
and, on request, the 75- or 50-move rule and fivefold or threefold repetition (in JavaScript, Rust
and WebAssembly). Of chasolver's list of 19 November (204,484 rows) this version leaves 803
unproven, the full one 2; with the arbiter page's third tier (150 plies, 5,000,000 nodes, for
analysis after the game, not in the engine) under the 75-move rule, none. So in play even the full
version may, very rarely, leave a position unproven that cannot be mated; the analysis after the
game catches it. Near the move rule a search bounded by the
clock itself, cut by a lower bound on the plies to a mate or to a capture or pawn move, decides
whether a mate can still come in time: on endings of three to five men around their rule distances
it proves 99.8% of the cases that cannot be mated in time, and none that can (the search it
replaced, with a ply ceiling, proved 85.6%). This version already proves 99.61% of that list, so in
practice the full one matters mostly to the curious and to research; it is not rushed.

## License and credits

- MIT License, © 2026 Cüneyt İnan ([LICENSE](LICENSE)).
- Inspired by FideLite.Art's golfstack engine.
- The Lichess data and the labelled test positions come from Miguel Ambrona's
  [chasolver](https://github.com/miguel-ambrona/chasolver). The chasolver tab runs a port of
  chasolver's MIT-licensed code (`site/chasolver/`); its license text is in
  `site/chasolver/LICENSE.txt` and at the top of `index.html`. chasolver's own site:
  [chasolver.org](https://chasolver.org).
- The Rules tab is adapted from the rules of FideLite.Art (its sections 5 and 6).
- The Lichess scan decompresses with [fzstd](https://github.com/101arrowz/fzstd) (MIT, Arjun Barrett).
