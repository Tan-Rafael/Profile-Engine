// Perkakas bersama untuk panel SVG beranimasi README profil. Murni (data masuk, string keluar), tanpa dependensi.
//
// Batasan GitHub yang dijadikan aturan di sini:
//  - Gambar README dirender sebagai <img>: tanpa skrip, tanpa font atau gambar luar, hanya font sistem.
//  - README tidak bisa membaca posisi scroll. Animasi berupa CSS keyframes yang berulang (loop), jadi panel yang baru
//    tergulir ke layar tetap sedang bergerak. Animasi yang benar-benar mengikuti scroll hanya ada di situs 3D.
//  - Semua animasi ada di dalam @media (prefers-reduced-motion:no-preference). Tanpa itu (atau di renderer yang tidak
//    mengenalinya) gambar tampil sebagai keadaan akhir yang lengkap dan terbaca.
//  - Keluaran deterministik: acak diganti PRNG berbenih dari teksnya, tidak ada Date.now().

export const THEMES = {
  dark: { bg: '#090f19', panel: '#0f1a2a', line: '#1d3347', ink: '#dfe9f5', mute: '#8da0b8', ice: '#8fe9ff', amber: '#ffb02e', series: ['#8fe9ff', '#ffb02e', '#7aa2ff', '#9be28f', '#ff8fa3', '#8da0b8'] },
  light: { bg: '#f6f9fc', panel: '#ffffff', line: '#c8d6e3', ink: '#0b1f33', mute: '#4a5d73', ice: '#0b6e8f', amber: '#9c5000', series: ['#0b6e8f', '#9c5000', '#3556b8', '#2a7a3b', '#b0304f', '#4a5d73'] },
};

export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
export const ADV = 0.6; // lebar huruf monospace relatif terhadap ukuran huruf

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
/** Pecah teks pada spasi menjadi baris berpanjang <= max karakter (kata yang lebih panjang dari max dipotong dengan "…"). */
export function wrapText(text, max) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const w = word.length > max ? `${word.slice(0, max - 1)}…` : word;
    if (!line) line = w;
    else if (line.length + 1 + w.length <= max) line += ` ${w}`;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}
export const n1 = (v) => (Math.round(v * 10) / 10).toString();
export const n2 = (v) => (Math.round(v * 100) / 100).toString();
/** Detik -> persen siklus, dibulatkan agar berkas kecil dan stabil. */
export const pct = (s, T) => +((s / T) * 100).toFixed(3);

/* ---------- acak berbenih (deterministik) ---------- */
export function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rng(seed) {
  let a = typeof seed === 'string' ? hash32(seed) : seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Warna bahasa: urutan peringkat di data.languages menentukan warna seri, sama di semua panel. */
export function langColors(languages, t) {
  const m = new Map();
  (languages ?? []).forEach((l, i) => m.set(l.name, t.series[Math.min(i, t.series.length - 1)]));
  return (name) => m.get(name) ?? t.mute;
}

/* ---------- tanggal (selalu UTC, nama bulan Indonesia) ---------- */
export const DAY = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
export const startOfDay = (t) => Math.floor(t / DAY) * DAY;
/** '2026-11-19' -> '19 Nov' */
export const fmtDay = (key) => `${Number(key.slice(8, 10))} ${MON[Number(key.slice(5, 7)) - 1]}`;
/** Rentang pendek: '19 Nov – 18 Des 2026', atau dengan tahun di kedua ujung bila melintasi tahun. */
export function fmtRange(a, b) {
  const ya = a.slice(0, 4);
  const yb = b.slice(0, 4);
  return ya === yb ? `${fmtDay(a)} – ${fmtDay(b)} ${yb}` : `${fmtDay(a)} ${ya} – ${fmtDay(b)} ${yb}`;
}
/** Selisih ringkas: 'hari ini', '3d', '2w', '5mo', '1y'. */
export function ago(iso, now) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '–';
  const d = Math.max(0, Math.floor((startOfDay(now) - startOfDay(t)) / DAY));
  if (d < 1) return 'hari ini';
  if (d < 14) return `${d}d`;
  if (d < 60) return `${Math.floor(d / 7)}w`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}

