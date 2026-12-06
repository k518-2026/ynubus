// QR code generator (version 3, error correction M, byte mode) with a built-in decode check.
// Usage: node scripts/make-qr.js "https://example.com/" qr.svg
// No dependencies. The matrix is verified before the SVG is written:
//   - the function-module count matches the version 3 spec (274 of 841)
//   - both format-info copies agree and pass the BCH check
//   - Reed-Solomon syndromes of the read-back codewords are all zero
//   - the decoded text equals the input
'use strict';
const fs = require('fs');

const VER = 3, SIZE = 29, DATA_CW = 44, EC_CW = 26;
const text = process.argv[2], outPath = process.argv[3];
if (!text || !outPath) { console.error('usage: node make-qr.js <text> <out.svg>'); process.exit(1); }

// ---- GF(256), polynomial 0x11D ----
function gmul(a, b) {
  let r = 0;
  for (let i = 7; i >= 0; i--) { r = (r << 1) ^ ((r >>> 7) * 0x11D); r ^= ((b >>> i) & 1) * a; }
  return r & 0xFF;
}
function rsDivisor(degree) {
  const r = new Array(degree).fill(0); r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = gmul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    root = gmul(root, 2);
  }
  return r;
}
function rsRemainder(data, div) {
  const r = div.map(() => 0);
  for (const b of data) {
    const f = b ^ r.shift(); r.push(0);
    div.forEach((c, i) => { r[i] ^= gmul(c, f); });
  }
  return r;
}

// ---- data codewords ----
const bytes = Array.from(Buffer.from(text, 'utf8'));
let bits = [];
const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
put(0b0100, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8));
if (bits.length > DATA_CW * 8) { console.error('text too long for version 3-M'); process.exit(1); }
put(0, Math.min(4, DATA_CW * 8 - bits.length));
while (bits.length % 8) bits.push(0);
for (let p = 0xEC; bits.length < DATA_CW * 8; p ^= 0xEC ^ 0x11) put(p, 8);
const data = [];
for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
const codewords = data.concat(rsRemainder(data, rsDivisor(EC_CW)));

// ---- matrix ----
const modules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
const isFn = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
const setFn = (x, y, v) => { modules[y][x] = v; isFn[y][x] = true; };
const bit = (v, i) => ((v >>> i) & 1) !== 0;

for (let i = 0; i < SIZE; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
function finder(cx, cy) {
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) setFn(x, y, d !== 2 && d !== 4);
  }
}
finder(3, 3); finder(SIZE - 4, 3); finder(3, SIZE - 4);
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(22 + dx, 22 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);

function formatBits(mask) { // EC level M = 0b00
  const d = (0 << 3) | mask;
  let rem = d;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((d << 10) | rem) ^ 0x5412;
}
function drawFormat(mask) {
  const b = formatBits(mask);
  for (let i = 0; i <= 5; i++) setFn(8, i, bit(b, i));
  setFn(8, 7, bit(b, 6)); setFn(8, 8, bit(b, 7)); setFn(7, 8, bit(b, 8));
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(b, i));
  for (let i = 0; i < 8; i++) setFn(SIZE - 1 - i, 8, bit(b, i));
  for (let i = 8; i < 15; i++) setFn(8, SIZE - 15 + i, bit(b, i));
  setFn(8, SIZE - 8, true);
}
drawFormat(0);

const fnCount = isFn.flat().filter(Boolean).length;
if (fnCount !== 274) { console.error('function module count', fnCount, '!= 274'); process.exit(2); }

// place codewords (zigzag)
{
  let i = 0;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < SIZE; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? SIZE - 1 - vert : vert;
      if (!isFn[y][x] && i < codewords.length * 8) { modules[y][x] = bit(codewords[i >>> 3], 7 - (i & 7)); i++; }
    }
  }
}

const maskFns = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
];
function applyMask(m) { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!isFn[y][x] && maskFns[m](x, y)) modules[y][x] = !modules[y][x]; }

