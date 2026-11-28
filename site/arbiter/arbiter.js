(function () {
'use strict';
/* E is the engine of the version the reader picked (VER, below): mateless.js, the fast layer, unless
   the second version is chosen. */
let E = window.Mateless;
if (!E) throw new Error('The Mateless engine did not load.');

/* A FEN is read by the engine's fromFen (src/fen.js, the outer layer): it refuses a position no
   game of chess or Chess960 can reach (the known necessary conditions: kings, pawns on an edge
   rank, the side not to move in check, material and promotions, the captures pawns off their
   files need, checks no last move gives) and puts right what can be read only one way (castling
   rights the board does not allow, an en passant square no last move left, the move counters). */

/* ═══════════════════════════════ the verdict ═══════════════════════════════
   judge() answers for one FEN line what the arbiter answers when the flag of `side` falls, and
   records every test on the way. It returns null for a line that is not a valid FEN, and then
   badReason says which condition it breaks; a FEN the engine put right is judged as it was put
   right (fixed: what was).

   draw    the flagged side's opponent can never mate; reason: the first rung that proves it:
             material   the material test (insufficient material),
             lock       the lock detector (a locked position),
             domino     the Domino search (a short forced line: the Domino effect),
             stalemate  no legal move and no check at the root;
   dead    a draw where the flagged side cannot mate either: a dead position (FIDE 5.2.2);
   win     otherwise; reason: mate (the search found a mating line) or open (no proof within the
           limits, so the win stands by default). */
let badReason = null;
function readFen(fen, allow960) {
  const setup = E.fromFen(fen);
  if (setup.error) { badReason = { k: setup.error, a: setup.detail || [] }; return null; }
  if (!(allow960 === undefined ? C960 : allow960) && !standardCastling(setup.position)) { badReason = { k: 'castle960' }; return null; }
  badReason = null;
  return setup;
}
/* Castling as in standard chess: only the e-file for the king, the a- and h-files for the rooks
   (the engine's skeleton: 3 the king's file, 2 the queen-side rook's, 1 the king-side rook's). */
function standardCastling(pos) { return /^[02]000[03]00[01]$/.test(pos.castlingFiles.skeleton) }
/* The castling field as a reader writes it: KQkq on the standard files, the rooks' file letters
   otherwise (the engine writes letters whenever not all four rights are left). */
function castleText(pos) {
  const c = E.castlingField(pos);
  return standardCastling(pos) ? c.replace(/[HAha]/g, function (x) { return { H: 'K', A: 'Q', h: 'k', a: 'q' }[x] }) : c;
}
function judge(fen, ply, bud, forced, hist) {
  const setup = readFen(fen);
  if (!setup) return null;
  const pos = setup.position, rules = rulesOf(hist), limits = Object.assign({ maxPly: ply, budget: bud }, deepOf(), rules);
  const side = forced === 0 || forced === 1 ? forced : (pos.side === E.WHITE ? 1 : 0);
  const flagged = side ? E.WHITE : E.BLACK, other = side ? E.BLACK : E.WHITE;
  const moves = E.legalMoves(pos).length;
  if (LOCKONLY) {
    const t1 = performance.now(), lk = E.lockCannotMate(pos, flagged), ms1 = performance.now() - t1;
    return { side, n: pos.halfmove, nGiven: setup.halfmoveGiven, ep: pos.ep, moves, fixed: setup.fixed, full: setup.fullmove,
             draw: lk, dead: lk && E.lockCannotMate(pos, other), reason: lk ? 'lock' : 'open', used: 0, deep: 0, ms: ms1,
             why: lk ? '' : 'nolock', castle: castleText(pos), lockOnly: true };
  }
  const t0 = performance.now();
  const proof = prove(pos, flagged, limits);
  const ms = performance.now() - t0;
  let reason;
  if (proof.proven) reason = proof.nodes > 0 ? 'domino' : E.materialCannotMate(pos, flagged) ? 'material' : proof.staticProof ? 'lock' : 'stalemate';
  else reason = proof.failure === 'mate' ? 'mate' : 'open';
  /* the other side, for a dead position, with the game's own limits (and rules): what a game would have
     found. With the reader's limits it cost a search to the ply ceiling in every position where the other
     side can still mate, for nothing: the verdict is the flagged side's. */
  const dead = proof.proven && E.proveCannotBeMated(pos, other, rules).proven;
  return {
    side, n: pos.halfmove, nGiven: setup.halfmoveGiven, ep: pos.ep, moves, fixed: setup.fixed, full: setup.fullmove,
    draw: proof.proven, dead, reason, used: proof.nodes, deep: proof.deep || 0, stuck: !!proof.stuck, ruled: !!proof.ruled, ms,
    why: proof.proven ? '' : proof.failure,
    castle: castleText(pos),
  };
}
/* judge() in WebAssembly (W, the version's module): the same answer, the same reason and nodes. The
   fields only the detail view shows (the legal moves, the castling field, the en passant square, what
   was put right, the move number) are left out and read there by display(). A line W refuses, or with a
   castling field, is judge()'s: it gives the same refusal, with what broke, and reads castling against
   the board's files. */
function judgeW(W, fen, ply, bud, forced, hist) {
  const fields = String(fen).trim().split(/\s+/);
  if (fields[2] && fields[2] !== '-') return judge(fen, ply, bud, forced, hist);
  const setup = W.fromFen(fen);
  if (setup.error) return judge(fen, ply, bud, forced, hist);
  badReason = null;
  const pos = setup.position;
  try {
    const rules = rulesOf(hist), limits = Object.assign({ maxPly: ply, budget: bud }, deepOf(), rules);
    const side = forced === 0 || forced === 1 ? forced : (pos.side === W.WHITE ? 1 : 0);
    const flagged = side ? W.WHITE : W.BLACK, other = side ? W.BLACK : W.WHITE;
    if (LOCKONLY) {
      const t1 = performance.now(), lk = W.lockCannotMate(pos, flagged), ms1 = performance.now() - t1;
      return { side, n: pos.halfmove, draw: lk, dead: lk && W.lockCannotMate(pos, other), reason: lk ? 'lock' : 'open', used: 0, deep: 0,
               ms: ms1, why: lk ? '' : 'nolock', lockOnly: true, wasm: true };
    }
    const t0 = performance.now();
    const proof = prove(pos, flagged, limits, W);
    const ms = performance.now() - t0;
    let reason;
    if (proof.proven) reason = proof.nodes > 0 ? 'domino' : W.materialCannotMate(pos, flagged) ? 'material' : proof.staticProof ? 'lock' : 'stalemate';
    else reason = proof.failure === 'mate' ? 'mate' : 'open';
    const dead = proof.proven && W.proveCannotBeMated(pos, other, rules).proven;
    return { side, n: pos.halfmove, draw: proof.proven, dead, reason, used: proof.nodes, deep: proof.deep || 0, stuck: !!proof.stuck,
             ruled: !!proof.ruled, ms, why: proof.proven ? '' : proof.failure, wasm: true };
  } finally { pos.free() }
}
/* a position judged in the language of the run (W: the WebAssembly engine, or null for mateless.js) */
function judgeIn(W, fen, ply, bud, forced, hist) { return W ? judgeW(W, fen, ply, bud, forced, hist) : judge(fen, ply, bud, forced, hist) }
/* The fields of a verdict that only the detail view shows, read by mateless.js, for a verdict
   judgeW() gave without them. */
function display(r, fen) {
  if (r.moves !== undefined) return;
  const setup = readFen(fen);
  if (!setup) return;
  const pos = setup.position;
  Object.assign(r, { nGiven: setup.halfmoveGiven, ep: pos.ep, moves: E.legalMoves(pos).length, fixed: setup.fixed, full: setup.fullmove,
                     castle: castleText(pos) });
}
/* For the detail view only, never for the verdict: how the game stood before the flag (status
   without the dead-position search, which belongs to a game played move by move) and the two
   static tests against the flagged side, each on its own. */
function inspect(fen, side) {
  const setup = E.fromFen(fen);
  if (setup.error) return null;
  const pos = setup.position, flagged = side ? E.WHITE : E.BLACK;
  const lock = E.lockCannotMate(pos, flagged);
  // the second version's stalemated flagged side: an answer of lockCannotMate's, not of the structure
  const tempo = lock && !!(E._internal && E._internal.tempoStalemate) && !E._internal.lockTest(pos, flagged);
  const over = overOf(pos), R = E.Result;
  const status = over ? (over.k === 'mate' ? (over.g ? R.WHITE_MATES : R.BLACK_MATES) : over.k === 'stale' ? R.STALEMATE
                                                                           : over.rule === 100 ? R.FIFTY_MOVES : R.SEVENTY_FIVE_MOVES)
                      : E.cannotMate(pos, E.WHITE) && E.cannotMate(pos, E.BLACK) ? R.DEAD_POSITION : R.NONE;
  return { status, material: E.materialCannotMate(pos, flagged), lock, tempo };
}
/* The endings that need neither a claim nor a proof, in the order they take: checkmate (FIDE 9.6.2:
   a mate on the move that reaches the move rule stands), stalemate, then the move rule: the full
   version's choice, 150 or 100 plies, and FIDE's 150 for the fast one. A single position has no
   history, so no repetition; the dead position comes after them, from the two answers. Returns
   null, { k: 'mate', g } (g the side that mated: 1 White, 0 Black), { k: 'stale', g } (g the side
   stalemated) or { k: 'rule', rule }. */
function overOf(pos) {
  const g = pos.side === E.WHITE ? 1 : 0;
  if (!E.legalMoves(pos).length) return E.inCheck(pos) ? { k: 'mate', g: 1 - g } : { k: 'stale', g };
  const rule = VER === 2 ? RULE : 150;
  return pos.halfmove >= rule ? { k: 'rule', rule } : null;
}
/* For the detail view: can each side mate? The same ladder, version and limits as the verdict,
   asked for both sides. Returns [Black, White] (indexed like `side`: 1 White, 0 Black), each
   { cannot, reason }; reason as in judge(), or 'nolock' with the lock detector alone. */
function bothSides(fen, P, B) {
  const setup = E.fromFen(fen);
  if (setup.error) return null;
  const pos = setup.position, limits = Object.assign({ maxPly: P, budget: B }, deepOf(), rulesOf(null)), out = [];
  for (let g = 0; g < 2; g++) {
    const flagged = g ? E.BLACK : E.WHITE;          /* can g mate? = can its opponent never be mated? */
    if (LOCKONLY) { const lk = E.lockCannotMate(pos, flagged); out.push({ cannot: lk, reason: lk ? 'lock' : 'nolock' }); continue; }
    const proof = prove(pos, flagged, limits);
    out.push({ cannot: proof.proven,
               reason: proof.proven ? (proof.ruled ? 'rule' : proof.nodes > 0 ? 'domino' : E.materialCannotMate(pos, flagged) ? 'material' : proof.staticProof ? 'lock' : 'stalemate')
                                    : proof.failure === 'mate' ? 'mate' : 'open' });
  }
  return out;
}
/* The figures of info3: chasolver's list of 2026-11-19 with the default limits (3 plies, 10 nodes; the
   full version with its own ladder, the third tier unticked, with or without the 75-move rule). */
var LIST_ROWS = 204484, LIST_OPEN = [656, 2];

var GLYPH = ' ♝♜♛♟♚♞', VAL = { b: 1, r: 2, q: 3, p: 4, k: 5, n: 6 };
var $ = function (id) { return document.getElementById(id) }, ROOT = document.getElementById('tab-arbiter');
var ENGINE_FILE = 'mateless.js';
/* Two versions, one engine each. 1: mateless.js, the fast layer, the rules proposed to Lichess; it is
   window.Mateless. 2: the second version (the second-version branch), which adds open pawn pairs and boxed
   knights, rooks and queens to the lock detector and a second tier to the Domino search. Its engine is
   kept as text and run only the first time it is picked, so a reader who never picks it runs exactly
   the first; its wrapper sees a `module` and leaves window.Mateless alone. */
/* the rules of the second version: the move rule, 150 (the 75-move rule) or 100 (the 50-move rule),
   and the repetition rule, 5 (fivefold) or 3 (threefold); read from the radios when the page starts */
var RULE = 150, REPN = 5;
/* Chess960: castling by its rules (C960), and the start position whose files the board's castling
   uses (C960_ID, 0–959; 518 is the standard one). Unticked, a FEN must castle as in standard chess. */
var C960 = false, C960_ID = 518;
var VER = 1, ENGINE_IDS = { 1: 'mateless-engine', 2: 'mateless-engine-2' }, ENGINES = { 1: E };
function engineOf(v) {
  if (!ENGINES[v]) { var m = { exports: {} }; new Function('module', 'exports', $(ENGINE_IDS[v]).textContent)(m, m.exports); ENGINES[v] = m.exports }
  return ENGINES[v] }
var ENGINE_BYTES = new Blob([$('mateless-engine').textContent]).size;
/* The language the positions are judged in (LANG): 'wasm', the version's WebAssembly build of the Rust
   port, by default where the browser can run it, or 'js', mateless.js. Both give the same answers, node
   counts included (test/wasm_check.js; test/page_check.js compares the two here). The modules are the
   Download tab's: #pkg-data holds each version's mateless.wasm and its wrapper, mateless-wasm.js, as the
   repository has them; they are compiled the first time a run needs them, and only then. WebAssembly
   reads the FEN and climbs the ladder for both sides; a line it refuses, or with a castling field (read
   against the board's castling files), goes to mateless.js, which says why. The detail view, the board
   editor and the games' moves are mateless.js's; a game's final position is judged in LANG. */
var LANG = typeof WebAssembly === 'object' && typeof DecompressionStream === 'function' ? 'wasm' : 'js';
var WASMS = {}, WASM_LOADING = {}, PKG = null, WASM_FAILED = false;
function bytesOf(b64) { var t = atob(b64), out = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out }
function pkgData() {
  return PKG || (PKG = new Response(new Blob([bytesOf($('pkg-data').textContent.trim())]).stream().pipeThrough(new DecompressionStream('gzip')))
    .text().then(JSON.parse)) }
/* the version's WebAssembly engine (1 fast, 2 full), compiled once: a promise of its API */
function wasmOf(v) {
  if (WASMS[v]) return Promise.resolve(WASMS[v]);
  return WASM_LOADING[v] || (WASM_LOADING[v] = pkgData().then(function (d) {
    var src = d[v === 2 ? 'full' : 'fast'], m = { exports: {} };
    new Function('module', 'exports', src.wasmJs)(m, m.exports);
    return WebAssembly.compile(bytesOf(src.wasm)).then(function (mod) { return (WASMS[v] = m.exports.instantiate(mod)) });
  })) }
/* the engine a run of the positions uses now: the WebAssembly one, or null for mateless.js */
function wasmNow() { return LANG === 'wasm' ? WASMS[VER] || null : null }
/* Before a run: the WebAssembly engine of the version, loaded; if it cannot be, mateless.js from then on,
   and the reader is told. */
function ready(then) {
  if (LANG !== 'wasm' || WASMS[VER]) return then();
  say(T('sLoadW'));
  wasmOf(VER).then(function () { then() }, function (e) {
    WASM_FAILED = true; LANG = 'js'; $('eng').value = 'js'; $('eng').querySelector('option[value=wasm]').disabled = true;
    if (window.console) console.warn('Mateless: the WebAssembly engine did not load (' + e + '); judging in JavaScript');
    limNote(); then() }) }
var LIMITS = [E.DOMINO_PLY, E.DOMINO_BUDGET];     /* the game's own Domino search: plies, nodes */
var DEEP = [0, 0];                                /* the second version's second tier: plies, nodes */
/* the full version's further tiers in the boxes, read when a run starts: the second, and the third
   when its box is ticked ([ply ceiling, node budget] each); the fast version has none */
var DT = [];
function readDeep() {
  DT = VER !== 2 ? [] : [[limitOf('g2p'), limitOf('g2b')]].concat($('g3on').checked ? [[limitOf('g3p'), limitOf('g3b')]] : []) }
function deepOf() {
  return VER !== 2 ? {} : { deepPly: DT[0][0], deepBudget: DT[0][1] } }
/* The ladder as the page runs it: the engine's own (for the full version the static tests, the first
   search, the stuck mater move by move, the second tier and the rules), then, only when the third
   tier's box is ticked and that ladder failed without a mate, one search of the third tier's size,
   under the same rules. The third tier is this page's, for analysis after the game: no engine has
   it (not mateless.js, nor its Rust port or WebAssembly build), and a game never runs it.
   deep: how many tiers after the first ran (0, 1 or 2). */
function prove(pos, flagged, limits, X) {
  X = X || E;                                     /* the engine: mateless.js (E) or its WebAssembly build */
  const r = X.proveCannotBeMated(pos, flagged, limits), deep = r.deep ? 1 : 0;
  if (VER !== 2 || !DT[1] || r.proven || r.failure === 'mate') return Object.assign(r, { deep: deep });
  const t = X.proveCannotBeMated(pos, flagged, Object.assign({}, limits, { maxPly: DT[1][0], budget: DT[1][1], deepBudget: 0 }));
  return Object.assign(t, { nodes: r.nodes + t.nodes, deep: deep + 1, stuck: false, ruled: !!(r.ruled || t.ruled) });
}
/* "lock detector only": the positions are judged by the chosen version's lock detector alone, to see
   which of them it catches; the games (PGN) keep the whole ladder */
var LOCKONLY = false;
/* a file the second version wrote says so in its name */
function vname(n) { return n.replace(/\.csv$/, (VER === 2 ? '-second' + (RULE === 100 ? '-50' : '') : '') + (LOCKONLY && !/^games/.test(n) ? '-lock' : '') + '.csv') }
var REPO = 'https://github.com/cuneytinann/Mateless';
var UNFAIR = 'https://chasolver.org/unfair-games';

/* ═══════════════════════════════ i18n ═══════════════════════════════ */
var DICT = {
en: {
 title: "Mateless arbiter",
 navArb: "Arbiter",
 navCha: "chasolver",
 lblLang: "Language",
 h1: "When a flag falls, can the other side still mate?",
 lede: "If it cannot, by any series of legal moves, the game is drawn (FIDE 6.9). Mateless proves that in three ways: <b>insufficient material</b>, a <b>locked position</b> of pawns, kings and bishops that no move can open, or a short <b>forced line</b>, the Domino effect. Paste positions or drop chasolver’s CSV files and see each verdict with the test that settled it.",
 sp1n: "~90 ns",
 sp1t: "to prove a locked position in Rust (0.3–0.8 µs in this page’s JavaScript)",
 sp2n: "~17–18×",
 sp2t: "faster than the nearest known method, on all of the data: detection at the level of bits, as far as we know the fastest",
 sp3n: "99.68%",
 sp3t: "of chasolver’s 204,484 Lichess games lost on time that should have been drawn, proven by the fast version; the full one leaves 2, and with its third tier, in analysis after the game, none",
 hPos: "Positions",
 posHint: "One FEN per line. A line may start with a chasolver label (<code>WB</code>, <code>W-</code>, <code>-B</code>, <code>--</code>) to give the expected answer; lines starting with <code>#</code> are skipped. A FEN the engine puts right (castling rights the board does not allow, an en passant square no last move left, the move counters) is written as it reads it when you leave the box. Ctrl+Enter judges.",
 hFiles: "Files",
 dropBig: "Drop CSV or TXT files here, or click to choose",
 dropSmall: "CSV: the <code>fen</code> column is read, with <code>gameId</code> and <code>label</code> if present. TXT: chasolver’s format, <code>WB &lt;fen&gt;</code> per line. Each file becomes a set named after it.",
 dataHint: "chasolver lists every Lichess game lost on time that should have been drawn: download the CSV files from <a href=\"" + UNFAIR + "\">chasolver.org/unfair-games</a> and drop them here.",
 fRows: "{0} positions",
 fBad: "{0} unreadable lines skipped",
 fLabels: "reference: the labels in the file",
 fRef: "reference",
 fRefNone: "none",
 fRefDraw: "every row is a draw",
 fRemove: "Remove {0}",
 fClear: "Remove all files",
 fReading: "Reading {0}…",
 fFail: "Could not read {0}: {1}",
 assumeH: "Whose flag fell",
 assume: "The side to move in the FEN (its second field, <code>w</code> or <code>b</code>): in a game only the clock of the side to move runs. The verdict answers one question: can the other side still mate by some series of legal moves? If it can, or if no proof is found, the other side wins on time; if it cannot, the game is drawn.",
 assumeBoth: "With “judge both flags” on, each labelled position is judged twice, once for each side’s flag, whoever is to move.",
 lblPly: "ply ceiling",
 lblBud: "node budget",
 limNote: "in a game, Mateless searches {0} plies and {1} nodes after every move; so does the check, after a draw, of whether the other side cannot mate either (a dead position): your limits are for the side the flag fell for",
 limNote2: "in a game, Mateless searches {0} plies and {1} nodes after every move and, where that fails without a mate, looks for the stuck mater move by move, then runs a second tier of {2} plies and {3} nodes; so does the check, after a draw, of whether the other side cannot mate either (a dead position). Your tiers are for the side the flag fell for. The third tier is not in the engine: it is this page’s, for analysis after the game, off unless its box is ticked, and runs after a ladder that fails without a mate",
 lblGate1: "gate 1",
 lblGate2: "gate 2",
 lblGate3: "gate 3 (analysis)",
 lblPlies: "plies",
 lblNodes: "nodes",
 lblVer: "version",
 ver1: "fast (the first version)",
 ver2: "full (the second version)",
 verNote1: "the rules proposed to Lichess: material, the lock detector of kings, pawns and bishops, the Domino search",
 verNote2: "adds to the lock detector open pawn pairs, boxed knights, rooks and queens, twin bishops, and four rules for the ways a game of kings and pawns runs into a stalemate (the stalemate guard, the check seed, the stuck mater, the forced step); and, where the Domino search fails without a mate, the stuck mater move by move (whatever the flagged side plays, the other side, left with its king and pawns, has no move) and a second tier of the search (9 plies and 5,000 nodes); not complete either, and a little slower. The third tier (150 plies and 5,000,000 nodes) is this page’s, for analysis after the game, not the engine’s",
 verTag: " · full version",
 lblLockOnly: "lock detector only",
 lockOnlyNote: "positions are judged by the lock detector alone, no material test and no search; the games below still use the whole ladder",
 lockTag: " · lock detector only",
 engW: "WebAssembly",
 engJ: "JavaScript",
 engNoteW: "the positions are judged in WebAssembly, the Rust port built for the browser: the same answers as mateless.js, node counts included, two to three times faster. The detail view, the board editor and the games’ moves stay in JavaScript",
 engNoteJ: "the positions are judged in JavaScript, by mateless.js",
 engFail: "this browser could not load the WebAssembly engine: the positions are judged in JavaScript, by mateless.js",
 sLoadW: "Loading the WebAssembly engine…",
 wasmTag: " · WebAssembly",
 jsTag: " · JavaScript",
 rNoLock: "no lock",
 rd_openL: "the lock detector found no lock: these positions are left to the rest of the ladder",
 stNotAsked: "Not asked: lock detector only.",
 st4LockDead: "{0} cannot mate either, by the lock alone: a dead position.",
 st4LockLive: "The lock does not show that {0} can never mate, so it does not make the position dead; only the flag-fall rule makes it a draw.",
 lblRange: "positions",
 lblRangeTo: "to",
 lblRangeNote: "in input order, pasted lines first; 0 = to the end",
 lblLab: "labels",
 lblBoth: "judge both flags",
 go1: "Judge 1 position",
 goN: "Judge {0} positions",
 go0: "Nothing to judge yet",
 goSplit: "{0} pasted + {1} from files",
 useEx: "Try an example",
 exNote: "White’s flag fell; Black cannot mate",
 goStop: "Stop",
 sProg: "{0} of {1} · {2} per second · about {3} s left",
 sDone: "Judged {0} positions in {1}: {2} µs each on average, page included.",
 sDone1: "Judged in {0} µs.",
 sStopped: "Stopped after {0} of {1} positions; the report covers those.",
 sBadN: "Invalid FEN: {0} lines ({1}). They get no verdict and stay out of every comparison with the reference.",
 rs_material: "Insufficient material",
 rs_lock: "Locked position",
 rs_domino: "Domino effect",
 rs_stalemate: "Stalemate",
 rs_mate: "Mate found",
 rs_open: "No proof",
 rs_bad: "Invalid FEN",
 rd_material: "the other side has too little material to mate at all",
 rd_lock: "pawns, kings and bishops that no series of moves can open",
 rd_domino: "every line the Domino search followed ended without mate (or, after it, the stuck mater move by move)",
 rd_stalemate: "no legal move and no check: no mate can follow",
 rd_mate: "a series of legal moves that ends in mate: the win is proven",
 rd_open: "the search hit the ply ceiling or the node budget first: the win stands by default",
 rd_bad: "set aside, with the broken condition",
 v_draw: "Draw on time",
 v_dead: "Dead position",
 v_win: "{0} wins on time",
 gDraws: "Drawn: the other side cannot mate",
 gWins: "Won on time",
 deadOf: "{0} of the {1} draws are dead positions: neither side can mate, so in a game they would have ended before the flag fell (FIDE 5.2.2).",
 secResults: "Verdicts",
 secRef: "Against the reference",
 refIntro: "{0} of {1} judged positions carry a reference: a chasolver label, or a file marked “every row is a draw”.",
 refNoRef: "None of the judged positions carries a reference, so none can be scored right or wrong. Give lines a chasolver label, or mark a file “every row is a draw”.",
 mxDraw: "draw proven",
 mxMate: "mate found",
 mxOpen: "no proof",
 mxRefDraw: "reference: draw",
 mxRefDrawS: "the other side cannot mate",
 mxRefWin: "reference: win",
 mxRefWinS: "the other side can mate",
 kOk: "agrees",
 kOkDef: "agrees, by default",
 kMiss: "missed draw",
 kBad: "false draw",
 kContra: "contradiction",
 refBad: "<b>False draws: {0}.</b> Mateless declared a draw where the reference says the other side can still mate. That would break soundness: read these first.",
 refClean: "<b>No false draw.</b> Every draw Mateless declared is backed by the reference.",
 refContra: "<b>Contradictions: {0}.</b> The search found a mate where the reference says mate is impossible. Either the reference or the move generation is wrong; each one is worth reading.",
 refMiss: "<b>Missed draws: {0}.</b> The reference says draw, but no proof was found within the limits, so the verdict fell to the win. That costs completeness, never soundness.",
 secPer: "Set by set",
 thSet: "set",
 thRows: "positions",
 thRef: "reference",
 thHor: "ply ceiling",
 thBud: "budget",
 thTot: "total",
 refKindLab: "labels",
 refKindDraw: "all draws",
 refKindMix: "partly",
 secCost: "Cost",
 thMeasure: "measure",
 thAvg: "mean",
 thMed: "median",
 thP99: "99%",
 thMax: "max",
 mNodes: "nodes spent",
 mUs: "time per position (µs)",
 costNote: "Time is the proof alone, in the language the positions were judged in (WebAssembly or JavaScript), averaged over the positions: a browser rounds its clock to about 0.1 ms, so a single position’s time is measured in its detail view by repeating the proof. Rust is about twice as fast as the WebAssembly and 3–5 times as fast as the JavaScript.",
 secBrowse: "The positions",
 fShow: "show",
 fSet: "set",
 fWhy: "reason",
 fAll: "all",
 browseNote: "Open a position to see how its verdict was reached. In the detail view, ← and → step through this list.",
 noneHere: "No position matches these filters.",
 prev: "Previous",
 next: "Next",
 pgOf: "page {0} of {1} · {2} positions",
 secExp: "Download",
 expUn: "no-proof.csv",
 expMate: "mate-found.csv",
 expMiss: "missed-draw.csv",
 expBad: "false-draw.csv",
 expAll: "all-verdicts.csv",
 expInv: "invalid-fen.csv",
 expNote: "Every file has one row per position: the set, the game id, the flagged side, the verdict, its reason (<code>material</code>, <code>lock</code>, <code>domino</code>, <code>stalemate</code>, <code>mate</code>, <code>open</code>) and the nodes spent. <code>invalid-fen.csv</code> lists the lines set aside, with the broken condition.",
 vt_draw: "{0}’s flag fell, but {1} cannot mate by any series of legal moves. The game is drawn (FIDE 6.9).",
 vt_dead: "Neither side can mate by any series of legal moves: the position is dead (FIDE 5.2.2). In a game it would have ended in a draw before any flag fell.",
 vt_mate: "{0}’s flag fell, and {1} can still mate: the search found a series of legal moves that ends in mate. {1} wins on time.",
 vt_open: "{0}’s flag fell. Within the limits below nothing proved that {1} cannot mate, so {1} wins on time, by default. No false draw is possible this way; a draw may have been missed, and a complete solver can settle it after the game.",
 hSteps: "How it was decided",
 stepsNote: "The rungs of the ladder, in the order they run. The first that settles the question gives the verdict.",
 s1n: "Material",
 s2n: "Lock",
 s3n: "Domino search",
 s4n: "The other side",
 st1Yes: "{0} has too little material to mate at all. Draw.",
 st1No: "{0} still has mating material.",
 st2Yes: "Pawns, kings and bishops are locked against {0}: no series of moves opens the structure. Draw, without a single move generated.",
 st2Also: "Also locked against {0}, but material had already settled it.",
 st2Tempo: "Whatever {0} plays, {1}, left with its king and pawns, has no legal move and stands in no check, a stalemate (with {1} to move: after the one legal move it has). The game ends before any mate: draw.",
 st2AlsoTempo: "{1} is also stalemated whatever {0} plays, but material had already settled it.",
 st2No: "Not locked against {0}.",
 st2Ep: "No lock while an en passant square ({0}) stands.",
 st2Skip: "Not needed: material settled it.",
 st3Ok: "Followed every line until mate became impossible, {0} in all: {1} cannot mate. Draw by the Domino effect.",
 st3Deep: "The first search ({0}) ended without a proof and without a mate, so the next tiers ran: {1}.",
 st3Stuck: "The first search ({0}) ended without a proof and without a mate; then the stuck mater, move by move: whatever {1} plays, {2}, left with its king and pawns, has no move. {2} cannot mate. Draw.",
 st3Mate: "Found a line in which {0} mates. Win on time, proven.",
 st3Hor: "A line reached the ply ceiling ({0}) without a proof. Nothing proven: the win for {1} stands by default.",
 st3Bud: "The node budget ({0}) ran out without a proof. Nothing proven: the win for {1} stands by default.",
 st3Skip: "Not needed: a static test settled it without a search.",
 st3SM: "The side to move has no legal move and is not in check: stalemate, no mate can follow. Draw.",
 st3Mated: "The side to move is already checkmated.",
 st3Root: "Returned at its root without spending a node.",
 st4Dead: "{0} cannot mate either: a dead position.",
 st4Live: "{0} could still mate, so the position is not dead; only the flag-fall rule makes it a draw.",
 tDec: "settles it",
 tNo: "no",
 tAlso: "also yes",
 tSkip: "not needed",
 tOpen: "no proof",
 tDead: "dead",
 tLive: "not dead",
 hPosition: "Position",
 kFlag: "flag fell for",
 edH: "Set up a position",
 edSub: "Drag pieces onto the board: Mateless answers at once, for each side, whether it can still mate, with the engine set beside the board.",
 edTurn: "Turn",
 edCastle: "Castling",
 edEp: "En passant",
 edClock: "Halfmove clock",
 edClockLeft: "{0} plies to the {1}-move rule",
 edClockOver: "the {0}-move rule has already ended the game",
 edClockFast: "the fast version takes no move rule into account",
 edPre: "Presets",
 edStart: "Start",
 edClear: "Clear",
 edEx: "Example",
 edFlip: "Flip",
 edCopy: "Copy",
 edPaste: "Paste",
 edCopied: "Copied",
 edGo: "How it was decided",
 edAdd: "Add to the positions below",
 edAdded: "Added",
 edErase: "empty a square",
 edSet: "board",
 edInvalid: "Not a position Mateless can judge: {0}",
 edHint: "Drag a piece from the rows above and below the board onto a square; drag it on the board to move it, off the board to take it away. Or click a piece, then click squares to place it (✕ empties them); a right click empties a square. <b>How it was decided</b> judges the flag of the side to move, as the positions below do.",
 pn_k: "king", pn_q: "queen", pn_r: "rook", pn_b: "bishop", pn_n: "knight", pn_p: "pawn",
 openBoard: "Open on the board",
 engH: "The engine",
 lblRule: "move rule",
 rule75: "75 moves (recommended, closer to FIDE)",
 rule50: "50 moves (the upper limit preferred online)",
 ruleNote: "full version only: the game ends by itself, drawn, at these rules, so a mate that could come only later never comes. When the move rule is at most 20 moves of each side away (or within the ply limit, if that is more), a search bounded by the clock itself decides whether a mate can still come in time; the repetition rule counts where the game has a history: in the games (PGN) under the board, not in a single position.",
 lblRep: "repetition",
 rep5: "fivefold (recommended, FIDE)",
 rep3: "threefold (preferred online)",
 edCap: "On the board each side is searched with at most {0} nodes, so that the board answers at once; How it was decided uses the whole budget.",
 res14: "threefold repetition",
 rsRule: "{0}-move rule",
 st3Rule: "Under the {0}-move rule: the search ran again with the rule ending lines, and no line mates before the rule ends the game.",
 st3RuleNo: "It ran again under the {0}-move rule too, without a proof.",
 st3RuleMate: "It ran again under the {0}-move rule: the mate comes before the rule ends the game.",
 kRule: "move rule",
 ruleVal: "{0} moves ({1} plies)",
 ruleNone: "none (the fast version)",
 res13: "the 50-move rule",
 sdCan: "can mate",
 sdCannot: "cannot mate",
 sd_mate: "a mating line found",
 sd_open: "not proven otherwise",
 sd_nolock: "not locked",
 sdIf: "if {0}’s flag falls: {1}",
 sdDead: "Neither side can mate: the position is dead, and the game ends in a draw at once.",
 ovMates: "checkmates",
 ovMated: "is checkmated",
 ovStalemated: "is stalemated",
 ovDraw: "draw",
 ovChipMate: "Checkmate",
 ovResult: "the game is over: {0}",
 ovSumMate: "Checkmate: {0} wins, and the game is over. No flag can fall after it, so nothing else is asked.",
 ovSumStale: "Stalemate: {0} has no legal move and is not in check. The game ends in a draw at once (FIDE 5.2.1).",
 ovSumRule: "The {0}-move rule: {1} plies without a capture or a pawn move. The game has ended in a draw by itself, whatever either side could still do.",
 sdOne: "Only {0} can mate: the game goes on, and {0} cannot lose on time.",
 sdBoth: "Both sides can mate: the game goes on, and the side whose flag falls loses.",
 infoH: "What the two answers mean",
 whyH: "Why it matters: the proposed model",
 whyBody: "<p>Two layers, one in the game and one after it.</p><p><b>In the game: the fast version</b> (or the full one with its two tiers), after every move, for both sides. It costs under a microsecond a move in Rust and one or two in JavaScript. This page, warm, judged the 270,020 positions of chasolver’s list and <code>lichess.txt</code> (204,484 timeouts and 65,536 positions of real games) in 1.8 s in a desktop browser in JavaScript: 6.8 µs a position, reading the FEN and the page included; it now judges them in WebAssembly by default, two to three times faster. The proof alone is a fraction of that, and WebAssembly and Rust are several times faster (fast version, one core of a cloud machine): 0.78 µs in JavaScript, 0.34 µs in WebAssembly, 0.16 µs in Rust; with reading the FEN, 4.4 µs and 1.0 µs.</p><p>What that buys is not only the results put right:</p><ul><li><b>Dead positions end at once</b> (FIDE 5.2.2), so no game is played on after it has died. On Lichess about 5,200–5,600 rated games a month (August–October 2026) were drawn only after their position had died, a median of 11–12 plies later, some 23–25 hours of clock time a month; 4,300–4,600 of them were locks, which the check ends the moment they lock instead of at a repetition, an agreement or a flag much later.</li><li><b>Results put right.</b> A flag that falls, or a resignation, against a side that can never mate is a draw (FIDE 6.9, 5.1.2). chasolver’s list holds 204,484 Lichess games scored as wins instead; since scalachess #821 there are still about 19 a day (1,054 from 7 September to 31 October 2026), 93% of them locks.</li></ul><p><b>After the game: the full version, without limits, month by month.</b> What the game’s check leaves unproven (on chasolver’s list 656 for the fast version, 2 for the full one) a pass over the month’s games catches: the full version with its third tier and as large a budget as needed, and chasolver, the complete solver, behind it. A game found wrongly scored gets its rating points back, as platforms already do after a cheating ban. A month of Lichess is about 90 million rated games; the full version with its third tier takes ~15 µs a position in Rust (~51 µs in JavaScript) on real game positions, so the final positions of a whole month take under half an hour of one core. With the move counters (the 75-move and fivefold rules, whose search then reaches 150 plies) ~0.95 ms a position: a few hours on a server’s cores.</p><p>So the microseconds paid on every move buy back far more: games that end when they are over, and results that are right, in play or, for the very rare position the game’s check leaves, after it.</p>",
 info1: "If neither side can mate, the game can end in a draw at once. Nothing is lost by ending it (FIDE 5.2.2, dead position).",
 info2: "If one side can mate and the other cannot, the game goes on. But the side that can still mate does not lose even if its time runs out: the game must end in a draw (FIDE 6.9).",
 info3: "“Cannot mate” is always a proof, so it is always right. “Can mate” means that within the limits nothing proved the opposite: mate may still be impossible, and the answer falls on the safe side. In practice it is right more than 99.6% of the time: of the {0} Lichess games lost on time that should have been drawn, the fast version proves all but {1} with its default limits (3 plies, 10 nodes), and the full version all but {2}. So in play even the full version may, very rarely, leave unproven a position that cannot be mated; the analysis after the game catches it: with the third tier ticked (and, if need be, a larger budget), under the 75-move rule, the full version proves every one of the {0}.",
 flagToMove: "{0}, the side to move",
 flagForced: "{0}, by “judge both flags”; {1} is to move",
 kMoves: "legal moves",
 kStatus: "before the flag",
 stat0: "the game is on",
 statOver: "{0}: in a game it is already over, so no flag could fall",
 kCastle: "castling",
 kEp: "en passant",
 epNote: "{0}; while it stands, the lock detector proves nothing",
 kClock: "halfmove clock",
 noN: "0, assumed: the FEN does not give it",
 z75: "{0}; the 75-move rule has ended the game",
 kFull: "move number",
 kFixed: "put right",
 fx_castling: "castling rights the board does not allow were dropped",
 fx_enpassant: "the en passant square was dropped: no two-square advance can have left it",
 fx_halfmove: "the halfmove clock was set to 0: only a capture or a pawn move can have given the check",
 fx_fullmove: "the move number was raised to what the halfmove clock needs",
 hRun: "The proof",
 kLimits: "limits",
 limits: "{0} plies, {1} nodes",
 kUsed: "nodes spent",
 nodesN: "{0} nodes",
 node1: "1 node",
 usedOf: "{0} of {1}",
 kTime: "time",
 kStop: "search stopped by",
 rHorizon: "the ply ceiling",
 rBudget: "the node budget",
 rMate: "a mate",
 hRefD: "Reference",
 kLabel: "label",
 lab_WB: "both sides can mate",
 "lab_W-": "only White can mate",
 "lab_-B": "only Black can mate",
 "lab_--": "neither side can mate",
 refFile: "the file is marked “every row is a draw”",
 kExpect: "expected",
 expDraw: "a draw",
 expWin: "{0} wins on time: it can mate",
 kResult: "result",
 rOk: "agrees",
 rOkDef: "agrees, by default: no proof was found, and the win is the default",
 rMiss: "missed draw: the reference says draw, but no proof was found within the limits",
 rFalse: "false draw: the reference says {0} can mate, yet a draw was declared",
 rContra: "contradiction: the search found a mate that the reference says is impossible",
 hSource: "Source",
 kSet: "set",
 kId: "row",
 lbCopy: "Copy FEN",
 lbCopied: "Copied",
 openEditor: "Lichess board editor",
 openGame: "The game on Lichess",
 askCha: "Ask chasolver",
 lbClose: "Close",
 lbPrev: "Previous",
 lbNext: "Next",
 lbPos: "{0} of {1}",
 badFen: "This line is not a valid FEN: {0}",
 badNec: "These checks are necessary conditions: a line that fails one is certainly not a legal position; passing all of them does not prove that it is.",
 bad_syntax: "the FEN is malformed ({0}).",
 sx_fields: "the piece placement and the side to move are required",
 sx_nranks: "{0} ranks instead of 8",
 sx_rankw: "rank {0} does not have exactly 8 squares",
 sx_char: "unknown piece letter “{0}”",
 sx_side: "side to move “{0}”; it must be w or b",
 sx_epf: "en passant field “{0}”",
 sx_num: "number field “{0}”",
 sx_castling: "castling field “{0}”",
 bad_kings: "each side must have exactly one king (White {0}, Black {1}).",
 bad_pawnrank: "a pawn stands on the first or last rank ({0}).",
 bad_pawns: "{0} has {1} pawns; at most 8 are possible.",
 bad_pieces: "{0} has {1} pieces; at most 16 are possible.",
 bad_promo: "{0} has {1} more pieces than the starting set of one queen, two rooks, two knights and one bishop on each colour; only promotions explain them, but only {2} of its pawns are missing.",
 bad_captures: "{0}’s pawns stand off their files: each from a file of its own, they need at least {1} captures, but only {2} of the other side’s men are missing.",
 bad_oppcheck: "the side not to move is in check; two kings standing side by side count as this too.",
 bad_checks1: "the check cannot have come from a last move: every move of the other side, made back, leaves the king in check or needs a man that is not there.",
 bad_checks2: "no single last move of the other side gives this double check.",
 bad_checks3: "{0} pieces give check at once; no single move gives more than two.",
 bad_castle960: "these castling rights need Chess960 (a king or a castling rook off its standard square): tick Chess960 in the engine settings.",
 lbl960: "Chess960",
 lbl960id: "start position",
 c960Note: "Castling by Chess960’s rules. The start position with this number (0–959; 518 is the standard one) gives the king’s and the rooks’ files to the board’s castling buttons and its Start button; a FEN brings its own (KQkq for the outermost rooks, or the rooks’ file letters). Unticked, castling is standard chess’s. The engines need nothing new: a rook may stay on the board in a lock only when its own pawns, knights, rooks or queens hold every square next to it, never its king, and such a rook can never castle (checked on every castling layout of Chess960); the fast version keeps no rook in a lock at all.",
 bk_syntax: "malformed",
 bk_kings: "kings",
 bk_pawnrank: "pawn on an edge rank",
 bk_material: "material count",
 bk_oppcheck: "side not to move in check",
 bk_check: "impossible check",
 bk_castle: "castling",
 white: "White",
 black: "Black",
 res0: "the game goes on",
 res1: "White checkmates",
 res2: "Black checkmates",
 res3: "stalemate",
 res4: "the 75-move rule",
 res5: "fivefold repetition",
 res6: "a dead position",
 secPgn: "Games",
 pgnSub: "Every game is replayed move by move with the engine set beside the board: its version, in the full one its move and repetition rules (the fast one ends a game at FIDE’s 75 moves and fivefold repetition), and Chess960 when its box is ticked or the <code>Variant</code> tag says so. After each move the endings that need no claim are checked, in this order: checkmate, stalemate, the move rule, the repetition rule and a dead position. The first one met is where the arbiter ends the game; the moves played after it are crossed out. If none comes, the final position is judged as a flag fall: the side whose flag fell is the loser named in the Result tag (a resignation is judged the same way), or the side to move when the result is a draw or <code>*</code>. After every move Mateless also keeps a flag per side: once a side is proven unable to mate, it stays so for the rest of the game. Pasted games are replayed as they are typed, and again when a setting changes (up to 20 games; a file’s games wait for the button).",
 pgnH: "Replay a game (PGN)",
 pgnHow: "How a game is replayed",
 pcol_g: "correct",
 pcol_y: "late",
 pcol_r: "wrong",
 pcol_n: "faulty or not judged",
 ph_g: "Correct result",
 ph_y: "Ended late: the result is right, but the arbiter ends the game earlier",
 ph_r: "Wrong result",
 ph_nErr: "Faulty PGN",
 ph_nOpen: "Unfinished: nothing to judge",
 pgnRes: "PGN result: {0}{1} · correct: {2}",
 pd_open: "The game was left unfinished (<code>*</code>) and no rule ends it: there is nothing to judge.",
 pd_drawn: "Drawn by agreement or claim, before any rule ended the game: the arbiter has nothing to correct.",
 navAt: "after {0} · ply {1} of {2}",
 navStart: "start · {0} plies",
 navEnd: "where the rules end it",
 navJudged: "the position judged",
 pgnHPaste: "PGN",
 pgnDropBig: "Drop PGN files here, or click to choose",
 pgnDropSmall: "Any number of games per file. Comments, variations and NAGs are skipped; the <code>FEN</code> and <code>Variant</code> tags are read. Chess960 works too: castling is <code>O-O</code> / <code>O-O-O</code>, and the FEN tag may give the rights as KQkq or as Shredder file letters.",
 pgnGo: "Replay {0} games",
 pgnGo1: "Replay 1 game",
 pgnGo0: "Add a PGN to replay",
 pgnN: "{0} games",
 pgnProg: "{0} of {1} games · {2} per second",
 pgnDone: "{0} games replayed in {1}.",
 pgnDone1: "{0} game replayed in {1}.",
 pgnStopped: "Stopped after {0} of {1} games.",
 pgnFilt: "show",
 pgnFiltAll: "all games",
 pgnExp: "Download games.csv",
 pgnThCat: "finding",
 pgnThN: "games",
 pgnThGame: "game",
 pgnThPlayers: "players",
 pgnThRes: "result",
 pgnThTerm: "termination",
 pgnThPlies: "plies",
 pgnThEnd: "the rules end it",
 pgnThExtra: "plies after",
 pgnThRight: "correct result",
 pc_ok: "ended where the rules end it",
 pc_lateDP: "played on after a dead position",
 pc_lateRule: "played on after a move rule or a repetition ended it",
 pc_wrongtm: "won on time or by resignation, should be a draw",
 pc_wrongres: "the result does not match the final position",
 pc_drawn: "drawn by agreement or claim (not judged)",
 pc_open: "unfinished (*)",
 pc_illegal: "illegal or ambiguous move",
 pc_unread: "unreadable or unsupported",
 perr_illegal: "Ply {0} ({1}) is not legal in this position.",
 perr_ambiguous: "Ply {0} ({1}) fits more than one legal move.",
 perr_aftermate: "Ply {0} ({1}) comes after the game was already over.",
 perr_badstart: "The starting FEN is not valid: {0}",
 perr_variant: "The variant “{0}” is not supported.",
 perr_parse: "No moves could be read.",
 pd_late: "The rules end this game after {0}: {1}. {2} more plies were played after it.",
 pd_lateStart: "The rules already end this game at the starting position: {0}. {1} plies were played after it.",
 pd_here: "The game ended where the rules end it, after {0}: {1}.",
 pd_hereStart: "The starting position is already over: {0}.",
 pd_startShort: "start",
 pd_endFirst: "The rules had already ended the game after {0}: {1}.",
 pd_final: "No ending came first, so the final position is judged as if {0}’s flag had fallen: {1}.",
 pd_known: "{0} had been proven unable to mate earlier in the game, so no new search was needed.",
 pk_players: "players",
 pk_res: "PGN result",
 pk_right: "correct result",
 pk_moves: "Moves",
 secEngine: "The engine on this page",
 engineNote: "<code>mateless.js</code>, exactly as it runs here ({0} bytes): a reference board, the material test, the lock detector, the Domino search and a flag per side that a game keeps move by move. The same engine is in the repository, with its Rust port and WebAssembly build.",
 engineNote2: "The full version’s engine, exactly as it runs here ({0} bytes): <code>mateless.js</code> with open pawn pairs, boxed knights, rooks and queens, twin bishops, the stalemate guard, the check seed, the stuck mater and the forced step in the lock detector, after a Domino search that fails without a mate the stuck mater move by move and a second tier of the search, and, on request, the move and repetition rules, with the search bounded by the clock under the move rule. It is built on the repository’s <code>second-version</code> branch, where its Rust port and WebAssembly build give the same answers, node counts included, the rules too. The third tier is not in it: it is this page’s own, for analysis after the game.",
 foot: "Mateless never declares a draw without a proof: a position it cannot prove falls to the win and is left to a complete solver after the game. Its verdicts were checked against chasolver’s labels, and every flag that came down in thousands of games against chasolver’s full analysis, with no false draw. MIT License, © 2026 Cüneyt İnan. Source, Rust port and data: <a href=\"" + REPO + "\">github.com/cuneytinann/Mateless</a>. Lichess data: Miguel Ambrona’s <a href=\"" + UNFAIR + "\">chasolver.org/unfair-games</a>.",
},
tr: {
 title: "Mateless hakemi",
 navArb: "Hakem",
 navCha: "chasolver",
 lblLang: "Dil",
 h1: "Bayrak düştüğünde öbür taraf hâlâ mat edebilir mi?",
 lede: "Hiçbir legal hamle dizisiyle edemiyorsa oyun berabere biter (FIDE 6.9). Mateless bunu üç yoldan ispatlıyor: <b>yetersiz materyal</b>; piyon, şah ve fillerden hiçbir hamlenin açamayacağı <b>kilitli bir pozisyon</b>; ya da kısa bir <b>zorunlu hat</b>, yani Domino etkisi. Pozisyonları yapıştır ya da chasolver’ın CSV dosyalarını bırak; her hükmü, onu belirleyen testle birlikte gör.",
 sp1n: "~90 ns",
 sp1t: "Rust’ta kilitli bir pozisyonu ispatlama süresi (bu sayfanın JavaScript’inde 0,3–0,8 µs)",
 sp2n: "~17–18×",
 sp2t: "verinin tamamında bilinen en yakın yöntemden hızlı: bit düzeyinde tespit, bildiğimiz en hızlısı",
 sp3n: "%99,68",
 sp3t: "chasolver’ın berabere bitmesi gerekirken süreden kaybedilmiş 204.484 Lichess oyununda hızlı sürümün ispatladığı pay; tam sürüm 2 tanesini bırakıyor, oyun sonrası analizde 3. kapıyla hiçbirini",
 hPos: "Pozisyonlar",
 posHint: "Her satıra bir FEN. Satır, beklenen cevabı vermek için bir chasolver etiketiyle (<code>WB</code>, <code>W-</code>, <code>-B</code>, <code>--</code>) başlayabilir; <code>#</code> ile başlayan satırlar atlanır. Motorun düzelttiği bir FEN (tahtanın izin vermediği rok hakları, hiçbir son hamlenin bırakmadığı geçerken alma karesi, sayaçlar) kutudan çıkınca motorun okuduğu gibi yazılır. Ctrl+Enter hüküm verir.",
 hFiles: "Dosyalar",
 dropBig: "CSV ya da TXT dosyalarını buraya bırak ya da seçmek için tıkla",
 dropSmall: "CSV: <code>fen</code> sütunu, varsa <code>gameId</code> ve <code>label</code> da okunur. TXT: chasolver biçimi, satır başına <code>WB &lt;fen&gt;</code>. Her dosya, adını taşıyan bir küme olur.",
 dataHint: "chasolver, berabere bitmesi gerekirken süreden kaybedilmiş bütün Lichess oyunlarını listeliyor: CSV dosyalarını <a href=\"" + UNFAIR + "\">chasolver.org/unfair-games</a> adresinden indirip buraya bırak.",
 fRows: "{0} pozisyon",
 fBad: "{0} okunamayan satır atlandı",
 fLabels: "referans: dosyadaki etiketler",
 fRef: "referans",
 fRefNone: "yok",
 fRefDraw: "her satır berabere",
 fRemove: "{0} dosyasını kaldır",
 fClear: "Tüm dosyaları kaldır",
 fReading: "{0} okunuyor…",
 fFail: "{0} okunamadı: {1}",
 assumeH: "Kimin bayrağı düştü",
 assume: "FEN’de sırası gelen taraf (ikinci alan, <code>w</code> ya da <code>b</code>): oyunda yalnızca sırası gelenin saati işler. Hüküm tek bir soruyu cevaplar: öbür taraf herhangi bir legal hamle dizisiyle hâlâ mat edebilir mi? Edebiliyorsa ya da ispat bulunamazsa öbür taraf süreden kazanır; edemiyorsa oyun berabere biter.",
 assumeBoth: "“İki bayrağı da dene” açıkken etiketli her pozisyon, sıra kimde olursa olsun, iki kez yargılanır: her iki tarafın bayrağı için birer kez.",
 lblPly: "ply tavanı",
 lblBud: "düğüm bütçesi",
 limNote: "oyunda Mateless her hamleden sonra {0} ply ve {1} düğümle arar; bir beraberlikten sonra öbür tarafın da mat edemediği (ölü pozisyon) kontrolü de böyle: senin sınırların bayrağı düşen taraf için",
 limNote2: "oyunda Mateless her hamleden sonra {0} ply ve {1} düğümle arar, bu arama mat bulmadan başarısız olursa hamle hamle hamlesiz rakibe bakar, sonra {2} ply ve {3} düğümlük ikinci bir kademe çalıştırır; bir beraberlikten sonra öbür tarafın da mat edemediği (ölü pozisyon) kontrolü de böyle. Senin kademelerin bayrağı düşen taraf için. 3. kapı motorda yok: bu sayfanın, oyun sonrası analiz için; kutusu işaretlenmedikçe kapalı, mat bulmadan başarısız olan bir merdivenden sonra çalışır",
 lblGate1: "1. kapı",
 lblGate2: "2. kapı",
 lblGate3: "3. kapı (analiz)",
 lblPlies: "ply",
 lblNodes: "düğüm",
 lblVer: "sürüm",
 ver1: "hızlı (ilk sürüm)",
 ver2: "tam (ikinci sürüm)",
 verNote1: "Lichess’e önerilen kurallar: materyal, şah, piyon ve fillerin kilit dedektörü, Domino araması",
 verNote2: "kilit dedektörüne önü açık piyon çiftlerini, kutulu at, kale ve vezirleri, ikiz filleri ve şah ve piyonlu bir oyunun pata gidiş yolları için dört kuralı (pat bekçisi, piyon şahı tohumu, hamlesiz rakip, zorunlu adım) ekler; Domino aramasının mat bulmadan başarısız olduğu yerde de hamle hamle hamlesiz rakibi (bayrağı düşen ne oynarsa oynasın, şahı ve piyonlarıyla kalan öbür tarafın hamlesi yok) ve aramanın ikinci bir kademesini (9 ply ve 5.000 düğüm); o da tam değil ve biraz daha yavaş. 3. kapı (150 ply ve 5.000.000 düğüm) motorun değil, bu sayfanın: oyun sonrası analiz için",
 verTag: " · tam sürüm",
 lblLockOnly: "yalnız kilit dedektörü",
 lockOnlyNote: "pozisyonlar yalnızca kilit dedektörüyle yargılanır, materyal testi ve arama yok; aşağıdaki oyunlar yine bütün merdiveni kullanır",
 lockTag: " · yalnız kilit dedektörü",
 engW: "WebAssembly",
 engJ: "JavaScript",
 engNoteW: "pozisyonlar WebAssembly’de, Rust çevirisinin tarayıcı derlemesinde yargılanıyor: mateless.js’le aynı cevaplar, düğüm sayılarına kadar, iki üç kat hızlı. Ayrıntı görünümü, tahta düzenleyici ve oyunların hamleleri JavaScript’te kalıyor",
 engNoteJ: "pozisyonlar JavaScript’te, mateless.js’le yargılanıyor",
 engFail: "bu tarayıcı WebAssembly motorunu yükleyemedi: pozisyonlar JavaScript’te, mateless.js’le yargılanıyor",
 sLoadW: "WebAssembly motoru yükleniyor…",
 wasmTag: " · WebAssembly",
 jsTag: " · JavaScript",
 rNoLock: "kilit yok",
 rd_openL: "kilit dedektörü kilit bulmadı: bu pozisyonlar merdivenin geri kalanına kalır",
 stNotAsked: "Sorulmadı: yalnız kilit dedektörü.",
 st4LockDead: "Yalnızca kilitle {0} da mat edemez: ölü pozisyon.",
 st4LockLive: "Kilit {0} tarafının hiçbir zaman mat edemeyeceğini göstermiyor; pozisyonu ölü yapmıyor, beraberliği yalnızca bayrak kuralı getiriyor.",
 lblRange: "pozisyonlar",
 lblRangeTo: "–",
 lblRangeNote: "giriş sırasıyla, yapıştırılanlar önce; 0 = sona kadar",
 lblLab: "etiketler",
 lblBoth: "iki bayrağı da dene",
 go1: "1 pozisyona hüküm ver",
 goN: "{0} pozisyona hüküm ver",
 go0: "Henüz yargılanacak pozisyon yok",
 goSplit: "{0} yapıştırılan + {1} dosyalardan",
 useEx: "Bir örnek dene",
 exNote: "Beyaz’ın bayrağı düştü; Siyah mat edemez",
 goStop: "Durdur",
 sProg: "{0} / {1} · saniyede {2} · kalan ~{3} sn",
 sDone: "{0} pozisyon {1} içinde yargılandı: sayfa dahil ortalama {2} µs.",
 sDone1: "{0} µs’de yargılandı.",
 sStopped: "{1} pozisyonun {0} tanesinden sonra durduruldu; rapor onları kapsıyor.",
 sBadN: "Geçersiz FEN: {0} satır ({1}). Bu satırlar hüküm almaz ve referansla hiçbir karşılaştırmaya girmez.",
 rs_material: "Yetersiz materyal",
 rs_lock: "Kilitli pozisyon",
 rs_domino: "Domino etkisi",
 rs_stalemate: "Pat",
 rs_mate: "Mat bulundu",
 rs_open: "İspat yok",
 rs_bad: "Geçersiz FEN",
 rd_material: "öbür tarafın mat edecek kadar materyali hiç yok",
 rd_lock: "piyon, şah ve fillerden hiçbir hamle dizisinin açamayacağı bir yapı",
 rd_domino: "Domino aramasının izlediği her hat matsız bitti (ya da ardından hamle hamle hamlesiz rakip)",
 rd_stalemate: "legal hamle yok, şah da yok: ardından mat gelemez",
 rd_mate: "matla biten bir legal hamle dizisi: galibiyet ispatlı",
 rd_open: "arama önce ply tavanına ya da düğüm bütçesine çarptı: galibiyet varsayılan olarak kalıyor",
 rd_bad: "bozulan şartla birlikte ayrıldı",
 v_draw: "Süreden beraberlik",
 v_dead: "Ölü pozisyon",
 v_win: "{0} süreden kazanır",
 gDraws: "Berabere: öbür taraf mat edemez",
 gWins: "Süreden kazanılan",
 deadOf: "{1} beraberliğin {0} tanesi ölü pozisyon: iki taraf da mat edemiyor; oyunda bayrak düşmeden önce bitmiş olurlardı (FIDE 5.2.2).",
 secResults: "Hükümler",
 secRef: "Referansa karşı",
 refIntro: "Yargılanan {1} pozisyonun {0} tanesinde referans var: bir chasolver etiketi ya da “her satır berabere” diye işaretlenmiş bir dosya.",
 refNoRef: "Yargılanan pozisyonların hiçbirinde referans yok; hiçbiri doğru ya da yanlış diye puanlanamaz. Satırlara chasolver etiketi ver ya da bir dosyayı “her satır berabere” diye işaretle.",
 mxDraw: "beraberlik ispatlandı",
 mxMate: "mat bulundu",
 mxOpen: "ispat yok",
 mxRefDraw: "referans: berabere",
 mxRefDrawS: "öbür taraf mat edemez",
 mxRefWin: "referans: galibiyet",
 mxRefWinS: "öbür taraf mat edebilir",
 kOk: "uyuşuyor",
 kOkDef: "uyuşuyor, varsayılanla",
 kMiss: "kaçan beraberlik",
 kBad: "yanlış beraberlik",
 kContra: "çelişki",
 refBad: "<b>Yanlış beraberlik: {0}.</b> Mateless, referansın öbür tarafın hâlâ mat edebileceğini söylediği yerde beraberlik ilan etti. Bu sağlamlığı bozardı: önce bunları oku.",
 refClean: "<b>Yanlış beraberlik yok.</b> Mateless’in ilan ettiği her beraberliği referans doğruluyor.",
 refContra: "<b>Çelişki: {0}.</b> Arama, referansın mat imkânsız dediği yerde mat buldu. Ya referans ya hamle üretimi yanlış; her biri okunmaya değer.",
 refMiss: "<b>Kaçan beraberlik: {0}.</b> Referans berabere diyor ama sınırlar içinde ispat bulunamadı; hüküm galibiyete düştü. Bu tamlıktan götürür, sağlamlıktan asla.",
 secPer: "Küme küme",
 thSet: "küme",
 thRows: "pozisyon",
 thRef: "referans",
 thHor: "ply tavanı",
 thBud: "bütçe",
 thTot: "toplam",
 refKindLab: "etiket",
 refKindDraw: "hepsi berabere",
 refKindMix: "kısmen",
 secCost: "Maliyet",
 thMeasure: "ölçü",
 thAvg: "ortalama",
 thMed: "medyan",
 thP99: "%99",
 thMax: "en çok",
 mNodes: "harcanan düğüm",
 mUs: "pozisyon başına süre (µs)",
 costNote: "Süre yalnızca ispatın kendisi; pozisyonların yargılandığı dilde (WebAssembly ya da JavaScript), pozisyonların ortalaması: tarayıcı saatini ~0,1 ms’ye yuvarlar, bu yüzden tek bir pozisyonun süresi ayrıntı görünümünde ispat tekrarlanarak ölçülür. Rust, WebAssembly’den iki kat kadar, JavaScript’ten 3–5 kat hızlı.",
 secBrowse: "Pozisyonlar",
 fShow: "göster",
 fSet: "küme",
 fWhy: "gerekçe",
 fAll: "hepsi",
 browseNote: "Hükmün nasıl çıktığını görmek için bir pozisyonu aç. Ayrıntı görünümünde ← ve → bu listede gezinir.",
 noneHere: "Bu süzgeçlere uyan pozisyon yok.",
 prev: "Önceki",
 next: "Sonraki",
 pgOf: "sayfa {0} / {1} · {2} pozisyon",
 secExp: "İndir",
 expUn: "no-proof.csv",
 expMate: "mate-found.csv",
 expMiss: "missed-draw.csv",
 expBad: "false-draw.csv",
 expAll: "all-verdicts.csv",
 expInv: "invalid-fen.csv",
 expNote: "Her dosyada pozisyon başına bir satır var: küme, oyun kimliği, bayrağı düşen taraf, hüküm, gerekçesi (<code>material</code>, <code>lock</code>, <code>domino</code>, <code>stalemate</code>, <code>mate</code>, <code>open</code>) ve harcanan düğüm. <code>invalid-fen.csv</code> ayrılan satırları bozulan şartla birlikte listeler.",
 vt_draw: "{0} tarafının bayrağı düştü, ama {1} hiçbir legal hamle dizisiyle mat edemez. Oyun berabere (FIDE 6.9).",
 vt_dead: "İki taraf da hiçbir legal hamle dizisiyle mat edemez: pozisyon ölü (FIDE 5.2.2). Oyunda bayrak düşmeden önce berabere bitmiş olurdu.",
 vt_mate: "{0} tarafının bayrağı düştü ve {1} hâlâ mat edebilir: arama matla biten bir legal hamle dizisi buldu. {1} süreden kazanır.",
 vt_open: "{0} tarafının bayrağı düştü. Aşağıdaki sınırlar içinde {1} tarafının mat edemeyeceğini hiçbir şey ispatlamadı; {1} varsayılan olarak süreden kazanır. Bu yoldan yanlış beraberlik olmaz; bir beraberlik kaçmış olabilir, onu oyundan sonra tam bir çözücü çözer.",
 hSteps: "Nasıl karar verildi",
 stepsNote: "Merdivenin basamakları, çalıştıkları sırayla. Soruyu ilk çözen hükmü verir.",
 s1n: "Materyal",
 s2n: "Kilit",
 s3n: "Domino araması",
 s4n: "Öbür taraf",
 st1Yes: "{0} tarafının mat edecek kadar materyali hiç yok. Berabere.",
 st1No: "{0} tarafında hâlâ mat edecek materyal var.",
 st2Yes: "Piyon, şah ve filler {0} tarafına karşı kilitli: hiçbir hamle dizisi yapıyı açamaz. Berabere; tek bir hamle üretilmeden.",
 st2Also: "{0} tarafına karşı da kilitli, ama materyal zaten çözmüştü.",
 st2Tempo: "{0} ne oynarsa oynasın, şahı ve piyonlarıyla kalan {1} tarafının yasal hamlesi kalmıyor ve şahı tehdit altında olmuyor, pat (sıra {1} tarafındaysa: elindeki tek yasal hamleden sonra). Oyun her mattan önce bitiyor: berabere.",
 st2AlsoTempo: "{0} ne oynarsa oynasın {1} tarafı da pat kalıyor, ama materyal zaten çözmüştü.",
 st2No: "{0} tarafına karşı kilitli değil.",
 st2Ep: "Geçerken alma karesi ({0}) dururken kilit olmaz.",
 st2Skip: "Gerek yok: materyal çözdü.",
 st3Ok: "Her hat mat imkânsızlaşana dek izlendi, toplam {0}: {1} mat edemez. Domino etkisiyle berabere.",
 st3Deep: "İlk arama ({0}) ispatsız ve matsız bitti; sonraki kademeler çalıştı: {1}.",
 st3Stuck: "İlk arama ({0}) ispatsız ve matsız bitti; ardından hamle hamle hamlesiz rakip: {1} ne oynarsa oynasın, şahı ve piyonlarıyla kalan {2} hamlesiz kalıyor. {2} mat edemez. Berabere.",
 st3Mate: "{0} tarafının mat ettiği bir hat bulundu. Süreden galibiyet, ispatlı.",
 st3Hor: "Bir hat ispat olmadan ply tavanına ({0}) ulaştı. Hiçbir şey ispatlanmadı: {1} lehine galibiyet varsayılan olarak kalıyor.",
 st3Bud: "Düğüm bütçesi ({0}) ispat olmadan tükendi. Hiçbir şey ispatlanmadı: {1} lehine galibiyet varsayılan olarak kalıyor.",
 st3Skip: "Gerek yok: statik bir test aramasız çözdü.",
 st3SM: "Sırası gelenin legal hamlesi yok ve şah altında değil: pat; ardından mat gelemez. Berabere.",
 st3Mated: "Sırası gelen zaten mat olmuş.",
 st3Root: "Kökünde, tek düğüm harcamadan döndü.",
 st4Dead: "{0} da mat edemez: ölü pozisyon.",
 st4Live: "{0} hâlâ mat edebilirdi; pozisyon ölü değil, beraberliği yalnızca bayrak kuralı getiriyor.",
 tDec: "çözdü",
 tNo: "hayır",
 tAlso: "bu da evet",
 tSkip: "gerek yok",
 tOpen: "ispat yok",
 tDead: "ölü",
 tLive: "ölü değil",
 hPosition: "Pozisyon",
 kFlag: "bayrağı düşen",
 edH: "Bir pozisyon kur",
 edSub: "Taşları tahtaya sürükle: Mateless her taraf için hâlâ mat edip edemeyeceğini hemen, tahtanın yanındaki motor ayarlarıyla söyler.",
 edTurn: "Sıra",
 edCastle: "Rok",
 edEp: "Geçerken alma",
 edClock: "Yarım hamle sayacı",
 edClockLeft: "{1} hamle kuralına {0} yarım hamle",
 edClockOver: "{0} hamle kuralı oyunu zaten bitirdi",
 edClockFast: "hızlı sürüm hamle sınırını hesaba katmaz",
 edPre: "Hazır",
 edStart: "Başlangıç",
 edClear: "Temizle",
 edEx: "Örnek",
 edFlip: "Çevir",
 edCopy: "Kopyala",
 edPaste: "Yapıştır",
 edCopied: "Kopyalandı",
 edGo: "Nasıl karar verildi",
 edAdd: "Aşağıdaki pozisyonlara ekle",
 edAdded: "Eklendi",
 edErase: "kareyi boşalt",
 edSet: "tahta",
 edInvalid: "Mateless’in yargılayabileceği bir pozisyon değil: {0}",
 edHint: "Tahtanın üstündeki ve altındaki sıralardan bir taşı bir kareye sürükle; tahtada sürükleyerek taşı, tahtanın dışına sürükleyerek kaldır. Ya da bir taşa tıkla, sonra yerleştirmek için karelere tıkla (✕ kareleri boşaltır); sağ tık bir kareyi boşaltır. <b>Nasıl karar verildi</b>, aşağıdaki pozisyonlar gibi sırası gelen tarafın bayrağını yargılar.",
 pn_k: "şah", pn_q: "vezir", pn_r: "kale", pn_b: "fil", pn_n: "at", pn_p: "piyon",
 openBoard: "Tahtada aç",
 engH: "Motor",
 lblRule: "hamle sınırı",
 rule75: "75 hamle (önerilen, FIDE’ye daha uygun)",
 rule50: "50 hamle (dijitalde tercih edilen üst sınır)",
 ruleNote: "yalnız tam sürüm: oyun bu kurallarda kendiliğinden berabere biter, yani ancak sonra gelebilecek bir mat hiç gelmez. Hamle sınırına her iki taraf için 20 hamle (ya da daha fazlaysa ply sınırı) kalınca, matın zamanında gelip gelemeyeceğine saatin kendisiyle sınırlı bir arama karar verir; tekrar kuralı oyunun geçmişi varsa sayılır: tahtanın altındaki oyunlarda (PGN) evet, tek bir pozisyonda hayır.",
 lblRep: "tekrar",
 rep5: "beşli tekrar (önerilen, FIDE)",
 rep3: "üçlü tekrar (dijitalde tercih edilen)",
 edCap: "Tahta hemen cevap versin diye her taraf en çok {0} düğümle aranıyor; Nasıl karar verildi bütün bütçeyi kullanır.",
 res14: "üçlü tekrar",
 rsRule: "{0} hamle kuralı",
 st3Rule: "{0} hamle kuralıyla: arama, kural hatları bitirecek şekilde yeniden koştu; hiçbir hat, kural oyunu bitirmeden mat etmiyor.",
 st3RuleNo: "{0} hamle kuralıyla da yeniden koştu, ispat çıkmadı.",
 st3RuleMate: "{0} hamle kuralıyla yeniden koştu: mat, kural oyunu bitirmeden geliyor.",
 kRule: "hamle sınırı",
 ruleVal: "{0} hamle ({1} yarım hamle)",
 ruleNone: "yok (hızlı sürüm)",
 res13: "50 hamle kuralı",
 sdCan: "mat edebilir",
 sdCannot: "mat edemez",
 sd_mate: "mat yolu bulundu",
 sd_open: "aksi ispatlanamadı",
 sd_nolock: "kilit yok",
 sdIf: "{0} tarafının bayrağı düşerse: {1}",
 sdDead: "İki taraf da mat edemiyor: pozisyon ölü, oyun hemen berabere biter.",
 ovMates: "mat etti",
 ovMated: "mat oldu",
 ovStalemated: "pat oldu",
 ovDraw: "berabere",
 ovChipMate: "Mat",
 ovResult: "oyun bitti: {0}",
 ovSumMate: "Mat: {0} kazandı ve oyun bitti. Ondan sonra bayrak düşemez, başka bir şey sorulmaz.",
 ovSumStale: "Pat: {0} tarafının yasal hamlesi yok ve şahı tehdit altında değil. Oyun hemen berabere biter (FIDE 5.2.1).",
 ovSumRule: "{0} hamle kuralı: alma ya da piyon hamlesi olmadan {1} yarım hamle. Oyun kendiliğinden berabere bitti; iki tarafın daha ne yapabileceği önemli değil.",
 sdOne: "Yalnız {0} mat edebiliyor: oyun sürer, {0} süreden kaybetmez.",
 sdBoth: "İki taraf da mat edebiliyor: oyun sürer, bayrağı düşen kaybeder.",
 infoH: "İki cevap ne demek",
 whyH: "Neden önemli: önerilen model",
 whyBody: "<p>İki katman: biri oyunun içinde, biri oyundan sonra.</p><p><b>Oyun içinde: hızlı sürüm</b> (ya da iki kademesiyle tam sürüm), her hamleden sonra, iki taraf için. Hamle başına maliyeti Rust’ta bir mikrosaniyenin altında, JavaScript’te bir iki mikrosaniye. Bu sayfa, ısınmış haliyle, chasolver’ın listesi ve <code>lichess.txt</code>’nin 270.020 pozisyonunu (204.484 süre kaybı ve gerçek oyunlardan 65.536 pozisyon) bir masaüstü tarayıcıda JavaScript’te 1,8 sn’de yargıladı: FEN okuma ve sayfa dahil pozisyon başına 6,8 µs; artık onları varsayılan olarak WebAssembly’de, iki üç kat hızlı yargılıyor. İspatın kendisi bunun küçük bir kısmı; WebAssembly ve Rust da birkaç kat hızlı (hızlı sürüm, bir bulut makinesinin tek çekirdeği): JavaScript’te 0,78 µs, WebAssembly’de 0,34 µs, Rust’ta 0,16 µs; FEN okumayla 4,4 µs ve 1,0 µs.</p><p>Bunun kazandırdığı yalnızca düzelen sonuçlar değil:</p><ul><li><b>Ölü pozisyonlar hemen biter</b> (FIDE 5.2.2): ölmüş bir oyun oynanmaya devam etmez. Lichess’te ayda 5.200–5.600 kadar dereceli oyun (Ağustos–Ekim 2026) ancak pozisyonu öldükten sonra, ortanca 11–12 ply sonra berabere bitti; ayda 23–25 saat kadar saat süresi. Bunların 4.300–4.600’ü kilitti: kontrol onları çok sonra bir tekrarda, anlaşmada ya da bayrakta değil, kilitlendikleri anda bitirir.</li><li><b>Sonuçlar düzelir.</b> Hiç mat edemeyecek bir tarafa karşı düşen bayrak ya da terk beraberliktir (FIDE 6.9, 5.1.2). chasolver’ın listesinde bunun yerine galibiyet sayılmış 204.484 Lichess oyunu var; scalachess #821’den beri hâlâ günde 19 kadar (7 Eylül–31 Ekim 2026’da 1.054), %93’ü kilit.</li></ul><p><b>Oyundan sonra: sınırsız tam sürüm, ay ay.</b> Oyundaki kontrolün ispatsız bıraktığını (chasolver’ın listesinde hızlı sürümde 656, tamda 2) ayın oyunlarının üzerinden geçen bir analiz yakalar: üçüncü kademesi ve gerektiği kadar büyük bir bütçesiyle tam sürüm, arkasında da tam çözücü chasolver. Yanlış sonuçlandığı bulunan oyunun puanları geri verilir, platformların hile kapatmalarından sonra zaten yaptığı gibi. Lichess’te bir ay yaklaşık 90 milyon dereceli oyun; üçüncü kademesiyle tam sürüm gerçek oyun pozisyonlarında Rust’ta pozisyon başına ~15 µs (JavaScript’te ~51 µs) harcıyor, yani bütün bir ayın son pozisyonları tek çekirdekte yarım saatin altında. Hamle sayaçlarıyla (araması o zaman 150 ply’a uzanan 75 hamle ve beşli tekrar kurallarıyla) pozisyon başına ~0,95 ms: bir sunucunun çekirdeklerinde birkaç saat.</p><p>Yani her hamlede ödenen mikrosaniyeler çok daha fazlasını geri kazandırır: bittiğinde biten oyunlar ve doğru sonuçlar; oyunda, ya da oyundaki kontrolün bıraktığı çok nadir pozisyon için, ondan sonra.</p>",
 info1: "İki taraf da mat edemiyorsa oyun hemen berabere bitebilir. Bitmesinde sakınca yok (FIDE 5.2.2, ölü pozisyon).",
 info2: "Bir taraf mat edebiliyor, öbürü edemiyorsa oyun sürer. Ama mat edebilen taraf süresi bitse de kaybetmez: oyun berabere bitmeli (FIDE 6.9).",
 info3: "“Mat edemez” her zaman bir ispattır, yani her zaman doğrudur. “Mat edebilir”, sınırlar içinde aksinin ispatlanamadığı demek: mat yine de imkânsız olabilir, cevap güvenli tarafa düşer. Pratikte %99,6’dan fazla doğrudur: süreden kaybedilmiş ama berabere bitmesi gereken {0} Lichess oyununun {1} tanesi dışında hepsini hızlı sürüm kendi varsayılan sınırlarıyla (3 ply, 10 düğüm) ispatlıyor; tam sürüm ise {2} tanesi dışında hepsini. Yani oyun içinde tam sürüm de, çok nadiren, mat edilemeyen bir pozisyonu ispatsız bırakabilir; oyun sonrası analiz onu yakalar: 3. kapı işaretliyken (gerekirse daha büyük bir bütçeyle), 75 hamle kuralı altında tam sürüm {0} oyunun hepsini ispatlıyor.",
 flagToMove: "{0}, sırası gelen",
 flagForced: "{0}, “iki bayrağı da dene” ile; sıra {1} tarafında",
 kMoves: "legal hamle",
 kStatus: "bayraktan önce",
 stat0: "oyun sürüyor",
 statOver: "{0}: oyunda zaten bitmiş olurdu; bayrak düşemezdi",
 kCastle: "rok",
 kEp: "geçerken alma",
 epNote: "{0}; dururken kilit dedektörü hiçbir şey ispatlamaz",
 kClock: "yarım hamle sayacı",
 noN: "0, varsayıldı: FEN’de yok",
 z75: "{0}; 75 hamle kuralı oyunu bitirmiş",
 kFull: "hamle numarası",
 kFixed: "düzeltilen",
 fx_castling: "tahtanın izin vermediği rok hakları silindi",
 fx_enpassant: "geçerken alma karesi silindi: onu hiçbir iki kare ilerleyiş bırakmış olamaz",
 fx_halfmove: "yarım hamle sayacı 0 yapıldı: şahı ancak bir alma ya da piyon hamlesi vermiş olabilir",
 fx_fullmove: "hamle numarası yarım hamle sayacının gerektirdiği değere çıkarıldı",
 hRun: "İspat",
 kLimits: "sınırlar",
 limits: "{0} ply, {1} düğüm",
 kUsed: "harcanan düğüm",
 nodesN: "{0} düğüm",
 node1: "1 düğüm",
 usedOf: "{1} düğümün {0} tanesi",
 kTime: "süre",
 kStop: "aramayı durduran",
 rHorizon: "ply tavanı",
 rBudget: "düğüm bütçesi",
 rMate: "bir mat",
 hRefD: "Referans",
 kLabel: "etiket",
 lab_WB: "iki taraf da mat edebilir",
 "lab_W-": "yalnız Beyaz mat edebilir",
 "lab_-B": "yalnız Siyah mat edebilir",
 "lab_--": "iki taraf da mat edemez",
 refFile: "dosya “her satır berabere” diye işaretli",
 kExpect: "beklenen",
 expDraw: "beraberlik",
 expWin: "{0} süreden kazanır: mat edebilir",
 kResult: "sonuç",
 rOk: "uyuşuyor",
 rOkDef: "uyuşuyor, varsayılanla: ispat bulunamadı, galibiyet de varsayılan hüküm",
 rMiss: "kaçan beraberlik: referans berabere diyor ama sınırlar içinde ispat bulunamadı",
 rFalse: "yanlış beraberlik: referansa göre {0} mat edebilir, ama beraberlik ilan edildi",
 rContra: "çelişki: arama, referansın imkânsız dediği bir mat buldu",
 hSource: "Kaynak",
 kSet: "küme",
 kId: "satır",
 lbCopy: "FEN’i kopyala",
 lbCopied: "Kopyalandı",
 openEditor: "Lichess tahta düzenleyicisi",
 openGame: "Lichess’teki oyun",
 askCha: "chasolver’a sor",
 lbClose: "Kapat",
 lbPrev: "Önceki",
 lbNext: "Sonraki",
 lbPos: "{0} / {1}",
 badFen: "Bu satır geçerli bir FEN değil: {0}",
 badNec: "Bu denetimler zorunlu şartlardır: birini bozan satır kesinlikle geçerli bir pozisyon değildir; hepsinden geçmek ise geçerliliği kanıtlamaz.",
 bad_syntax: "FEN’in yazımı bozuk ({0}).",
 sx_fields: "taş dizilimi ve sıra alanı gerekli",
 sx_nranks: "8 yerine {0} yatay var",
 sx_rankw: "{0}. yatayda tam 8 kare yok",
 sx_char: "tanınmayan taş harfi “{0}”",
 sx_side: "sıra alanı “{0}”; w ya da b olmalı",
 sx_epf: "geçerken alma alanı “{0}”",
 sx_num: "sayı alanı “{0}”",
 sx_castling: "rok alanı “{0}”",
 bad_kings: "her tarafta tam bir şah olmalı (Beyaz {0}, Siyah {1}).",
 bad_pawnrank: "ilk ya da son yatayda piyon var ({0}).",
 bad_pawns: "{0} tarafında {1} piyon var; en fazla 8 olabilir.",
 bad_pieces: "{0} tarafında {1} taş var; en fazla 16 olabilir.",
 bad_promo: "{0} tarafında başlangıç takımından (bir vezir, iki kale, iki at, her renkte bir fil) {1} fazla taş var; bunları ancak terfi açıklar, ama yalnızca {2} piyonu eksik.",
 bad_captures: "{0} piyonları kendi sütunlarında değil: her biri ayrı bir sütundan gelmek için en az {1} alma gerekiyor, ama karşı taraftan yalnızca {2} taş eksik.",
 bad_oppcheck: "sırası olmayan taraf şah altında; yan yana duran iki şah da bu sayılır.",
 bad_checks1: "bu şah son hamleden gelmiş olamaz: karşı tarafın her hamlesi geri alınınca şah yine tehdit altında kalıyor ya da hamle tahtada olmayan bir taşı istiyor.",
 bad_checks2: "karşı tarafın tek bir son hamlesi bu çifte şahı veremez.",
 bad_checks3: "aynı anda {0} taş şah çekiyor; tek bir hamle ikiden fazlasını veremez.",
 bad_castle960: "bu rok hakları Chess960 istiyor (bir şah ya da rok kalesi standart karesinde değil): motor ayarlarında Chess960’ı işaretle.",
 lbl960: "Chess960",
 lbl960id: "başlangıç pozisyonu",
 c960Note: "Rok Chess960’ın kurallarıyla. Bu numaralı başlangıç pozisyonu (0–959; 518 standart olanı) şahın ve kalelerin sütunlarını tahtanın rok düğmelerine ve Başlangıç düğmesine verir; bir FEN kendi sütunlarını getirir (en dıştaki kaleler için KQkq ya da kalelerin sütun harfleri). İşaretli değilken rok standart satrancınki. Motorlara yeni bir şey gerekmiyor: bir kale kilitte tahtada ancak yanındaki her kareyi kendi piyonu, atı, kalesi ya da veziri tutuyorsa kalabilir, şahı asla değil; böyle bir kale hiçbir zaman rok yapamaz (Chess960’ın bütün rok dizilişlerinde denendi). Hızlı sürüm kilitte hiç kale bırakmaz.",
 bk_syntax: "yazım",
 bk_kings: "şah sayısı",
 bk_pawnrank: "kenar yatayda piyon",
 bk_material: "materyal sayımı",
 bk_oppcheck: "sırası olmayan taraf şah altında",
 bk_check: "imkânsız şah",
 bk_castle: "rok",
 white: "Beyaz",
 black: "Siyah",
 res0: "oyun sürüyor",
 res1: "Beyaz mat etti",
 res2: "Siyah mat etti",
 res3: "pat",
 res4: "75 hamle kuralı",
 res5: "beşli tekrar",
 res6: "ölü pozisyon",
 secPgn: "Oyunlar",
 pgnSub: "Her oyun tahtanın yanındaki motor ayarlarıyla hamle hamle yeniden oynanır: sürümü, tam sürümde hamle ve tekrar kuralları (hızlı sürüm oyunu FIDE’nin 75 hamlesinde ve beşli tekrarda bitirir) ve kutusu işaretliyse ya da <code>Variant</code> etiketi öyle diyorsa Chess960. Her hamleden sonra talep gerektirmeyen bitişlere bu sırayla bakılır: mat, pat, hamle kuralı, tekrar kuralı ve ölü pozisyon. İlk karşılaşılan, hakemin oyunu bitirdiği yerdir; ondan sonra oynanan hamlelerin üstü çizilir. Hiçbiri gelmezse son pozisyon bayrak düşüşü olarak değerlendirilir: bayrağı düşen, Result etiketindeki kaybedendir (terk de aynı biçimde değerlendirilir); sonuç berabere ya da <code>*</code> ise sırası gelen taraftır. Mateless her hamleden sonra taraf başına bir bayrak da tutar: bir tarafın mat edemeyeceği ispatlanınca oyunun geri kalanında da öyle kalır. Yapıştırılan oyunlar yazıldıkça, bir ayar değişince de yeniden oynanır (20 oyuna kadar; bir dosyanın oyunları düğmeyi bekler).",
 pgnH: "Bir oyunu oynat (PGN)",
 pgnHow: "Bir oyun nasıl oynatılır",
 pcol_g: "doğru",
 pcol_y: "geç",
 pcol_r: "yanlış",
 pcol_n: "hatalı ya da değerlendirilemez",
 ph_g: "Doğru sonuç",
 ph_y: "Geç bitmiş: sonuç doğru, ama hakem oyunu daha önce bitiriyor",
 ph_r: "Yanlış sonuç",
 ph_nErr: "Hatalı PGN",
 ph_nOpen: "Yarım kalmış: değerlendirilecek bir şey yok",
 pgnRes: "PGN sonucu: {0}{1} · doğrusu: {2}",
 pd_open: "Oyun yarım bırakılmış (<code>*</code>) ve hiçbir kural onu bitirmiyor: değerlendirilecek bir şey yok.",
 pd_drawn: "Herhangi bir kural oyunu bitirmeden önce anlaşma ya da taleple berabere bitmiş: hakemin düzelteceği bir şey yok.",
 navAt: "{0} sonrası · {1}/{2}. yarım hamle",
 navStart: "başlangıç · {0} yarım hamle",
 navEnd: "kuralların bitirdiği yer",
 navJudged: "yargılanan pozisyon",
 pgnHPaste: "PGN",
 pgnDropBig: "PGN dosyalarını buraya bırak ya da seçmek için tıkla",
 pgnDropSmall: "Bir dosyada istediğin kadar oyun olabilir. Yorumlar, varyantlar ve NAG’ler atlanır; <code>FEN</code> ve <code>Variant</code> etiketleri okunur. Chess960 da olur: rok <code>O-O</code> / <code>O-O-O</code> diye yazılır, FEN etiketi de hakları KQkq ya da Shredder sütun harfleriyle verebilir.",
 pgnGo: "{0} oyunu yeniden oynat",
 pgnGo1: "1 oyunu yeniden oynat",
 pgnGo0: "Yeniden oynatmak için PGN ekle",
 pgnN: "{0} oyun",
 pgnProg: "{0} / {1} oyun · saniyede {2}",
 pgnDone: "{0} oyun {1} içinde yeniden oynandı.",
 pgnDone1: "{0} oyun {1} içinde yeniden oynandı.",
 pgnStopped: "{1} oyunun {0} tanesinden sonra durduruldu.",
 pgnFilt: "göster",
 pgnFiltAll: "bütün oyunlar",
 pgnExp: "games.csv indir",
 pgnThCat: "bulgu",
 pgnThN: "oyun",
 pgnThGame: "oyun",
 pgnThPlayers: "oyuncular",
 pgnThRes: "sonuç",
 pgnThTerm: "bitiş nedeni",
 pgnThPlies: "yarım hamle",
 pgnThEnd: "kuralların bitirdiği yer",
 pgnThExtra: "sonrasında",
 pgnThRight: "doğru sonuç",
 pc_ok: "kuralların bitirdiği yerde bitmiş",
 pc_lateDP: "ölü pozisyondan sonra oynanmış",
 pc_lateRule: "bir hamle sınırı ya da tekrar bitirdikten sonra oynanmış",
 pc_wrongtm: "süreden ya da terkle kazanılmış, berabere olmalıydı",
 pc_wrongres: "sonuç son pozisyonla uyuşmuyor",
 pc_drawn: "anlaşma ya da taleple berabere (değerlendirilmedi)",
 pc_open: "bitmemiş (*)",
 pc_illegal: "yasadışı ya da belirsiz hamle",
 pc_unread: "okunamayan ya da desteklenmeyen",
 perr_illegal: "{0}. yarım hamle ({1}) bu pozisyonda yasal değil.",
 perr_ambiguous: "{0}. yarım hamle ({1}) birden fazla yasal hamleye uyuyor.",
 perr_aftermate: "{0}. yarım hamle ({1}) oyun zaten bittikten sonra geliyor.",
 perr_badstart: "Başlangıç FEN’i geçerli değil: {0}",
 perr_variant: "“{0}” varyantı desteklenmiyor.",
 perr_parse: "Hiç hamle okunamadı.",
 pd_late: "Kurallar bu oyunu {0} hamlesinden sonra bitiriyor: {1}. Ondan sonra {2} yarım hamle daha oynanmış.",
 pd_lateStart: "Kurallar bu oyunu daha başlangıç pozisyonunda bitiriyor: {0}. Ondan sonra {1} yarım hamle oynanmış.",
 pd_here: "Oyun kuralların bitirdiği yerde, {0} hamlesinden sonra bitmiş: {1}.",
 pd_hereStart: "Oyun başlangıç pozisyonunda zaten bitmiş: {0}.",
 pd_startShort: "başlangıç",
 pd_endFirst: "Kurallar oyunu zaten {0} hamlesinden sonra bitirmişti: {1}.",
 pd_final: "Daha önce bir bitiş gelmedi; son pozisyon, {0} tarafının bayrağı düşmüş gibi değerlendirildi: {1}.",
 pd_known: "{0} tarafının mat edemeyeceği oyunun daha önceki bir anında ispatlanmıştı; yeni arama gerekmedi.",
 pk_players: "oyuncular",
 pk_res: "PGN sonucu",
 pk_right: "doğru sonuç",
 pk_moves: "Hamleler",
 secEngine: "Bu sayfadaki motor",
 engineNote: "<code>mateless.js</code>, burada çalıştığı haliyle ({0} bayt): bir referans tahta, materyal testi, kilit dedektörü, Domino araması ve bir oyunun hamle hamle tuttuğu taraf başına bir bayrak. Aynı motor, Rust çevirisi ve WebAssembly derlemesiyle birlikte repoda.",
 engineNote2: "Tam sürümün motoru, burada çalıştığı haliyle ({0} bayt): kilit dedektöründe önü açık piyon çiftleri, kutulu at, kale ve vezirler, ikiz filler, pat bekçisi, piyon şahı tohumu, hamlesiz rakip ve zorunlu adım, mat bulmadan başarısız olan bir Domino aramasından sonra hamle hamle hamlesiz rakip ve aramanın ikinci bir kademesi ve istenirse hamle ve tekrar kuralları (hamle kuralında saatle sınırlı arama) olan <code>mateless.js</code>. Reponun <code>second-version</code> dalında derleniyor; oradaki Rust çevirisi ve WebAssembly derlemesi, kurallar dahil, düğüm sayılarına kadar aynı cevapları veriyor. 3. kapı onda yok: bu sayfanın kendisinin, oyun sonrası analiz için.",
 foot: "Mateless ispatı olmadan hiçbir zaman beraberlik demez: ispatlayamadığı pozisyon galibiyete düşer ve oyundan sonra tam bir çözücüye kalır. Hükümleri chasolver’ın etiketlerine, binlerce oyunda düşen her bayrak da chasolver’ın tam analizine karşı denetlendi; hiç yanlış beraberlik çıkmadı. MIT Lisansı, © 2026 Cüneyt İnan. Kaynak, Rust çevirisi ve veri: <a href=\"" + REPO + "\">github.com/cuneytinann/Mateless</a>. Lichess verisi: Miguel Ambrona’nın <a href=\"" + UNFAIR + "\">chasolver.org/unfair-games</a> sayfası.",
}};
var lang = 'en';
function T(k) { var v = DICT[lang][k]; return v === undefined ? DICT.en[k] : v }
function F(k) { var A = arguments; return T(k).replace(/\{(\d+)\}/g, function (_, i) { return A[+i + 1] }) }
function num(x) { return Number(x).toLocaleString(lang == 'tr' ? 'tr-TR' : 'en-US') }
function dec(x, f) { return Number(x).toLocaleString(lang == 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: f, maximumFractionDigits: f }) }
function nodes(n) { return n === 1 ? T('node1') : F('nodesN', num(n)) }
function dur(secs) { return secs < 1 ? num(Math.round(secs * 1000)) + ' ms' : dec(secs, secs < 10 ? 1 : 0) + (lang == 'tr' ? ' sn' : ' s') }
function us(ms) { var u = ms * 1000; return u < 10 ? dec(u, 1) : num(Math.round(u)) }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }
function pct(x, y) { return y ? dec(100 * x / y, 2) + '%' : '—' }
function sideName(g) { return g ? T('white') : T('black') }
/* the reason an invalid line was set aside, in words; p is what readFen left in badReason: the
   engine's error and its detail (fromFen), or castle960 */
