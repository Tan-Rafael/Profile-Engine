// Pembangun gambar SVG untuk README profil bergaya Terminal Orbit (animasi CSS/SVG murni, nol dependensi).
// Batasan GitHub: gambar README dirender sebagai <img>, tanpa skrip/font/gambar luar.
// Animasi CSS di dalam SVG berjalan mulus saat di-scroll dan otomatis berhenti bila prefers-reduced-motion aktif.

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
  pts.forEach((q, idx) => {
    out += `<circle class="nd" style="animation-delay:${n1((idx % 6) * 0.45)}s" cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(2.2 + 1.4 * ((q.z + 1) / 2))}" fill="${idx % 4 === 0 ? t.amber : t.ice}" fill-opacity="${n1(0.45 + 0.55 * ((q.z + 1) / 2))}"/>`;
  });
  return out;
}

export function headerSvg(theme, cfg) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 260;
  const name = clip(String(cfg.name), 40);
  const size = Math.max(34, Math.min(60, Math.round((60 * 13) / Math.max(13, name.length))));
  const tagline = clip(cfg.tagline?.id ?? '', 48);
  const cx = 985;
  const cy = 130;
  const stars = [[620, 48], [685, 92], [740, 42], [790, 198], [660, 214], [835, 68], [580, 175]];
  const net = `<g stroke="${t.ice}" stroke-opacity=".14" stroke-width="1"><line x1="620" y1="48" x2="685" y2="92"/><line x1="685" y1="92" x2="740" y2="42"/><line x1="685" y1="92" x2="835" y2="68"/><line x1="580" y1="175" x2="660" y2="214"/><line x1="660" y1="214" x2="790" y2="198"/></g>` +
    stars.map(([x, y], i) => `<circle class="tw" style="animation-delay:${n1(i * 0.5)}s" cx="${x}" cy="${y}" r="${i % 2 ? 2 : 1.5}" fill="${i % 3 === 0 ? t.amber : t.ice}"/>`).join('');

  const body = `
<defs>
  <pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${t.ice}" stroke-opacity=".07"/></pattern>
  <linearGradient id="scan" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${t.ice}" stop-opacity="0"/><stop offset=".5" stop-color="${t.ice}" stop-opacity=".14"/><stop offset="1" stop-color="${t.ice}" stop-opacity="0"/></linearGradient>
</defs>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g)"/>
<rect class="sw" x="-240" y="1" width="240" height="${h - 2}" fill="url(#scan)"/>
${net}
<g class="core">${wireCore(cx, cy, 84, t)}</g>
<g class="orbit"><ellipse cx="${cx}" cy="${cy}" rx="168" ry="52" transform="rotate(-16 ${cx} ${cy})" fill="none" stroke="${t.ice}" stroke-opacity=".55" stroke-width="1.3" stroke-dasharray="3 7"/><circle cx="${cx + 168}" cy="${cy}" r="4.5" transform="rotate(-16 ${cx} ${cy})" fill="${t.amber}"/></g>
<g class="orbit2"><ellipse cx="${cx}" cy="${cy}" rx="134" ry="38" transform="rotate(24 ${cx} ${cy})" fill="none" stroke="${t.amber}" stroke-opacity=".38" stroke-width="1.1" stroke-dasharray="2 9"/><circle cx="${cx - 134}" cy="${cy}" r="3.2" transform="rotate(24 ${cx} ${cy})" fill="${t.ice}"/></g>
<circle class="led" cx="62" cy="76" r="4.5" fill="${t.amber}"/>
<text class="m" x="76" y="82" font-size="17" fill="${t.mute}"><tspan fill="${t.amber}">~/</tspan>${esc(String(cfg.handle).toLowerCase())} <tspan fill="${t.line}">::</tspan> <tspan fill="${t.ice}">terminal-orbit</tspan></text>
<text x="54" y="${96 + size * 0.8}" font-size="${size}" font-weight="800" letter-spacing="-1" fill="${t.ink}">${esc(name)}</text>
<text x="56" y="${96 + size * 0.8 + 46}" font-size="24" font-weight="600" fill="${t.ice}">${esc(tagline)}<tspan class="cur" fill="${t.amber}"> ▌</tspan></text>`;

  const css = `.core{transform-origin:${cx}px ${cy}px;animation:flt 6s ease-in-out infinite}
.orbit{transform-origin:${cx}px ${cy}px;animation:spin 32s linear infinite}
.orbit2{transform-origin:${cx}px ${cy}px;animation:spinr 46s linear infinite}
.sw{animation:sweep 7s ease-in-out infinite}
.nd{animation:pulse 3s ease-in-out infinite}
.tw{animation:twk 3.6s ease-in-out infinite}
.led{animation:pulse 2.2s ease-in-out infinite}
.cur{animation:blink 1.05s steps(1) infinite}
@keyframes flt{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-5px) scale(1.02)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes spinr{to{transform:rotate(-360deg)}}
@keyframes sweep{0%{transform:translateX(0)}100%{transform:translateX(1500px)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes twk{0%,100%{opacity:.85}50%{opacity:.15}}
@keyframes blink{50%{opacity:0}}`;
  return frame({ w, h, t, title: `${name} (@${cfg.handle})`, desc: tagline, body, css });
}

