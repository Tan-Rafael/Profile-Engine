// Pembangun gambar SVG untuk README profil. Murni (string masuk, string keluar), tanpa dependensi.
// Batasan GitHub: gambar README dirender sebagai <img>, jadi tanpa skrip, tanpa font/gambar luar, hanya font sistem.
// Animasi CSS di dalam SVG diizinkan dan dimatikan otomatis bila pengguna memilih "kurangi gerakan".

export const THEMES = {
  dark: { bg: '#090f19', panel: '#0f1a2a', line: '#1d3347', ink: '#dfe9f5', mute: '#8da0b8', ice: '#8fe9ff', amber: '#ffb02e', series: ['#8fe9ff', '#ffb02e', '#7aa2ff', '#9be28f', '#ff8fa3', '#8da0b8'] },
  light: { bg: '#f6f9fc', panel: '#ffffff', line: '#c8d6e3', ink: '#0b1f33', mute: '#4a5d73', ice: '#0b6e8f', amber: '#9c5000', series: ['#0b6e8f', '#9c5000', '#3556b8', '#2a7a3b', '#b0304f', '#4a5d73'] },
};

const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const n1 = (v) => (Math.round(v * 10) / 10).toString();

function frame({ w, h, t, title, desc, body, css = '' }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<style>
text{font-family:${SANS}}
.m{font-family:${MONO}}
${css}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.line}"/>
${body}
</svg>
`;
}

/** Ikosahedron kawat diproyeksikan ke 2D (statis, dihitung saat generate). */
function wireCore(cx, cy, r, t) {
  const p = (1 + Math.sqrt(5)) / 2;
  const len = Math.hypot(1, p);
  const raw = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]];
  const ax = 0.42;
  const ay = 0.62;
  const pts = raw.map(([x0, y0, z0]) => {
    const [x, y, z] = [x0 / len, y0 / len, z0 / len];
    const x1 = x * Math.cos(ay) + z * Math.sin(ay);
    const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
    const y2 = y * Math.cos(ax) - z1 * Math.sin(ax);
    const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
    const k = 3.2 / (3.2 - z2 * 0.9);
    return { x: cx + x1 * r * k, y: cy + y2 * r * k, z: z2 };
  });
  let out = '';
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(raw[i][0] - raw[j][0], raw[i][1] - raw[j][1], raw[i][2] - raw[j][2]);
      if (Math.abs(d - 2) > 1e-6) continue;
      const z = (pts[i].z + pts[j].z) / 2;
      out += `<line x1="${n1(pts[i].x)}" y1="${n1(pts[i].y)}" x2="${n1(pts[j].x)}" y2="${n1(pts[j].y)}" stroke="${t.ice}" stroke-opacity="${n1(0.25 + 0.6 * ((z + 1) / 2))}" stroke-width="1.4" stroke-linecap="round"/>`;
    }
  }
  for (const q of pts) out += `<circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(2.2 + 1.4 * ((q.z + 1) / 2))}" fill="${t.ice}" fill-opacity="${n1(0.4 + 0.6 * ((q.z + 1) / 2))}"/>`;
  return out;
}

export function headerSvg(theme, cfg) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 260;
  const name = clip(String(cfg.name), 40);
  const size = Math.max(34, Math.min(60, Math.round((60 * 13) / Math.max(13, name.length))));
  const tagline = clip(cfg.tagline?.id ?? '', 48);
  const cx = 990;
  const cy = 130;
  const body = `
<defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${t.ice}" stroke-opacity=".07"/></pattern></defs>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g)"/>
<g>${wireCore(cx, cy, 86, t)}</g>
<g class="orbit"><ellipse cx="${cx}" cy="${cy}" rx="168" ry="52" transform="rotate(-16 ${cx} ${cy})" fill="none" stroke="${t.ice}" stroke-opacity=".5" stroke-width="1.2" stroke-dasharray="2 7"/><circle cx="${cx + 168}" cy="${cy}" r="4" transform="rotate(-16 ${cx} ${cy})" fill="${t.amber}"/></g>
<text class="m" x="56" y="82" font-size="17" fill="${t.mute}"><tspan fill="${t.amber}">~/</tspan>${esc(String(cfg.handle).toLowerCase())}</text>
<text x="54" y="${96 + size * 0.8}" font-size="${size}" font-weight="800" letter-spacing="-1" fill="${t.ink}">${esc(name)}</text>
<text x="56" y="${96 + size * 0.8 + 46}" font-size="24" font-weight="600" fill="${t.ice}">${esc(tagline)}<tspan class="cur" fill="${t.amber}"> ▌</tspan></text>`;
  const css = `.orbit{transform-origin:${cx}px ${cy}px;animation:spin 60s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.cur{animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}`;
  return frame({ w, h, t, title: `${name} (@${cfg.handle})`, desc: tagline, body, css });
}

const stat = (t, x, big, label) => `<text class="m" x="${x}" y="58" font-size="38" font-weight="700" fill="${t.ink}">${esc(big)}</text><text class="m" x="${x}" y="86" font-size="15" fill="${t.mute}">${esc(label)}</text>`;

