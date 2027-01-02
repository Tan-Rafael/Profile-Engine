// Panel 5/5: tumpukan teknologi. Cincin bahasa utama per repo, angka ringkas akun, dan tren aktivitas 12 minggu.
import { KF, REVEAL_ANIM, SCRAMBLE_CSS, THEMES, clip, esc, frame, gridDefs, hud, langColors, n1, n2, scanLine, scrambleAnim, scrambleRow, wrapText } from './kit.mjs';

const T = 18;
const RC = { x: 150, y: 200, r: 64 };

export function stackSvg(theme, data, weeks = 12) {
  const t = THEMES[theme];
  const w = 1000;
  const h = 352;
  const live = data && !data.empty;
  const langs = live ? data.languages : [];
  const color = langColors(langs, t);
  const hd = hud({ n: 5, label: 'STACK', right: 'primary language per repo', t, w });
  const scan = scanLine({ w, h, t, t0: 5, span: 3.6, T, id: 'sg5' });

  // cincin: busur per bahasa (pathLength=100 -> panjang busur = persen)
  let ring = `<circle cx="${RC.x}" cy="${RC.y}" r="${RC.r}" fill="none" stroke="${t.line}" stroke-width="16"/>`;
  let kfs = '';
  let acc = 0;
  langs.forEach((l, i) => {
    const gap = langs.length > 1 ? 0.8 : 0;
    const len = Math.max(0.5, l.percent - gap);
    ring += `<circle class="arc a${i}" cx="${RC.x}" cy="${RC.y}" r="${RC.r}" pathLength="100" fill="none" stroke="${color(l.name)}" stroke-width="16" stroke-dasharray="${n2(len)} ${n2(100 - len)}" stroke-dashoffset="${n2(-acc)}" transform="rotate(-90 ${RC.x} ${RC.y})" style="animation-delay:${n2(0.6 + i * 0.35)}s"/>`;
    kfs += `@keyframes a${i}{0%{stroke-dasharray:0 100}${((1.2 / T) * 100).toFixed(2)}%{stroke-dasharray:${n2(len)} ${n2(100 - len)}}${(((T - 0.7) / T) * 100).toFixed(2)}%{stroke-dasharray:${n2(len)} ${n2(100 - len)}}${(((T - 0.4) / T) * 100).toFixed(2)}%,100%{stroke-dasharray:0 100}}\n.a${i}{animation-name:a${i}}\n`;
    acc += l.percent;
  });
  const top = langs[0];
  const center = top
    ? `<text x="${RC.x}" y="${RC.y + 6}" font-size="26" font-weight="800" text-anchor="middle" fill="${t.ink}">${top.percent}%</text><text x="${RC.x}" y="${RC.y + 28}" font-size="13" text-anchor="middle" fill="${t.mute}">${esc(clip(top.name, 10))}</text>`
    : `<text x="${RC.x}" y="${RC.y + 6}" font-size="26" font-weight="800" text-anchor="middle" fill="${t.mute}">–</text>`;

  let legend = '';
  if (langs.length) {
    langs.slice(0, 6).forEach((l, i) => {
      const y = 128 + i * 30;
      legend += `<g class="rv" style="animation-delay:${n2(1 + i * 0.25)}s"><circle cx="290" cy="${y - 5}" r="6" fill="${color(l.name)}"/><text x="308" y="${y}" font-size="17" fill="${t.ink}">${esc(clip(l.name, 16))} <tspan fill="${t.mute}">${l.percent}%</tspan></text></g>`;
    });
  } else {
    legend = wrapText(live ? 'Belum ada bahasa terdeteksi.' : 'Belum ada data.', 24).map((ln, i) => `<text x="290" y="${150 + i * 24}" font-size="16" fill="${t.mute}">${esc(ln)}</text>`).join('');
  }

  const stars = live ? data.repos.reduce((s, r) => s + (r.fork ? 0 : r.stars), 0) : null;
  const cells = [
    ['public repos', live ? data.user.publicRepos : null],
    ['stars', stars],
    ['followers', live ? data.user.followers : null],
    ['following', live ? data.user.following : null],
  ];
  let stats = '';
  cells.forEach(([label, v], i) => {
    const x = i % 2 ? 790 : 560;
    const y = i < 2 ? 160 : 232;
    const row = scrambleRow({ text: v == null ? '–' : String(v), x, y, size: 40, fill: i === 1 ? t.amber : t.ink, t0: 1 + i * 0.2, step: 0.1, weight: 800, seed: `s${i}` });
    stats += `${row.svg}<text class="rv" x="${x}" y="${y + 24}" font-size="15" fill="${t.mute}" style="animation-delay:${n2(1.4 + i * 0.2)}s">${label}</text>`;
  });

  // tren 12 minggu
  const act = live ? data.activity : null;
  const bins = act?.weeks?.length ? act.weeks : [];
  let spark = `<text x="560" y="288" font-size="13" letter-spacing="2" fill="${t.mute}">ACTIVITY · ${bins.length || weeks}W${act ? ` · ${act.total}` : ''}</text>`;
  if (bins.length) {
    const max = Math.max(1, ...bins);
    const bw = 26;
    const step = (392 - bw) / Math.max(1, bins.length - 1);
    bins.forEach((v, i) => {
      const bh = v ? Math.max(4, (v / max) * 28) : 2;
      spark += `<rect class="bar" x="${n1(560 + i * Math.min(step, 33))}" y="${n1(334 - bh)}" width="${Math.min(bw, 24)}" height="${n1(bh)}" rx="2" fill="${v ? (i === bins.length - 1 ? t.amber : t.ice) : t.line}" fill-opacity="${v ? 0.85 : 1}" style="animation-delay:${n2(2 + i * 0.05)}s"/>`;
    });
  }

  const body = `${gridDefs(t, 'g5')}<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g5)"/>
${hd.svg}
${ring}
${center}
${legend}
${stats}
${spark}
${scan.svg}`;
  const css = [SCRAMBLE_CSS, '.bar{transform-box:fill-box;transform-origin:50% 100%}', scan.css, hd.css].join('\n');
  const anim = [scrambleAnim(T), REVEAL_ANIM(T), `.arc{animation-duration:${T}s;animation-timing-function:ease-out;animation-iteration-count:infinite;animation-fill-mode:both}`, kfs, '.bar{animation:gr 18s ease-out infinite both}', KF.gr(T), KF.dr(T), '.ed{animation:dr 18s ease-in-out infinite both;stroke-dasharray:1;stroke-dashoffset:0}', scan.anim, hd.anim].join('\n');
  const desc = live ? `Bahasa utama: ${langs.map((l) => `${l.name} ${l.percent}%`).join(', ') || 'belum ada'}. ${data.user.publicRepos} repo publik, ${stars} bintang, ${data.user.followers} pengikut.` : 'Belum ada data';
  return frame({ w, h, t, title: 'Stack: bahasa dan angka akun', desc, body, css, anim });
}