function badText(p) {
  if (!p) return F('bad_syntax', '');
  var a = p.a || [];
  if (p.k == 'syntax') return F('bad_syntax', F('sx_' + a[0], esc(a[1]), a[2]));
  if (p.k == 'pawns' || p.k == 'pieces' || p.k == 'promo' || p.k == 'captures') return F('bad_' + p.k, sideName(a[0] == 'w' ? 1 : 0), num(a[1]), num(a[2]));
  if (p.k == 'kings' || p.k == 'pawnrank') return F('bad_' + p.k, num(a[0]), num(a[1]));
  if (p.k == 'checks') return a[0] > 2 ? F('bad_checks3', num(a[0])) : T(a[0] == 2 ? 'bad_checks2' : 'bad_checks1');
  return T('bad_' + p.k) }
/* the short group a reason is counted under in the summary and on the cards */
function bkOf(k) { return { syntax: 'bk_syntax', kings: 'bk_kings', pawnrank: 'bk_pawnrank', pawns: 'bk_material', pieces: 'bk_material',
  promo: 'bk_material', captures: 'bk_material', oppcheck: 'bk_oppcheck', checks: 'bk_check', castle960: 'bk_castle' }[k] || 'bk_syntax' }

/* ═══════════════════════════════ verdicts in words ═══════════════════════════════ */
/* outcome: what the arbiter established, with no reference involved */
function outcome(r) { return !r ? 'bad' : r.draw ? 'draw' : r.reason == 'mate' ? 'mate' : 'open' }
/* the colour class of an outcome */
function kind(o) { return o == 'draw' ? 'k-draw' : o == 'mate' ? 'k-win' : o == 'open' ? 'k-open' : 'k-bad' }
/* the result as a chess score: White's flag fell (side 1), so a win is Black's, 0–1 */
function score(r) { return r.draw ? '½–½' : r.side ? '0–1' : '1–0' }
/* the result in words */
function verdictWords(r) { return r.draw ? T(r.dead ? 'v_dead' : 'v_draw') : F('v_win', sideName(1 - r.side)) }
function reasonOf(r) { return r ? r.reason : 'bad' }

