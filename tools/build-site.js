'use strict';
/* Builds index.html, the whole site in one file, from site/ (see site/README.md) and the engines:
     mateless.js             the engine, as <script id="mateless-engine"> (test/build_check.js
                             checks that it is the current one)
     site/second/mateless.js the second version's engine (built on the second-version branch), as text in
                             <script id="mateless-engine-2" type="text/plain">: the arbiter runs it
                             only when the reader picks the second version
     site/chasolver/*.js     chasolver's JavaScript port, run by the chasolver tab and, as text,
                             by the Lichess scan's workers
     the Download tab's files (tools/package-sources.js): each version's type declarations,
                             WebAssembly module and wrapper and Rust sources, and the licence, as one
                             gzip of JSON in base64, <script id="pkg-data" type="text/plain">; the
                             arbiter judges its positions with the WebAssembly modules and wrappers
     lock-slides.html        site/lock/slides.html as it is: the lock detector's slides, which the Lock
                             detector tab shows in a frame (and which can be linked to on their own)
   Each tab's style sheet is scoped to its tab (#tab-arbiter, #tab-lock, …), so the tabs cannot restyle
   one another; site/site.css and site/shell.css are the look they share.
   Usage: node tools/build-site.js [--check]    (--check: fail if index.html is not what it builds) */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { packageSources } = require('./package-sources.js');
const root = path.join(__dirname, '..'), S = path.join(root, 'site');
const read = f => fs.readFileSync(path.join(S, f), 'utf8');
const TABS = ['arbiter', 'lock', 'how', 'rules', 'scan', 'chasolver', 'download'];

/* <!--rust FILE fn …--> in a tab's page: those functions of rust/src/FILE, with their doc comments and
   attributes, as they are now (How it works quotes the engine itself, so it cannot drift from it) */
function rustExcerpts(html) {
  return html.replace(/<!--rust (\S+) ([^>]+?)-->/g, (_, file, list) => {
    const src = fs.readFileSync(path.join(root, 'rust', 'src', file), 'utf8').split('\n'), fns = list.trim().split(/\s+/);
    const text = fns.map(name => {
      const at = src.findIndex(l => new RegExp('^\\s*(pub(\\([a-z]+\\))? )?fn ' + name + '\\b').test(l));
      if (at < 0) throw new Error('rust/src/' + file + ' has no fn ' + name);
      let a = at; while (a > 0 && /^\s*(\/\/\/|#\[)/.test(src[a - 1])) a--;
      let b = at, depth = 0, open = false;
      for (; b < src.length; b++) { for (const ch of src[b]) { if (ch === '{') { depth++; open = true; } else if (ch === '}') depth--; } if (open && depth === 0) break; }
      return src.slice(a, b + 1).join('\n');
    }).join('\n\n');
    const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const code = text.split('\n').map(l => { const c = l.indexOf('//'); return c < 0 ? esc(l) : esc(l.slice(0, c)) + '<span class="c">' + esc(l.slice(c)) + '</span>'; }).join('\n');
    return '<pre class="rs"><code>' + code + '</code></pre>\n<p class="codesrc"><a href="https://github.com/cuneytinann/Mateless/blob/main/rust/src/' + file + '">rust/src/' + file + '</a> · ' +
      fns.map(n => '<code>' + n + '</code>').join(', ') + '</p>';
  });
}

/* the Download tab's files, the engines apart (the page holds them): gzip of JSON, in base64 */
function packageData() {
  const P = packageSources(), v = x => ({ dts: x.dts, wasmJs: x.wasmJs, wasm: Buffer.from(x.wasm).toString('base64'), rust: x.rust });
  const json = JSON.stringify({ license: P.license, fast: v(P.fast), full: v(P.full) });
  return zlib.gzipSync(Buffer.from(json), { level: 9 }).toString('base64');
}

/* the end of the block that opens at s[at] ('{') */
function closing(s, at) {
  for (let d = 0, i = at; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && --d === 0) return i;
  }
  throw new Error('unbalanced braces in a style sheet');
}
/* a selector list split at its top-level commas */
function selectors(list) {
  const out = []; let d = 0, from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--;
    else if (c === ',' && d === 0) { out.push(list.slice(from, i)); from = i + 1; }
  }
  out.push(list.slice(from));
  return out.map(x => x.trim()).filter(Boolean);
}
/* every rule of css made to apply inside the element `scope` only; :root, html and body mean the tab */
function scoped(css, scope) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '', i = 0;
  for (;;) {
    while (i < css.length && /\s/.test(css[i])) i++;
    if (i >= css.length) return out;
    const brace = css.indexOf('{', i);
    if (css[i] === '@') {
      const semi = css.indexOf(';', i);
      if (semi >= 0 && (brace < 0 || semi < brace)) { out += css.slice(i, semi + 1) + '\n'; i = semi + 1; continue; }
      const head = css.slice(i, brace).trim(), end = closing(css, brace), body = css.slice(brace + 1, end);
      out += /^@(media|supports|container)\b/.test(head) ? head + '{\n' + scoped(body, scope) + '}\n' : head + '{' + body.trim() + '}\n';
      i = end + 1; continue;
    }
    const end = closing(css, brace);
    const sel = selectors(css.slice(i, brace)).map(x => {
      if (x === ':root' || x === 'html' || x === 'body') return scope;
      if (/^(:root|html|body)[\s>+~]/.test(x)) return scope + x.replace(/^(:root|html|body)/, '');
      return scope + ' ' + x;
    });
    out += sel.join(',') + '{' + css.slice(brace + 1, end).trim() + '}\n';
    i = end + 1;
  }
}
const script = (s, id, type) => {
  if (/<\/script/i.test(s)) throw new Error((id || 'a script') + ' contains "</script"');
  return '<script' + (id ? ' id="' + id + '"' : '') + (type ? ' type="' + type + '"' : '') + '>\n' + s.trim() + '\n</script>\n';
};