export function statsSvg(theme, data, weeks = 12) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 116;
  const empty = !data || data.empty;
  const v = (n) => (empty ? '–' : String(n));
  const cells = [
    [v(data?.user?.publicRepos), 'public repos'],
    [v(data?.repos?.reduce((s, r) => s + (r.fork ? 0 : r.stars), 0)), 'stars'],
    [v(data?.user?.followers), 'followers'],
    [v(data?.activity?.total), `activity, ${weeks}w`],
  ];
  const colW = (w - 80) / cells.length;
  const body = cells.map(([big, label], i) => stat(t, 40 + i * colW, big, label) + (i ? `<path d="M${n1(40 + i * colW - 24)} 24V92" stroke="${t.line}"/>` : '')).join('\n');
  const desc = empty ? 'Belum ada data' : cells.map(([b, l]) => `${l}: ${b}`).join(', ');
  return frame({ w, h, t, title: 'GitHub stats', desc, body });
}

export function languagesSvg(theme, data) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 128;
  const rows = data?.languages ?? [];
  let body = `<text class="m" x="40" y="36" font-size="15" fill="${t.mute}">primary language per repo</text>`;
  if (!rows.length) {
    body += `<text x="40" y="84" font-size="18" fill="${t.mute}">Belum ada repo publik dengan bahasa terdeteksi.</text>`;
  } else {
    let x = 40;
    const total = w - 80;
    body += `<clipPath id="c"><rect x="40" y="50" width="${total}" height="14" rx="7"/></clipPath><g clip-path="url(#c)">`;
    rows.forEach((r, i) => {
      const sw = (r.percent / 100) * total;
      body += `<rect x="${n1(x)}" y="50" width="${n1(sw + 0.5)}" height="14" fill="${t.series[Math.min(i, t.series.length - 1)]}"/>`;
      x += sw;
    });
    body += '</g>';
    const col = (w - 80) / Math.max(rows.length, 3);
    // 16px monospace ≈ 9.7px per huruf; sisakan tempat untuk " 100%" supaya legenda tidak menabrak kolom sebelahnya
    const maxName = Math.max(6, Math.floor((col - 20) / 9.7) - 5);
    rows.forEach((r, i) => {
      const lx = 40 + i * col;
      body += `<circle cx="${n1(lx + 6)}" cy="92" r="6" fill="${t.series[Math.min(i, t.series.length - 1)]}"/><text class="m" x="${n1(lx + 20)}" y="97" font-size="16" fill="${t.ink}">${esc(clip(r.name, maxName))} <tspan fill="${t.mute}">${r.percent}%</tspan></text>`;
    });
  }
  const desc = rows.length ? rows.map((r) => `${r.name} ${r.percent}%`).join(', ') : 'Belum ada data bahasa';
  return frame({ w, h, t, title: 'Languages', desc, body });
}

export function activitySvg(theme, data, weeks = 12) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 168;
  const act = data?.activity;
  const bins = act?.weeks?.length ? act.weeks : new Array(weeks).fill(0);
  const max = Math.max(1, ...bins);
  const left = 40;
  const right = w - 40;
  const gap = 10;
  // lebar batang dibatasi agar rentang pendek (mis. 4 minggu) tidak menghasilkan balok raksasa; kelompok dipusatkan
  const bw = Math.min(96, (right - left - gap * (bins.length - 1)) / bins.length);
  const groupW = bw * bins.length + gap * (bins.length - 1);
  const x0 = left + (right - left - groupW) / 2;
  const base = 126;
  const maxH = 66;
  const src = act?.source === 'contributions' ? 'contributions' : act?.source === 'events' ? 'public events' : 'no data';
  let body = `<text class="m" x="${left}" y="36" font-size="15" fill="${t.mute}">activity, last ${bins.length} weeks (${src})</text>`;
  bins.forEach((v, i) => {
    const bh = v ? Math.max(4, (v / max) * maxH) : 2;
    const x = x0 + i * (bw + gap);
    body += `<rect x="${n1(x)}" y="${n1(base - bh)}" width="${n1(bw)}" height="${n1(bh)}" rx="3" fill="${v ? (i === bins.length - 1 ? t.amber : t.ice) : t.line}" fill-opacity="${v ? 0.9 : 1}"/>`;
    if (v) body += `<text class="m" x="${n1(x + bw / 2)}" y="${n1(base - bh - 7)}" text-anchor="middle" font-size="13" fill="${t.mute}">${v}</text>`;
  });
  body += `<text class="m" x="${n1(x0)}" y="152" font-size="13" fill="${t.mute}">${bins.length}w ago</text><text class="m" x="${n1(x0 + groupW)}" y="152" text-anchor="end" font-size="13" fill="${t.mute}">this week</text>`;
  if (act && act.total === 0) body += `<text x="${w / 2}" y="86" text-anchor="middle" font-size="18" fill="${t.mute}">Belum ada aktivitas publik dalam ${bins.length} minggu terakhir.</text>`;
  const desc = act ? `Total ${act.total} aktivitas dalam ${bins.length} minggu` : 'Belum ada data aktivitas';
  return frame({ w, h, t, title: 'Activity', desc, body });
}

/** Semua aset yang dihasilkan, sesuai bagian yang diaktifkan di konfigurasi. Kunci = path relatif. */
export function buildAssets(cfg, data) {
  const weeks = cfg.weeks ?? 12;
  const files = {};
  for (const theme of ['dark', 'light']) {
    files[`assets/header-${theme}.svg`] = headerSvg(theme, cfg);
    if (cfg.sections?.stats !== false) files[`assets/stats-${theme}.svg`] = statsSvg(theme, data, weeks);
    if (cfg.sections?.languages !== false) files[`assets/languages-${theme}.svg`] = languagesSvg(theme, data);
    if (cfg.sections?.activity !== false) files[`assets/activity-${theme}.svg`] = activitySvg(theme, data, weeks);
  }
  return files;
}