/* ═══════════════════════════════ board ═══════════════════════════════ */
function sqName(i) { return 'abcdefgh'.charAt(i % 8) + (1 + (i >> 3)) }
/* flag: the side whose flag fell (1 White, 0 Black) gets its king's square marked; big: coordinates */
function drawBoard(fen, flag, big) {
  var board = String(fen).split(/\s+/)[0], sq = new Array(64).fill(0), rk = 7, fl = 0, k, ch, ty, out = '';
  for (k = 0; k < board.length; k++) { ch = board[k];
    if (ch == '/') { rk--; fl = 0 } else if (ch >= '1' && ch <= '8') { fl += +ch }
    else { ty = VAL[ch.toLowerCase()]; if (ty && rk >= 0 && fl < 8) sq[rk * 8 + fl] = ty * 2 + (ch == ch.toUpperCase() ? 1 : 0); fl++ } }
  for (rk = 7; rk >= 0; rk--) for (fl = 0; fl < 8; fl++) { var u = rk * 8 + fl, p = sq[u], cls = ((fl + rk) % 2) == 0 ? 'd' : 'l';
    if (p) cls += (p & 1) ? ' w' : ' b';
    if (p >> 1 == 5 && (p & 1) === flag) cls += ' fk';
    out += '<i class="' + cls + '">' + (p ? GLYPH[p >> 1] + '︎' : '') +
      (big && fl == 0 ? '<s class="rk">' + (rk + 1) + '</s>' : '') + (big && rk == 0 ? '<s class="fl">' + 'abcdefgh'.charAt(fl) + '</s>' : '') + '</i>' }
  return '<div class="bd' + (big ? ' big' : '') + '" role="img" aria-label="' + esc(board) + '">' + out + '</div>' }
