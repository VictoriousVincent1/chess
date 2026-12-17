// Copies the single-threaded lite Stockfish build into public/ so it can run in a Web Worker.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
const src = 'node_modules/stockfish/bin';
const dest = 'public/engine';
mkdirSync(dest, { recursive: true });
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  if (existsSync(`${src}/${f}`)) copyFileSync(`${src}/${f}`, `${dest}/${f}`);
}
// Stockfish is GPL-3.0: ship its licence alongside the binary.
if (existsSync('node_modules/stockfish/Copying.txt')) copyFileSync('node_modules/stockfish/Copying.txt', `${dest}/COPYING.txt`);
console.log('Stockfish engine copied to public/engine');