/* ---------- bingkai ---------- */
/**
 * Bungkus SVG. `css` = gaya keadaan akhir (terlihat penuh, tanpa gerak). `anim` = aturan animasi, hanya berlaku bila pengguna
 * tidak meminta "kurangi gerakan".
 */
export function frame({ w, h, t, title, desc, body, css = '', anim = '' }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<style>
text{font-family:${MONO}}
${css}
@media (prefers-reduced-motion:no-preference){
${anim}
}
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.line}"/>
${body}
</svg>
`;
}

/** Kisi tipis di latar panel. `id` harus unik di dalam satu SVG. */
export const gridDefs = (t, id = 'g') => `<defs><pattern id="${id}" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${t.ice}" stroke-opacity=".07"/></pattern></defs>`;

/* ---------- keyframes bersama (durasi siklus T dalam detik) ---------- */
export const KF = {
  /** Huruf akhir: tersembunyi sampai giliran, tampil, lalu hilang sebentar sebelum siklus berikutnya menulis ulang. */
  sf: (T, gap = 0.7) => `@keyframes sf{0%{opacity:0}.4%{opacity:1}${pct(T - gap, T)}%{opacity:1}${pct(T - gap + 0.25, T)}%,100%{opacity:0}}`,
  /** Huruf acak: berkedip sekejap. */
  sc: (T) => `@keyframes sc{0%{opacity:.9}${pct(0.07, T)}%,100%{opacity:0}}`,
  /** Kata/elemen yang muncul dari bawah lalu bertahan. */
  rv: (T, gap = 0.7) => `@keyframes rv{0%{opacity:0;transform:translateY(5px)}${pct(0.35, T)}%{opacity:1;transform:translateY(0)}${pct(T - gap, T)}%{opacity:1}${pct(T - gap + 0.25, T)}%,100%{opacity:0}}`,
  /** Tumbuh dari dasar (batang). */
  gr: (T, gap = 0.7) => `@keyframes gr{0%{transform:scaleY(0)}${pct(0.9, T)}%{transform:scaleY(1)}${pct(T - gap, T)}%{transform:scaleY(1)}${pct(T - gap + 0.3, T)}%,100%{transform:scaleY(0)}}`,
  /** Tumbuh dari kiri (batang mendatar). */
  gx: (T, gap = 0.7) => `@keyframes gx{0%{transform:scaleX(0)}${pct(1, T)}%{transform:scaleX(1)}${pct(T - gap, T)}%{transform:scaleX(1)}${pct(T - gap + 0.3, T)}%,100%{transform:scaleX(0)}}`,
  /** Garis tergambar (pathLength=1). */
  dr: (T, gap = 0.7) => `@keyframes dr{0%{stroke-dashoffset:1}${pct(1.1, T)}%{stroke-dashoffset:0}${pct(T - gap, T)}%{stroke-dashoffset:0}${pct(T - gap + 0.3, T)}%,100%{stroke-dashoffset:1}}`,
  /** Denyut lembut (opacity). */
  pl: () => '@keyframes pl{0%,100%{opacity:.45}50%{opacity:1}}',
  /** Putar penuh. */
  sp: () => '@keyframes sp{to{transform:rotate(360deg)}}',
};

/* ---------- teks diacak lalu ditulis ulang ---------- */
const GLYPHS = '01<>/{}[]()=+-*_#$%&@?!~^|'.split('');

/**
 * Satu baris teks yang diacak lalu menetap huruf demi huruf (kiri ke kanan), dan ditulis ulang tiap siklus.
 * Huruf diposisikan satu per satu di tengah selnya sehingga tata letak tidak bergantung pada font cadangan.
 * Mengembalikan { svg, width }. Keadaan statis (tanpa gerak): hanya huruf akhir yang terlihat.
 */
export function scrambleRow({ text, x, y, size, fill, t0 = 0.5, step = 0.1, weight = 700, seed = text, cands = 2, anchor = 'start' }) {
  const chars = [...String(text)];
  const adv = size * ADV;
  const width = chars.length * adv;
  const left = anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x;
  const rand = rng(`${seed}|${size}`);
  let out = '';
  chars.forEach((ch, i) => {
    if (ch === ' ') return;
    const cx = left + (i + 0.5) * adv;
    const resolve = t0 + i * step;
    const common = `x="${n1(cx)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="${fill}"`;
    for (let j = 0; j < cands; j++) {
      let g = GLYPHS[Math.floor(rand() * GLYPHS.length)];
      if (g === ch) g = GLYPHS[(GLYPHS.indexOf(g) + 1) % GLYPHS.length];
      out += `<text class="sc" ${common} style="animation-delay:${n2(Math.max(0, resolve - 0.07 * (j + 1)))}s">${esc(g)}</text>`;
    }
    out += `<text class="sf" ${common} style="animation-delay:${n2(resolve)}s">${esc(ch)}</text>`;
  });
  return { svg: out, width };
}