var editor = function (f) { return 'https://lichess.org/editor/' + f.replace(/ /g, '_') };
/* chasolver's page, asked whether the flagged side's opponent can mate */
var askCha = function (f, side) { return '#chasolver?fen=' + encodeURIComponent(f) + '&side=' + (side ? 'black' : 'white') };
/* the limits: whole numbers, the ply ceiling 1 to 1,500, the node budget 1 to 1,000,000,000 */
var LIM = { ply: [1, 1500, 3], bud: [1, 1000000000, 10],
            g2p: [1, 1500, 9], g2b: [1, 1000000000, 5000], g3p: [1, 1500, 150], g3b: [1, 1000000000, 5000000] };
var LIM_IDS = ['ply', 'bud', 'g2p', 'g2b', 'g3p', 'g3b'];
function limitOf(id) { var L = LIM[id], v = Math.floor(+$(id).value); return v >= L[0] ? Math.min(v, L[1]) : v === v && $(id).value !== '' ? L[0] : L[2] }
function ply() { return limitOf('ply') } function bud() { return limitOf('bud') }
/* the engine's options for a proof: the second version's rules, and a game's history for the repetition rule */
function rulesOf(hist) { return VER === 2 ? { moveRule: RULE, repetition: REPN, history: hist || null } : {} }
function say(s) { $('stat').innerHTML = s }

/* ═══════════════════════════════ input: pasted lines and files ═══════════════════════════════ */
var LABS = ['WB', 'W-', '-B', '--'], labSel = { WB: 1, 'W-': 1, '-B': 1, '--': 1 };
var files = [], fileSeq = 0;
function sideOf(fen) { return (String(fen).split(/\s+/)[1] || 'w') == 'w' ? 1 : 0 }
/* the reference's answer for the side g whose flag fell: can g's opponent mate?
   g=1 (White's flag) → can Black mate → the label's second letter; g=0 → its first letter */
function refDraw(lab, g) { return lab.charAt(g ? 1 : 0) == '-' }
function parsePaste() {
  var lines = $('fen').value.split(/\r?\n/), out = [], i, L, m;
  for (i = 0; i < lines.length; i++) { L = lines[i].trim();
    if (!L || L.charAt(0) == '#') continue;
    m = L.match(/^(WB|W-|-B|--)[ \t]+(\S.*)$/);
    out.push({ set: 'pasted', id: 'pasted:' + (i + 1), fen: m ? m[2].trim() : L, lab: m ? m[1] : undefined }) }
  return out }
function parseTXT(text, f) {
  var lines = text.split(/\r?\n/), out = [], bad = 0, i, L, m;
  for (i = 0; i < lines.length; i++) { L = lines[i].trim();
    if (!L || L.charAt(0) == '#') continue;
    m = L.match(/^(WB|W-|-B|--)[ \t]+(\S.*)$/);
    if (!m) { bad++; continue }
    out.push({ set: f.set, id: f.set + ':' + (out.length + 1), fen: m[2].trim(), lab: m[1], file: f }) }
  return { rows: out, bad: bad, head: '' } }
function looksTXT(text) {
  var lines = text.split(/\r?\n/), i, L;
  for (i = 0; i < lines.length && i < 400; i++) { L = lines[i].trim();
    if (!L || L.charAt(0) == '#') continue;
    return /^(WB|W-|-B|--)[ \t]/.test(L) }
  return false }
function parseCSV(text, f) {
  var lines = text.split(/\r?\n/), head = lines[0].split(',').map(function (s) { return s.trim() }),
      fi = head.indexOf('fen'), gi = head.indexOf('gameId'), li = head.indexOf('label');
  if (fi < 0) fi = head.length - 1;
  var out = [], bad = 0;
  for (var i = 1; i < lines.length; i++) { if (!lines[i].trim()) continue;
    var col = lines[i].split(','); if (col.length < head.length || !col[fi]) { bad++; continue }
    var o = { set: f.set, id: gi >= 0 ? col[gi] : f.set + ':' + i, fen: col[fi].trim(), file: f };
    if (li >= 0 && LABS.indexOf((col[li] || '').trim()) >= 0) o.lab = col[li].trim();
    out.push(o) }
  return { rows: out, bad: bad, head: head.join(',') } }
