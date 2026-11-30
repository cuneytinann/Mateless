/* How it works: the figures of the article, painted from lockviz.js and checked against mateless.js
   (site/lock/boards.js), in English or Turkish. */
(function () {
  'use strict';
  const { V, Mt, tr, L, GLYPH, FILES, big, hex, names, esc, EXAMPLES, pieceArray, boardHTML, panelHTML, analyse, wallsOf, lastRound } = window.LockBoards;
  const $ = id => document.getElementById(id);
  const ex = id => EXAMPLES.find(e => e.id === id);

  /* ── the figures in the text ──────────────────────────────────────────── */
  function figShifts() {
    const S = (1n << 42n) | (1n << 31n);   // c6 and h4
    const pan = (t, sub, w) => '<figure class="pnl"><h4>' + t + '</h4><p class="sub">' + sub + '</p>' +
      boardHTML(null, { one: w, mark: S }, { label: t + ': ' + names(w) }) + '<div class="hx"><span>' + hex(w) + '</span></div></figure>';
    $('f-shifts').innerHTML = '<div class="row r1" style="max-width:260px;margin-bottom:22px"><figure class="pnl"><h4>' + L('Square numbers', 'Kare numaraları') +
      '</h4><p class="sub">' + L('a1 = 0 … h8 = 63: bit i of a word is square i', 'a1 = 0 … h8 = 63: bir sözcüğün i. biti i. kare') + '</p>' +
      boardHTML(null, null, { nums: true, label: L('square numbers', 'kare numaraları') }) + '</figure></div>' +
      '<div class="row">' + pan('north(S)', L('every square one rank up', 'her kare bir yatay yukarı'), V.north(S)) +
      pan('sideways(S)', L('left and right; h4 does not wrap to a5', 'sola ve sağa; h4 a5’e taşmıyor'), V.sideways(S)) +
      pan('zone(S)', L('the 3×3 block around each square', 'her karenin çevresindeki 3×3 blok'), V.zone(S)) +
      pan('diagonal(S)', L('the four diagonal neighbours', 'dört çapraz komşu'), V.diagonal(S)) + '</div>' +
      '<figcaption>' + L('S = {c6, h4} = 0x0000 0400 8000 0000, ringed. Each result is one expression on the word.',
        'S = {c6, h4} = 0x0000 0400 8000 0000, halkalı. Her sonuç sözcük üzerinde tek bir ifade.') + '</figcaption>';
  }


  function figCones() {
    const a = analyse(ex('before').fen, 'w'), lv = a.t.level, r = lastRound(lv), [ww, bw] = wallsOf(r, a.s);
    $('f-cones').innerHTML = '<div class="row r3">' +
      panelHTML(L('Walls, at the fixed point', 'Duvarlar, sabit noktada'), L('f2 and f4 are walls no longer', 'f2 ve f4 artık duvar değil'), a.pcs, { w: ww, b: bw }, [['w', ww, ''], ['b', bw, '']]) +
      panelHTML(L('Fixed pawns', 'Sabit piyonlar'), L('neither f-pawn is fixed', 'iki f piyonu da sabit değil'), a.pcs, { w: r.wFixed, b: r.bFixed }, [['w', r.wFixed, ''], ['b', r.bFixed, '']]) +
      panelHTML(L('Cones', 'Koniler'), L('both f-pawns may reach the last rank', 'iki f piyonu da son yataya ulaşabilir'), a.pcs, { w: lv.cones.wCone, b: lv.cones.bCone }, [['w', lv.cones.wCone, ''], ['b', lv.cones.bCone, '']]) +
      '</div><figcaption>' + L('One move before a lock (LockTest’s “pawn move that locks”, White to play f2–f3). f2 has an empty square in front of it, so it is not fixed, and neither is f4; the fixed point then finds that each f-pawn could be taken, so neither is a wall. Both cones run the length of the file: a promotion cannot be ruled out, and the detector gives no proof. After f2–f3 the same test proves the lock (the explorer below has both).',
        'Kilitten bir hamle önce (LockTest’in “kilitleyen piyon hamlesi”; sıra Beyazda, f2–f3). f2’nin önü boş, yani sabit değil; f4 de değil. Sabit nokta sonra iki f piyonunun da alınabileceğini buluyor, yani ikisi de duvar değil. İki koni de dikeyin boyunca uzanıyor: terfi dışlanamıyor, dedektör ispat vermiyor. f2–f3’ten sonra aynı test kilidi ispatlıyor (aşağıdaki gezginde ikisi de var).') + '</figcaption>';
  }

  function figNet() {
    const a = analyse(ex('net').fen, 'w'), lv = a.t.level, r = lastRound(lv);
    $('f-net').innerHTML = '<div class="row r3">' +
      panelHTML(L('King reaches', 'Şah erişimleri'), L('the white king may go anywhere on ranks 1–4', 'beyaz şah 1–4. yatayların her yerine gidebilir'), a.pcs, { w: r.wKing, b: r.bKing }, [['w', r.wKing, ''], ['b', r.bKing, '']]) +
      panelHTML(L('Bishop reaches', 'Fil erişimleri'), L('Black’s bishop: the 20 light squares of ranks 1–5', 'Siyahın fili: 1–5. yatayların 20 açık karesi'), a.pcs, { w: lv.bishops.wBish, b: lv.bishops.bBish }, [['w', lv.bishops.wBish, ''], ['b', lv.bishops.bBish, '']]) +
      panelHTML(L('Mating net', 'Mat ağı'), L('hatched: attacked in White’s reach; dot: a flight', 'taralı: Beyazın erişiminde saldırı altında; nokta: kaçış'), a.pcs, lv.net,
        [['', lv.net.attack & lv.net.reach, L('attacked', 'saldırı altında')], ['', lv.net.caught, L('no flight', 'kaçışsız')]]) +
      '</div><figcaption>' + L('A black bishop loose in White’s half (Lichess uxkgEMs4, lost on time by White). It may attack 16 of the squares the white king can reach, but each has a guaranteed flight, so White can never be mated.',
        'Beyazın yarısında serbest bir siyah fil (Lichess uxkgEMs4, Beyaz süreden kaybetti). Beyaz şahın erişebildiği karelerden 16’sına saldırabilir, ama her birinin güvenli bir kaçışı var; yani Beyaz hiç mat edilemez.') + '</figcaption>';
  }

  function figCheck() {
    const a = analyse(ex('check').fen, 'w'), lv = a.t.level, r = lastRound(lv);
    const b = analyse(ex('after').fen, 'w'), lb = b.t.level, rb = lastRound(lb);
    $('f-check').innerHTML = '<div class="row r2">' +
      panelHTML(L('In check: king reaches', 'Şahta: şah erişimleri'), L('from b4 the reach floods the board', 'b4’ten erişim bütün tahtaya yayılıyor'), a.pcs, { w: r.wKing, b: r.bKing }, [['w', r.wKing, ''], ['b', r.bKing, '']]) +
      panelHTML(L('After Kc3: king reaches', 'Şc3’ten sonra: şah erişimleri'), L('ranks 1–2 and a3–f3; a lock', '1–2. yataylar ve a3–f3; kilit'), b.pcs, { w: rb.wKing, b: rb.bKing }, [['w', rb.wKing, ''], ['b', rb.bKing, '']]) +
      '</div><figcaption>' + L('LockTest’s king in a pawn’s check. On b4, attacked by a5, the white king stands outside its mask; its reach starts there, runs through a5, b5 and c5, every pawn becomes takeable and the detector gives no proof. After Kc3 (clock 1) the reach is ranks 1–2 and a3–f3, and the same test proves the lock.',
        'LockTest’in piyon şahındaki şahı. a5’in saldırdığı b4’te beyaz şah maskesinin dışında duruyor; erişimi oradan başlıyor, a5, b5 ve c5’ten geçiyor, her piyon alınabilir oluyor ve dedektör ispat vermiyor. Şc3’ten sonra (sayaç 1) erişim 1–2. yataylar ve a3–f3; aynı test kilidi ispatlıyor.') + '</figcaption>';
  }


  const sq = (...names) => names.reduce((w, n) => w | (1n << BigInt(FILES.indexOf(n[0]) + 8 * (+n[1] - 1))), 0n);
  function figBuried() {
    const B = [
      ['1n6/2Bp4/p1pPp1k1/PpP1Pp1p/1P3P1P/2K5/8/8 w - - 7 53', sq('b8'), L('Lichess hPiwD75i', 'Lichess hPiwD75i'),
        L('Black’s knight on b8: a6, c6 and d7 hold its own fixed pawns', 'Siyahın b8’deki atı: a6, c6 ve d7’de kendi sabit piyonları')],
      ['7k/8/8/8/p1p5/P1Pp2p1/P2P2Pp/RNB4K w - - 0 1', sq('a1', 'b1', 'c1'), L('Composed: buried at home', 'Bestelenmiş: evinde gömülü'),
        L('White’s rook, knight and bishop never leave a1–c1', 'Beyazın kalesi, atı ve fili a1–c1’den hiç çıkamaz')],
      ['QN1k4/PPpPp1p1/PpP1P1P1/1Pb2K2/8/8/8/8 w - - 0 1', sq('a8', 'b8'), L('Composed: buried in the enemy’s corner', 'Bestelenmiş: düşmanın köşesine gömülü'),
        L('White’s queen and knight on a8 and b8 can never move', 'Beyazın a8 ve b8’deki veziri ve atı hiç oynayamaz')],
    ];
    $('f-buried').innerHTML = '<div class="row r3">' + B.map(([fen, m, t, sub]) => panelHTML(t, sub, pieceArray(fen), { mark: m }, [])).join('') +
      '</div><figcaption>' + L('Left: Lichess hPiwD75i (2022, 1+0), the one game of the 204,484. Middle and right: two of chasolver’s composed test positions. Ringed: the buried pieces. All three positions are dead.',
        'Solda: Lichess hPiwD75i (2022, 1+0), 204.484 oyunun tek örneği. Ortada ve sağda: chasolver’ın bestelenmiş test pozisyonlarından ikisi. Halkalı: gömülü taşlar. Üç pozisyon da ölü.') + '</figcaption>';
  }

  function figHalves() {
    const a = analyse(ex('lock').fen, 'w'), r = lastRound(a.t.level);
    const ww = r.wFixed | V.sideways(V.north(r.wFixed)), bw = r.bFixed | V.sideways(V.south(r.bFixed));
    $('f-halves').innerHTML = '<div class="row r2">' +
      panelHTML(L('The wall', 'Duvar'), L('fixed pawns and the squares they attack', 'sabit piyonlar ve saldırdıkları kareler'), a.pcs, { w: ww, b: bw }, [['w', ww, ''], ['b', bw, '']]) +
      panelHTML(L('The two halves', 'İki yarı'), L('the king reaches: White’s below, Black’s above', 'şah erişimleri: Beyazınki altta, Siyahınki üstte'), a.pcs, { w: r.wKing, b: r.bKing }, [['w', r.wKing, ''], ['b', r.bKing, '']]) +
      '</div><figcaption>' + L('LockTest’s first position (Lichess yCnBCwGd) at the fixed point. Every square is in a king’s reach or in the wall; none is left between them.',
        'LockTest’in ilk pozisyonu (Lichess yCnBCwGd), sabit noktada. Her kare ya bir şahın erişiminde ya da duvarda; arada hiçbiri kalmıyor.') + '</figcaption>';
  }

  function figBishops() {
    const a = analyse(ex('net').fen, 'w'), la = a.t.level;
    const b = analyse(ex('bishop').fen, 'w'), lb = b.t.level;
    const touch = V.diagonal(lb.bishops.bBish) & lb.cones.wCone;
    $('f-bishops').innerHTML = '<div class="row r2">' +
      panelHTML(L('A lock: bishop and pawns apart', 'Kilit: fil ve piyonlar ayrı'), L('Black’s bishop on b5, light squares; White’s pawns all on dark', 'Siyahın fili b5’te, açık karelerde; Beyazın piyonları hep koyu karelerde'),
        a.pcs, { w: 0n, b: la.bishops.bBish }, [['b', la.bishops.bBish, '']]) +
      panelHTML(L('No lock: the bishop can take', 'Kilit yok: fil alabilir'), L('the same bishop on b4, dark squares: it reaches a5, c5, e5 and g5 (ringed)', 'aynı fil b4’te, koyu karelerde: a5, c5, e5 ve g5’e ulaşıyor (halkalı)'),
        b.pcs, { w: 0n, b: lb.bishops.bBish, mark: touch }, [['b', lb.bishops.bBish, '']]) +
      '</div><figcaption>' + L('Left: Lichess uxkgEMs4. The bishop roams White’s half, but every white pawn stands on the other colour: it can never take one, and no pawn can ever take it. Right: the bishop moved to a square of the pawns’ colour. Now it can take any of them, the structure can open, and the detector gives no proof.',
        'Solda: Lichess uxkgEMs4. Fil Beyazın yarısında dolaşıyor, ama her beyaz piyon öbür renkte duruyor: hiçbirini alamaz, hiçbir piyon da onu alamaz. Sağda: fil piyonların rengindeki bir kareye taşındı. Artık herhangi birini alabilir, yapı açılabilir ve dedektör ispat vermiyor.') + '</figcaption>';
  }

  function figures() { figBuried(); figShifts(); figCones(); figHalves(); figBishops(); figNet(); figCheck(); }
  function boot() { figures(); MatelessSite.onLang(figures); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