export const SCRAMBLE_CSS = '.sc{opacity:0}';
export const scrambleAnim = (T) => `.sf{animation:sf ${T}s linear infinite both}
.sc{animation:sc ${T}s linear infinite forwards}
${KF.sf(T)}
${KF.sc(T)}`;

/* ---------- kata demi kata dengan laser ---------- */
/**
 * Teks satu baris yang kata-katanya muncul saat sinar laser menyapu dari kiri ke kanan. Mengembalikan { svg, width }.
 * `beamId` membedakan keyframes bila satu SVG punya lebih dari satu baris berlaser.
 */
export function laserWords({ text, x, y, size, fill, t0 = 2, span = 1.4, beam, beamId = 'bm', weight = 600, T }) {
  const adv = size * ADV;
  const str = String(text);
  const width = str.length * adv;
  let out = '';
  for (const m of str.matchAll(/\S+/g)) {
    const wx = x + m.index * adv;
    const d = t0 + ((m.index * adv) / Math.max(1, width)) * span;
    out += `<text class="rv" x="${n1(wx)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" style="animation-delay:${n2(d)}s">${esc(m[0])}</text>`;
  }
  const bh = size * 1.5;
  out += `<g class="${beamId}" style="animation-delay:${n2(t0)}s"><rect x="${n1(x - 1)}" y="${n1(y - size * 1.05)}" width="2" height="${n1(bh)}" fill="${beam}"/><rect x="${n1(x - 7)}" y="${n1(y - size * 1.05)}" width="14" height="${n1(bh)}" fill="${beam}" fill-opacity=".16"/></g>`;
  const kf = `@keyframes ${beamId}{0%{opacity:1;transform:translateX(0)}${pct(span, T)}%{opacity:1;transform:translateX(${n1(width)}px)}${pct(span + 0.25, T)}%,100%{opacity:0;transform:translateX(${n1(width)}px)}}`;
  return { svg: out, width, css: `.${beamId}{opacity:0}`, anim: `.${beamId}{animation:${beamId} ${T}s linear infinite forwards}\n${kf}` };
}

export const REVEAL_ANIM = (T) => `.rv{animation:rv ${T}s ease-out infinite both}\n${KF.rv(T)}`;

/* ---------- ikosahedron kawat berputar (SMIL pada atribut d, dengan cadangan statis) ---------- */
function icosa() {
  const s5 = Math.sqrt(5);
  const R = 2 / s5;
  const v = [[0, 1, 0]];
  for (let k = 0; k < 5; k++) v.push([R * Math.cos((k * 2 * Math.PI) / 5), 1 / s5, R * Math.sin((k * 2 * Math.PI) / 5)]);
  for (let k = 0; k < 5; k++) v.push([R * Math.cos(Math.PI / 5 + (k * 2 * Math.PI) / 5), -1 / s5, R * Math.sin(Math.PI / 5 + (k * 2 * Math.PI) / 5)]);
  v.push([0, -1, 0]);
  const e = [];
  for (let k = 0; k < 5; k++) {
    const u = 1 + k;
    const l = 6 + k;
    e.push([0, u], [u, 1 + ((k + 1) % 5)], [u, l], [u, 6 + ((k + 4) % 5)], [l, 6 + ((k + 1) % 5)], [l, 11]);
  }
  return { v, e };
}
const ICO = icosa();