function addFiles(list) {
  var pending = list.length;
  if (!pending) return;
  say(F('fReading', esc(Array.prototype.map.call(list, function (f) { return f.name }).join(', '))));
  Array.prototype.forEach.call(list, function (file) {
    file.text().then(function (txt) {
      var base = file.name.replace(/\.(csv|txt)$/i, ''), set = base, n = 2;
      while (files.some(function (x) { return x.set === set })) set = base + ' (' + (n++) + ')';
      var f = { key: ++fileSeq, name: file.name, set: set, rows: [], bad: 0, labs: 0, ref: 'none' };
      var P = (/\.txt$/i.test(file.name) || looksTXT(txt)) ? parseTXT(txt, f) : parseCSV(txt, f);
      f.rows = P.rows; f.bad = P.bad;
      f.rows.forEach(function (r) { if (r.lab) f.labs++ });
      /* chasolver's unfair games (and the missed-draw downloads of this page) are draws by construction */
      if (!f.labs && (/(^|,)lastMove(,|$)/.test(P.head) || /chasolver|unfair|missed-draw/i.test(file.name))) f.ref = 'draw';
      files.push(f);
      if (!--pending) { say(''); inputChanged() }
    }).catch(function (err) { say(F('fFail', esc(file.name), esc(err.message))); if (!--pending) inputChanged() })
  }) }
function renderFiles() {
  var h = '';
  files.forEach(function (f) {
    h += '<li><span class="fname">' + esc(f.name) + '</span><span class="fmeta">' + F('fRows', num(f.rows.length)) +
       (f.bad ? '; ' + F('fBad', num(f.bad)) : '') + '</span><span class="fref">' +
       (f.labs ? T('fLabels') : '<label>' + T('fRef') + ' <select data-fk="' + f.key + '"><option value="none"' + (f.ref == 'none' ? ' selected' : '') + '>' +
         T('fRefNone') + '</option><option value="draw"' + (f.ref == 'draw' ? ' selected' : '') + '>' + T('fRefDraw') + '</option></select></label>') +
       '</span><button class="x" data-rm="' + f.key + '" aria-label="' + esc(F('fRemove', f.name)) + '" title="' + esc(F('fRemove', f.name)) + '">×</button></li>' });
  if (files.length > 1) h += '<li class="clr"><button class="link" id="clrall">' + T('fClear') + '</button></li>';
  $('flist').innerHTML = h;
  if ($('clrall')) $('clrall').onclick = function () { if (busy) return; files = []; inputChanged() };
}
$('flist').addEventListener('click', function (ev) {
  var k = ev.target.getAttribute && ev.target.getAttribute('data-rm'); if (!k || busy) return;
  files = files.filter(function (f) { return f.key != k }); inputChanged() });
$('flist').addEventListener('change', function (ev) {
  var k = ev.target.getAttribute && ev.target.getAttribute('data-fk'); if (!k) return;
  files.forEach(function (f) { if (f.key == k) f.ref = ev.target.value }); inputChanged() });

function allRows() { var r = parsePaste(); files.forEach(function (f) { r = r.concat(f.rows) }); return r }
function expand(src) {
  var two = $('bothdir').checked, out = [];
  src.forEach(function (r) {
    if (r.lab) {
      if (!labSel[r.lab]) return;
      if (two) { [1, 0].forEach(function (g) { out.push({ set: r.set, id: r.id + (g ? '/w' : '/b'), fen: r.fen, lab: r.lab, g: g, draw: refDraw(r.lab, g), rs: 'lab' }) }) }
      else out.push({ set: r.set, id: r.id, fen: r.fen, lab: r.lab, draw: refDraw(r.lab, sideOf(r.fen)), rs: 'lab' });
      return }
    if (r.file && r.file.ref == 'draw') out.push({ set: r.set, id: r.id, fen: r.fen, draw: true, rs: 'file' });
    else out.push({ set: r.set, id: r.id, fen: r.fen }) });
  return out }
function workset() {
  var rows = allRows(), a = +$('rowA').value | 0, b = +$('rowB').value | 0, n = rows.length;
  if (a < 1) a = 1; if (b < 1 || b > n) b = n;
  return b < a ? [] : expand(rows.slice(a - 1, b)) }
function labBar(rows) {
  var have = {}, any = 0;
  rows.forEach(function (r) { if (r.lab) { have[r.lab] = (have[r.lab] || 0) + 1; any++ } });
  $('labrow').classList.toggle('hide', !any);
  $('assumeBoth').classList.toggle('hide', !any);
  if (!any) return;
  var h = '';
  LABS.forEach(function (L) { if (!have[L]) return;
    h += '<label title="' + esc(T('lab_' + L)) + '"><input type="checkbox" class="labf" value="' + L + '"' + (labSel[L] ? ' checked' : '') +
       '> <code>' + L + '</code> ' + num(have[L]) + '</label>' });
  $('labs').innerHTML = h }
$('labs').addEventListener('change', function (ev) {
  if (ev.target.classList.contains('labf')) { labSel[ev.target.value] = ev.target.checked ? 1 : 0; refreshCount() } });
function refreshCount() {
  if (busy) return;
  var W = workset(), n = W.length, g = $('go'), p = 0, k;
  for (k = 0; k < n; k++) if (W[k].set === 'pasted') p++;
  g.textContent = n === 1 ? T('go1') : n ? F('goN', num(n)) : T('go0');
  g.disabled = !n;
  /* say where the count comes from whenever pasted lines and files are judged together */
  $('split').textContent = p && p < n ? F('goSplit', num(p), num(n - p)) : '' }
/* a Lichess timeout from chasolver's unfair games (game ijyj0mHa) */
var EXAMPLE = '# ijyj0mHa: {0}\n5b2/p7/Pp3k2/1Pp1pBp1/2P1P1P1/5K2/8/8 w - -';
$('example').onclick = function () { if (busy) return; $('fen').value = EXAMPLE.replace('{0}', T('exNote')); $('fen').focus(); labBar(allRows()); refreshCount() };
function inputChanged() { renderFiles(); labBar(allRows()); refreshCount() }
var pasteT = 0;
$('fen').addEventListener('input', function () { clearTimeout(pasteT); pasteT = setTimeout(function () { labBar(allRows()); refreshCount() }, 150) });
/* On leaving the box, a FEN the engine put right (castling rights the board does not allow, an en
   passant square no last move left, the move counters) is written as the engine reads it. */
$('fen').addEventListener('blur', function () {
  var lines = this.value.split(/\r?\n/), changed = false, i, t, m, r;
  for (i = 0; i < lines.length; i++) { t = lines[i].trim();
    if (!t || t.charAt(0) == '#') continue;
    m = t.match(/^(WB|W-|-B|--)([ \t]+)(\S.*)$/); r = E.fromFen(m ? m[3] : t);
    if (r.error || !r.fixed.length) continue;
    lines[i] = (m ? m[1] + m[2] : '') + r.fen; changed = true }
  if (changed) { this.value = lines.join('\n'); inputChanged() } });
$('fen').addEventListener('keydown', function (ev) { if (ev.key == 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); if (!$('go').disabled) go() } });
['rowA', 'rowB', 'bothdir'].forEach(function (id) { $(id).addEventListener('input', refreshCount); $(id).addEventListener('change', refreshCount) });
var dropEl = $('drop'), fileEl = $('file');
dropEl.onclick = function () { if (!busy) fileEl.click() };
dropEl.onkeydown = function (ev) { if (ev.key == 'Enter' || ev.key == ' ') { ev.preventDefault(); if (!busy) fileEl.click() } };
fileEl.onchange = function () { if (fileEl.files.length) addFiles(fileEl.files); fileEl.value = '' };
dropEl.ondragover = function (ev) { ev.preventDefault(); dropEl.classList.add('over') };
dropEl.ondragleave = function () { dropEl.classList.remove('over') };
dropEl.ondrop = function (ev) { ev.preventDefault(); dropEl.classList.remove('over');
  if (!busy && ev.dataTransfer.files.length) addFiles(ev.dataTransfer.files) };

/* ═══════════════════════════════ running ═══════════════════════════════ */
var results = null, busy = false, cancel = false, page = 0;
function lock(on) { busy = on; cancel = false;
  ['ver', 'eng', 'lockonly', 'ply', 'bud', 'g2p', 'g2b', 'g3on', 'rowA', 'rowB', 'bothdir', 'fen', 'example', 'edGo'].forEach(function (id) { $(id).disabled = on });
  $('g3p').disabled = $('g3b').disabled = on || !$('g3on').checked;
  Array.prototype.forEach.call(ROOT.querySelectorAll('input[name=mrule],input[name=mrep]'), function (x) { x.disabled = on });
  Array.prototype.forEach.call(ROOT.querySelectorAll('.labf,#flist select,#flist button'), function (x) { x.disabled = on });
  dropEl.classList.toggle('off', on);
  var g = $('go'); g.classList.toggle('stop', on);
  if (on) { g.textContent = T('goStop'); g.disabled = false } else refreshCount() }
function runBatch(work, P, B, done) {
  $('bar').classList.toggle('hide', work.length < 2);
  var res = new Array(work.length), i = 0, T0 = 0, W = wasmNow();
  /* time-sliced: at least one position, then yield after ~50 ms, so Stop and the progress bar stay live */
  function chunk() {
    if (!T0) T0 = performance.now();
    var until = performance.now() + 50;
    do { res[i] = judgeIn(W, work[i].fen, P, B, work[i].g); work[i].bad = res[i] ? null : badReason; i++ } while (i < work.length && !cancel && performance.now() < until);
    var secs = (performance.now() - T0) / 1000, r = i / Math.max(secs, .001);
    $('barf').style.width = (100 * i / work.length) + '%';
    say(F('sProg', num(i), num(work.length), num(r < 10 ? r.toFixed(1) : Math.round(r)), num(Math.round((work.length - i) / Math.max(r, .01)))));
    if (i < work.length && !cancel) setTimeout(chunk, 0);
    else { $('bar').classList.add('hide'); done(i < work.length ? res.slice(0, i) : res, (performance.now() - T0) / 1000, i < work.length) }
  }
  setTimeout(chunk, 20) }
function go() {
  if (PGN.busy) return;
  if (busy) { cancel = true; return }
  var work = workset(); if (!work.length) return;
  var P = ply(), B = bud(); readDeep();
  results = null; showResults();
  lock(true);
  ready(function () { runBatch(work, P, B, function (res, secs, stopped) { finish(work, res, secs, P, B, stopped) }) }) }
$('go').onclick = go;
/* One position's proof, timed: browsers round their clock to ~0.1 ms and the first call pays for the
   JIT, so the proof is repeated for ~30 ms and the time divided by the number of runs. */
function warmTime(w, P, B, r) {
  /* in the language the verdict was given in: a position mateless.js judged for WebAssembly (judgeW()'s
     castling lines) is timed in mateless.js too */
  var X = r && r.wasm ? WASMS[results.ver] || E : E, setup = X.fromFen(w.fen); if (setup.error) return null;
  var pos = setup.position, g = w.g === 0 || w.g === 1 ? w.g : (pos.side === X.WHITE ? 1 : 0), flagged = g ? X.WHITE : X.BLACK, lim = Object.assign({ maxPly: P, budget: B }, deepOf(), rulesOf(null));
  try { return timed(LOCKONLY ? function (k) { for (var i = 0; i < k; i++) X.lockCannotMate(pos, flagged) }
                              : function (k) { for (var i = 0; i < k; i++) prove(pos, flagged, lim, X) }) }
  finally { if (pos.free) pos.free() } }
/* the time of one call of block(k)'s k: blocks of calls between two readings of the clock; the first
   ~15 ms only warm the JIT up */
function timed(block) {
  var t0 = performance.now(), k = 1, n = 0, t;
  while (performance.now() - t0 < 15 && k < 1 << 16) { block(k); k *= 2 }
  t0 = performance.now();
  do { block(k); n += k; t = performance.now() - t0 } while (t < 40);
  return t / n }
function finish(work, res, secs, P, B, stopped) {
  results = { rows: work.slice(0, res.length), total: work.length, res: res, secs: secs, P: P, B: B, D: DT, stopped: stopped, ver: VER, lockOnly: LOCKONLY, rule: VER === 2 ? RULE : 0, rep: VER === 2 ? REPN : 0,
              lang: wasmNow() ? 'wasm' : 'js' };
  page = 0; filt = { show: '', set: '', why: '' }; renderBrowse.touched = false;
  lock(false);
  showResults() }
function showResults() {
  if (!results) { $('solo').classList.add('hide'); $('out').classList.add('hide'); return }
  var R = results, single = R.total === 1 && R.res.length === 1, s;
  if (R) DT = R.D || [];
  if (single) {
    $('out').classList.add('hide'); $('solo').classList.remove('hide');
    $('solo').innerHTML = detailHTML(0);
    s = R.res[0] ? F('sDone1', us(R.res[0].warm === undefined ? (R.res[0].warm = warmTime(R.rows[0], R.P, R.B, R.res[0])) : R.res[0].warm)) : '';
  } else {
    $('solo').classList.add('hide'); $('solo').innerHTML = '';
    $('out').classList.remove('hide');
    renderBatch();
    s = (R.stopped ? F('sStopped', num(R.res.length), num(R.total)) + ' ' : '') +
      F('sDone', num(R.res.length), dur(R.secs), us(R.secs * 1000 / Math.max(R.res.length, 1)));
  }
  if (s && R.ver === 2) s += T('verTag');
  if (s && R.lockOnly) s += T('lockTag');
  if (s) s += R.lang === 'wasm' ? T('wasmTag') : T('jsTag');
  say(s) }

/* against the reference, when there is one: draw means the flagged side's opponent cannot mate */
function refCat(w, r) {
  if (!r || w.draw === undefined) return '';
  var o = outcome(r);
  if (w.draw) return o == 'draw' ? 'ok' : o == 'open' ? 'miss' : 'contra';
  return o == 'draw' ? 'false' : o == 'mate' ? 'ok' : 'okd' }

/* ═══════════════════════════════ batch report ═══════════════════════════════ */
var filt = { show: '', set: '', why: '' };
var DRAW_REASONS = ['material', 'lock', 'domino', 'stalemate'], WIN_REASONS = ['mate', 'open'];
function renderBatch() {
  var R = results.res, W = results.rows, n = R.length, k, o, c;
  var why = {}, rc = { ok: 0, okd: 0, miss: 0, contra: 0, false: 0 }, mx = {}, refN = 0, stop = { horizon: 0, budget: 0 }, draws = 0, dead = 0, bad = 0;
  for (k = 0; k < n; k++) { var x = reasonOf(R[k]); why[x] = (why[x] || 0) + 1; o = outcome(R[k]);
    if (o == 'bad') bad++;
    if (o == 'draw') { draws++; if (R[k].dead) dead++ }
    if (o == 'open') stop[R[k].why] = (stop[R[k].why] || 0) + 1;
    c = refCat(W[k], R[k]); if (c) { refN++; rc[c]++; mx[(W[k].draw ? 'd' : 'w') + o] = (mx[(W[k].draw ? 'd' : 'w') + o] || 0) + 1 } }
  var judged = n - bad;
  /* the composition bar, then the reasons grouped by result */
  var seg = function (r) { return why[r] ? '<span class="r-' + r + '" style="flex:' + why[r] + '" title="' + esc(T('rs_' + r) + ': ' + num(why[r])) + '"></span>' : '' };
  var h = '<div class="obar">' + DRAW_REASONS.concat(WIN_REASONS, ['bad']).map(seg).join('') + '</div>';
  var key = function (r) { if (!why[r]) return '';
    return '<div class="ok1"><span class="sw r-' + r + '"></span><span><b>' + num(why[r]) + '</b> <span class="dim small">' + pct(why[r], judged) + '</span></span>' +
      '<span class="ol">' + T('rs_' + r) + '</span><p>' + (r == 'open' && results.lockOnly ? T('rd_openL') : T('rd_' + r) + (r == 'open' ? ' (' + T('thHor') + ' ' + num(stop.horizon || 0) + ', ' + T('thBud') + ' ' + num(stop.budget || 0) + ')' : '')) + '</p></div>' };
  if (draws) h += '<p class="group">' + T('gDraws') + '</p><div class="okey">' + DRAW_REASONS.map(key).join('') + '</div>';
  if (why.mate || why.open) h += '<p class="group">' + T('gWins') + '</p><div class="okey">' + WIN_REASONS.map(key).join('') + '</div>';
  if (draws) h += '<p class="note">' + F('deadOf', num(dead), num(draws)) + '</p>';
  if (bad) { var bk = {}, bko = [];
    for (k = 0; k < n; k++) if (!R[k] && W[k].bad) { var g = bkOf(W[k].bad.k); if (!bk[g]) { bk[g] = 0; bko.push(g) } bk[g]++ }
    h += '<p class="note warn">' + F('sBadN', num(bad), bko.map(function (g) { return T(g) + ' ' + num(bk[g]) }).join(', ')) + '</p>' }
  $('outcome').innerHTML = h;
  /* reference */
  var rb = '';
  if (refN) {
    rb = '<p class="dim small">' + F('refIntro', num(refN), num(judged)) + '</p><div class="scroll"><table class="mx"><tr><th></th>' +
       '<th>' + T('mxDraw') + '</th><th>' + T('mxMate') + '</th><th>' + T('mxOpen') + '</th></tr>' +
       '<tr><th class="lf">' + T('mxRefDraw') + '<small>' + T('mxRefDrawS') + '</small></th>' + cell('ok', mx.ddraw, T('kOk')) + cell('contra', mx.dmate, T('kContra')) + cell('miss', mx.dopen, T('kMiss')) + '</tr>' +
       '<tr><th class="lf">' + T('mxRefWin') + '<small>' + T('mxRefWinS') + '</small></th>' + cell('false', mx.wdraw, T('kBad')) + cell('ok', mx.wmate, T('kOk')) + cell('okd', mx.wopen, T('kOkDef')) + '</tr></table></div>';
    rb += '<p class="note ' + (rc.false ? 'bad' : 'good') + '">' + (rc.false ? F('refBad', num(rc.false)) : T('refClean')) + '</p>';
    if (rc.contra) rb += '<p class="note bad">' + F('refContra', num(rc.contra)) + '</p>';
    if (rc.miss) rb += '<p class="note warn">' + F('refMiss', num(rc.miss)) + '</p>';
  } else rb = '<p class="dim">' + T('refNoRef') + '</p>';
  $('refbox').innerHTML = rb;
  renderPer(); renderCost(); renderBrowse() }
function cell(cls, v, lab) { v = v || 0; return '<td class="c-' + cls + (v ? '' : ' zero') + '"><b>' + num(v) + '</b><span>' + lab + '</span></td>' }
function renderPer() {
  var R = results.res, W = results.rows, per = {}, order = [], k, s, o, c, v;
  for (k = 0; k < R.length; k++) { s = W[k].set;
    if (!per[s]) { per[s] = { n: 0, draw: 0, mate: 0, open: 0, hor: 0, bud: 0, bad: 0, miss: 0, false: 0, contra: 0, lab: 0, file: 0 }; order.push(s) }
    v = per[s]; v.n++; o = outcome(R[k]); v[o]++;
    if (o == 'open') { if (R[k].why == 'budget') v.bud++; else v.hor++ }
    c = refCat(W[k], R[k]); if (c && v[c] !== undefined) v[c]++;
    if (W[k].rs == 'lab') v.lab++; else if (W[k].rs == 'file') v.file++ }
  var cols = ['n', 'draw', 'mate', 'open', 'hor', 'bud', 'miss', 'false', 'contra'], badAll = 0,
      h = '<tr><th>' + T('thSet') + '</th><th class="lf">' + T('thRef') + '</th><th>' + T('thRows') + '</th><th>' + T('mxDraw') + '</th><th>' + T('mxMate') + '</th><th>' + T('mxOpen') +
        '</th><th>' + T('thHor') + '</th><th>' + T('thBud') + '</th><th>' + T('kMiss') + '</th><th>' + T('kBad') + '</th><th>' + T('kContra') + '</th></tr>',
      TT = {}; cols.forEach(function (x) { TT[x] = 0 });
  order.forEach(function (s) { v = per[s]; badAll += v.bad;
    cols.forEach(function (x) { TT[x] += v[x] });
    var ref = v.lab + v.file === 0 ? '—' : (v.lab + v.file < v.n ? T('refKindMix') : (v.lab ? T('refKindLab') : T('refKindDraw')));
    h += '<tr><td>' + esc(s) + '</td><td class="lf">' + ref + '</td>' + cols.map(function (x) { return '<td' + (x == 'false' && v[x] ? ' class="badn"' : '') + '>' + num(v[x]) + (x == 'draw' ? ' <span class="dim small">' + pct(v.draw, v.n - v.bad) + '</span>' : '') + '</td>' }).join('') + '</tr>' });
  if (order.length > 1)
    h += '<tr class="tot"><td>' + T('thTot') + '</td><td></td>' + cols.map(function (x) { return '<td>' + num(TT[x]) + (x == 'draw' ? ' <span class="dim small">' + pct(TT.draw, TT.n - badAll) + '</span>' : '') + '</td>' }).join('') + '</tr>';
  $('perfile').innerHTML = h }
function renderCost() {
  var R = results.res, used = [], t = 0, k;
  for (k = 0; k < R.length; k++) if (R[k]) { used.push(R[k].used); t += R[k].ms * 1000 }
  if (!used.length) { $('cost').innerHTML = ''; return }
  used.sort(function (a, b) { return a - b });
  var u = [dec(used.reduce(function (x, y) { return x + y }, 0) / used.length, 1), num(used[used.length >> 1]), num(used[Math.floor(used.length * .99)]), num(used[used.length - 1])];
  $('cost').innerHTML = '<tr><th>' + T('thMeasure') + '</th><th>' + T('thAvg') + '</th><th>' + T('thMed') + '</th><th>' + T('thP99') + '</th><th>' + T('thMax') + '</th></tr>' +
    '<tr><td>' + T('mNodes') + '</td><td>' + u.join('</td><td>') + '</td></tr>' +
    '<tr><td>' + T('mUs') + '</td><td>' + us(t / 1000 / used.length) + '</td><td>—</td><td>—</td><td>—</td></tr>' }

/* ═══════════════════════════════ browsing ═══════════════════════════════ */
function catOf(k) { var r = results.res[k], w = results.rows[k];
  return { o: outcome(r), c: refCat(w, r) } }
function matches(k) {
  var r = results.res[k], w = results.rows[k], x = catOf(k), f = filt.show;
  if (filt.set && w.set !== filt.set) return false;
  if (filt.why && reasonOf(r) !== filt.why) return false;
  if (!f) return true;
  if (f.charAt(0) == 'o') return x.o === f.slice(2);
  return x.c === f.slice(2) || (f == 'r:ok' && x.c == 'okd') }
function listNow() { var out = [], n = results.res.length, k; for (k = 0; k < n; k++) if (matches(k)) out.push(k); return out }
function renderBrowse() {
  var R = results.res, n = R.length, k, x, cnt = {}, sets = {}, whys = {};
  for (k = 0; k < n; k++) { x = catOf(k);
    cnt['o:' + x.o] = (cnt['o:' + x.o] || 0) + 1; if (x.c) cnt['r:' + x.c] = (cnt['r:' + x.c] || 0) + 1;
    sets[results.rows[k].set] = 1; whys[reasonOf(R[k])] = (whys[reasonOf(R[k])] || 0) + 1 }
  cnt['r:ok'] = (cnt['r:ok'] || 0) + (cnt['r:okd'] || 0);
  /* default view: what most needs reading */
  if (filt.show === '' && !renderBrowse.touched) {
    filt.show = ['r:false', 'r:contra', 'r:miss', 'o:open'].filter(function (f) { return cnt[f] })[0] || '' }
  var opts = [['', T('fAll'), n], ['o:draw', T('mxDraw')], ['o:mate', T('mxMate')], ['o:open', T('mxOpen')], ['o:bad', T('rs_bad')],
            ['r:ok', T('kOk')], ['r:miss', T('kMiss')], ['r:false', T('kBad')], ['r:contra', T('kContra')]];
  var h = '<label>' + T('fShow') + ' <select id="fshow">';
  opts.forEach(function (o) { var c = o[0] ? cnt[o[0]] || 0 : n; if (!c && o[0] && filt.show !== o[0]) return;
    h += '<option value="' + o[0] + '"' + (filt.show === o[0] ? ' selected' : '') + '>' + o[1] + ' (' + num(c) + ')</option>' });
  h += '</select></label>';
  var sl = Object.keys(sets);
  if (sl.length > 1) { h += '<label>' + T('fSet') + ' <select id="fset"><option value="">' + T('fAll') + '</option>';
    sl.forEach(function (s) { h += '<option' + (filt.set === s ? ' selected' : '') + '>' + esc(s) + '</option>' }); h += '</select></label>' }
  if (Object.keys(whys).length > 1) { h += '<label>' + T('fWhy') + ' <select id="fwhy"><option value="">' + T('fAll') + '</option>';
    DRAW_REASONS.concat(WIN_REASONS, ['bad']).forEach(function (s) { if (whys[s]) h += '<option value="' + s + '"' + (filt.why === s ? ' selected' : '') + '>' + T('rs_' + s) + ' (' + num(whys[s]) + ')</option>' });
    h += '</select></label>' }
  $('filters').innerHTML = h;
  ['fshow', 'fset', 'fwhy'].forEach(function (id) { var el = $(id); if (!el) return;
    el.onchange = function () { renderBrowse.touched = true; filt[{ fshow: 'show', fset: 'set', fwhy: 'why' }[id]] = el.value; page = 0; renderGrid() } });
  renderGrid() }