const stat = (t, x, big, label, i) => `<circle class="dot" style="animation-delay:${n1(i * 0.4)}s" cx="${n1(x + 6)}" cy="81" r="3.5" fill="${i === 3 ? t.amber : t.ice}"/><text class="m" x="${n1(x)}" y="58" font-size="38" font-weight="700" fill="${t.ink}">${esc(big)}</text><text class="m" x="${n1(x + 18)}" y="86" font-size="15" fill="${t.mute}">${esc(label)}</text>`;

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
  const body = `
<defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${t.ice}" stop-opacity="0"/><stop offset=".5" stop-color="${t.ice}" stop-opacity=".22"/><stop offset="1" stop-color="${t.ice}" stop-opacity="0"/></linearGradient></defs>
<rect class="bar" x="-180" y="1" width="180" height="3" fill="url(#sg)"/>
${cells.map(([big, label], i) => stat(t, 40 + i * colW, big, label, i) + (i ? `<path d="M${n1(40 + i * colW - 24)} 24V92" stroke="${t.line}"/>` : '')).join('\n')}`;
  const css = `.bar{animation:scan 5.5s linear infinite}
.dot{animation:p 2.4s ease-in-out infinite}
@keyframes scan{0%{transform:translateX(0)}100%{transform:translateX(1420px)}}
@keyframes p{0%,100%{opacity:1}50%{opacity:.25}}`;
  const desc = empty ? 'Belum ada data' : cells.map(([b, l]) => `${l}: ${b}`).join(', ');
  return frame({ w, h, t, title: 'GitHub stats', desc, body, css });
}