/** Titik 2D dari simpul ikosahedron setelah diputar `theta` (rad, sumbu tegak) dan dimiringkan. */
function project(theta, cx, cy, r, tilt = 0.38) {
  return ICO.v.map(([x0, y0, z0]) => {
    const x1 = x0 * Math.cos(theta) + z0 * Math.sin(theta);
    const z1 = -x0 * Math.sin(theta) + z0 * Math.cos(theta);
    const y2 = y0 * Math.cos(tilt) - z1 * Math.sin(tilt);
    const z2 = y0 * Math.sin(tilt) + z1 * Math.cos(tilt);
    const k = 3.2 / (3.2 - z2 * 0.9);
    return [cx + x1 * r * k, cy - y2 * r * k];
  });
}
const edgesD = (p) => ICO.e.map(([a, b]) => `M${n1(p[a][0])} ${n1(p[a][1])}L${n1(p[b][0])} ${n1(p[b][1])}`).join('');
const vertsD = (p) => p.map(([x, y]) => `M${n1(x)} ${n1(y)}l0 0`).join('');

/**
 * Ikosahedron kawat. Satu putaran 72 derajat sama persis dengan keadaan awal (sumbu simetri 5), jadi 12 bingkai SMIL
 * cukup untuk loop mulus. Keadaan statis (gerak dikurangi) memakai bingkai ke-3. Kelas .still / .live mengatur mana yang tampil.
 */
