# site/: the sources of index.html

`index.html` is the whole site in one file. It is built from this folder by
`node tools/build-site.js` (and `node tools/build-site.js --check` says whether it is up to date;
`test/build_check.js` asks that too). Edit the sources here, never `index.html`.

```
head.html, head-comment.txt   the page's <head> and the comment at its top (licences follow it)
site.css                      the look every tab shares: colours, type, forms, boards, tables
shell.html, shell.css         the bar (tabs, language, download) and the six tab containers
shell.js                      the frame: which tab shows, the language, the address
arbiter/                      the arbiter: arbiter.html, arbiter.css, arbiter.js
second/                       the full version (the second-version branch, 79208f4): mateless.js, for the arbiter;
                              mateless.d.ts, mateless-wasm.js, mateless.wasm and rust/src, for the Engine tab
lock/                         the lock detector: lock.html, lock.css, lock.js (the slides, the explorer,
                              the download); slides.html, the slides at the head of the tab, which the
                              build copies to lock-slides.html beside index.html; boards.js, the
                              example positions and the boards the explorer and How it works share;
                              lockviz.js, a display copy of the detector (test/lockviz_check.js)
how/                          How it works, the algorithm with the code: how.html, how.css (after the
                              lock tab's lock.css), how.js (its figures). <!--rust FILE fn …--> in
                              how.html is replaced, when the page is built, by those functions of
                              rust/src/FILE as they are
rules/                        the rules (FIDE 5.2.2, 6.9, 5.1.2): rules.html, rules.css
scan/                         the Lichess scan: scan.html, scan.css, scan.js on the page;
                              scan-core.js and worker-glue.js in the workers; fzstd.js (MIT)
chasolver/                    chasolver's JavaScript port (3.0.0, main's stalemate-filter fix and ours):
                              engine.js and glue.js (MIT,
                              LICENSE.txt), the tab's chasolver.html, chasolver.css, chasolver.js
download/                     the Engine tab: download.html, download.css, download.js, and builder.js,
                              which makes a package (also run by test/package_check.js)
```

How the page is put together:
- **One engine each.** `mateless.js` is embedded once, as `<script id="mateless-engine">`;
  chasolver's port once, as `<script id="cha-engine">`. The arbiter, the lock tab and the scan
  use the first; the chasolver tab and the scan use the second. Workers are started from the
  text of those same scripts, so a worker always runs the page's engines.
- **The full version, in the arbiter only.** `second/mateless.js` is the engine of the full
  (second) version, built on the `second-version` branch and copied here unchanged; it is embedded as text,
  `<script id="mateless-engine-2" type="text/plain">`. The arbiter's "version" choice runs it
  (positions and games alike) and only then: until it is picked, the page runs `mateless.js`
  alone. Files it exports end in `-second.csv`.
- **The Engine tab's files.** Besides the two engines, a package needs each version's type
  declarations, WebAssembly module and wrapper, Rust sources and the licence
  (`tools/package-sources.js`: this repository's for the fast version, `second/` for the full one).
  They are embedded once, as one gzip of JSON in base64, `<script id="pkg-data" type="text/plain">`,
  read only when a package is made or the arbiter first judges in WebAssembly (the browser's
  `DecompressionStream`). The engines come from `#mateless-engine` and `#mateless-engine-2`, as they are.
- **The arbiter's language.** The arbiter judges its positions in WebAssembly by default: the
  chosen version's `mateless.wasm` and `mateless-wasm.js` from `#pkg-data`, compiled the first time
  a run needs them. A line the module refuses, or with a castling field, goes to the JavaScript
  engine, which says why; the detail view, the board editor and the games' moves are JavaScript's.
  Where the browser has no WebAssembly or `DecompressionStream`, or the module does not load, the
  page judges in JavaScript and says so.
- **Tabs do not touch each other.** Each tab's style sheet is scoped to its container
  (`#tab-arbiter`, `#tab-lock`, `#tab-how`, `#tab-rules`, `#tab-scan`, `#tab-chasolver`, `#tab-download`) when the page is
  built; ids are unique across tabs (chasolver's start with `cha-`, the scan's with `scan-`, the
  rules' anchors with `r-`); each tab's script looks only inside its own container.
- **The address.** `#arbiter` (the default), `#lock`, `#how`, `#rules`, `#scan`, `#chasolver`, `#download`;
  `#chasolver?fen=…&side=white|black` hands a position to chasolver; `#<id>` of anything inside
  a tab opens that tab and scrolls there.
- **Two languages.** English unless the reader chooses Turkish (kept in the browser as
  `mateless-lang`). The arbiter and chasolver keep their texts in dictionaries; the lock tab, the
  rules, the scan and the Engine tab write each text twice, `lang="en"` and `lang="tr"`, and the page shows the
  chosen one. A script that writes text asks `MatelessSite.lang` and listens with
  `MatelessSite.onLang`.
