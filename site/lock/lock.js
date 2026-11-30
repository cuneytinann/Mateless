/* The lock detector tab: the explorer, boards painted from lockviz.js (the detector, pass by pass) and
   checked against mateless.js (the engine) as they are drawn (site/lock/boards.js). Every text is in
   English and Turkish; a change of language paints the explorer again. The figures of the article are
   How it works's (site/how/how.js). */
(function () {
  'use strict';
  const { V, Mt, tr, L, GLYPH, FILES, big, hex, names, esc, EXAMPLES, pieceArray, boardHTML, panelHTML, analyse, frozenOf, wallsOf } = window.LockBoards;
  // The zip lies beside the page on the site; a copy of the page saved on its own fetches it from GitHub.
  if (location.protocol === 'file:')
    document.querySelectorAll('#lockzip, #tab-lock a.zip').forEach(a => { a.href = 'https://github.com/cuneytinann/Mateless/raw/main/mateless-lock.zip'; });

  const pick2 = p => tr() ? p[1] : p[0];

  const side = c => c === 'w' ? L('White', 'Beyaz') : L('Black', 'Siyah');
  const sideGen = c => c === 'w' ? L('White’s', 'Beyazın') : L('Black’s', 'Siyahın');
  const LEVEL_PHRASE = () => ({ none: L('with both kings free', 'iki şah da serbestken'), white: L('with White’s king frozen', 'beyaz şah donmuşken'), black: L('with Black’s king frozen', 'siyah şah donmuşken') });
  const LEVEL_NAME = () => ({ none: L('Both kings free', 'İki şah serbest'), white: L('White’s king frozen', 'Beyaz şah donmuş'), black: L('Black’s king frozen', 'Siyah şah donmuş') });
  const GATE = g => !tr() ? g : ({ 'a knight, rook or queen is on the board': 'tahtada at, kale ya da vezir var', 'two bishops of one side on one colour': 'bir tarafın aynı renkte iki fili var',
    'an en passant capture is possible': 'geçerken alma mümkün' })[g] || g;

  function cyclePanels(a, lv, r) {
    const s = a.s, pcs = a.pcs, [ww, bw] = wallsOf(r, lv, s), W = side('w'), B = side('b');
    return [
      panelHTML(L('Walls', 'Duvarlar'), L('pawns the other side can never take', 'öbür tarafın hiç alamayacağı piyonlar') + (lv.frozen !== 'none' ? L(', and the frozen king', ', bir de donmuş şah') : ''),
        pcs, { w: ww, b: bw }, [['w', ww, ''], ['b', bw, '']], L('Walls', 'Duvarlar') + ': ' + W + ' ' + names(ww) + '; ' + B + ' ' + names(bw)),
      panelHTML(L('Fixed pawns', 'Sabit piyonlar'), L('pawns that can never move or be taken', 'hiç oynayamayacak ve alınamayacak piyonlar'),
        pcs, { w: r.wFixed, b: r.bFixed }, [['w', r.wFixed, ''], ['b', r.bFixed, '']], L('Fixed pawns', 'Sabit piyonlar') + ': ' + W + ' ' + names(r.wFixed) + '; ' + B + ' ' + names(r.bFixed)),
      panelHTML(L('King reaches', 'Şah erişimleri'), L('every square a king may ever stand on', 'bir şahın bir gün durabileceği her kare'), pcs, { w: r.wKing, b: r.bKing }, [['w', r.wKing, ''], ['b', r.bKing, '']]),
      panelHTML(L('Take squares', 'Alım kareleri'), L('where an enemy pawn could one day be taken', 'bir düşman piyonunun bir gün alınabileceği yerler'), pcs, { w: r.wTake, b: r.bTake }, [['w', r.wTake, ''], ['b', r.bTake, '']]),
    ].join('');
  }
  function endPanels(a, lv) {
    const pcs = a.pcs, out = [];
    const cones = lv.cones || lv.quick;
    if (cones) out.push(panelHTML(lv.cones ? L('Cones', 'Koniler') : L('Cones, first walls', 'Koniler, ilk duvarlara göre'), L('every square a pawn may still stand on', 'bir piyonun hâlâ durabileceği her kare'),
      pcs, { w: cones.wCone, b: cones.bCone }, [['w', cones.wCone, ''], ['b', cones.bCone, '']]));
    if (lv.bishops && (lv.bishops.wBish | lv.bishops.bBish)) out.push(panelHTML(L('Bishop reaches', 'Fil erişimleri'), L('every square a bishop may ever stand on', 'bir filin bir gün durabileceği her kare'),
      pcs, { w: lv.bishops.wBish, b: lv.bishops.bBish }, [['w', lv.bishops.wBish, ''], ['b', lv.bishops.bBish, '']]));
    if (lv.net) {
      const n = lv.net, fl = a.flagged, mt = a.flagged === 'w' ? 'b' : 'w';
      out.push(panelHTML(L('Mating net', 'Mat ağı'),
        L(sideGen(fl) + ' king: where ' + side(mt) + ' may attack, and the flights', sideGen(fl) + ' şahı: ' + side(mt) + ' nereye saldırabilir, kaçış kareleri nerede'), pcs, n,
        [['', n.reach, L('reach', 'erişim')], ['', n.attack & n.reach, L('attacked', 'saldırı altında')], ['', n.caught, L('no flight', 'kaçışsız')]]));
    }
    return out.join('');
  }

  const isFixed = (lv, k) => k === lv.rounds.length - 1 && !!lv.final && lv.leak !== 'the frozen king can move';
  function passNote(lv, k, s) {
    const r = lv.rounds[k];
    if (r.start) return L('Start: every pawn is a wall and fixed; each king stands on its own square, and so do its take squares.',
      'Başlangıç: her piyon duvar ve sabit; her şah kendi karesinde, alım kareleri de orada.');
    const p = lv.rounds[k - 1], bits = [];
    const [pw, pb] = wallsOf(p, lv, s), [cw, cb] = wallsOf(r, lv, s);
    const lost = (a, b) => a & V.not(b);
    const lw = lost(pw, cw), lb = lost(pb, cb), fw = lost(p.wFixed, r.wFixed), fb = lost(p.bFixed, r.bFixed);
    if (lw) bits.push(L('White’s wall ' + names(lw) + ' falls (Black may take it)', 'Beyazın duvarı ' + names(lw) + ' düşüyor (Siyah alabilir)'));
    if (lb) bits.push(L('Black’s wall ' + names(lb) + ' falls (White may take it)', 'Siyahın duvarı ' + names(lb) + ' düşüyor (Beyaz alabilir)'));
    if (fw) bits.push(L('White’s ' + names(fw) + ' may move', 'Beyazın ' + names(fw) + ' piyonu oynayabilir'));
    if (fb) bits.push(L('Black’s ' + names(fb) + ' may move', 'Siyahın ' + names(fb) + ' piyonu oynayabilir'));
    const gk = (a, b) => V.count(b & V.not(a));
    const kw = gk(p.wKing, r.wKing), kb = gk(p.bKing, r.bKing), tw = gk(p.wTake, r.wTake), tb = gk(p.bTake, r.bTake);
    if (kw || kb) bits.push(L('the king reaches grow by ' + kw + ' (White) and ' + kb + ' (Black) squares', 'şah erişimleri ' + kw + ' (Beyaz) ve ' + kb + ' (Siyah) kare büyüyor'));
    if (tw || tb) bits.push(L('the take squares by ' + tw + ' and ' + tb, 'alım kareleri ' + tw + ' ve ' + tb));
    if (r.stable) return L('Pass ' + k + ': the walls and fixed pawns are as before, so nothing else can change. This is the fixed point.',
      k + '. geçiş: duvarlar ve sabit piyonlar öncekiyle aynı, başka hiçbir şey değişemez. Sabit nokta bu.');
    const end = isFixed(lv, k) ? L(' No fixed pawn, reach or take square changed, so the loop stops: this is the fixed point.',
      ' Hiçbir sabit piyon, erişim ya da alım karesi değişmedi; döngü duruyor: sabit nokta bu.') : '';
    return L('Pass ' + k + ': ', k + '. geçiş: ') + (bits.length ? bits.join('; ') : L('nothing changes', 'hiçbir şey değişmiyor')) + '.' + end;
  }

  const LEAK_TEXT = () => ({
    'quick: a pawn can promote': L('even against the first walls a pawn’s cone reaches the last rank', 'ilk duvarlara göre bile bir piyonun konisi son yataya ulaşıyor'),
    'quick: two pawns can meet': L('even against the first walls a black cone square lies diagonally in front of a white one', 'ilk duvarlara göre bile bir siyah koni karesi bir beyaz koni karesinin çapraz önünde'),
    'a pawn can promote': L('a cone reaches the last rank: a pawn might promote', 'bir koni son yataya ulaşıyor: bir piyon terfi edebilir'),
    'two pawns can meet (a capture)': L('a black cone square lies diagonally in front of a white one: a capture is possible', 'bir siyah koni karesi bir beyaz koni karesinin çapraz önünde: alış mümkün'),
    'a bishop meets a pawn\'s path': L('a square diagonally next to a bishop’s reach lies in an enemy cone: bishop and pawn could meet', 'bir filin erişiminin çapraz komşusu olan bir kare düşman konisinde: fil ile piyon karşılaşabilir'),
    'the frozen king can move': L('the frozen king’s reach grew: it can move after all', 'donmuş şahın erişimi büyüdü: şah oynayabiliyor'),
    'the flagged king may be mated': L('some attacked square in the king’s reach has no guaranteed flight', 'şahın erişimindeki saldırı altındaki bir karenin güvenli kaçışı yok'),
  });

  /* ── the explorer ───────────────────────────────────────────────────────── */
  const st = { a: null, level: 0, pass: 0, fen: '', flagged: 'w' };
  const $ = id => document.getElementById(id);

  function showExplorer(fen, flagged) {
    st.fen = fen; st.flagged = flagged;
    const a = analyse(fen, flagged);
    const err = $('fenerr');
    if (a.error) { err.textContent = a.error; err.classList.remove('hide'); st.a = null; return; }
    err.textContent = a.note; err.classList.toggle('hide', !a.note);
    st.a = a;
    const tried = a.t.levels.map((lv, i) => [lv, i]).filter(([lv]) => !lv.skipped);
    st.level = a.t.proved ? a.t.levels.indexOf(a.t.level) : (tried.length ? tried[tried.length - 1][1] : 0);
    const lv = a.t.levels[st.level];
    st.pass = lv && lv.rounds ? lv.rounds.length - 1 : 0;
    render();
  }

  function render() {
    const a = st.a; if (!a) return;
    const t = a.t, LN = LEVEL_NAME(), LT = LEAK_TEXT();
    // levels
    let lh = '<span class="lab">' + L('Level', 'Seviye') + '</span>';
    if (t.gate) lh += '<button type="button" disabled aria-pressed="false">' + L('no level: ', 'seviye yok: ') + esc(GATE(t.gate)) + '</button>';
    t.levels.forEach((lv, i) => {
      const mark = lv.skipped ? L(' (not tried)', ' (denenmedi)') : lv.leak ? ' ✗' : ' ✓';
      lh += '<button type="button" data-lv="' + i + '" aria-pressed="' + (i === st.level) + '"' + (lv.skipped ? ' class="off" disabled' : '') + '>' + LN[lv.frozen] + mark + '</button>';
    });
    $('lvls').innerHTML = lh;
    const lv = t.levels[st.level];
    // passes
    let ph = '';
    if (lv && lv.rounds && lv.rounds.length) {
      ph = '<span class="lab">' + L('Pass', 'Geçiş') + '</span>';
      lv.rounds.forEach((r, k) => {
        const lab = r.start ? L('Start', 'Başlangıç') : isFixed(lv, k) ? k + L(': fixed point', ': sabit nokta') : String(k);
        ph += '<button type="button" data-ps="' + k + '" aria-pressed="' + (k === st.pass) + '">' + lab + '</button>';
      });
    }
    $('passes').innerHTML = ph;
    // boards
    if (lv && lv.rounds && lv.rounds.length) {
      $('cyc').innerHTML = cyclePanels(a, lv, lv.rounds[st.pass]);
      $('passnote').textContent = passNote(lv, st.pass, a.s);
    } else {
      $('cyc').innerHTML = '';
      $('passnote').textContent = t.gate ? L('No sets are built: ', 'Hiç küme kurulmuyor: ') + GATE(t.gate) + '.' :
        lv && lv.leak && lv.leak.startsWith('quick') ? L('The quick test fails before the loop starts: ', 'Hızlı test döngü başlamadan düşüyor: ') + LT[lv.leak] + '.' : '';
    }
    const atEnd = lv && lv.rounds && st.pass === lv.rounds.length - 1;
    $('endp').innerHTML = lv && (atEnd || !lv.rounds.length) ? endPanels(a, lv) : '';
    $('endp').parentElement.classList.toggle('hide', !$('endp').innerHTML);
    // key
    let kh = '<span><i class="w"></i>' + L('White’s set', 'Beyazın kümesi') + '</span><span><i class="b"></i>' + L('Black’s set', 'Siyahın kümesi') + '</span><span><i class="x"></i>' + L('in both', 'ikisinde de') + '</span>';
    if (lv && lv.net && atEnd) kh += '<span><i class="r"></i>' + L('flagged king’s reach', 'bayrağı düşen şahın erişimi') + '</span><span><i class="a"></i>' + L('attacked', 'saldırı altında') +
      '</span><span><i class="f"></i>' + L('attacked, with a flight', 'saldırı altında, kaçışı var') + '</span><span><i class="c"></i>' + L('no flight', 'kaçışsız') + '</span>';
    $('key').innerHTML = kh;
    // verdict
    const fl = side(a.flagged), other = side(a.flagged === 'w' ? 'b' : 'w');
    let vh;
    if (t.proved) {
      vh = '<span class="chip k-draw">' + L('Lock', 'Kilit') + '</span><span class="why">' +
        L(fl + ' can never be mated, ' + LEVEL_PHRASE()[t.level.frozen] + '.', fl + ' hiç mat edilemez, ' + LEVEL_PHRASE()[t.level.frozen] + '.') +
        (a.otherProved ? L(' Neither can ' + other + ': a dead position (5.2.2).', ' ' + other + ' de edilemez: ölü pozisyon (5.2.2).') : '') + '</span>';
    } else {
      const why = t.gate ? GATE(t.gate) : (LT[(t.levels.filter(l => !l.skipped).pop() || {}).leak] || L('no level proves it', 'hiçbir seviye ispatlamıyor'));
      vh = '<span class="chip k-open">' + L('No proof', 'İspat yok') + '</span><span class="why">' + esc(why) + '.</span>';
    }
    vh += '<span class="agree">' + (a.agree ? L('mateless.js gives the same verdict', 'mateless.js aynı hükmü veriyor') + (t.proved ? L(' and the same sets.', ', kümeler de aynı.') : '.') :
      L('mateless.js disagrees with this drawing: please report the FEN.', 'mateless.js bu çizimle aynı fikirde değil: lütfen FEN’i bildir.')) + '</span>';
    $('vd').innerHTML = vh;
  }

  function fillExamples() {
    const sel = $('exsel'), v = sel.value;
    sel.innerHTML = EXAMPLES.map(e => '<option value="' + e.id + '">' + esc(pick2(e.name)) + '</option>').join('');
    if (v) sel.value = v;
  }
  function wireExplorer() {
    const sel = $('exsel');
    fillExamples();
    const pick = () => {
      const e = EXAMPLES.find(x => x.id === sel.value);
      $('fenin').value = e.fen; $('flsel').value = e.flagged;
      showExplorer(e.fen, e.flagged);
    };
    sel.addEventListener('change', pick);
    $('flsel').addEventListener('change', () => showExplorer($('fenin').value, $('flsel').value));
    $('fengo').addEventListener('click', () => showExplorer($('fenin').value, $('flsel').value));
    $('fenin').addEventListener('keydown', e => { if (e.key === 'Enter') showExplorer($('fenin').value, $('flsel').value); });
    $('lvls').addEventListener('click', e => {
      const b = e.target.closest('button[data-lv]'); if (!b) return;
      st.level = +b.dataset.lv; const lv = st.a.t.levels[st.level];
      st.pass = lv.rounds && lv.rounds.length ? lv.rounds.length - 1 : 0; render();
    });
    $('passes').addEventListener('click', e => {
      const b = e.target.closest('button[data-ps]'); if (!b) return;
      st.pass = +b.dataset.ps; render();
    });
    pick();
  }

  function boot() {
    try { wireExplorer(); }
    catch (e) { const el = $('fenerr'); el.textContent = L('This page could not draw its boards: ', 'Bu sayfa tahtalarını çizemedi: ') + e.message; el.classList.remove('hide'); throw e; }
    MatelessSite.onLang(() => { fillExamples(); if (st.a) render(); else if (st.fen) showExplorer(st.fen, st.flagged); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* the slides at the head of the tab follow the site's language */
(function () {
  const f = document.getElementById('lockslides');
  if (!f) return;
  const send = () => { try { f.contentWindow.postMessage({ matelessLang: MatelessSite.lang }, '*'); } catch (e) {} };
  f.addEventListener('load', send);
  MatelessSite.onLang(send);
})();
