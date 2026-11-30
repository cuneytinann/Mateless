# Tests

What must hold:
- **Rules:** legal moves in a fixed order, repetitions, the endings that need no claim; checked by
  perft (the Chess Programming Wiki positions, Chess960 against python-chess).
- **Never a false draw:** a flag comes down only where chasolver agrees that the side can never
  mate (`classify.js` counts FALSE DRAWS; `game_flags_check.js` asks chasolver's full analysis at
  every flag that comes down; `fuzz_lock_gen.js` feeds lock certificates to chasolver's full search).
- **The reasoning, not only the verdict:** `lock_invariant.js` walks every position reachable from
  a lock certificate.
- **The same answers everywhere:** the single files and the source modules, JS and Rust, JS and
  WebAssembly, both sides in one pass and each side alone, the trigger and the clock rule, byte
  for byte with node counts.

chasolver's test positions are in [`chasolver/`](chasolver/), copied from
https://github.com/miguel-ambrona/chasolver (MIT, © Miguel Ambrona; its `LICENSE` is beside them):
`lichess.txt` from the `v3.0.0` tag (65,536 positions of real games; chasolver's main branch dropped
it on 11 November 2026) and `positions.txt` from commit `b28469f` (29 August 2026, 3,416
positions). The tests read them there; `CHASOLVER` points them at another folder.
`ENGINE` selects the engine under test
(default `../mateless.js`; most tests also run on `../src/index.js`, the ES modules); `DATA` a CSV
of chasolver's Lichess data where a test reads one. Run them from this folder. chasolver's
`positions.txt` holds composed positions no game reaches: the tests that search it read it with
`fromFen(fen, { strict: false })`, so every position is still searched.

| script | what it checks |
|---|---|
| `smoke.js` | perft of five standard test positions |
| `perft_cpw.js [engine.js] [maxDepth] [--only=N] [--divide] [--all]` | perft of the six Chess Programming Wiki positions (position 4 is composed, read with `{ strict: false }`: its pawns need five captures with one man missing); `perft_d5.bat`, `perft_d6.bat` run it on Windows at depth 5 or 6 |
| `perft_python.py`, `perft960.js -` | Chess960 move generation, python-chess against the engine: perft 3 of all 960 starts and of 40 random middlegames, the legal moves of every position of 7,000 random Chess960 games (about 780,000 positions; 4,000 of the games keep their castling rights long, about 60,000 castling moves in all), and the WebAssembly build's perft (`python3 perft_python.py \| node perft960.js -`, about a minute; `pip install chess`) |
| `fen_check.js`, `fen_python.py \| node fen_check.js -` | `fromFen` (`src/fen.js`, the outer layer): every error and every repair by hand, with the FEN it gives back, double checks a single move gives (accepted) and those none gives (refused), the same in `mateless.wasm`; with python-chess's references (`fen_python.py`, about half a minute; `pip install chess`), every position of 600 random games (standard and Chess960 by turns, check-heavy, every double check, castling, en passant and promotion check they offer: 103,377 positions, each in both forms of the en passant field) read as it is, nothing refused, nothing put right, and every one of 60,000 random boards python-chess finds invalid (24,225) refused; 1,547 more are refused here, by `checks` |
| `classify.js <ply> <budget> <every>` | every verdict against chasolver's labels, by outcome and time; FALSE DRAWS must be 0 (with the engine's defaults: `6 100 1`). Positions no game can reach are set aside: `fromFen` refuses them (`src/fen.js`) |
| `lock_layers.js` | for chasolver's two files and both flags: the layer that first proves "cannot mate" (material, lock, Domino), and each layer's false positives |
| `game_flags_check.js [seed] [games] [plies]` | games played move by move with `Game`, from chasolver's positions (or `DATA`'s); at every flag that comes down, chasolver's full analysis (its port, `../site/chasolver/engine.js`) must find no mate |
| `fuzz_lock_gen.js <seed> <count> <out>` | positions the lock detector certifies (mutations of chasolver's positions and random locked structures), as `<fen>\t<w\|b>` lines for chasolver's full search: `../rust/target/release/examples/oracle < out` must print only `U` |
| `lock_invariant.js <file> [every] [cap]` | the lock detector's reasoning: from each certificate (the sets from `_internal.lockSets`) every reachable position is enumerated, up to `cap`, and must keep the pawns in their cones, the fixed pawns in place, kings and bishops in their reaches, no promotion and the flagged king unmated; a certificate enumerated completely is proven outright. `<file>`: lines `<fen>\t<w\|b>` (the side that cannot mate; e.g. `../data/locked_positions.tsv`) or chasolver's labelled lines |
| `twosided_check.js <files…>` | both sides at once against each side alone, for every position (a line `<fen>\t…` or a game, FENs joined by `\|`): `lockTest2` and `cannotMate2` for each set of sides, `proveBoth` against `proveCannotBeMated` (every field), `isDeadPosition` against the two proofs, `Domino.run2` against `run` (root tests asked or not; every 64th also at 9 plies / 2,000 nodes); no difference allowed |
| `trigger_check.js [games]` | the static tests' trigger (`testsAfter`) against the clock rule (both tests whenever the halfmove clock is at most 1), a copy of the engine patched at run time: both proofs on chasolver's positions (and `DATA`'s), games including every reply to every check, and takebacks (`Flags.rewind`, then another line; both rules and `mateless.wasm` against flags fed the game from its start); counts how often each rule asks the tests; no difference allowed |
| `rust_compare.js layers\|labels\|games\|fen\|play <file>` | the JavaScript side of the Rust port's check: prints what `../rust/target/release/mateless` prints for the same input (layer, failure and nodes per row; both proofs of a labelled line; the plies at which a game's flags come down); the two outputs must be identical byte for byte. The labelled lines (and the rules lines) are read with `{ strict: false }`, so the search is compared on composed positions too; `fen <file>` compares the two FEN readers: per FEN (a line, its first tab field, a labelled line or a game's FENs) the strict reading and the loose one, the error or what was put right and the FEN |
| `game_check.js [games]` | a `Game` under a platform's own rules, in `mateless.js` and `mateless.wasm` side by side: random games (from the start position and chasolver's `lichess.txt`, some with the halfmove clock near the move rules, with moves taken back and forth so that positions repeat) under random options (`moveRule`, `repetition`, `claimMoves`, `claimRepetition`, `rungs`, `dominoAtEnd`); after every ply the status, the claims, the repetition count, the FEN and the legal moves, at the end the flags and the verdicts. `GAMES_OUT=<file>` writes the games for `rust_compare.js play` and `mateless play`, which must print the same lines |
| `package_check.js [--no-rust]` | the Engine tab's packages (`../site/download/builder.js`): both versions in JavaScript, WebAssembly and Rust under several settings, written out and run (their self-tests: `node selftest.js`, `cargo run --example selftest`), each .zip checked with `unzip -t`, and the ES module made from `mateless.js` exporting the same names |
| `wasm_check.js [games] [plies]` | `mateless.wasm` (through `mateless-wasm.js`) against `mateless.js`: on chasolver's positions (and `DATA`'s) the strict FEN reading (the error or what was put right), then on the positions read with `{ strict: false }` both static tests for both sides, `cannotMate2` for each set of sides, both proofs (every field), the dead-position test, every 64th at 9 plies / 2,000 nodes, every 512th perft 3; then the two flags after every ply of games; no difference allowed; `FENS=<file>` first compares the two FEN readers alone, strict and loose, on every line of the file |
| `build_check.js` | `mateless.js` and `mateless.mjs` are what `tools/build.js` builds now, `index.html` is what `tools/build-site.js` builds from `site/` and embeds exactly `mateless.js`, `src/index.js` and `mateless.mjs` (named and default exports) export the same names, constants and (for every function and class) the same source text, all give the same answers on chasolver's positions and in games played from them, and `lock/positions.tsv` and `mateless-lock.zip` are what `tools/lock-positions.js` and `tools/build-lock-zip.js` make now |
| `types_check.js` | `mateless.d.ts` against `mateless.js`: every export declared and every declaration exported, the constants' values, and a usage file under `tsc --strict` whose misuses must be rejected (`npm i --no-save typescript`; or `TSC=<path to tsc>`) |
| `page_check.js [dir]` | `index.html`, the whole site in one page, in headless Chromium (Playwright), tab by tab: the arbiter (one position, a labelled batch, the detail dialog, the PGN replay, the engine source), chasolver on a position handed over by the arbiter's "Ask chasolver" link, every example, side, level and pass of the lock explorer in both languages (none may disagree with `mateless.js`), an anchor in the rules, a small PGN through the Lichess scan's workers, every tab in Turkish and at phone width; fails on any console error (Google Fonts is answered with an empty style sheet, so no network is needed) |
| `../lock/test-all.sh` | the lock detector alone (`lock/`, 20 languages): every version whose compiler is installed answers both sides of the 36,291 positions of `lock/positions.tsv`, which `mateless.js` labels; run it from `lock/` |
| `lockviz_check.js` | the lock tab's display copy of the detector (`site/lock/lockviz.js`) against `mateless.js`: verdicts for both sides and, on a proof, every set, on the Lichess locks, the scan's final positions and random mutations |
| `bench.js <budget> <ply> <every> <engine files…>` | speed: engines alternated position by position in one process, CPU time |
| `twosided_bench.js time <positions>`, `twosided_bench.js games <games>` | the speed of both sides at once against each side alone, in one process, alternating, median of the rounds; the checksums must match |
| `fair_lock_bench.js <chasolver> <positions> [rounds]` | the lock test against chasolver's fast check (`../site/chasolver/engine.js`, or a page that carries it), in one process, chunk by chunk in rotating order, median of the rounds; `MATELESS_ENGINES=a.js,b.js` (default `../mateless.js`) |
| `wasm_bench.js [positions] [games]` | WebAssembly against JS, in one process, alternating, median of 7 rounds: both proofs, a game's flags per ply, the static tests |

In Rust (`../rust`): `cargo test`; `cargo run --release --example lockcheck -- <files>` (the fast
lock loop against the plain one); `cargo run --release --example twosided -- check <positions>
<games>`; `cargo run --release --example vs_chasolver -- <positions>` (speed against chasolver;
`BOTH=1` for both sides, `HOT=512` for a hot cache); `cargo build --release --example oracle`
(chasolver's full analysis, for `fuzz_lock_gen.js`).
