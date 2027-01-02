// Panel 4/5: riwayat akun sebagai grafik commit. Garis utama = waktu sejak akun dibuat; tiap repo bercabang dari tanggal dibuat
// dan berjalan sampai push terakhir. Semua titik berasal dari tanggal nyata di API GitHub, tidak ada yang direka.
import { DAY, KF, REVEAL_ANIM, THEMES, clip, esc, frame, gridDefs, hud, langColors, n1, n2, pct, scanLine } from './kit.mjs';

const T = 20;
const X0 = 84;
const X1 = 736;
const XL = 772;
const MAIN_Y = 120;
const LANE = 50;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Penanda sumbu waktu: tiap bulan bila rentang <= 250 hari, tiap kuartal (Jan/Apr/Jul/Okt) sampai 800 hari, selain itu tiap tahun.
 * Label = nama bulan, atau tahun bila penanda jatuh di Januari. Paling banyak 8 penanda (yang terbaru).
 */
export function axisTicks(t0, t1) {
  const span = (t1 - t0) / DAY;
  const step = span <= 250 ? 1 : span <= 800 ? 3 : 12;
  const d0 = new Date(t0);
  let k = d0.getUTCFullYear() * 12 + d0.getUTCMonth() + 1; // awal bulan berikutnya
  k = Math.ceil(k / step) * step;
  const out = [];
  for (; ; k += step) {
    const y = Math.floor(k / 12);
    const m = k % 12;
    const tt = Date.UTC(y, m, 1);
    if (tt > t1) break;
    out.push({ t: tt, label: m === 0 ? String(y) : MON[m] });
  }
  return out.slice(-8);
}

