// Builds the web-only (static) version of TURBO PALS, e.g. for GitHub Pages.
//
//   node tools/build-static.js [outDir=dist-static]
//
// Copies public/ plus the three.js modules and fonts that the Node server normally serves
// from node_modules. The phone multiplayer needs the Node server (Socket.IO), so the static
// build drops the controller page and the socket.io script; everything single-player works.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.cwd(), process.argv[2] || 'dist-static');
const NM = path.join(ROOT, 'node_modules');

const need = [path.join(NM, 'three/build/three.module.js'), path.join(NM, '@fontsource/fredoka'), path.join(NM, '@fontsource/bungee')];
for (const f of need) {
  if (!fs.existsSync(f)) { console.error(`missing ${f} — run "npm install" first`); process.exit(1); }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// game files
fs.cpSync(path.join(ROOT, 'public'), OUT, {
  recursive: true,
  filter: (src) => !/controller(\.html|\.css)$/.test(src) && !src.includes(`${path.sep}controller${path.sep}`) && !src.endsWith(`${path.sep}controller`),
});

// three.js (only the files the game imports)
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'LICENSE']) {
  copy(path.join(NM, 'three', f), path.join(OUT, 'vendor/three', f));
}

// fonts
for (const [pkg, weights] of [['fredoka', [400, 500, 600, 700]], ['bungee', [400]]]) {
  const src = path.join(NM, '@fontsource', pkg);
  for (const w of weights) copy(path.join(src, `${w}.css`), path.join(OUT, 'fonts', pkg, `${w}.css`));
  fs.cpSync(path.join(src, 'files'), path.join(OUT, 'fonts', pkg, 'files'), { recursive: true, filter: (f) => !f.endsWith('.woff') || f.endsWith('.woff2') });
  if (fs.existsSync(path.join(src, 'LICENSE'))) copy(path.join(src, 'LICENSE'), path.join(OUT, 'fonts', pkg, 'LICENSE'));
}

// index.html: no socket.io on a static host
const indexPath = path.join(OUT, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
const before = html;
html = html.replace(/\s*<script src="\.\/socket\.io\/socket\.io\.min\.js"><\/script>/, '\n  <script>window.TP_STATIC = true;</script>');
if (html === before) { console.error('could not find the socket.io script tag in index.html'); process.exit(1); }
fs.writeFileSync(indexPath, html);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

let files = 0, bytes = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
walk(OUT);
console.log(`static build: ${files} files, ${(bytes / 1048576).toFixed(1)} MB -> ${OUT}`);