export function languagesSvg(theme, data) {
  const t = THEMES[theme];
  const w = 1200;
  const h = 128;
  const rows = data?.languages ?? [];
  let body = `<text class="m" x="40" y="36" font-size="15" fill="${t.mute}">primary language per repo <tspan fill="${t.ice}">// neural stack</tspan></text>`;
  if (!rows.length) {
    body += `<text x="40" y="84" font-size="18" fill="${t.mute}">Belum ada repo publik dengan bahasa terdeteksi.</text>`;
  } else {
    let x = 40;
    const total = w - 80;
    body += `<defs><linearGradient id="sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient></defs>`;
    body += `<clipPath id="c"><rect x="40" y="50" width="${total}" height="14" rx="7"/></clipPath><g clip-path="url(#c)">`;
    rows.forEach((r, i) => {
      const sw = (r.percent / 100) * total;
      body += `<rect x="${n1(x)}" y="50" width="${n1(sw + 0.5)}" height="14" fill="${t.series[Math.min(i, t.series.length - 1)]}"/>`;
      x += sw;
    });
    body += `<rect class="gl" x="-160" y="50" width="160" height="14" fill="url(#sh)"/></g>`;
    const col = (w - 80) / Math.max(rows.length, 3);
    const maxName = Math.max(6, Math.floor((col - 20) / 9.7) - 5);
    rows.forEach((r, i) => {
      const lx = 40 + i * col;
      body += `<circle class="nd" style="animation-delay:${n1(i * 0.35)}s" cx="${n1(lx + 6)}" cy="92" r="6" fill="${t.series[Math.min(i, t.series.length - 1)]}"/><text class="m" x="${n1(lx + 20)}" y="97" font-size="16" fill="${t.ink}">${esc(clip(r.name, maxName))} <tspan fill="${t.mute}">${r.percent}%</tspan></text>`;
    });
  }
  const css = `.gl{animation:flow 4.2s ease-in-out infinite}
.nd{animation:p 2.8s ease-in-out infinite}
@keyframes flow{0%{transform:translateX(0)}100%{transform:translateX(1380px)}}
@keyframes p{0%,100%{opacity:1}50%{opacity:.4}}`;
  const desc = rows.length ? rows.map((r) => `${r.name} ${r.percent}%`).join(', ') : 'Belum ada data bahasa';
  return frame({ w, h, t, title: 'Languages', desc, body, css });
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
  const bw = Math.min(96, (right - left - gap * (bins.length - 1)) / bins.length);
  const groupW = bw * bins.length + gap * (bins.length - 1);
  const x0 = left + (right - left - groupW) / 2;
  const base = 126;
  const maxH = 66;
  const src = act?.source === 'contributions' ? 'contributions' : act?.source === 'events' ? 'public events' : 'no data';

  const pts = bins.map((v, i) => {
    const bh = v ? Math.max(4, (v / max) * maxH) : 2;
    return { x: x0 + i * (bw + gap) + bw / 2, y: base - bh, bh, v, bx: x0 + i * (bw + gap) };
  });

  let wavePath = '';
  let areaPath = '';
  if (pts.length > 1) {
    wavePath = `M${n1(pts[0].x)} ${n1(pts[0].y)}`;
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1].x + pts[i].x) / 2;
      wavePath += ` C${n1(mx)} ${n1(pts[i - 1].y)} ${n1(mx)} ${n1(pts[i].y)} ${n1(pts[i].x)} ${n1(pts[i].y)}`;
    }
    areaPath = `${wavePath} L${n1(pts[pts.length - 1].x)} ${base} L${n1(pts[0].x)} ${base} Z`;
  }

  let body = `
<defs>
  <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.ice}" stop-opacity=".26"/><stop offset="1" stop-color="${t.ice}" stop-opacity="0"/></linearGradient>
</defs>
<text class="m" x="${left}" y="36" font-size="15" fill="${t.mute}">contribution pulse, last ${bins.length} weeks (${src})</text>`;

  if (areaPath) body += `<path d="${areaPath}" fill="url(#ag)"/>`;

  pts.forEach((p, i) => {
    const isLast = i === pts.length - 1;
    const fill = p.v ? (isLast ? t.amber : t.ice) : t.line;
    body += `<rect x="${n1(p.bx)}" y="${n1(base - p.bh)}" width="${n1(bw)}" height="${n1(p.bh)}" rx="3" fill="${fill}" fill-opacity="${p.v ? 0.58 : 0.9}" class="eq" style="transform-origin:${n1(p.x)}px ${base}px;animation-delay:${n1(i * 0.14)}s"/>`;
    if (p.v) body += `<text class="m" x="${n1(p.x)}" y="${n1(base - p.bh - 8)}" text-anchor="middle" font-size="13" fill="${isLast ? t.amber : t.mute}">${p.v}</text>`;
  });

  if (wavePath) {
    body += `<path d="${wavePath}" fill="none" stroke="${t.ice}" stroke-width="2.1" stroke-linecap="round"/>`;
    body += `<path class="comet" d="${wavePath}" fill="none" stroke="${t.amber}" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="28 900"/>`;
    pts.forEach((p, i) => {
      if (p.v) body += `<circle class="pt" style="animation-delay:${n1(i * 0.2)}s" cx="${n1(p.x)}" cy="${n1(p.y)}" r="${i === pts.length - 1 ? 4.2 : 3}" fill="${i === pts.length - 1 ? t.amber : t.ice}"/>`;
    });
  }

  body += `<text class="m" x="${n1(x0)}" y="152" font-size="13" fill="${t.mute}">${bins.length}w ago</text><text class="m" x="${n1(x0 + groupW)}" y="152" text-anchor="end" font-size="13" fill="${t.mute}">this week</text>`;
  if (act && act.total === 0) body += `<text x="${w / 2}" y="86" text-anchor="middle" font-size="18" fill="${t.mute}">Belum ada aktivitas publik dalam ${bins.length} minggu terakhir.</text>`;

  const css = `.eq{animation:breathe 3.4s ease-in-out infinite}
.comet{animation:travel 4.6s linear infinite}
.pt{animation:p 2.6s ease-in-out infinite}
@keyframes breathe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.88)}}
@keyframes travel{0%{stroke-dashoffset:928}100%{stroke-dashoffset:0}}
@keyframes p{0%,100%{opacity:1}50%{opacity:.4}}`;
  const desc = act ? `Total ${act.total} aktivitas dalam ${bins.length} minggu` : 'Belum ada data aktivitas';
  return frame({ w, h, t, title: 'Activity', desc, body, css });
}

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