function renderGrid() {
  var list = listNow(), per = 48, pages = Math.max(1, Math.ceil(list.length / per));
  if (page >= pages) page = pages - 1;
  var h = '';
  list.slice(page * per, (page + 1) * per).forEach(function (k) {
    var w = results.rows[k], r = results.res[k], o = outcome(r), c = refCat(w, r);
    h += '<button class="card' + (c == 'false' || c == 'contra' ? ' ref-' + c : '') + '" data-k="' + k + '">' + drawBoard(w.fen, r ? r.side : -1, false) +
       '<span class="ct"><span class="cs ' + kind(o) + '">' + (r ? score(r) : '—') + '</span><span class="cr ' + kind(o) + '">' + T('rs_' + reasonOf(r)) + '</span></span>' +
       '<span class="cm">' + (c && c != 'ok' && c != 'okd' ? '<em>' + T({ miss: 'kMiss', false: 'kBad', contra: 'kContra' }[c]) + '</em><br>' : '') +
       (o == 'bad' && w.bad ? '<em>' + T(bkOf(w.bad.k)) + '</em><br>' : '') +
       esc(w.set) + ', ' + esc(w.id) + (r && r.used ? '<br>' + nodes(r.used) : '') + '</span></button>' });
  $('grid').innerHTML = h || '<p class="dim">' + T('noneHere') + '</p>';
  $('pg').innerHTML = pages > 1
    ? '<button id="pv"' + (page ? '' : ' disabled') + '>' + T('prev') + '</button><span>' + F('pgOf', page + 1, pages, num(list.length)) +
      '</span><button id="nx"' + (page < pages - 1 ? '' : ' disabled') + '>' + T('next') + '</button>' : (list.length ? '<span class="dim">' + F('pgOf', 1, 1, num(list.length)) + '</span>' : '');
  if (pages > 1) { $('pv').onclick = function () { if (page > 0) { page--; renderGrid() } };
               $('nx').onclick = function () { if (page < pages - 1) { page++; renderGrid() } } } }
$('grid').addEventListener('click', function (ev) {
  var c = ev.target.closest && ev.target.closest('.card[data-k]'); if (c) lbOpen(+c.getAttribute('data-k')) });

/* ═══════════════════════════════ detail ═══════════════════════════════ */
function stepRow(state, name, call, text) {
  var tag = { dec: 'tDec', win: 'tDec', no: 'tNo', also: 'tAlso', skip: 'tSkip', open: 'tOpen', dead: 'tDead', live: 'tLive' }[state];
  return '<li class="st-' + state + '"><div class="sh"><b>' + name + '</b> <code>' + call + '</code> <span class="stag">' + T(tag) + '</span></div><p>' + text + '</p></li>' }
function detailHTML(k) {
  var w = results.rows[k], r = results.res[k], P = results.P, B = results.B, D = results.D || [];
  DT = D;
  if (!r) return '<div class="detail"><div></div><div><p class="vword k-bad">' + T('rs_bad') + '</p><p class="note bad">' + F('badFen', badText(w.bad)) + ' ' + T('badNec') + '</p>' + srcBlock(w, null) + '</div></div>';
  display(r, w.fen);
  var ins = inspect(w.fen, r.side) || { status: 0, material: false, lock: false };
  var A = String(w.fen).trim().split(/\s+/), tm = A[1] == 'w' ? 1 : 0, o = outcome(r), fl = sideName(r.side), op = sideName(1 - r.side), c = refCat(w, r);
  var who = r.side ? 'WHITE' : 'BLACK';
  var vt = r.draw ? (r.dead ? T('vt_dead') : F('vt_draw', fl, op)) : F(o == 'mate' ? 'vt_mate' : 'vt_open', fl, op);
  var sd = r.sides || (r.sides = bothSides(w.fen, P, B));
  var h = '<div class="detail"><div class="dboard">' + drawBoard(w.fen, r.side, true) +
        '<p class="cap"><b>⚑</b> ' + T('kFlag') + ' ' + fl + '</p>' + infoHTML(sd) + '</div><div>' + sidesHTML(sd) +
        '<div class="vhead"><span class="score ' + kind(o) + '">' + score(r) + '</span><div><div class="vword">' + verdictWords(r) + '</div>' +
        '<span class="chip ' + kind(o) + '">' + T('rs_' + r.reason) + '</span>' +
        (c && c != 'ok' && c != 'okd' ? ' <span class="chip k-flag">' + T({ miss: 'kMiss', false: 'kBad', contra: 'kContra' }[c]) + '</span>' : '') + '</div></div>' +
        '<p class="vtext">' + vt + '</p>';
  /* the rungs, in the order they run */
  var done = false, s = '', ep = r.ep >= 0 ? sqName(r.ep) : '';
  if (r.lockOnly) {   /* the lock detector alone: the other rungs were not asked */
    var cl = 'lockCannotMate(' + who + ')';
    s += stepRow('skip', T('s1n'), 'materialCannotMate(' + who + ')', T('stNotAsked'));
    s += ins.lock ? stepRow('dec', T('s2n'), cl, (ins.tempo ? F('st2Tempo', op, fl) : F('st2Yes', op))) : stepRow('no', T('s2n'), cl, ep ? F('st2Ep', ep) : F('st2No', op));
    s += stepRow('skip', T('s3n'), 'Domino(' + who + ', ' + P + ', ' + num(B) + ')', T('stNotAsked'));
    if (r.draw) s += stepRow(r.dead ? 'dead' : 'live', T('s4n'), 'lockCannotMate(' + (r.side ? 'BLACK' : 'WHITE') + ')', F(r.dead ? 'st4LockDead' : 'st4LockLive', fl));
  } else {
  if (ins.material) { s += stepRow('dec', T('s1n'), 'materialCannotMate(' + who + ')', F('st1Yes', op)); done = true }
  else s += stepRow('no', T('s1n'), 'materialCannotMate(' + who + ')', F('st1No', op));
  var c2 = 'lockCannotMate(' + who + ')';
  if (done) s += ins.lock ? stepRow('also', T('s2n'), c2, (ins.tempo ? F('st2AlsoTempo', op, fl) : F('st2Also', op))) : stepRow('skip', T('s2n'), c2, T('st2Skip'));
  else if (ins.lock) { s += stepRow('dec', T('s2n'), c2, (ins.tempo ? F('st2Tempo', op, fl) : F('st2Yes', op))); done = true }
  else s += stepRow('no', T('s2n'), c2, ep ? F('st2Ep', ep) : F('st2No', op));
  var c3 = 'Domino(' + who + ', ' + P + ', ' + num(B) + ')';
  /* the second version's further tiers, those that ran: the last one's limits are the ones the last search reached */
  var k3 = Math.min(r.deep || 0, D.length), last = k3 ? D[k3 - 1] : [P, B];
  var dp = last[0], db = last[1], dn = k3 ? ' ' + F('st3Deep', F('limits', P, num(B)), D.slice(0, k3).map(function (g) { return F('limits', g[0], num(g[1])) }).join(' → ')) : '';
  for (var j = 0; j < k3; j++) c3 += ' → Domino(' + who + ', ' + D[j][0] + ', ' + num(D[j][1]) + ')';
  var rl = results.rule || 0, rn = '';
  if (r.ruled) { c3 += ' · moveRule ' + rl; rn = ' ' + F(r.draw ? 'st3Rule' : r.reason == 'mate' ? 'st3RuleMate' : 'st3RuleNo', rl / 2); dn += rn }
  if (done) s += stepRow('skip', T('s3n'), c3, T('st3Skip'));
  else if (r.stuck) s += stepRow('dec', T('s3n'), c3 + ' → stuck(' + who + ')', F('st3Stuck', F('limits', P, num(B)), fl, op));
  else if (r.reason == 'domino') s += stepRow('dec', T('s3n'), c3, F('st3Ok', nodes(r.used), op) + dn);
  else if (r.reason == 'stalemate') s += stepRow('dec', T('s3n'), c3, T('st3SM'));
  else if (r.reason == 'mate') s += stepRow('win', T('s3n'), c3, (r.used ? F('st3Mate', op) : T('st3Mated')) + dn);
  else if (r.why == 'budget') s += stepRow('open', T('s3n'), c3, F('st3Bud', num(db), op) + dn);
  else if (r.why == 'horizon') s += stepRow('open', T('s3n'), c3, F('st3Hor', dp, op) + dn);
  else s += stepRow('open', T('s3n'), c3, T('st3Root'));
  if (r.draw) s += stepRow(r.dead ? 'dead' : 'live', T('s4n'), 'proveCannotBeMated(' + (r.side ? 'BLACK' : 'WHITE') + ')', F(r.dead ? 'st4Dead' : 'st4Live', fl));
  }
  h += '<h4>' + T('hSteps') + '</h4><p class="dim small">' + T('stepsNote') + '</p><ol class="steps">' + s + '</ol>';
  /* reference */
  if (w.draw !== undefined) {
    var res = { ok: T('rOk'), okd: T('rOkDef'), miss: T('rMiss'), false: F('rFalse', op), contra: T('rContra') }[c];
    h += '<h4>' + T('hRefD') + '</h4><dl class="kv">' +
       (w.lab ? '<dt>' + T('kLabel') + '</dt><dd><code>' + w.lab + '</code>, ' + T('lab_' + w.lab) + '</dd>' : '<dt>' + T('kLabel') + '</dt><dd>' + T('refFile') + '</dd>') +
       '<dt>' + T('kExpect') + '</dt><dd>' + (w.draw ? T('expDraw') : F('expWin', op)) + '</dd>' +
       '<dt>' + T('kResult') + '</dt><dd class="ref-' + c + '">' + res + '</dd></dl>';
  }
  /* position */
  var st = ins.status | 0, n = r.n;
  h += '<h4>' + T('hPosition') + '</h4><dl class="kv">' +
     '<dt>' + T('kFlag') + '</dt><dd>' + (w.g !== undefined && w.g !== tm ? F('flagForced', fl, sideName(tm)) : F('flagToMove', fl)) + '</dd>' +
     '<dt>' + T('kMoves') + '</dt><dd>' + r.moves + '</dd>' +
     '<dt>' + T('kStatus') + '</dt><dd>' + (st ? F('statOver', T('res' + st)) : T('stat0')) + '</dd>' +
     '<dt>' + T('kCastle') + '</dt><dd>' + esc(r.castle) + '</dd>' +
     '<dt>' + T('kEp') + '</dt><dd>' + (ep ? F('epNote', '<code>' + ep + '</code>') : '—') + '</dd>' +
     '<dt>' + T('kClock') + '</dt><dd>' + (r.nGiven ? (n > 149 ? F('z75', n) : n) : T('noN')) + '</dd>' +
     '<dt>' + T('kFull') + '</dt><dd>' + (A[5] && /^\d+$/.test(A[5]) || r.fixed && r.fixed.length ? r.full : '—') + '</dd>' +
     (r.fixed && r.fixed.length ? '<dt>' + T('kFixed') + '</dt><dd>' + r.fixed.map(function (f) { return T('fx_' + f.replace(' ', '')) }).join('; ') + '</dd>' : '') + '</dl>';
  /* the proof */
  h += '<h4>' + T('hRun') + '</h4><dl class="kv">' +
     /* with the further tiers, a search each: the limits of those that ran, and their nodes against their budgets */
     '<dt>' + T('kLimits') + '</dt><dd>' + (r.lockOnly ? T('lblLockOnly') : [F('limits', P, num(B))].concat(D.slice(0, k3).map(function (g) { return F('limits', g[0], num(g[1])) })).join(' → ')) + '</dd>' +
     '<dt>' + T('kRule') + '</dt><dd>' + (results.rule ? F('ruleVal', results.rule / 2, results.rule) : T('ruleNone')) + '</dd>' +
     '<dt>' + T('kUsed') + '</dt><dd>' + F('usedOf', num(r.used), num(D.slice(0, k3).reduce(function (t, g) { return t + g[1] }, B))) + '</dd>' +
     '<dt>' + T('kTime') + '</dt><dd>' + (r.warm === undefined ? (r.warm = warmTime(w, P, B, r)) : r.warm, us(r.warm)) + ' µs</dd>' +
     (r.why ? '<dt>' + T('kStop') + '</dt><dd>' + T({ horizon: 'rHorizon', budget: 'rBudget', mate: 'rMate', nolock: 'rNoLock' }[r.why]) + '</dd>' : '') + '</dl>';
  h += srcBlock(w, r) + '</div></div>';
  return h }
/* The reason of one side's answer, as a chip. */
function chipHTML(s) {
  var can = !s.cannot, t = can ? T('sd_' + s.reason) : s.reason == 'rule' ? F('rsRule', RULE / 2) : T('rs_' + s.reason);
  return '<span class="chip ' + (can ? (s.reason == 'mate' ? 'k-win' : 'k-open') : 'k-draw') + '">' + t + '</span>' }
/* How many of the two sides can mate (-1 without an answer). */
function canCount(sd) { return sd ? (sd[0].cannot ? 0 : 1) + (sd[1].cannot ? 0 : 1) : -1 }
/* Above the verdict: can each side mate, and what that means when its opponent's flag falls. */
function sidesHTML(sd) {
  if (!sd) return '';
  var h = '<div class="sides">', g, s, can, n = canCount(sd);
  for (g = 1; g >= 0; g--) {
    s = sd[g]; can = !s.cannot;
    h += '<div class="sd"><span class="sdn">' + sideName(g) + '</span>' +
      '<span class="sdv ' + (can ? 'k-win' : 'k-draw') + '">' + T(can ? 'sdCan' : 'sdCannot') + '</span>' +
      chipHTML(s) +
      '<span class="sdif">' + F('sdIf', sideName(1 - g), can ? (g ? '1–0' : '0–1') : '½–½') + '</span></div>' }
  return h + '<p class="sdsum">' + (n === 0 ? T('sdDead') : n === 1 ? F('sdOne', sideName(sd[1].cannot ? 0 : 1)) : T('sdBoth')) + '</p></div>' }
/* Under the board: the three things to know about the two answers; the one that applies is marked. */
function infoHTML(sd) {
  var n = canCount(sd);
  return '<div class="sinfo"><b>' + T('infoH') + '</b><ul>' +
    '<li' + (n === 0 ? ' class="on"' : '') + '>' + T('info1') + '</li>' +
    '<li' + (n === 1 ? ' class="on"' : '') + '>' + T('info2') + '</li>' +
    '<li>' + F('info3', num(LIST_ROWS), num(LIST_OPEN[0]), num(LIST_OPEN[1])) + '</li></ul></div>' }
function srcBlock(w, r) {
  var game = /^[A-Za-z0-9]{8}$/.test(w.id) ? 'https://lichess.org/' + w.id : '';
  return '<h4>' + T('hSource') + '</h4><dl class="kv"><dt>' + T('kSet') + '</dt><dd>' + esc(w.set) + '</dd><dt>' + T('kId') + '</dt><dd>' + esc(w.id) + '</dd></dl>' +
    '<p class="fenbox">' + esc(w.fen) + '</p><div class="acts"><button class="cp" data-fen="' + esc(w.fen) + '">' + T('lbCopy') + '</button>' +
    '<a class="btn" target="_blank" rel="noopener" href="' + esc(editor(w.fen)) + '">' + T('openEditor') + '</a>' +
    (game ? '<a class="btn" target="_blank" rel="noopener" href="' + game + '">' + T('openGame') + '</a>' : '') +
    (r ? '<a class="btn" href="' + esc(askCha(w.fen, r.side)) + '">' + T('askCha') + '</a>' : '') +
    '<button class="ob" data-fen="' + esc(w.fen) + '">' + T('openBoard') + '</button></div>' }
ROOT.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('button.cp'); if (!b) return;
  var t = b.getAttribute('data-fen');
  if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {});
  else { var a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); document.body.removeChild(a) }
  b.textContent = T('lbCopied'); setTimeout(function () { b.textContent = T('lbCopy') }, 1200) });

/* ═══════════════════════════════ detail dialog ═══════════════════════════════ */
var lbList = [], lbAt = -1, lbFrom = null;
function lbOpen(k) {
  lbList = listNow(); lbAt = lbList.indexOf(k); if (lbAt < 0) { lbList = [k]; lbAt = 0 }
  lbFrom = document.activeElement; lbShow(); $('lb').classList.remove('hide'); $('lbx').focus() }
function lbShow() {
  $('lbbody').innerHTML = detailHTML(lbList[lbAt]);
  $('lbpos').textContent = F('lbPos', num(lbAt + 1), num(lbList.length));
  $('lbprev').disabled = lbAt <= 0; $('lbnext').disabled = lbAt >= lbList.length - 1 }
function lbClose() { $('lb').classList.add('hide'); if (lbFrom && lbFrom.focus) lbFrom.focus() }
$('lbprev').onclick = function () { if (lbAt > 0) { lbAt--; lbShow() } };
$('lbnext').onclick = function () { if (lbAt < lbList.length - 1) { lbAt++; lbShow() } };
$('lbx').onclick = lbClose;
$('lb').addEventListener('click', function (ev) { if (ev.target === $('lb')) lbClose() });
document.addEventListener('keydown', function (ev) {
  if ($('lb').classList.contains('hide') || MatelessSite.active() != 'arbiter') return;
  if (ev.key == 'Escape') lbClose();
  else if (ev.key == 'ArrowLeft') $('lbprev').onclick();
  else if (ev.key == 'ArrowRight') $('lbnext').onclick();
  else if (ev.key == 'Tab') { /* keep focus inside the dialog */
    var f = $('lb').querySelectorAll('button:not([disabled]),a[href]'); if (!f.length) return;
    if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus() }
    else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus() } } });

/* ═══════════════════════════════ downloads ═══════════════════════════════ */
function download(name, txt) { var url = URL.createObjectURL(new Blob([txt], { type: 'text/csv' })), A = document.createElement('a');
  A.href = url; A.download = name; document.body.appendChild(A); A.click(); document.body.removeChild(A); setTimeout(function () { URL.revokeObjectURL(url) }, 1000) }
function csvf(x) { x = String(x == null ? '' : x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x }
var CSV_HEAD = 'set,gameId,flagged,label,verdict,dead_position,reason,agreement,stopped_by,halfmove,nodes,fen';
function csvRow(w, r) {
  var c = refCat(w, r), agr = { ok: 'agrees', okd: 'agrees by default', miss: 'missed draw', false: 'false draw', contra: 'contradiction' }[c] || '';
  var v = r.draw ? (r.dead ? 'dead position' : 'draw on time') : (r.side ? 'black' : 'white') + ' wins on time';
  return [w.set, w.id, r.side ? 'white' : 'black', w.lab || '', v, r.dead ? 'yes' : 'no', r.reason, agr, r.why, r.n, r.used, w.fen].map(csvf).join(',') }
function exportWhere(name, keep) { if (!results) return;
  var o = [CSV_HEAD], R = results.res, W = results.rows;
  for (var k = 0; k < R.length; k++) if (R[k] && keep(W[k], R[k])) o.push(csvRow(W[k], R[k]));
  download(vname(name), o.join('\n') + '\n') }
$('expAll').onclick = function () { exportWhere('all-verdicts.csv', function () { return true }) };
$('expUn').onclick = function () { exportWhere('no-proof.csv', function (w, r) { return outcome(r) == 'open' }) };
$('expMate').onclick = function () { exportWhere('mate-found.csv', function (w, r) { return outcome(r) == 'mate' }) };
$('expMiss').onclick = function () { exportWhere('missed-draw.csv', function (w, r) { return refCat(w, r) == 'miss' }) };
$('expBad').onclick = function () { exportWhere('false-draw.csv', function (w, r) { return refCat(w, r) == 'false' }) };
$('expInv').onclick = function () { if (!results) return;
  var o = ['set,gameId,label,reason,fen'], R = results.res, W = results.rows;
  for (var k = 0; k < R.length; k++) if (!R[k]) { var w = W[k], p = w.bad;
    o.push([w.set, w.id, w.lab || '', p ? p.k + (p.a && p.a.length ? ':' + p.a.join(':') : '') : 'syntax', w.fen].map(csvf).join(',')) }
  download(vname('invalid-fen.csv'), o.join('\n') + '\n') };

/* ═══════════════════════════════ games (PGN): a test of its own ═══════════════════════════════
   Every game is replayed move by move with the engine's Game, whose play() returns the game
   status after the move: checkmate, stalemate, the 75-move rule, fivefold repetition or a dead
   position, the endings that need no claim. The first one met is where the rules end the game.
   If none comes first, the final position is judged as a flag fall: the loser named by Result is
   the side whose flag fell (on a draw or *, the side to move). Time-outs and resignations are not
   told apart; both ask whether the opponent can still mate. Nothing here reads or writes the
   positions above. */
var PGN = { files: [], seq: 0, res: null, busy: false, auto: false, cancel: false, page: 0, filt: '', sel: -1, ply: 0, P: 0, B: 0, secs: 0, stopped: false, lang: 'js' };
var PGN_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
var PGN_CATS = ['ok', 'lateDP', 'lateRule', 'wrongtm', 'wrongres', 'drawn', 'open', 'illegal', 'unread'];
var RES = E.Result;

/* split a PGN text into games: a tag line after movetext starts the next game */
function pgnSplit(text, set) {
  var lines = String(text).replace(/\r/g, '').split('\n'), games = [], g = null, moves = false, m, i, L;
  for (i = 0; i < lines.length; i++) { L = lines[i];
    if (/^%/.test(L)) continue;
    m = L.match(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/);
    if (m) { if (!g || moves) { g = { set: set, tags: {}, text: '' }; games.push(g); moves = false }
      g.tags[m[1]] = m[2].replace(/\\(.)/g, '$1'); continue }
    if (!L.trim()) continue;
    if (!g) { g = { set: set, tags: {}, text: '' }; games.push(g) }
    moves = true; g.text += L + '\n' }
  games.forEach(function (g, k) {
    var s = g.tags.Site || '', id = g.tags.GameId || (s.match(/lichess\.org\/(\w{8})/) || [])[1] || (s && s != '?' ? s : '');
    g.id = id || String(k + 1);
    /* a link to the game only when it really is a Lichess game */
    g.lid = (s.match(/lichess\.org\/(\w{8})/) || [])[1] || (/^[A-Za-z0-9]{8}$/.test(g.tags.GameId || '') ? g.tags.GameId : '') });
  return games }
/* movetext → SAN tokens and the result token; comments, variations, NAGs, move numbers and !? go */
function pgnTokens(s) {
  s = s.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  var d = 0, o = '', i, ch, out = [], res = '';
  for (i = 0; i < s.length; i++) { ch = s[i]; if (ch == '(') d++; else if (ch == ')') { if (d) d-- } else if (!d) o += ch }
  o.replace(/\$\d+/g, ' ').split(/\s+/).forEach(function (x) {
    if (!x) return;
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(x)) { res = x; return }
    x = x.replace(/^\d+\.+/, '').replace(/e\.p\.$/, '').replace(/[!?+#]+$/, '');
    if (x) out.push(x) });
  return { moves: out, res: res } }
function pgnResult(r) { r = String(r || '').trim(); return r == '½-½' ? '1/2-1/2' : /^(1-0|0-1|1\/2-1\/2)$/.test(r) ? r : '*' }

var PGN_TYPE = { K: E.KING, Q: E.QUEEN, R: E.ROOK, B: E.BISHOP, N: E.KNIGHT, P: E.PAWN },
    PGN_PROMO = { Q: E.QUEEN, R: E.ROOK, B: E.BISHOP, N: E.KNIGHT };
/* one SAN token → the legal moves it can mean: [{from, to, promo}]. A castle is the king's move
   onto its own rook; O-O-O is the one whose rook stands on the king's queen side. */
function pgnMatch(pos, tok) {
  var legal = E.legalMoves(pos), cand = [], m;
  if (/^([O0]-[O0])(-[O0])?$/.test(tok)) { var long = tok.length > 3;
    legal.forEach(function (mv) { if (mv.castle && ((mv.to & 7) < (mv.from & 7)) === long) cand.push({ from: mv.from, to: mv.to, promo: E.QUEEN }) });
    return cand }
  m = tok.match(/^([KQRBNP])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBNqrbn]))?$/);
  if (!m) return cand;
  var ty = PGN_TYPE[m[1] || 'P'], to = E.parseSquare(m[4]),
      ff = m[2] ? m[2].charCodeAt(0) - 97 : -1, fr = m[3] ? +m[3] - 1 : -1, pr = m[5] ? PGN_PROMO[m[5].toUpperCase()] : 0;
  legal.forEach(function (mv) {
    if (E.typeOf(pos.board[mv.from]) !== ty || mv.to !== to || mv.castle || ff >= 0 && (mv.from & 7) !== ff || fr >= 0 && (mv.from >> 3) !== fr) return;
    if (mv.promotion) cand.push({ from: mv.from, to: mv.to, promo: pr || E.QUEEN }); else if (!pr) cand.push({ from: mv.from, to: mv.to, promo: E.QUEEN }) });
  return cand }