function build() {
  const engine = fs.readFileSync(path.join(root, 'mateless.js'), 'utf8').trim();
  let body = read('shell.html');
  for (const t of TABS) body = body.replace('%%' + t.toUpperCase() + '%%', () => rustExcerpts(read(t + '/' + t + '.html')).trim());
  if (/%%[A-Z]+%%/.test(body)) throw new Error('a tab is missing from site/shell.html');
  /* How it works wears the lock tab's article style, and its own */
  const css = TABS.map(t => '/* ' + t + ' */\n' + scoped((t === 'how' ? read('lock/lock.css') + '\n' : '') + read(t + '/' + t + '.css'), '#tab-' + t)).join('');
  return '<!DOCTYPE html>\n<html lang="en">\n<!--\n' + read('head-comment.txt').trim() + '\n\n' +
    '—————————————————————————————————————————————————————————————————————————————————————\n\n' +
    read('chasolver/LICENSE.txt').trim() + '\n\n' +
    '—————————————————————————————————————————————————————————————————————————————————————\n\n' +
    read('scan/LICENSE-fzstd.txt').trim() + '\n-->\n' +
    read('head.html').trim() + '\n' +
    '<style id="site">\n' + read('site.css').trim() + '\n</style>\n' +
    '<style id="shell">\n' + read('shell.css').trim() + '\n</style>\n' +
    '<style id="tabs">\n' + css.trim() + '\n</style>\n' +
    '<body>\n' + body.trim() + '\n\n' +
    '<script id="mateless-engine">\n' + engine + '\n</script>\n' +
    script(read('second/mateless.js'), 'mateless-engine-2', 'text/plain') +
    script(read('chasolver/engine.js'), 'cha-engine') +
    script(read('chasolver/glue.js'), 'cha-glue') +
    script(read('scan/fzstd.js'), 'scan-fzstd', 'text/plain') +
    script(read('scan/scan-core.js'), 'scan-core', 'text/plain') +
    script(read('scan/worker-glue.js'), 'scan-worker', 'text/plain') +
    script(packageData(), 'pkg-data', 'text/plain') +
    script(read('shell.js')) +
    script(read('arbiter/arbiter.js')) +
    script(read('lock/lockviz.js')) +
    script(read('lock/boards.js')) +
    script(read('lock/lock.js')) +
    script(read('how/how.js')) +
    script(read('scan/scan.js')) +
    script(read('chasolver/chasolver.js')) +
    script(read('download/builder.js')) +
    script(read('download/download.js')) +
    script('MatelessSite.start();') +
    '</body>\n</html>\n';
}

const outputs = [['index.html', build()], ['lock-slides.html', read('lock/slides.html')]];
if (process.argv.includes('--check')) {
  let stale = 0;
  for (const [name, out] of outputs) {
    const target = path.join(root, name), now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (now !== out) { console.log(name + ' is not what site/ builds: run node tools/build-site.js'); stale++; }
  }
  if (stale) process.exit(1);
  console.log('index.html and lock-slides.html are up to date');
} else {
  for (const [name, out] of outputs) { fs.writeFileSync(path.join(root, name), out); console.log(name, Buffer.byteLength(out), 'B'); }
}
