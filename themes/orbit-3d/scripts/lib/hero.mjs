// Panel 1/5: hero. Ikosahedron kawat berputar dengan jendela kode yang mengorbit, nama diacak lalu ditulis ulang,
// tagline yang dimunculkan laser kata demi kata, rasi hologram di tepi, dan bacaan kontribusi 30 hari.
import { ADV, REVEAL_ANIM, SCRAMBLE_CSS, THEMES, WIRE_ANIM, WIRE_CSS, clip, esc, figure, figureAnim, fmtRange, frame, gridDefs, hud, laserWords, n1, scanLine, scrambleAnim, scrambleRow, wireCore } from './kit.mjs';

const T = 22; // detik per siklus

export function heroSvg(theme, cfg, data) {
  const t = THEMES[theme];
  const w = 1000;
  const h = 340;
  const NAME_MAX = Math.floor(500 / (ADV * 26)); // yang masih muat di 500px pada ukuran huruf terkecil (26px)
  const name = clip(String(cfg.name), NAME_MAX);
  const nameSize = Math.max(26, Math.min(64, Math.floor(500 / (Math.max(1, name.length) * ADV))));
  const tag = clip(cfg.tagline?.id ?? '', 40);
  const tagSize = Math.max(16, Math.min(24, Math.floor(500 / (Math.max(1, tag.length) * ADV))));
  const handle = clip(String(cfg.handle).toLowerCase(), 39); // batas panjang nama pengguna GitHub
  const month = data && !data.empty ? data.month : null;
  const hasMonth = Boolean(month);

  const cx = 712;
  const cy = 192;
  const R = 112;
  const phi = (-38 * Math.PI) / 180;
  const wx = cx + R * Math.cos(phi);
  const wy = cy + R * Math.sin(phi);

  const hd = hud({ n: 1, label: 'HOME', t, w });
  const nameRow = scrambleRow({ text: name, x: 48, y: 160, size: nameSize, fill: t.ink, t0: 0.5, step: 0.1, weight: 800, seed: 'name' });
  const tagRow = tag ? laserWords({ text: tag, x: 50, y: 206, size: tagSize, fill: t.ice, t0: 2.2, span: 1.4, beam: t.amber, T }) : null;
  const big = hasMonth ? String(month.total) : '–';
  const bigRow = scrambleRow({ text: big, x: 48, y: 304, size: 54, fill: t.amber, t0: 3.2, step: 0.12, seed: 'month' });
  const subX = 48 + bigRow.width + 20;
  const scan = scanLine({ w, h, t, t0: 5, span: 3.6, T });

  const code = (x, y, ww, fill, op = 0.9) => `<rect x="${n1(x)}" y="${n1(y)}" width="${ww}" height="4" rx="2" fill="${fill}" fill-opacity="${op}"/>`;
  const win = `<g class="cr" style="transform-origin:${n1(wx)}px ${n1(wy)}px"><rect x="${n1(wx - 48)}" y="${n1(wy - 29)}" width="96" height="58" rx="6" fill="${t.panel}" stroke="${t.ice}" stroke-opacity=".7"/>
<circle cx="${n1(wx - 38)}" cy="${n1(wy - 21)}" r="2.4" fill="${t.amber}"/><circle cx="${n1(wx - 30)}" cy="${n1(wy - 21)}" r="2.4" fill="${t.ice}" fill-opacity=".7"/><circle cx="${n1(wx - 22)}" cy="${n1(wy - 21)}" r="2.4" fill="${t.mute}"/>
${code(wx - 38, wy - 10, 32, t.ice)}${code(wx - 32, wy - 1, 50, t.mute, 0.7)}${code(wx - 32, wy + 8, 26, t.amber)}${code(wx - 38, wy + 16, 42, t.ice, 0.6)}</g>`;

  const body = `${gridDefs(t, 'g')}<defs><radialGradient id="hg"><stop offset="0" stop-color="${t.ice}" stop-opacity=".2"/><stop offset="1" stop-color="${t.ice}" stop-opacity="0"/></radialGradient></defs>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g)"/>
<circle cx="${cx}" cy="${cy}" r="140" fill="url(#hg)"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${t.ice}" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="2 7"/>
<circle cx="${cx}" cy="${cy}" r="90" fill="none" stroke="${t.amber}" stroke-opacity=".3" stroke-width="1" stroke-dasharray="1 9"/>
${wireCore({ cx, cy, r: 70, t })}
<g class="orb2" style="transform-origin:${cx}px ${cy}px"><circle cx="${cx + 90}" cy="${cy}" r="4.5" fill="${t.amber}"/></g>
<g class="orb" style="transform-origin:${cx}px ${cy}px">${win}</g>
${hd.svg}
<text class="rv" x="48" y="100" font-size="18" fill="${t.mute}" style="animation-delay:.2s"><tspan fill="${t.amber}">~/</tspan>${esc(handle)}</text>
${nameRow.svg}
${tagRow ? tagRow.svg : ''}
<text class="rv" x="48" y="248" font-size="14" letter-spacing="2" fill="${t.mute}" style="animation-delay:3s">LAST 30 DAYS</text>
${bigRow.svg}
<text class="rv" x="${n1(subX)}" y="280" font-size="20" fill="${t.ink}" style="animation-delay:3.4s">${hasMonth ? 'contributions' : 'belum ada data'}</text>
<text class="rv" x="${n1(subX)}" y="304" font-size="16" fill="${t.mute}" style="animation-delay:3.6s">${hasMonth ? esc(fmtRange(month.from, month.to)) : 'dijalankan oleh GitHub Actions'}</text>
${figure({ kind: 'neuron', x: 925, y: 112, s: 34, t, k: 1, delay: 0.4 })}
${figure({ kind: 'snake', x: 925, y: 262, s: 34, t, k: 2, delay: 0.7 })}
${scan.svg}`;

  const css = [SCRAMBLE_CSS, WIRE_CSS, tagRow?.css ?? '', scan.css, hd.css].filter(Boolean).join('\n');
  const anim = [scrambleAnim(T), REVEAL_ANIM(T), tagRow?.anim ?? '', WIRE_ANIM, figureAnim(T), scan.anim, hd.anim, '.orb{animation:sp 40s linear infinite}', '.cr{animation:sp 40s linear infinite reverse}', '.orb2{animation:sp 24s linear infinite reverse}'].filter(Boolean).join('\n');
  const desc = `${tag}${hasMonth ? `. 30 hari terakhir: ${month.total} kontribusi (${fmtRange(month.from, month.to)})` : ''}`;
  return frame({ w, h, t, title: `${name} (@${cfg.handle})`, desc, body, css, anim });
}