/* replay one game; end.code and the flag-fall verdict fin are kept as the engine numbers them */
function pgnGame(G, P, B, W) {
  var o = { set: G.set, id: G.id, lid: G.lid, tags: G.tags, plies: 0, moves: [], end: null, err: null, fin: null };
  var tk = pgnTokens(G.text), v = String(G.tags.Variant || '').toLowerCase(), k, code;
  o.moves = tk.moves; o.res = pgnResult(G.tags.Result || tk.res);
  if (v && !/^(standard|chess ?960|fischerandom|from position)$/.test(v)) { o.err = { k: 'variant', a: [G.tags.Variant] }; return pgnClass(o) }
  var start = G.tags.FEN || PGN_START, setup = readFen(start, C960 || /960|fischer/.test(v));
  if (!setup) { o.err = { k: 'badstart', p: badReason }; return pgnClass(o) }
  if (!tk.moves.length && !G.tags.FEN) { o.err = { k: 'parse' }; return pgnClass(o) }
  var game = new E.Game(setup.position, VER === 2 ? { moveRule: RULE, repetition: REPN } : undefined), full = +(start.split(/\s+/)[5]) || 1;
  o.start = start; o.s0 = game.position.side === E.WHITE ? 1 : 0; o.full0 = full;
  code = game.status(); if (code) o.end = { ply: 0, code: code, fen: start };
  for (k = 0; k < tk.moves.length; k++) {
    var cand = pgnMatch(game.position, tk.moves[k]);
    if (cand.length !== 1) {
      var over = o.end && (o.end.code == RES.WHITE_MATES || o.end.code == RES.BLACK_MATES || o.end.code == RES.STALEMATE);
      o.err = { k: over ? 'aftermate' : cand.length ? 'ambiguous' : 'illegal', a: [k + 1, tk.moves[k]] }; break }
    var black = game.position.side === E.BLACK;
    code = game.play(cand[0].from, cand[0].to, cand[0].promo);
    if (black) full++;
    o.plies = k + 1;
    if (code && !o.end) o.end = { ply: k + 1, code: code, fen: E.toFen(game.position, full) } }
  o.fen = E.toFen(game.position, full);
  if (!o.err && !o.end) {
    var g = o.res == '1-0' ? 0 : o.res == '0-1' ? 1 : game.position.side === E.WHITE ? 1 : 0;
    /* a side proven unable to mate earlier in the game stays unable: the draw needs no new search */
    if (game.neverMates(g ? E.BLACK : E.WHITE)) o.fin = { draw: true, dead: false, side: g, known: true };
    else { var lk = LOCKONLY; LOCKONLY = false;      /* the games keep the whole ladder (lockOnlyNote) */
      try { var r = judgeIn(W, o.fen, P, B, g, VER === 2 ? game.repetitionHistory() : null) } finally { LOCKONLY = lk }
      o.fin = r ? { draw: r.draw, dead: r.dead, reason: r.reason, side: g } : { side: g, bad: badReason } } }
  return pgnClass(o) }
function pgnRight(o) {
  if (o.end) return o.end.code == RES.WHITE_MATES ? '1-0' : o.end.code == RES.BLACK_MATES ? '0-1' : '1/2-1/2';
  if (o.fin && !o.fin.bad) return o.fin.draw ? '1/2-1/2' : o.fin.side ? '0-1' : '1-0';
  return '' }
function pgnClass(o) {
  o.right = pgnRight(o);
  /* a game drawn by agreement or claim, or left unfinished, did not end on a flag: the flag verdict is
     kept for the detail view as a what-if, but it is not the game's correct result */
  if (!o.end && !o.err && (o.res == '1/2-1/2' || o.res == '*')) o.right = '';
  if (o.err) o.cat = /illegal|ambiguous|aftermate/.test(o.err.k) ? 'illegal' : 'unread';
  else if (o.end && o.end.ply < o.plies) o.cat = o.end.code == RES.DEAD_POSITION ? 'lateDP' : 'lateRule';
  else if (!o.end && o.fin && o.fin.bad !== undefined) o.cat = 'unread';
  else if (o.res == '*') o.cat = 'open';
  else if (!o.end && o.res == '1/2-1/2') o.cat = 'drawn';
  else if (o.res == o.right) o.cat = 'ok';
  else o.cat = !o.end && o.right == '1/2-1/2' ? 'wrongtm' : 'wrongres';
  return o }
/* the flag-fall verdict of a game in words */
function finWords(f) {
  if (!f || f.bad) return '';
  var r = { draw: f.draw, dead: f.dead, side: f.side };
  return verdictWords(r) + (f.reason ? ' (' + T('rs_' + f.reason).toLocaleLowerCase(lang == 'tr' ? 'tr-TR' : 'en-US') + ')' : '') }

/* ---- input ---- */
function pgnPasted() { var s = $('pgntext').value; return s.trim() ? pgnSplit(s, 'pasted') : [] }
function pgnAll() { var g = pgnPasted(); PGN.files.forEach(function (f) { g = g.concat(f.games) }); return g }
function pgnRefresh() {
  var g = $('pgngo');
  if (PGN.busy) { g.textContent = T('goStop'); g.disabled = false; return }
  var n = pgnAll().length; g.textContent = n > 1 ? F('pgnGo', num(n)) : n ? T('pgnGo1') : T('pgnGo0'); g.disabled = !n }
function pgnFiles(list) {
  Array.prototype.forEach.call(list, function (file) {
    file.text().then(function (txt) {
      var f = { key: ++PGN.seq, name: file.name, games: pgnSplit(txt, file.name.replace(/\.pgn$/i, '')) };
      PGN.files.push(f); pgnFileList(); pgnRefresh() }) }) }
function pgnFileList() {
  $('pgnflist').innerHTML = PGN.files.map(function (f) {
    return '<li><span class="fname">' + esc(f.name) + '</span><span class="fmeta">' + F('pgnN', num(f.games.length)) + '</span>' +
      '<button class="x" data-prm="' + f.key + '" aria-label="' + esc(F('fRemove', f.name)) + '">×</button></li>' }).join('') }

/* ---- run ---- */
function pgnRun(auto) {
  if (PGN.busy) { if (!auto && !PGN.auto) PGN.cancel = true; return }   /* Stop stops a run the button started */
  if (busy) return;
  var games = pgnAll(); if (!games.length) return;
  var P = ply(), B = bud(); readDeep();
  var keep = auto && PGN.res ? PGN.sel : -1;
  PGN.busy = true; PGN.auto = !!auto; PGN.cancel = false;
  if (!auto) { PGN.res = null; pgnRender() }       /* an automatic replay keeps the last answer up until the new one */
  pgnLock(true);
  var res = [], i = 0, T0, W;
  $('pbar').classList.toggle('hide', games.length < 2);
  /* the moves are mateless.js's; each game's final position is judged in the run's language */
  ready(function () { W = wasmNow(); T0 = performance.now(); chunk() });
  function chunk() {
    var until = performance.now() + 50;
    do { res.push(pgnGame(games[i], P, B, W)); i++ } while (i < games.length && !PGN.cancel && performance.now() < until);
    var secs = (performance.now() - T0) / 1000;
    $('pbarf').style.width = (100 * i / games.length) + '%';
    $('pstat').textContent = F('pgnProg', num(i), num(games.length), num(Math.round(i / Math.max(secs, .001))));
    if (i < games.length && !PGN.cancel) setTimeout(chunk, 0);
    else { $('pbar').classList.add('hide');
      PGN.res = res; PGN.P = P; PGN.B = B; PGN.secs = secs; PGN.stopped = i < games.length; PGN.ver = VER; PGN.lang = W ? 'wasm' : 'js';
      PGN.busy = false; PGN.auto = false; PGN.page = 0; PGN.filt = ''; pgnLock(false);
      pgnSelect(keep >= 0 && keep < res.length ? keep : 0) } } }
/* Pasted games are replayed as they are typed, and the games again when the engine's settings change,
   up to PGN_AUTO games; more wait for the button (a file's games always do). */
var PGN_AUTO = 20;
function pgnAuto() {
  var n = pgnAll().length;
  if (!n) { if (!PGN.busy) { PGN.res = null; pgnRender() } return }
  if (busy || n > PGN_AUTO) { PGN.res = null; pgnRender(); return }
  if (PGN.busy) { clearTimeout(pgnAuto.t); pgnAuto.t = setTimeout(pgnAuto, 150); return }
  pgnRun(true) }
/* the engine's settings changed: the games replayed again under them, or cleared */
function pgnSettings() { if (PGN.res || PGN.busy) pgnAuto() }
function pgnLock(on) {
  /* an automatic replay leaves the box alone: it runs while the reader types */
  (PGN.auto && on ? ['go', 'ver', 'eng', 'lockonly'] : ['pgntext', 'go', 'ver', 'eng', 'lockonly']).forEach(function (id) { $(id).disabled = on });
  Array.prototype.forEach.call(ROOT.querySelectorAll('#pgnflist button'), function (x) { x.disabled = on });
  $('pdrop').classList.toggle('off', on); $('pgngo').classList.toggle('stop', on);
  if (!on) refreshCount(); pgnRefresh() }

/* ---- report ---- */
function pgnMoveNo(o, p) { var h = p - 1 + (o.s0 ? 0 : 1); return (o.full0 + (h >> 1)) + (h % 2 ? '…' : '.') }
/* a ply as the scoresheet writes it: 41.Bxe5 or 41…Kf6; ply 0 is the starting position */
function pgnRef(o, p) { return p ? pgnMoveNo(o, p) + o.moves[p - 1] : T('pd_startShort') }
function pgnEndText(o) { return o.end ? pgnRef(o, o.end.ply) + ': ' + T('res' + o.end.code) : finWords(o.fin) }
function pgnErrText(err) {
  if (err.k == 'badstart') return F('perr_badstart', badText(err.p));
  if (err.k == 'variant') return F('perr_variant', esc(err.a[0]));
  if (err.k == 'parse') return T('perr_parse');
  return F('perr_' + err.k, num(err.a[0]), esc(err.a[1])) }
/* The four colours of a replayed game, for the reader: g the result is right and the game ended where
   the rules end it (or by agreement or claim before they do); y the rules end it earlier, and the
   result is still right (or the game was left unfinished after they ended it); r the result is wrong
   (a win on time or by resignation that is a draw, a result the final position contradicts, or a game
   played on after the rules ended it to another result); n a PGN that cannot be replayed, or an
   unfinished game no rule ends. The finer categories (PGN_CATS) stay beside it. */
var PGN_COLORS = ['g', 'y', 'r', 'n'];
function pgnColor(o) {
  if (o.cat === 'illegal' || o.cat === 'unread') return 'n';
  var late = !!(o.end && o.end.ply < o.plies);
  if (o.res === '*') return o.end ? (late ? 'y' : 'g') : 'n';
  if (o.cat === 'wrongtm' || o.cat === 'wrongres') return 'r';
  if (late) return o.right && o.res !== o.right ? 'r' : 'y';
  return 'g' }
var PGN_COLOR_NAMES = { g: 'green', y: 'yellow', r: 'red', n: 'grey' };
/* the ply a game is shown at first: where the rules end it, the last legal position before a move that
   is not, or the final position */
function pgnKeyPly(o) {
  if (o.end) return o.end.ply;
  if (o.err && o.err.a && /illegal|ambiguous|aftermate/.test(o.err.k)) return Math.max(0, o.err.a[0] - 1);
  return o.plies }
/* the FEN after every ply of a replayed game (o.fens[p], p = 0 the start), replayed again with
   mateless.js the first time the game is shown; null when its start cannot be read */
function pgnFens(o) {
  if (o.fens !== undefined) return o.fens;
  var v = String(o.tags.Variant || '').toLowerCase(), start = o.tags.FEN || PGN_START, setup = readFen(start, C960 || /960|fischer/.test(v));
  if (!setup || o.err && /badstart|variant|parse/.test(o.err.k)) return (o.fens = null);
  var game = new E.Game(setup.position), full = +(start.split(/\s+/)[5]) || 1, out = [E.toFen(game.position, full)], k;
  for (k = 0; k < o.plies; k++) {
    var cand = pgnMatch(game.position, o.moves[k]); if (cand.length !== 1) break;
    var black = game.position.side === E.BLACK;
    game.play(cand[0].from, cand[0].to, cand[0].promo);
    if (black) full++;
    out.push(E.toFen(game.position, full)) }
  return (o.fens = out) }
function pgnRender(load) {
  var R0 = PGN.res, box = $('pgnout');
  if (!R0 || !R0.length) { box.classList.add('hide'); if (!PGN.busy) $('pstat').textContent = ''; return }
  box.classList.remove('hide');
  $('pstat').textContent = (PGN.stopped ? F('pgnStopped', num(R0.length), num(pgnAll().length)) : F(R0.length === 1 ? 'pgnDone1' : 'pgnDone', num(R0.length), dur(PGN.secs))) +
    (PGN.ver === 2 ? T('verTag') : '') + (PGN.lang === 'wasm' ? T('wasmTag') : T('jsTag'));
  var many = R0.length > 1;
  $('pgnmany').classList.toggle('hide', !many);
  if (many) {
    var cnt = { g: 0, y: 0, r: 0, n: 0 }; R0.forEach(function (o) { cnt[pgnColor(o)]++ });
    $('pgnsum').innerHTML = '<button data-pf=""' + (PGN.filt ? '' : ' class="on"') + '>' + T('pgnFiltAll') + ' <b>' + num(R0.length) + '</b></button>' +
      PGN_COLORS.filter(function (c) { return cnt[c] }).map(function (c) {
        return '<button data-pf="' + c + '" class="pf-' + c + (PGN.filt === c ? ' on' : '') + '"><i></i>' + T('pcol_' + c) + ' <b>' + num(cnt[c]) + '</b></button>' }).join('');
    var list = [], k; for (k = 0; k < R0.length; k++) if (!PGN.filt || pgnColor(R0[k]) === PGN.filt) list.push(k);
    var per = 25, pages = Math.max(1, Math.ceil(list.length / per)); if (PGN.page >= pages) PGN.page = pages - 1;
    var h = '<tr><th>#</th><th>' + T('pgnThPlayers') + '</th><th>' + T('pgnThRes') + '</th><th>' + T('pgnThRight') + '</th><th>' + T('pgnThCat') + '</th></tr>';
    list.slice(PGN.page * per, (PGN.page + 1) * per).forEach(function (k) { var o = R0[k], g = o.tags, c = pgnColor(o);
      h += '<tr class="pc-' + c + (k === PGN.sel ? ' act' : '') + '" data-pk="' + k + '" tabindex="0"><td>' + (k + 1) + '</td><td>' +
         esc((g.White || '?') + ' – ' + (g.Black || '?')) + '</td><td>' + esc(o.res) + '</td><td>' + esc(o.right || '—') + '</td><td><b>' + T('pcol_' + c) + '</b> · ' +
         T('pc_' + o.cat) + (o.end && o.end.ply < o.plies ? ' (+' + num(o.plies - o.end.ply) + ')' : '') + '</td></tr>' });
    $('pgntab').innerHTML = h;
    $('pgnpg').innerHTML = pages > 1 ? '<button data-ppg="-1"' + (PGN.page ? '' : ' disabled') + '>' + T('prev') + '</button><span>' +
      F('pgOf', PGN.page + 1, pages, num(list.length)) + '</span><button data-ppg="1"' + (PGN.page < pages - 1 ? '' : ' disabled') + '>' + T('next') + '</button>' : '';
  }
  pgnDetail(load) }
/* the game chosen: its banner, its moves and, when load is set (a game chosen, a step taken), the
   board at PGN.ply; a render for any other reason leaves the board as the reader left it */
function pgnDetail(load) {
  var o = PGN.res && PGN.res[PGN.sel];
  if (!o) { $('pgnban').innerHTML = ''; $('pgnmvs').innerHTML = ''; $('pnav').classList.add('hide'); return }
  var c = pgnColor(o), g = o.tags, fens = pgnFens(o), last = fens ? fens.length - 1 : 0, p = Math.max(0, Math.min(PGN.ply, last));
  PGN.ply = p;
  var head = c === 'n' ? (o.err ? T('ph_nErr') : T('ph_nOpen')) : T('ph_' + c), s;
  if (o.err) s = pgnErrText(o.err) + (o.end ? ' ' + F('pd_endFirst', pgnRef(o, o.end.ply), T('res' + o.end.code)) : '');
  else if (o.end && o.end.ply < o.plies) s = o.end.ply ? F('pd_late', pgnRef(o, o.end.ply), T('res' + o.end.code), num(o.plies - o.end.ply))
                                                       : F('pd_lateStart', T('res' + o.end.code), num(o.plies));
  else if (o.end) s = o.end.ply ? F('pd_here', pgnRef(o, o.end.ply), T('res' + o.end.code)) : F('pd_hereStart', T('res' + o.end.code));
  else if (o.fin) s = F('pd_final', sideName(o.fin.side), o.fin.bad ? badText(o.fin.bad) : finWords(o.fin)) + (o.fin.known ? ' ' + F('pd_known', sideName(1 - o.fin.side)) : '');
  else s = '';
  if (!o.err && o.res === '*' && !o.end) s = T('pd_open');
  if (!o.err && !o.end && o.res === '1/2-1/2') s = T('pd_drawn');
  var lid = o.lid ? 'https://lichess.org/' + o.lid : '';
  $('pgnban').className = 'pban c-' + c;
  /* who played, and where the game comes from: a file's name, a Lichess id (a pasted game's place in the box says nothing) */
  var who = [(g.White || g.Black) ? (g.White || '?') + ' – ' + (g.Black || '?') : '', o.set !== 'pasted' ? o.set : '', o.lid || ''].filter(Boolean).join(' · ');
  $('pgnban').innerHTML = '<div class="phd"><b class="ph">' + head + '</b><span class="pcat">' + esc(who) + '</span></div>' +
    '<p>' + s + '</p><p class="pres">' + F('pgnRes', '<b>' + esc(o.res) + '</b>', g.Termination ? ' (' + esc(g.Termination) + ')' : '', '<b>' + esc(o.right || '—') + '</b>') + '</p>' +
    (lid ? '<p class="pres"><a target="_blank" rel="noopener" href="' + lid + (o.end ? '#' + o.end.ply : '') + '">' + T('openGame') + '</a></p>' : '');
  $('pnav').classList.toggle('hide', !fens);
  if (fens) {
    $('pnavpos').textContent = p ? F('navAt', pgnRef(o, p), num(p), num(last)) : F('navStart', num(last));
    $('pnavend').disabled = pgnKeyPly(o) === p; $('pnavend').textContent = T(o.end ? 'navEnd' : 'navJudged');
    $('pnav').querySelector('[data-nav=first]').disabled = $('pnav').querySelector('[data-nav=prev]').disabled = p === 0;
    $('pnav').querySelector('[data-nav=last]').disabled = $('pnav').querySelector('[data-nav=next]').disabled = p === last;
    if (load && edLoad(fens[p])) edUpdate() }
  var h = '';
  o.moves.forEach(function (m, k) { var q = k + 1, cls = o.end && q == o.end.ply ? 'e' : o.end && q > o.end.ply ? 'a' : o.err && o.err.a && q == o.err.a[0] ? 'x' : '';
    var h2 = q - 1 + (o.s0 ? 0 : 1); if (h2 % 2 == 0 || k == 0) h += '<span class="n">' + pgnMoveNo(o, q) + '</span>';
    if (q === p) cls += (cls ? ' ' : '') + 'cur';
    h += '<span' + (fens && q <= last ? ' data-p="' + q + '"' : '') + (cls ? ' class="' + cls + '"' : '') + '>' + esc(m) + '</span> ' });
  $('pgnmvs').innerHTML = h }
/* a game of the list onto the board, at the ply where the rules end it */
function pgnSelect(k) { PGN.sel = k; var o = PGN.res[k]; PGN.ply = o ? pgnKeyPly(o) : 0; pgnRender(true) }
function pgnStep(nav) {
  var o = PGN.res && PGN.res[PGN.sel], fens = o && pgnFens(o); if (!fens) return;
  var last = fens.length - 1;
  PGN.ply = nav === 'first' ? 0 : nav === 'last' ? last : nav === 'end' ? pgnKeyPly(o) : nav === 'prev' ? Math.max(0, PGN.ply - 1) : nav === 'next' ? Math.min(last, PGN.ply + 1) : +nav;
  pgnDetail(true) }
