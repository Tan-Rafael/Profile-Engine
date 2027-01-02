// Panel 2/5: denyut kontribusi 30 hari terakhir. Angka total dan rincian diacak lalu menetap, 30 batang harian tumbuh
// bergiliran, repo paling aktif bulan ini muncul sebagai batang mendatar, dan garis pindai menyapu panel.
import { KF, REVEAL_ANIM, SCRAMBLE_CSS, THEMES, clip, esc, fmtDay, fmtRange, frame, gridDefs, hud, n1, n2, scanLine, scrambleAnim, scrambleRow } from './kit.mjs';

const T = 18; // detik per siklus
const SRC = { contributions: 'sumber: kalender kontribusi GitHub', events: 'sumber: peristiwa publik GitHub (maks. 90 hari)' };

export function pulseSvg(theme, data) {
  const t = THEMES[theme];
  const w = 1000;
  const h = 470;
  const month = data && !data.empty ? data.month : null;
  const hasDays = Boolean(month?.days?.length);
  const total = hasDays ? month.total : null;
  const hd = hud({ n: 2, label: 'MONTHLY PULSE', right: hasDays ? fmtRange(month.from, month.to) : '', t, w });
  const scan = scanLine({ w, h, t, t0: 4.5, span: 3.6, T, id: 'sg2' });

  const x0 = 380;
  const cw = 572;
  const base = 300;
  const maxH = 160;
  let chart = '';
  let msg = '';
  let peakText = '';
  if (hasDays) {
    const days = month.days;
    const max = Math.max(1, ...days.map((d) => d.count));
    const step = cw / days.length;
    const bw = Math.min(16, step - 4.5);
    const peakI = total > 0 ? days.reduce((best, d, i) => (d.count > days[best].count ? i : best), 0) : -1;
    chart += `<path d="M${x0} ${base + 0.5}H${x0 + cw}" stroke="${t.line}" stroke-width="1.5"/><path d="M${x0} ${base - maxH}H${x0 + cw}" stroke="${t.line}" stroke-dasharray="3 6"/>`;
    days.forEach((d, i) => {
      const bh = d.count ? Math.max(5, (d.count / max) * maxH) : 2;
      const x = x0 + i * step + (step - bw) / 2;
      const hot = i === peakI;
      chart += `<rect class="bar${hot ? ' pk' : ''}" x="${n1(x)}" y="${n1(base - bh)}" width="${n1(bw)}" height="${n1(bh)}" rx="2.5" fill="${d.count ? (hot ? t.amber : t.ice) : t.line}" fill-opacity="${d.count ? (hot ? 1 : 0.85) : 1}" style="animation-delay:${n2(0.8 + i * 0.035)}s"/>`;
    });
    if (peakI >= 0) {
      const px = x0 + peakI * step + step / 2;
      const anchor = px > x0 + cw - 60 ? 'end' : px < x0 + 40 ? 'start' : 'middle';
      const tx = anchor === 'end' ? px + 8 : anchor === 'start' ? px - 8 : px;
      peakText = `<text class="rv" x="${n1(tx)}" y="${n1(base - (days[peakI].count / max) * maxH - 10)}" font-size="15" text-anchor="${anchor}" fill="${t.amber}" style="animation-delay:2.4s">${days[peakI].count} · ${esc(fmtDay(days[peakI].date))}</text>`;
    }
    const mid = Math.floor(days.length / 2);
    chart += `<text x="${x0}" y="${base + 26}" font-size="14" fill="${t.mute}">${esc(fmtDay(days[0].date))}</text><text x="${n1(x0 + mid * step + step / 2)}" y="${base + 26}" font-size="14" text-anchor="middle" fill="${t.mute}">${esc(fmtDay(days[mid].date))}</text><text x="${x0 + cw}" y="${base + 26}" font-size="14" text-anchor="end" fill="${t.mute}">${esc(fmtDay(days.at(-1).date))}</text>`;
    if (total === 0) msg = 'Belum ada aktivitas publik dalam 30 hari terakhir.';
  } else {
    chart += `<path d="M${x0} ${base + 0.5}H${x0 + cw}" stroke="${t.line}" stroke-width="1.5"/>`;
    msg = 'Belum ada data. Diisi otomatis oleh GitHub Actions.';
  }
  if (msg) chart += `<text x="${x0 + cw / 2}" y="${base - 70}" font-size="18" text-anchor="middle" fill="${t.mute}">${esc(msg)}</text>`;

  const bigText = total === null ? '–' : String(total);
  const big = scrambleRow({ text: bigText, x: 48, y: 176, size: Math.min(84, Math.floor(300 / (0.6 * bigText.length))), fill: t.ink, t0: 0.8, step: 0.14, weight: 800, seed: 'p-total' });
  const k = month?.kinds;
  const cells = [
    [month?.commitUnit === 'push' ? 'pushes' : 'commits', k?.commits],
    ['pull requests', k?.pullRequests],
    ['issues', k?.issues],
    ['reviews', k?.reviews],
  ];
  let kinds = '';
  cells.forEach(([label, v], i) => {
    const cx = i % 2 ? 196 : 48;
    const cy = i < 2 ? 256 : 320;
    const row = scrambleRow({ text: v == null ? '–' : String(v), x: cx, y: cy, size: 34, fill: i % 3 === 0 ? t.ice : t.ink, t0: 1.3 + i * 0.2, step: 0.1, seed: `p-k${i}` });
    kinds += `${row.svg}<text class="rv" x="${cx}" y="${cy + 24}" font-size="15" fill="${t.mute}" style="animation-delay:${n2(1.5 + i * 0.2)}s">${label}</text>`;
  });

  // repo paling aktif (maks. 3), batang mendatar
  const repos = (month?.repos ?? []).slice(0, 3);
  const maxC = Math.max(1, ...repos.map((r) => r.count));
  let top = `<text x="48" y="388" font-size="13" letter-spacing="2" fill="${t.mute}">TOP REPOS · 30D</text>`;
  if (repos.length) {
    repos.forEach((r, i) => {
      const x = 48 + i * 310;
      const bwid = Math.max(6, (r.count / maxC) * 190);
      top += `<g class="rv" style="animation-delay:${n2(2.4 + i * 0.3)}s"><text x="${x}" y="418" font-size="18" fill="${t.ink}">${esc(clip(r.name, 22))}</text><rect class="hb" x="${x}" y="428" width="${n1(bwid)}" height="7" rx="3.5" fill="${[t.ice, t.amber, t.series[2]][i]}" style="animation-delay:${n2(2.6 + i * 0.3)}s"/><text x="${n1(x + bwid + 10)}" y="436" font-size="16" fill="${t.mute}">${r.count}</text></g>`;
    });
  } else {
    top += `<text x="48" y="420" font-size="16" fill="${t.mute}">${hasDays ? 'tidak ada repo publik yang tercatat' : '–'}</text>`;
  }
  const srcBase = month?.source === 'events' && month.truncated ? 'sumber: peristiwa publik GitHub (hanya 300 terbaru, bisa kurang)' : SRC[month?.source] ?? '';
  const src = month ? `${srcBase}${month.restricted > 0 ? `, termasuk ${month.restricted} kontribusi privat` : ''}` : '';
  const note = src ? `<text x="${w - 48}" y="${h - 12}" font-size="12" text-anchor="end" fill="${t.mute}">${esc(src)}</text>` : '';

  const body = `${gridDefs(t, 'g2')}<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g2)"/>
${hd.svg}
${big.svg}
<text class="rv" x="48" y="204" font-size="16" fill="${t.mute}" style="animation-delay:1.8s">contributions in 30 days</text>
${kinds}
${chart}
${peakText}
${top}
${note}
${scan.svg}`;
  const css = [SCRAMBLE_CSS, '.bar,.hb{transform-box:fill-box}', '.bar{transform-origin:50% 100%}', '.hb{transform-origin:0 50%}', scan.css, hd.css].join('\n');
  const anim = [scrambleAnim(T), REVEAL_ANIM(T), '.bar{animation:gr 18s ease-out infinite both}', '.hb{animation:gx 18s ease-out infinite both}', '.pk{animation:gr 18s ease-out infinite both,pl 3.2s ease-in-out 3s infinite}', KF.gr(T), KF.gx(T), KF.pl(), KF.dr(T), '.ed{animation:dr 18s ease-in-out infinite both;stroke-dasharray:1;stroke-dashoffset:0}', scan.anim, hd.anim].join('\n');
  const desc = hasDays ? `30 hari terakhir (${fmtRange(month.from, month.to)}): ${total} kontribusi${k ? `, ${k.commits} ${month.commitUnit === 'push' ? 'push' : 'commit'}, ${k.pullRequests} pull request, ${k.issues} issue, ${k.reviews} review` : ''}` : 'Belum ada data kontribusi';
  return frame({ w, h, t, title: 'Monthly Pulse: kontribusi 30 hari', desc, body, css, anim });
}
