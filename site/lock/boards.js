/* What the Lock detector tab (its explorer) and How it works (its figures) share: the example positions, and
   boards painted from lockviz.js (the detector, pass by pass) and checked against mateless.js (the engine). */
window.LockBoards = (function () {
  'use strict';
  const V = window.LockViz, Mt = window.Mateless;
  const tr = () => MatelessSite.lang === 'tr', L = (en, t) => tr() ? t : en;
  const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  const FILES = 'abcdefgh';
  const big = pair => (BigInt(pair[1] >>> 0) << 32n) | BigInt(pair[0] >>> 0);
  const hex = w => { const s = w.toString(16).padStart(16, '0'); return '0x' + s.slice(0, 4) + ' ' + s.slice(4, 8) + ' ' + s.slice(8, 12) + ' ' + s.slice(12); };
  const names = w => V.squares(w).map(V.name).join(' ') || L('none', 'yok');
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));


  const EXAMPLES = [
    { id: 'lock', fen: '8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 0 92', flagged: 'w',
      name: ['A Lichess lock', 'Bir Lichess kilidi'],
      note: ['LockTest’s first position: the end of Lichess yCnBCwGd, lost on time 47 plies after the last capture or pawn move. LockTest sets its clock to 0.',
             'LockTest’in ilk pozisyonu: Lichess yCnBCwGd’nin sonu; oyun son alış ya da piyon hamlesinden 47 ply sonra süreden kaybedildi. LockTest sayacını 0 yapıyor.'] },
    { id: 'before', fen: '8/8/4k3/3p2p1/1p1P1pP1/1P6/5P2/3K4 w - - 3 91', flagged: 'w',
      name: ['One move before it: f2 still back', 'Bir hamle öncesi: f2 hâlâ geride'],
      note: ['Step through the passes: the f-pawns lose their footing one fact at a time.',
             'Geçişleri tek tek izle: f piyonları dayanaklarını birer birer kaybediyor.'] },
    { id: 'wall', fen: '8/1p6/4k3/1P1p2p1/1p1P2P1/1P1K4/8/8 w - - 0 46', flagged: 'w',
      name: ['A wall falls, the lock holds', 'Bir duvar düşüyor, kilit duruyor'],
      note: ['Lichess 3KkCirHD. The black king may take b5 some day, so b5 is no wall; the structure holds all the same.',
             'Lichess 3KkCirHD. Siyah şah bir gün b5’i alabilir, yani b5 duvar değil; yapı yine de duruyor.'] },
    { id: 'net', fen: '3k4/8/p1p1p1p1/PbP1P1P1/3K4/8/8/8 w - - 55 70', flagged: 'w',
      name: ['A bishop loose in White’s half', 'Beyazın yarısında serbest bir fil'],
      note: ['Lichess uxkgEMs4. The bishop may attack 16 squares the white king can reach; every one has a flight.',
             'Lichess uxkgEMs4. Fil, beyaz şahın erişebildiği 16 kareye saldırabilir; her birinin bir kaçış karesi var.'] },
    { id: 'frozen', fen: '8/8/8/8/5k2/6p1/6Pp/7K b - - 1 56', flagged: 'w',
      name: ['A king boxed in a corner', 'Köşeye kapanmış bir şah'],
      note: ['Lichess UdbdvLHz. With both kings free h2 could promote; frozen, the white king is the wall in front of it.',
             'Lichess UdbdvLHz. İki şah da serbestken h2 terfi edebilirdi; donmuş beyaz şah onun önündeki duvar.'] },
    { id: 'check', fen: '8/8/1k6/p2p2p1/PK1P2Pp/7P/8/8 w - - 0 49', flagged: 'w',
      name: ['A king in a pawn’s check', 'Piyon şahındaki bir şah'],
      note: ['LockTest: a5 gives check. The king’s reach starts outside its mask and floods past the fence.',
             'LockTest: a5 şah çekiyor. Şahın erişimi maskesinin dışında başlıyor ve çitin ötesine yayılıyor.'] },
    { id: 'after', fen: '8/8/1k6/p2p2p1/P2P2Pp/2K4P/8/8 b - - 1 49', flagged: 'w',
      name: ['The same, after Kc3', 'Aynısı, Şc3’ten sonra'],
      note: ['One king move later (clock 1) the same structure is a lock.',
             'Bir şah hamlesi sonra (sayaç 1) aynı yapı bir kilit.'] },
    { id: 'bishop', fen: '3k4/8/p1p1p1p1/P1P1P1P1/1b1K4/8/8/8 w - - 0 70', flagged: 'w',
      name: ['A bishop that can take a pawn', 'Piyon alabilen bir fil'],
      note: ['uxkgEMs4 with Black’s bishop on the other colour: from b4 it reaches every white pawn, so no lock.',
             'uxkgEMs4, Siyahın fili öbür renkte: b4’ten her beyaz piyona ulaşıyor, yani kilit yok.'] },
    { id: 'knight', fen: '8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3KN3 b - - 0 92', flagged: 'w',
      name: ['A knight on the board', 'Tahtada bir at'],
      note: ['The first gate: the model has no reach for a knight.', 'İlk kapı: modelde atın erişimi yok.'] },
  ];
  function pieceArray(fen) {
    const m = new Array(64).fill(null);
    fen.trim().split(/\s+/)[0].split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) { if (ch >= '1' && ch <= '8') f += +ch; else { m[(7 - r) * 8 + f] = ch; f++; } }
    });
    return m;
  }

  /* A board in the site's .bd grid. paint: { w, b } a pair of sets; { reach, attack, flight, caught }
     the mating net; { one } a single set; mark: squares ringed, with any of them. */
  function boardHTML(pcs, paint, opt) {
    opt = opt || {};
    let h = '<div class="bd ' + (opt.size || 'mini') + '" role="img" aria-label="' + esc(opt.label || '') + '">';
    for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) {
      const i = r * 8 + f, bit = 1n << BigInt(i), cls = [(r + f) % 2 ? 'l' : 'd'];
      if (paint) {
        if (paint.w !== undefined) {
          const a = (paint.w & bit) !== 0n, b = (paint.b & bit) !== 0n;
          if (a && b) cls.push('sx'); else if (a) cls.push('sw'); else if (b) cls.push('sb');
        }
        if (paint.reach !== undefined) {
          if (paint.reach & bit) cls.push('nr');
          if (paint.attack & bit) cls.push('na');
          if (paint.caught & bit) cls.push('nc');
          else if (paint.attack & paint.reach & paint.flight & bit) cls.push('nf');
        }
        if (paint.one !== undefined && (paint.one & bit)) cls.push('sw');
        if (paint.mark !== undefined && (paint.mark & bit)) cls.push('mk');
      }
      const p = pcs ? pcs[i] : null;
      if (p) cls.push(p === p.toUpperCase() ? 'w' : 'b');
      let inner = p ? '<em>' + GLYPH[p.toUpperCase()] + '</em>' : '';
      if (opt.nums) inner = '<s class="num">' + i + '</s>';
      else if (opt.coords !== false) {
        if (f === 0) inner += '<s class="rk">' + (r + 1) + '</s>';
        if (r === 0) inner += '<s class="fl">' + FILES[f] + '</s>';
      }
      h += '<i class="' + cls.join(' ') + '">' + inner + '</i>';
    }
    return h + '</div>';
  }

  function panelHTML(title, sub, pcs, paint, hexLines, label) {
    let hx = '';
    for (const [k, w, lab] of hexLines) hx += '<span>' + (k ? '<i class="' + k + '"></i>' : '') + (lab ? lab + ' ' : '') + hex(w) + ' <b>(' + V.count(w) + ')</b></span>';
    return '<figure class="pnl"><h4>' + esc(title) + '</h4><p class="sub">' + esc(sub) + '</p>' +
      boardHTML(pcs, paint, { label: label || title }) + '<div class="hx">' + hx + '</div></figure>';
  }

  function analyse(fen, flagged) {
    const parsed = Mt.fromFen(fen.trim(), { strict: false });   // the detector on composed positions too
    if (!parsed || parsed.error || !parsed.position)
      return { error: L('This FEN does not read', 'Bu FEN okunmuyor') + (parsed && parsed.error ? ' (' + parsed.error + ')' : '') +
        L('. Paste a full FEN: board, side to move, castling, en passant.', '. Tam bir FEN yapıştır: tahta, sıra, rok, geçerken alma.') };
    const pos = parsed.position;
    const s = V.setsOfBoard(fen.trim().split(/\s+/)[0]);
    s.ep = pos.ep !== Mt.NO_SQUARE;
    const t = V.trace(s, flagged);
    const color = flagged === 'w' ? Mt.WHITE : Mt.BLACK;
    let agree = Mt.lockCannotMate(pos, color) === t.proved;
    if (agree && t.proved) {
      const c = Mt._internal.lockSets(pos, color), lv = t.level;
      agree = big(c.wCone) === lv.cones.wCone && big(c.bCone) === lv.cones.bCone &&
        big(c.wFixed) === lv.final.wFixed && big(c.bFixed) === lv.final.bFixed &&
        big(c.wKing) === lv.final.wKing && big(c.bKing) === lv.final.bKing &&
        big(c.wBish) === lv.bishops.wBish && big(c.bBish) === lv.bishops.bBish;
    }
    const otherProved = V.trace(s, flagged === 'w' ? 'b' : 'w').proved;
    const reach = Mt.fromFen(fen.trim()).error;   // no game reaches it: said, and the detector shown all the same
    const note = reach ? L('No game reaches this position (' + reach + '); the detector is shown on it all the same.',
                           'Hiçbir oyun bu konuma ulaşmaz (' + reach + '); dedektör yine de bu konumda gösteriliyor.') : '';
    return { s, t, agree, pcs: pieceArray(fen), otherProved, flagged, note };
  }

  const frozenOf = (lv, s) => lv.frozen === 'white' ? s.wk : lv.frozen === 'black' ? s.bk : 0n;
  function wallsOf(r, lv, s) { const fr = frozenOf(lv, s); return r.start ? [s.wp | fr, s.bp | fr] : [r.wWall, r.bWall]; }
  function levelOf(a, frozen) { return a.t.levels.find(l => l.frozen === frozen); }
  function lastRound(lv) { return lv.rounds[lv.rounds.length - 1]; }
  return { V, Mt, tr, L, GLYPH, FILES, big, hex, names, esc, EXAMPLES, pieceArray, boardHTML, panelHTML, analyse, frozenOf, wallsOf, levelOf, lastRound };
})();