$('pnav').addEventListener('click', function (ev) { var b = ev.target.closest('[data-nav]'); if (b && !b.disabled) pgnStep(b.getAttribute('data-nav')) });
$('pgnmvs').addEventListener('click', function (ev) { var x = ev.target.closest('[data-p]'); if (x) pgnStep(x.getAttribute('data-p')) });
$('pgnsec').addEventListener('keydown', function (ev) {
  if (!PGN.res || ev.target.closest('textarea,input,select') || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  var nav = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[ev.key];
  if (nav && (ev.target.closest('#pnav') || ev.target.closest('#pgnmvs') || ev.target.closest('#pgnban'))) { ev.preventDefault(); pgnStep(nav) } });
$('pgnsum').addEventListener('click', function (ev) { var b = ev.target.closest('[data-pf]'); if (!b) return; PGN.filt = b.getAttribute('data-pf'); PGN.page = 0; pgnRender() });
$('pgntab').addEventListener('click', function (ev) { var r = ev.target.closest('tr[data-pk]'); if (!r) return; pgnSelect(+r.getAttribute('data-pk')) });
$('pgntab').addEventListener('keydown', function (ev) { if (ev.key == 'Enter' || ev.key == ' ') { var r = ev.target.closest('tr[data-pk]'); if (r) { ev.preventDefault(); r.click() } } });
$('pgnpg').addEventListener('click', function (ev) { var x = ev.target.closest('[data-ppg]'); if (!x || x.disabled) return; PGN.page += +x.getAttribute('data-ppg'); pgnRender() });
$('pgngo').onclick = function () { pgnRun(false) };
$('pgntext').addEventListener('input', function () { clearTimeout(this._t); this._t = setTimeout(function () { pgnRefresh(); if (!PGN.files.length) pgnAuto() }, 350) });
$('pgnflist').addEventListener('click', function (ev) { var x = ev.target.closest('[data-prm]'); if (!x || PGN.busy) return;
  PGN.files = PGN.files.filter(function (f) { return f.key != x.getAttribute('data-prm') }); pgnFileList(); pgnRefresh() });
(function () { var d = $('pdrop'), f = $('pfile');
  d.onclick = function () { if (!PGN.busy) f.click() };
  d.onkeydown = function (ev) { if (ev.key == 'Enter' || ev.key == ' ') { ev.preventDefault(); if (!PGN.busy) f.click() } };
  f.onchange = function () { if (f.files.length) pgnFiles(f.files); f.value = '' };
  d.ondragover = function (ev) { ev.preventDefault(); if (!PGN.busy) d.classList.add('over') };
  d.ondragleave = function () { d.classList.remove('over') };
  d.ondrop = function (ev) { ev.preventDefault(); d.classList.remove('over'); if (!PGN.busy && ev.dataTransfer.files.length) pgnFiles(ev.dataTransfer.files) } })();
$('pgnexp').onclick = function () { if (!PGN.res) return;
  var o = ['set,gameId,white,black,result,termination,plies,colour,finding,end_ply,end_move,ended_by,extra_plies,correct,flag_fall_verdict,flagged,error,fen_at_end'];
  PGN.res.forEach(function (r) { var g = r.tags, f = r.fin;
    o.push([r.set, r.id, g.White || '', g.Black || '', r.res, g.Termination || '', r.plies, PGN_COLOR_NAMES[pgnColor(r)], r.cat,
      r.end ? r.end.ply : '', r.end && r.end.ply ? pgnRef(r, r.end.ply) : '', r.end ? E.RESULT_NAMES[r.end.code] : '', r.end && r.end.ply < r.plies ? r.plies - r.end.ply : '',
      r.right, f && !f.bad ? (f.draw ? (f.dead ? 'dead position' : 'draw on time') : (f.side ? 'black' : 'white') + ' wins on time') : '', f ? (f.side ? 'white' : 'black') : '',
      r.err ? r.err.k + (r.err.a ? ':' + r.err.a.join(':') : '') : '', r.end ? r.end.fen : r.fen || ''].map(csvf).join(',')) });
  download(vname('games.csv'), o.join('\n') + '\n') };

/* ═══════════════════════════════ wiring ═══════════════════════════════ */
function limNote() {
  $('limnote').textContent = VER === 2 ? F('limNote2', LIMITS[0], num(LIMITS[1]), DEEP[0], num(DEEP[1])) : F('limNote', LIMITS[0], num(LIMITS[1]));
  $('vernote').textContent = T('verNote' + VER) + (LOCKONLY ? '; ' + T('lockOnlyNote') : '');
  $('engnote').textContent = WASM_FAILED ? T('engFail') : T(LANG === 'wasm' ? 'engNoteW' : 'engNoteJ') }
$('fold-engine').addEventListener('toggle', function () {
  if (this.open && !$('srcbox').textContent) $('srcbox').textContent = $(ENGINE_IDS[VER]).textContent.trim() });
/* Another version: its engine from now on, for the positions and the games alike. What the other one
   judged is cleared, so no result is shown under a version that did not give it. */
$('lockonly').onchange = function () {
  if (busy || PGN.busy) { this.checked = LOCKONLY; return }
  LOCKONLY = this.checked;
  if (!$('lb').classList.contains('hide')) lbClose();
  results = null; showResults(); say('');
  applyI18n() };
/* The language: the positions judged from now on are judged in it. What was judged stays, with the
   language it was judged in (the answers are the same; the status line and the detail view's time say
   which). */
$('eng').onchange = function () {
  if (busy || PGN.busy) { this.value = LANG; return }
  LANG = this.value === 'wasm' && !WASM_FAILED ? 'wasm' : 'js';
  limNote() };
function useVersion(v) {
  VER = v; E = engineOf(VER);
  DEEP = VER === 2 ? [E.DOMINO_DEEP_PLY, E.DOMINO_DEEP_BUDGET] : [0, 0];
  ENGINE_BYTES = new Blob([$(ENGINE_IDS[VER]).textContent]).size }
$('ver').onchange = function () {
  if (busy || PGN.busy) { this.value = String(VER); return }
  useVersion(+this.value);
  if (!$('lb').classList.contains('hide')) lbClose();
  results = null; showResults(); say('');
  pgnSettings();
  $('srcbox').textContent = $('fold-engine').open ? $(ENGINE_IDS[VER]).textContent.trim() : '';
  applyI18n() };
/* ═══════════════════════════════ the board editor ═══════════════════════════════
   A position set up by hand: pieces dragged from the two rows onto the board, moved on it, or
   dragged off it; the side to move, castling, en passant and the halfmove clock beside it. After
   every change both sides are judged at once (bothSides), with the version, rule and limits of the
   engine strip, and the answers stand on the bars above and below the board. Squares are numbered
   as the engine numbers them: a1 = 0, h1 = 7, a8 = 56. */
var PGLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟', x: '✕' };
var ED = { sq: new Array(64).fill(''), turn: 'w', castle: '', ep: '-', clock: 0, full: 1, flip: false, tool: '',
           files: { k: 4, q: 0, h: 7 } };   /* castling: the king's file, the queen-side and king-side rooks' */
/* The castling files of a Chess960 start position (518: e, a, h, the standard ones), and that
   position itself, both sides and their pawns, all four rights. */
function filesOf(id) { var a = E.chess960Arrangement(id); return { k: a.indexOf('K'), q: a.indexOf('R'), h: a.lastIndexOf('R') } }
function start960(id) { var a = E.chess960Arrangement(id); return a.toLowerCase() + '/pppppppp/8/8/8/8/PPPPPPPP/' + a + ' w KQkq - 0 1' }
var ED_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
var ED_EXAMPLE = '8/3bk3/2p1p3/1pPpPp1p/pP1P1PpP/P5P1/3K4/8 w - - 0 1';   /* a lock for both sides: a dead position */
function edGlyph(c) { return PGLYPH[c.toLowerCase()] + (c === 'x' ? '' : '︎') }
function edColor(c) { return c === 'x' ? 'x' : c === c.toUpperCase() ? 'w' : 'b' }
/* Reads a FEN into the editor; false (and nothing changed) when its board cannot be read. */
function edLoad(fen) {
  var A = String(fen).trim().split(/\s+/), rows = (A[0] || '').split('/'), sq = new Array(64).fill(''), r, f, k, ch;
  if (rows.length !== 8) return false;
  for (r = 0; r < 8; r++) {
    f = 0;
    for (k = 0; k < rows[r].length; k++) {
      ch = rows[r][k];
      if (/[1-8]/.test(ch)) f += +ch;
      else if (/[kqrbnpKQRBNP]/.test(ch) && f < 8) sq[(7 - r) * 8 + f++] = ch;
      else return false }
    if (f !== 8) return false }
  ED.sq = sq; ED.turn = A[1] === 'b' ? 'b' : 'w';
  edReadCastling(A[2] || '-', sq); ED.ep = /^[a-h][36]$/.test(A[3] || '') ? A[3] : '-';
  ED.clock = /^\d+$/.test(A[4] || '') ? Math.min(+A[4], 9999) : 0; ED.full = /^\d+$/.test(A[5] || '') ? Math.max(1, +A[5]) : 1;
  edFix(); return true }
/* A FEN's castling field into the editor: K, Q (k, q) the outermost rook on that side of the king,
   a file letter that rook (Shredder-FEN). With Chess960 the files are the FEN's; without, rights
   off the standard files are dropped by edFix. */
function edReadCastling(field, sq) {
  var F = { k: ED.files.k, q: ED.files.q, h: ED.files.h }, out = '';
  if (!C960) F = { k: 4, q: 0, h: 7 };
  field.split('').forEach(function (ch) {
    var w = ch !== ch.toLowerCase(), base = w ? 0 : 56, R = w ? 'R' : 'r', up = ch.toUpperCase(), king = -1, rook = -1, f;
    for (f = 0; f < 8; f++) if (sq[base + f] === (w ? 'K' : 'k')) king = f;
    if (king < 0) return;
    if (up === 'K') { for (f = 7; f > king; f--) if (sq[base + f] === R) { rook = f; break } }
    else if (up === 'Q') { for (f = 0; f < king; f++) if (sq[base + f] === R) { rook = f; break } }
    else if (up >= 'A' && up <= 'H') rook = up.charCodeAt(0) - 65;
    if (rook < 0 || rook === king) return;
    var c = rook > king ? 'K' : 'Q';
    if (C960) { F.k = king; if (c === 'K') F.h = rook; else F.q = rook }
    if (out.indexOf(w ? c : c.toLowerCase()) < 0) out += w ? c : c.toLowerCase() });
  ED.files = F; ED.castle = out }
function edCastleOk(c) {
  var s = ED.sq, F = ED.files, w = c === 'K' || c === 'Q', base = w ? 0 : 56;
  return s[base + F.k] === (w ? 'K' : 'k') && s[base + (c === 'K' || c === 'k' ? F.h : F.q)] === (w ? 'R' : 'r') }
/* The castling field the editor writes: K, Q (k, q) when the castling rook is the outermost on its
   side of the king, its file letter otherwise. */
function edCastleField() {
  if (!ED.castle) return '-';
  return 'KQkq'.split('').filter(function (c) { return ED.castle.indexOf(c) >= 0 }).map(function (c) {
    var w = c === 'K' || c === 'Q', ks = c === 'K' || c === 'k', base = w ? 0 : 56, R = w ? 'R' : 'r', rook = ks ? ED.files.h : ED.files.q, f;
    for (f = ks ? rook + 1 : 0; f < (ks ? 8 : rook); f++) if (ED.sq[base + f] === R) return (w ? 'ABCDEFGH' : 'abcdefgh').charAt(rook);
    return c }).join('') }
/* The squares en passant can be on: the last move may have been a double step there, and a pawn can take. */
function edEpSquares() {
  var out = [], s = ED.sq, w = ED.turn === 'w', f, at, p, q;
  for (f = 0; f < 8; f++) {
    at = w ? 32 + f : 24 + f; p = w ? 'p' : 'P'; q = w ? 'P' : 'p';
    if (s[at] !== p || s[w ? 40 + f : 16 + f] || s[w ? 48 + f : 8 + f]) continue;
    if ((f > 0 && s[at - 1] === q) || (f < 7 && s[at + 1] === q)) out.push('abcdefgh'.charAt(f) + (w ? '6' : '3')) }
  return out }
/* Castling rights and an en passant square the board no longer allows are dropped. Then what the
   engine puts right beyond the board (fromFen): an en passant square no last move can have left (a
   halfmove clock above 0, a check the two-square advance cannot give), a halfmove clock above 0
   where only a capture or a pawn move can have given the check, and the move number the clock needs. */
function edFix() {
  ED.castle = 'KQkq'.split('').filter(function (c) { return ED.castle.indexOf(c) >= 0 && edCastleOk(c) }).join('');
  if (edEpSquares().indexOf(ED.ep) < 0) ED.ep = '-';
  var r = E.fromFen(edFen());
  if (!r.error && r.fixed.indexOf('en passant') >= 0) ED.ep = '-';
  if (!r.error && r.fixed.indexOf('halfmove') >= 0) ED.clock = 0;
  /* the halfmove clock cannot exceed the plies played: the move number follows it */
  ED.full = Math.max(ED.full, Math.ceil((ED.clock - (ED.turn === 'b' ? 1 : 0)) / 2) + 1) }
function edFen() {
  var out = [], r, f, e, row, c;
  for (r = 7; r >= 0; r--) {
    row = ''; e = 0;
    for (f = 0; f < 8; f++) { c = ED.sq[r * 8 + f]; if (c) { if (e) row += e; e = 0; row += c } else e++ }
    out.push(row + (e ? e : '')) }
  return out.join('/') + ' ' + ED.turn + ' ' + edCastleField() + ' ' + ED.ep + ' ' + ED.clock + ' ' + ED.full }
/* A piece onto a square: a second king of a colour takes the first one's place; ✕ empties the square. */
function edPut(s, c) {
  if (c === 'x') { ED.sq[s] = ''; return }
  if (c === 'K' || c === 'k') for (var i = 0; i < 64; i++) if (ED.sq[i] === c) ED.sq[i] = '';
  ED.sq[s] = c }

function edBoard() {
  var h = '', row, col, r, f, s, c, cls;
  for (row = 0; row < 8; row++) for (col = 0; col < 8; col++) {
    r = ED.flip ? row : 7 - row; f = ED.flip ? 7 - col : col; s = r * 8 + f; c = ED.sq[s];
    cls = ((r + f) & 1) ? 'l' : 'd';
    if (c) cls += ' ' + edColor(c);
    h += '<i class="' + cls + '" data-s="' + s + '">' + (c ? edGlyph(c) : '') +
      (col === 0 ? '<s class="rk">' + (r + 1) + '</s>' : '') + (row === 7 ? '<s class="fl">' + 'abcdefgh'.charAt(f) + '</s>' : '') + '</i>' }
  $('ebd').innerHTML = h; $('ebd').setAttribute('aria-label', edFen()) }
function edPal() {
  function row(set) {
    return set.split('').map(function (c) {
      var name = c === 'x' ? T('edErase') : sideName(edColor(c) === 'w' ? 1 : 0) + ' ' + T('pn_' + c.toLowerCase());
      return '<button type="button" class="' + edColor(c) + (ED.tool === c ? ' on' : '') + '" data-p="' + c + '" aria-label="' + esc(name) + '" title="' + esc(name) + '">' + edGlyph(c) + '</button>' }).join('') }
  $('palTop').innerHTML = row(ED.flip ? 'KQRBNPx' : 'kqrbnpx'); $('palBot').innerHTML = row(ED.flip ? 'kqrbnpx' : 'KQRBNPx') }
function edSide() {
  Array.prototype.forEach.call($('edTurn').children, function (b) { b.classList.toggle('on', b.getAttribute('data-v') === ED.turn) });
  Array.prototype.forEach.call($('edCastle').children, function (b) {
    var c = b.getAttribute('data-v'); b.classList.toggle('on', ED.castle.indexOf(c) >= 0); b.classList.toggle('off', !edCastleOk(c)) });
  $('edEp').innerHTML = ['-'].concat(edEpSquares()).map(function (e) {
    return '<button type="button" data-v="' + e + '"' + (ED.ep === e ? ' class="on"' : '') + '>' + (e === '-' ? '–' : e) + '</button>' }).join('');
  if (document.activeElement !== $('edClock')) $('edClock').value = ED.clock;
  var rule = VER === 2 && !LOCKONLY ? RULE : 0, end = VER === 2 ? RULE : 150;   /* end: where the move rule ends the game (overOf) */
  $('edClockNote').textContent = ED.clock >= end ? F('edClockOver', end / 2) : rule ? F('edClockLeft', num(rule - ED.clock), rule / 2) : VER === 2 ? '' : T('edClockFast');
  if (document.activeElement !== $('edFen')) { $('edFen').value = edFen(); $('edFen').classList.remove('bad') } }
/* The two bars: can each side mate? Black above the board, White below, unless the board is flipped.
   A game already over (overOf: checkmate, stalemate, the move rule) is said first, and instead. */
var ED_CAP = 1000000;     /* nodes per side for the board's live answer */
function edJudge() {
  var keep = DT; readDeep(); var dcap = DT.some(function (g) { return g[1] > ED_CAP });
  DT = DT.map(function (g) { return [g[0], Math.min(g[1], ED_CAP)] });
  var fen = edFen(), setup = readFen(fen), B = bud(), sd = setup ? bothSides(fen, ply(), Math.min(B, ED_CAP)) : null, why = setup ? '' : badText(badReason);
  DT = keep;
  var over = sd ? overOf(E.fromFen(fen).position) : null, top = ED.flip ? 1 : 0;
  edBar($('vbarTop'), top, sd, over); edBar($('vbarBot'), 1 - top, sd, over);
  if (over && over.k !== 'rule') { var end = VER === 2 ? RULE : 150; if (ED.clock >= end) $('edClockNote').textContent = '' }   /* the mate or stalemate came first */
  $('edBad').textContent = why ? F('edInvalid', why) : ''; $('edBad').classList.toggle('hide', !why);
  var n = canCount(sd);
  $('edSum').textContent = !sd ? '' : over ? (over.k === 'mate' ? F('ovSumMate', sideName(over.g)) : over.k === 'stale' ? F('ovSumStale', sideName(over.g)) : F('ovSumRule', over.rule / 2, over.rule))
                         : n === 0 ? T('sdDead') : n === 1 ? F('sdOne', sideName(sd[1].cannot ? 0 : 1)) : T('sdBoth');
  $('edInfo').innerHTML = ((B > ED_CAP || dcap) && sd && !over ? '<p class="hint">' + F('edCap', num(ED_CAP)) + '</p>' : '') + infoHTML(over ? null : sd);
  $('edGo').disabled = !sd || busy || PGN.busy; $('edAdd').disabled = !setup }
function edBar(el, g, sd, over) {
  var who = '<span class="who"><i class="' + (g ? 'w' : 'b') + '"></i>' + sideName(g) + '</span>';
  if (!sd) { el.className = 'vbar bad'; el.innerHTML = who + '<span class="vv">—</span>'; return }
  if (over) {
    var mate = over.k === 'mate', won = mate && over.g === g, k = mate ? (won ? 'k-win' : 'k-open') : 'k-draw';
    el.className = 'vbar ' + (mate ? (won ? 'can' : 'over') : 'cannot');
    el.innerHTML = who + '<span class="vv ' + k + '">' + T(mate ? (won ? 'ovMates' : 'ovMated') : over.k === 'stale' && over.g === g ? 'ovStalemated' : 'ovDraw') + '</span>' +
      '<span class="chip ' + k + '">' + (mate ? T('ovChipMate') : over.k === 'stale' ? T('rs_stalemate') : F('rsRule', over.rule / 2)) + '</span>' +
      '<span class="vif">' + F('ovResult', mate ? (over.g ? '1–0' : '0–1') : '½–½') + '</span>';
    return }
  var s = sd[g], can = !s.cannot;
  el.className = 'vbar ' + (can ? 'can' : 'cannot');
  el.innerHTML = who + '<span class="vv ' + (can ? 'k-win' : 'k-draw') + '">' + T(can ? 'sdCan' : 'sdCannot') + '</span>' + chipHTML(s) +
    '<span class="vif">' + F('sdIf', sideName(1 - g), can ? (g ? '1–0' : '0–1') : '½–½') + '</span>' }
function edUpdate() { edFix(); edBoard(); edPal(); edSide(); edJudge() }

/* dragging: from a row (from -1) or from a square (from = the square); a press that does not move is a click */
var edDrag = null, edTgt = -1;
function edSquareAt(x, y) {
  var el = document.elementFromPoint(x, y);
  el = el && el.closest ? el.closest('#ebd i[data-s]') : null;
  return el ? +el.getAttribute('data-s') : -1 }
function edTarget(s) {
  if (edTgt === s) return;
  var old = $('ebd').querySelector('i.tgt'); if (old) old.classList.remove('tgt');
  edTgt = s;
  if (s >= 0) { var el = $('ebd').querySelector('i[data-s="' + s + '"]'); if (el) el.classList.add('tgt') } }
function edPress(ev, piece, from, sq, el) {
  if (ev.button > 0) return;
  edDrag = { piece: piece, from: from, sq: sq, x0: ev.clientX, y0: ev.clientY, moved: false, ghost: null, el: el };
  ev.preventDefault() }
$('ebd').addEventListener('pointerdown', function (ev) {
  var el = ev.target.closest && ev.target.closest('i[data-s]'); if (!el) return;
  var s = +el.getAttribute('data-s');
  edPress(ev, ED.sq[s], ED.sq[s] ? s : -1, s, el) });
$('ebd').addEventListener('contextmenu', function (ev) {
  var el = ev.target.closest && ev.target.closest('i[data-s]'); if (!el) return;
  ev.preventDefault(); ED.sq[+el.getAttribute('data-s')] = ''; edUpdate() });
['palTop', 'palBot'].forEach(function (id) {
  $(id).addEventListener('pointerdown', function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-p]'); if (!b) return;
    edPress(ev, b.getAttribute('data-p'), -2, -1, b) });
  /* the keyboard: Enter or Space on a piece chooses it */
  $(id).addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-p]'); if (!b || ev.detail !== 0) return;
    var c = b.getAttribute('data-p'); ED.tool = ED.tool === c ? '' : c; edPal() }) });
window.addEventListener('pointermove', function (ev) {
  var d = edDrag; if (!d || !d.piece) return;
  if (!d.moved) {
    if (Math.abs(ev.clientX - d.x0) + Math.abs(ev.clientY - d.y0) < 5) return;
    d.moved = true;
    d.ghost = document.createElement('span'); d.ghost.className = 'ghost ' + edColor(d.piece); d.ghost.textContent = edGlyph(d.piece);
    ROOT.appendChild(d.ghost);
    if (d.from >= 0) d.el.classList.add('lift') }
  d.ghost.style.left = ev.clientX + 'px'; d.ghost.style.top = ev.clientY + 'px';
  edTarget(edSquareAt(ev.clientX, ev.clientY)) });
function edRelease(ev, cancelled) {
  var d = edDrag; if (!d) return;
  edDrag = null; edTarget(-1);
  if (d.ghost) d.ghost.remove();
  if (cancelled) { if (d.from >= 0) d.el.classList.remove('lift'); return }
  if (d.moved) {
    var s = edSquareAt(ev.clientX, ev.clientY);
    if (d.from >= 0) ED.sq[d.from] = '';            /* off the board: taken away */
    if (s >= 0) edPut(s, d.piece);
    edUpdate(); return }
  if (d.from === -2) { ED.tool = ED.tool === d.piece ? '' : d.piece; edPal(); return }   /* a click on a row */
  if (d.sq >= 0 && ED.tool) {                          /* a click on a square, with a piece chosen */
    if (ED.tool === 'x' || ED.sq[d.sq] === ED.tool) ED.sq[d.sq] = ''; else edPut(d.sq, ED.tool);
    edUpdate() } }
window.addEventListener('pointerup', function (ev) { edRelease(ev, false) });
window.addEventListener('pointercancel', function (ev) { edRelease(ev, true) });

/* the side panel */
$('edTurn').addEventListener('click', function (ev) {
  var b = ev.target.closest('button[data-v]'); if (!b) return; ED.turn = b.getAttribute('data-v'); edUpdate() });
$('edCastle').addEventListener('click', function (ev) {
  var b = ev.target.closest('button[data-v]'); if (!b) return; var c = b.getAttribute('data-v');
  if (!edCastleOk(c)) return;
  ED.castle = ED.castle.indexOf(c) >= 0 ? ED.castle.replace(c, '') : ED.castle + c; edUpdate() });
$('edEp').addEventListener('click', function (ev) {
  var b = ev.target.closest('button[data-v]'); if (!b) return; ED.ep = b.getAttribute('data-v');
  if (ED.ep !== '-') ED.clock = 0;   /* a two-square advance starts the clock again */
  edUpdate() });
$('edClock').addEventListener('input', function () {
  var v = Math.floor(+this.value); ED.clock = v >= 0 && v <= 9999 ? v : 0; edFix(); edSide(); edJudge() });
$('edClock').addEventListener('blur', function () { this.value = ED.clock; edSide() });
$('edFen').addEventListener('input', function () {
  var ok = edLoad(this.value); this.classList.toggle('bad', !ok);
  if (ok) { edBoard(); edPal(); edSide(); edJudge() } });
$('edFen').addEventListener('blur', function () { this.value = edFen(); this.classList.remove('bad') });
$('edStart').onclick = function () { edLoad(C960 ? start960(C960_ID) : ED_START); edUpdate() };
$('edEx').onclick = function () { edLoad(ED_EXAMPLE); edUpdate() };
$('edClear').onclick = function () { ED.sq = new Array(64).fill(''); ED.castle = ''; ED.ep = '-'; edUpdate() };
$('edFlip').onclick = function () { ED.flip = !ED.flip; edUpdate() };
function edFlash(b, k) { var t = b.textContent; b.textContent = T(k); setTimeout(function () { b.textContent = t }, 1100) }
$('edCopy').onclick = function () {
  var t = edFen(), b = this;
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { edFlash(b, 'edCopied') }, function () {});
  else { $('edFen').focus(); $('edFen').select(); document.execCommand('copy'); edFlash(b, 'edCopied') } };
$('edPaste').onclick = function () {
  var f = $('edFen');
  if (navigator.clipboard && navigator.clipboard.readText)
    navigator.clipboard.readText().then(function (t) { if (edLoad(t)) edUpdate(); else { f.value = t; f.classList.add('bad'); f.focus() } }, function () { f.focus(); f.select() });
  else { f.focus(); f.select() } };
/* "How it was decided": the flag of the side to move, in the detail view below the positions */
$('edGo').onclick = function () {
  if (busy || PGN.busy) return;
  readDeep(); var fen = edFen(), P = ply(), B = bud(), r = judge(fen, P, B), w = { set: T('edSet'), id: '—', fen: fen, bad: r ? null : badReason };
  results = { rows: [w], total: 1, res: [r], secs: 0, P: P, B: B, D: DT, stopped: false, ver: VER, lockOnly: LOCKONLY, rule: VER === 2 ? RULE : 0, rep: VER === 2 ? REPN : 0 };
  page = 0; filt = { show: '', set: '', why: '' };
  showResults(); $('solo').scrollIntoView({ behavior: 'smooth', block: 'start' }) };
$('edAdd').onclick = function () {
  var t = $('fen').value.replace(/\s+$/, '');
  $('fen').value = (t ? t + '\n' : '') + edFen(); inputChanged(); edFlash(this, 'edAdded') };
/* "Open on the board", in the detail view and its dialog */
ROOT.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('button.ob'); if (!b) return;
  if (!edLoad(b.getAttribute('data-fen'))) return;
  if (!$('lb').classList.contains('hide')) lbClose();
  edUpdate(); $('ed').scrollIntoView({ behavior: 'smooth', block: 'start' }) });
/* the limits: whole numbers only, kept in range as they are typed; the board is judged again */
LIM_IDS.forEach(function (id) {
  var el = $(id), L = LIM[id];
  el.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length > 1) return;    /* shortcuts, arrows, Backspace, Tab */
    if (!/^[0-9]$/.test(ev.key)) ev.preventDefault() });
  el.addEventListener('input', function () {
    var v = Math.floor(+el.value);
    if (el.value !== '' && (v !== v || v > L[1] || String(v) !== el.value)) el.value = v === v ? Math.min(Math.max(v, L[0]), L[1]) : '';
    edJudge() });
  el.addEventListener('change', pgnSettings);
  el.addEventListener('change', function () { el.value = limitOf(id); edJudge() }) });
/* Chess960 and its start position: the board's castling files follow; what was judged is cleared,
   since a line may now be read, or refused, otherwise */
function use960() {
  ED.files = C960 ? filesOf(C960_ID) : { k: 4, q: 0, h: 7 };
  if (!$('lb').classList.contains('hide')) lbClose();
  results = null; showResults(); say('');
  pgnSettings();
  applyI18n() }
$('c960').onchange = function () {
  if (busy || PGN.busy) { this.checked = C960; return }
  C960 = this.checked; use960() };
(function () {
  var el = $('c960id');
  function read() { var v = Math.floor(+el.value); return v >= 0 ? Math.min(v, 959) : 518 }
  el.addEventListener('keydown', function (ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length > 1) return;
    if (!/^[0-9]$/.test(ev.key)) ev.preventDefault() });
  el.addEventListener('change', function () {
    if (busy || PGN.busy) { el.value = C960_ID; return }
    el.value = C960_ID = read(); use960() });
})();
Array.prototype.forEach.call(ROOT.querySelectorAll('input[name=mrule],input[name=mrep]'), function (el) {
  el.onchange = function () {
    var move = this.name === 'mrule';
    if (busy || PGN.busy) { this.checked = +this.value === (move ? RULE : REPN); return }
    if (move) RULE = +this.value; else REPN = +this.value;
    if (!$('lb').classList.contains('hide')) lbClose();
    results = null; showResults(); say('');
    pgnSettings();
    applyI18n() } });
edLoad(ED_EXAMPLE);
RULE = +(ROOT.querySelector('input[name=mrule]:checked') || { value: 150 }).value;
REPN = +(ROOT.querySelector('input[name=mrep]:checked') || { value: 5 }).value;
LIM_IDS.forEach(function (id) { $(id).value = limitOf(id) });
/* the third tier: off unless its box is ticked */
$('g3on').onchange = function () { $('g3p').disabled = $('g3b').disabled = !this.checked; edUpdate() };
if (+$('ver').value !== VER) useVersion(+$('ver').value);
if (LANG !== 'wasm') { $('eng').value = 'js'; $('eng').querySelector('option[value=wasm]').disabled = true }
else if ($('eng').value === 'js') LANG = 'js';     /* a choice the browser kept from before */

function applyI18n() {
  var els = ROOT.querySelectorAll('[data-i]'), i, el, k;
  for (i = 0; i < els.length; i++) { el = els[i]; k = els[i].getAttribute('data-i');
    if (el.hasAttribute('data-ihtml')) el.innerHTML = T(k); else el.textContent = T(k) }
  ROOT.querySelector('[data-i="engineNote"]').innerHTML = F(VER === 2 ? 'engineNote2' : 'engineNote', num(ENGINE_BYTES));
  limNote(); inputChanged();
  $('rulerow').classList.toggle('hide', VER !== 2);
  $('gaterows').classList.toggle('hide', VER !== 2); $('g1lab').classList.toggle('hide', VER !== 2);
  $('gatehead').classList.toggle('hide', VER !== 2); $('gatebox').classList.toggle('gated', VER === 2);
  $('g3p').disabled = $('g3b').disabled = !$('g3on').checked || busy || PGN.busy;
  $('c960idl').classList.toggle('hide', !C960); $('c960arr').classList.toggle('hide', !C960); $('c960note').classList.toggle('hide', !C960);
  $('c960arr').textContent = E.chess960Arrangement(C960_ID);
  edUpdate();
  if (results) { var s = $('stat').innerHTML; showResults(); if (busy) say(s) }
  if (!$('lb').classList.contains('hide')) lbShow();
  pgnRefresh(); if (PGN.res) pgnRender() }
/* the language is the site's (English unless the reader chose Turkish) */
lang = MatelessSite.lang;
MatelessSite.onLang(function (l) { lang = l; applyI18n() });
applyI18n();
})();