export function journeySvg(theme, cfg, data) {
  const t = THEMES[theme];
  const w = 1000;
  const live = data && !data.empty && data.user?.createdAt;
  const shown = live ? data.projects.slice(0, 5).map((r, i) => ({ ...r, num: String(i + 1).padStart(2, '0') })).filter((r) => r.createdAt) : [];
  const lanes = [...shown].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const hBase = Math.max(230, MAIN_Y + LANE * lanes.length + 84);
  const h = lanes.length ? hBase + 24 : hBase;
  const color = langColors(live ? data.languages : [], t);
  const joined = live ? Date.parse(data.user.createdAt) : null;
  const tNow = live ? (data.now ?? Date.now()) : null;
  const tMin = live ? Math.min(joined, ...lanes.map((r) => Date.parse(r.createdAt))) : null;
  const span = live ? Math.max(14 * DAY, tNow - tMin) : 1;
  const X = (tt) => X0 + ((Math.min(Math.max(tt, tMin), tNow) - tMin) / span) * (X1 - X0);

  const hd = hud({ n: 4, label: 'JOURNEY', right: live ? `sejak ${MON[new Date(joined).getUTCMonth()]} ${new Date(joined).getUTCFullYear()}` : '', t, w });
  const scan = scanLine({ w, h, t, t0: 7, span: 3.6, T, id: 'sg4' });
  let g = '';
  if (!live) {
    g += `<path d="M${X0} ${MAIN_Y}H${X1}" stroke="${t.line}" stroke-width="3" stroke-linecap="round"/><text x="${w / 2}" y="${MAIN_Y + 56}" font-size="18" text-anchor="middle" fill="${t.mute}">Belum ada data. Diisi otomatis oleh GitHub Actions.</text>`;
  } else {
    const xj = X(joined);
    const xn = X(tNow);
    g += `<path class="ed" pathLength="1" d="M${n1(xj)} ${MAIN_Y}H${n1(xn)}" fill="none" stroke="${t.ice}" stroke-opacity=".55" stroke-width="3" stroke-linecap="round" style="animation-delay:.4s"/>`;
    g += `<g class="rv" style="animation-delay:.6s"><circle cx="${n1(xj)}" cy="${MAIN_Y}" r="7" fill="${t.amber}"/><text x="${n1(xj)}" y="${MAIN_Y - 18}" font-size="14" fill="${t.mute}">akun dibuat</text></g>`;
    g += `<g class="rv" style="animation-delay:1.2s"><circle class="now" cx="${n1(xn)}" cy="${MAIN_Y}" r="6" fill="${t.ice}"/><text x="${n1(xn)}" y="${MAIN_Y - 18}" font-size="14" text-anchor="end" fill="${t.mute}">sekarang</text></g>`;
    g += `<g class="trav" style="animation-delay:2s"><circle cx="${n1(xj)}" cy="${MAIN_Y}" r="3.5" fill="${t.amber}"/></g>`;
    if (!lanes.length) g += `<text x="${w / 2}" y="${MAIN_Y + 56}" font-size="18" text-anchor="middle" fill="${t.mute}">Belum ada repo publik bertanggal untuk ditampilkan.</text>`;
    lanes.forEach((r, j) => {
      const y = MAIN_Y + LANE * (j + 1);
      const xc = X(Date.parse(r.createdAt));
      const xp = Math.min(X1, Math.max(xc + 48, X(Date.parse(r.pushed_at ?? r.createdAt))));
      const col = color(r.language);
      const d = `M${n1(xc)} ${MAIN_Y}C${n1(xc + 26)} ${MAIN_Y} ${n1(xc + 10)} ${y} ${n1(xc + 38)} ${y}H${n1(xp)}`;
      const delay = 0.9 + j * 0.4;
      g += `<path class="ed" pathLength="1" d="${d}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" style="animation-delay:${n2(delay)}s"/>`;
      g += `<g class="rv" style="animation-delay:${n2(delay + 0.5)}s"><circle cx="${n1(xc)}" cy="${MAIN_Y}" r="5.5" fill="${col}"/><circle cx="${n1(xp)}" cy="${y}" r="6" fill="${t.bg}" stroke="${col}" stroke-width="3"/><path d="M${n1(xp + 12)} ${y}H${XL - 8}" stroke="${col}" stroke-opacity=".45" stroke-dasharray="2 5"/><text x="${XL}" y="${y + 5}" font-size="16" fill="${t.ink}"><tspan fill="${t.mute}">${r.num}</tspan>  ${esc(clip(r.name, 18))}</text></g>`;
    });
    const ticks = axisTicks(tMin, tNow);
    const ty = hBase - 40;
    ticks.forEach((k) => {
      const x = X(k.t);
      g += `<path d="M${n1(x)} ${ty - 10}V${ty}" stroke="${t.line}"/><text x="${n1(x)}" y="${ty + 18}" font-size="13" text-anchor="middle" fill="${t.mute}">${k.label}</text>`;
    });
    g += `<path d="M${X0} ${ty}H${X1}" stroke="${t.line}"/>`;
    if (lanes.length) g += `<text x="${X0}" y="${h - 14}" font-size="13" fill="${t.mute}">titik di garis utama = repo dibuat · lingkaran = push terakhir</text>`;
  }
  const body = `${gridDefs(t, 'g4')}<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g4)"/>
${hd.svg}
${g}
${scan.svg}`;
  const xw = live ? X(tNow) - X(joined) : 0;
  const css = [scan.css, hd.css, '.trav{opacity:0}'].join('\n');
  const anim = [REVEAL_ANIM(T), KF.dr(T), KF.pl(), '.ed{animation:dr 20s ease-in-out infinite both;stroke-dasharray:1;stroke-dashoffset:0}', '.now{animation:pl 2.4s ease-in-out infinite}', '.trav{animation:trv 20s ease-in-out infinite forwards}', `@keyframes trv{0%{opacity:1;transform:translateX(0)}${pct(4.4, T)}%{opacity:1;transform:translateX(${n1(xw)}px)}${pct(4.8, T)}%,100%{opacity:0;transform:translateX(${n1(xw)}px)}}`, scan.anim, hd.anim].join('\n');
  const desc = live ? `Akun dibuat ${new Date(joined).toISOString().slice(0, 10)}. ${lanes.map((r) => `${r.name} dibuat ${r.createdAt.slice(0, 10)}, push terakhir ${String(r.pushed_at ?? '').slice(0, 10)}`).join('; ')}` : 'Belum ada data riwayat';
  return frame({ w, h, t, title: 'Journey: riwayat repo sebagai grafik commit', desc, body, css, anim });
}