export function wireCore({ cx, cy, r, t, dur = 9 }) {
  const N = 12;
  const frames = Array.from({ length: N + 1 }, (_, k) => project(((72 * k) / N) * (Math.PI / 180), cx, cy, r));
  const still = project((72 * 3 / N) * (Math.PI / 180), cx, cy, r);
  const stroke = `fill="none" stroke="${t.ice}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;
  const dots = `fill="none" stroke="${t.ice}" stroke-width="6" stroke-linecap="round"`;
  return `<g class="still"><path d="${edgesD(still)}" ${stroke} stroke-opacity=".8"/><path d="${vertsD(still)}" ${dots}/></g>
<g class="live"><path d="${edgesD(frames[0])}" ${stroke} stroke-opacity=".8"><animate attributeName="d" dur="${dur}s" repeatCount="indefinite" values="${frames.map(edgesD).join(';')}"/></path><path d="${vertsD(frames[0])}" ${dots}><animate attributeName="d" dur="${dur}s" repeatCount="indefinite" values="${frames.map(vertsD).join(';')}"/></path></g>`;
}
export const WIRE_CSS = '.live{display:none}';
export const WIRE_ANIM = '.still{display:none}\n.live{display:inline}';

/** Ikosahedron statis kecil (untuk inti di panel lain). */
export function wireStill({ cx, cy, r, t, theta = 0.7 }) {
  const p = project(theta, cx, cy, r);
  return `<path d="${edgesD(p)}" fill="none" stroke="${t.ice}" stroke-opacity=".8" stroke-width="1.3" stroke-linecap="round"/><path d="${vertsD(p)}" fill="none" stroke="${t.ice}" stroke-width="4" stroke-linecap="round"/>`;
}

/* ---------- rasi hologram di tepi panel ---------- */
export const FIGURES = {
  neuron: {
    name: 'NEURON',
    nodes: [[-0.9, -0.55], [-0.9, 0], [-0.9, 0.55], [-0.3, -0.8], [-0.3, -0.27], [-0.3, 0.27], [-0.3, 0.8], [0.35, -0.4], [0.35, 0.4], [0.9, 0]],
    edges: [[0, 3], [0, 4], [1, 4], [1, 5], [2, 5], [2, 6], [0, 5], [2, 4], [3, 7], [4, 7], [4, 8], [5, 8], [6, 8], [5, 7], [7, 9], [8, 9]],
  },
  snake: {
    name: 'SNAKE',
    nodes: [[-0.9, 0.55], [-0.55, -0.2], [-0.15, 0.4], [0.2, -0.45], [0.55, 0.25], [0.9, -0.3]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  helix: {
    name: 'HELIX',
    nodes: [[-0.9, -0.4], [-0.45, -0.7], [0, -0.4], [0.45, -0.7], [0.9, -0.4], [-0.9, 0.4], [-0.45, 0.7], [0, 0.4], [0.45, 0.7], [0.9, 0.4]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [8, 9], [0, 5], [2, 7], [4, 9], [1, 8]],
  },
};

/**
 * Rasi bergaya hologram: cincin berskala, garis yang tergambar, simpul berdenyut, label FIG.xx.
 * `k` = indeks figur (untuk id/label dan jeda animasi). Mengembalikan svg; gaya ada di FIGURE_CSS / figureAnim.
 */
export function figure({ kind, x, y, s, t, k = 1, delay = 0.4 }) {
  const f = FIGURES[kind];
  const P = f.nodes.map(([a, b]) => [x + a * s, y + b * s * 0.8]);
  let out = `<g class="fg"><circle class="rg" cx="${n1(x)}" cy="${n1(y)}" r="${n1(s * 1.25)}" fill="none" stroke="${t.ice}" stroke-opacity=".28" stroke-dasharray="2 6" style="transform-origin:${n1(x)}px ${n1(y)}px"/>`;
  f.edges.forEach(([a, b], i) => {
    out += `<path class="ed" pathLength="1" d="M${n1(P[a][0])} ${n1(P[a][1])}L${n1(P[b][0])} ${n1(P[b][1])}" fill="none" stroke="${t.ice}" stroke-opacity=".6" stroke-width="1.2" style="animation-delay:${n2(delay + i * 0.06)}s"/>`;
  });
  P.forEach(([px, py], i) => {
    out += `<circle class="nd" cx="${n1(px)}" cy="${n1(py)}" r="${i % 3 === 0 ? 3.2 : 2.4}" fill="${i % 4 === 0 ? t.amber : t.ice}" style="animation-delay:${n2(i * 0.31)}s"/>`;
  });
  out += `<text x="${n1(x)}" y="${n1(y + s * 1.25 + 17)}" font-size="12" text-anchor="middle" fill="${t.mute}">FIG.0${k} <tspan fill="${t.amber}">${f.name}</tspan></text></g>`;
  return out;
}
export const FIGURE_CSS = '';
export const figureAnim = (T) => `.rg{animation:sp 90s linear infinite}
.ed{animation:dr ${T}s ease-in-out infinite both;stroke-dasharray:1;stroke-dashoffset:0}
.nd{animation:pl 3.4s ease-in-out infinite}
${KF.dr(T)}
${KF.pl()}
${KF.sp()}`;

/** Garis pindai tipis yang menyapu panel dari kiri ke kanan sekali tiap siklus. */
export function scanLine({ w, h, t, t0, span, T, id = 'sg' }) {
  return {
    svg: `<defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${t.ice}" stop-opacity="0"/><stop offset="1" stop-color="${t.ice}" stop-opacity=".22"/></linearGradient></defs><g class="scan" style="animation-delay:${n2(t0)}s"><rect x="-70" y="1" width="70" height="${h - 2}" fill="url(#${id})"/><rect x="-1.5" y="1" width="1.5" height="${h - 2}" fill="${t.ice}" fill-opacity=".55"/></g>`,
    css: '.scan{opacity:0}',
    anim: `.scan{animation:scan ${T}s linear infinite forwards}\n@keyframes scan{0%{opacity:1;transform:translateX(0)}${pct(span, T)}%{opacity:1;transform:translateX(${w + 72}px)}${pct(span + 0.1, T)}%,100%{opacity:0;transform:translateX(${w + 72}px)}}`,
  };
}

/** Penanda "dimensi" di pojok kiri atas, seperti HUD situs 3D, plus garis laser yang menggambar dirinya di bawahnya. */
export function hud({ n, total = 5, label, right = '', t, w, y = 44 }) {
  const ruleY = y + 16;
  const svg = `<text x="48" y="${y}" font-size="16" fill="${t.ice}" letter-spacing="1">DIMENSION 0${n}/0${total}<tspan fill="${t.amber}"> · ${esc(label)}</tspan></text>${right ? `<text x="${w - 48}" y="${y}" font-size="16" text-anchor="end" fill="${t.mute}">${esc(right)}</text>` : ''}<path class="ed" pathLength="1" d="M48 ${ruleY}H${w - 48}" fill="none" stroke="${t.line}" stroke-width="1.5" style="animation-delay:.1s"/><path class="hl" pathLength="1" d="M48 ${ruleY}H${w - 48}" fill="none" stroke="${t.ice}" stroke-opacity=".7" stroke-width="1.5"/>`;
  return { svg, css: '.hl{opacity:0;stroke-dasharray:.05 .95}', anim: '.hl{opacity:1;animation:hl 7s linear infinite}\n@keyframes hl{from{stroke-dashoffset:0}to{stroke-dashoffset:-1}}' };
}
