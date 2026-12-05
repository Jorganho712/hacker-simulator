// Builds the web-only (static) version of TURBO PALS, e.g. for GitHub Pages.
//
//   node tools/build-static.js [outDir=dist-static]
//
// Copies public/ plus the three.js modules, fonts, PeerJS and the QR code generator that the
// Node server normally serves from node_modules. Without the server there is no Socket.IO, so
// both pages switch to the peer-to-peer phone link (js/net/p2p.js); the phone controller is
// published as controller.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.cwd(), process.argv[2] || 'dist-static');
const NM = path.join(ROOT, 'node_modules');

const need = ['three/build/three.module.js', '@fontsource/fredoka', '@fontsource/bungee', 'peerjs/dist/peerjs.min.js', 'qrcode-generator/dist/qrcode.mjs'].map((f) => path.join(NM, f));
for (const f of need) {
  if (!fs.existsSync(f)) { console.error(`missing ${f} — run "npm install" first`); process.exit(1); }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// game + controller files
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });

const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

// three.js (only the files the game imports)
for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'LICENSE']) {
  copy(path.join(NM, 'three', f), path.join(OUT, 'vendor/three', f));
}

// peer-to-peer phone link + QR codes drawn in the browser (licence headers are inside the files)
copy(path.join(NM, 'peerjs/dist/peerjs.min.js'), path.join(OUT, 'vendor/peerjs/peerjs.min.js'));
copy(path.join(NM, 'peerjs/LICENSE'), path.join(OUT, 'vendor/peerjs/LICENSE'));
copy(path.join(NM, 'qrcode-generator/dist/qrcode.mjs'), path.join(OUT, 'vendor/qrcode-generator/qrcode.mjs'));

// fonts
for (const [pkg, weights] of [['fredoka', [400, 500, 600, 700]], ['bungee', [400]]]) {
  const src = path.join(NM, '@fontsource', pkg);
  for (const w of weights) copy(path.join(src, `${w}.css`), path.join(OUT, 'fonts', pkg, `${w}.css`));
  fs.cpSync(path.join(src, 'files'), path.join(OUT, 'fonts', pkg, 'files'), { recursive: true, filter: (f) => !f.endsWith('.woff') || f.endsWith('.woff2') });
  if (fs.existsSync(path.join(src, 'LICENSE'))) copy(path.join(src, 'LICENSE'), path.join(OUT, 'fonts', pkg, 'LICENSE'));
}

// index.html + controller.html: no socket.io on a static host
const SOCKET_TAG = /\s*<script src="\.\/socket\.io\/socket\.io\.min\.js"><\/script>/;
for (const page of ['index.html', 'controller.html']) {
  const p = path.join(OUT, page);
  const before = fs.readFileSync(p, 'utf8');
  const html = before.replace(SOCKET_TAG, '\n  <script>window.TP_STATIC = true;</script>');
  if (html === before) { console.error(`could not find the socket.io script tag in ${page}`); process.exit(1); }
  fs.writeFileSync(p, html);
}
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

let files = 0, bytes = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += fs.statSync(p).size; } } };
walk(OUT);
console.log(`static build: ${files} files, ${(bytes / 1048576).toFixed(1)} MB -> ${OUT}`);