function penalty() {
  let p = 0;
  const lines = [];
  for (let y = 0; y < SIZE; y++) lines.push(modules[y].slice());
  for (let x = 0; x < SIZE; x++) lines.push(modules.map(r => r[x]));
  for (const ln of lines) {
    let run = 1;
    for (let i = 1; i <= ln.length; i++) {
      if (i < ln.length && ln[i] === ln[i - 1]) run++;
      else { if (run >= 5) p += 3 + (run - 5); run = 1; }
    }
    const s = ln.map(v => (v ? '1' : '0')).join('');
    for (let i = 0; i + 11 <= s.length; i++) {
      const w = s.substr(i, 11);
      if (w === '10111010000' || w === '00001011101') p += 40;
    }
  }
  for (let y = 0; y < SIZE - 1; y++) for (let x = 0; x < SIZE - 1; x++) {
    const v = modules[y][x];
    if (v === modules[y][x + 1] && v === modules[y + 1][x] && v === modules[y + 1][x + 1]) p += 3;
  }
  const dark = modules.flat().filter(Boolean).length;
  p += Math.floor(Math.abs(dark * 20 - SIZE * SIZE * 10) / (SIZE * SIZE)) * 10;
  return p;
}

let best = 0, bestP = Infinity;
for (let m = 0; m < 8; m++) {
  applyMask(m); drawFormat(m);
  const p = penalty();
  if (p < bestP) { bestP = p; best = m; }
  applyMask(m); // undo
}
applyMask(best); drawFormat(best);

// ---- independent read-back check ----
function verify() {
  const fmtA = [], fmtB = [];
  for (let i = 0; i <= 5; i++) fmtA[i] = modules[i][8];
  fmtA[6] = modules[7][8]; fmtA[7] = modules[8][8]; fmtA[8] = modules[8][7];
  for (let i = 9; i < 15; i++) fmtA[i] = modules[8][14 - i];
  for (let i = 0; i < 8; i++) fmtB[i] = modules[8][SIZE - 1 - i];
  for (let i = 8; i < 15; i++) fmtB[i] = modules[SIZE - 15 + i][8];
  const toNum = a => a.reduce((n, v, i) => n | ((v ? 1 : 0) << i), 0);
  const a = toNum(fmtA), b = toNum(fmtB);
  if (a !== b) throw new Error('format copies differ');
  let found = -1;
  for (let m = 0; m < 8; m++) if (formatBits(m) === a) found = m;
  if (found < 0) throw new Error('format info fails BCH');
  // unmask on a copy and read codewords
  const grid = modules.map(r => r.slice());
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!isFn[y][x] && maskFns[found](x, y)) grid[y][x] = !grid[y][x];
  const out = []; let acc = 0, n = 0;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let k = 0; k < SIZE; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = up ? SIZE - 1 - k : k;
      if (isFn[y][x]) continue;
      acc = (acc << 1) | (grid[y][x] ? 1 : 0); n++;
      if (n === 8) { out.push(acc); acc = 0; n = 0; }
    }
  }
  const cw = out.slice(0, DATA_CW + EC_CW);
  // syndromes: evaluate message polynomial at alpha^0..alpha^(EC_CW-1)
  let alpha = 1;
  for (let s = 0; s < EC_CW; s++) {
    let v = 0;
    for (const c of cw) v = gmul(v, alpha) ^ c;
    if (v !== 0) throw new Error('syndrome ' + s + ' not zero');
    alpha = gmul(alpha, 2);
  }
  // parse byte mode
  const bs = cw.slice(0, DATA_CW).map(c => c.toString(2).padStart(8, '0')).join('');
  if (bs.substr(0, 4) !== '0100') throw new Error('mode is not byte');
  const len = parseInt(bs.substr(4, 8), 2);
  const got = Buffer.from(Array.from({ length: len }, (_, i) => parseInt(bs.substr(12 + i * 8, 8), 2))).toString('utf8');
  if (got !== text) throw new Error('decoded text differs: ' + got);
  return { mask: found, got };
}
const res = verify();
console.log('verified: mask', res.mask, 'text', res.got, 'penalty', bestP);

// ---- SVG (4-module quiet zone) ----
const Q = 4, T = SIZE + Q * 2;
let d = '';
for (let y = 0; y < SIZE; y++) {
  let x = 0;
  while (x < SIZE) {
    if (!modules[y][x]) { x++; continue; }
    let w = 0; while (x + w < SIZE && modules[y][x + w]) w++;
    d += 'M' + (x + Q) + ' ' + (y + Q) + 'h' + w + 'v1h-' + w + 'z';
    x += w;
  }
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + T + ' ' + T + '" shape-rendering="crispEdges">' +
  '<rect width="' + T + '" height="' + T + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>\n';
fs.writeFileSync(outPath, svg);
console.log('wrote', outPath, svg.length, 'bytes');
