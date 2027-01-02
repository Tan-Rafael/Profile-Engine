// Panel 3/5: repo sebagai planet yang mengorbit inti. Orbit makin dalam = push makin baru; ukuran planet mengikuti bintang;
// warna mengikuti bahasa utama. Legenda di kanan memuat nama, bahasa, bintang, dan kapan terakhir di-push.
import { KF, REVEAL_ANIM, SCRAMBLE_CSS, THEMES, ago, clip, esc, frame, gridDefs, hud, langColors, n1, n2, scanLine, wireStill, wrapText } from './kit.mjs';

const T = 24;
const CX = 290;
const CY = 278;

export function orbitSvg(theme, cfg, data) {
  const t = THEMES[theme];
  const w = 1000;
  const h = 490;
  const live = data && !data.empty;
  const repos = live ? data.projects.slice(0, 5) : [];
  const color = langColors(live ? data.languages : [], t);
  const hd = hud({ n: 3, label: 'REPO ORBIT', right: live ? (Number.isFinite(data.user?.publicRepos) && data.user.publicRepos > data.repos.length ? `${data.repos.length} shown · ${data.user.publicRepos} public repos` : `${data.repos.length} public repos`) : '', t, w });
  const scan = scanLine({ w, h, t, t0: 6, span: 3.6, T, id: 'sg3' });
  const now = data?.now ?? Date.now();

  let rings = '';
  let planets = '';
  let legend = '';
  repos.forEach((r, i) => {
    const R = 60 + 30 * i;
    const a = ((20 + i * 137.508) * Math.PI) / 180;
    const px = CX + R * Math.cos(a);
    const py = CY + R * Math.sin(a);
    const pr = 8 + Math.min(6, Math.round(Math.log2(1 + (r.stars || 0)) * 2.2));
    const dur = 38 + 16 * i;
    const col = color(r.language);
    const num = String(i + 1).padStart(2, '0');
    rings += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${t.ice}" stroke-opacity=".32" stroke-dasharray="2 7"/>`;
    planets += `<g class="op" style="transform-origin:${CX}px ${CY}px;animation-duration:${dur}s"><circle cx="${n1(px)}" cy="${n1(py)}" r="${pr + 4}" fill="none" stroke="${col}" stroke-opacity=".4"/><circle cx="${n1(px)}" cy="${n1(py)}" r="${pr}" fill="${col}"/><g class="pc" style="transform-origin:${n1(px)}px ${n1(py)}px;animation-duration:${dur}s"><text x="${n1(px)}" y="${n1(py + 4)}" font-size="${pr > 8 ? 12 : 11}" font-weight="700" text-anchor="middle" fill="${t.bg}">${num}</text></g></g>`;
    const y = 124 + i * 62;
    const meta = `${r.language ?? '–'} · ★ ${r.stars || 0} · push ${ago(r.pushed_at, now)}`;
    legend += `<g class="rv" style="animation-delay:${n2(1.4 + i * 0.35)}s"><circle cx="618" cy="${y - 6}" r="6" fill="${col}"/><text x="636" y="${y}" font-size="20" font-weight="700" fill="${t.ink}"><tspan fill="${t.mute}">${num}</tspan>  ${esc(clip(r.name, 24))}</text><text x="636" y="${y + 22}" font-size="15" fill="${t.mute}">${esc(clip(meta, 40))}</text></g>`;
  });
  if (!repos.length) {
    legend = wrapText(live ? 'Belum ada repo publik untuk ditampilkan.' : 'Belum ada data. Diisi otomatis oleh GitHub Actions.', 30).map((ln, i) => `<text x="618" y="${170 + i * 26}" font-size="17" fill="${t.mute}">${esc(ln)}</text>`).join('');
    rings = [0, 1, 2].map((i) => `<circle cx="${CX}" cy="${CY}" r="${60 + 30 * i}" fill="none" stroke="${t.ice}" stroke-opacity=".32" stroke-dasharray="2 7"/>`).join('');
  }

  let instrument = `<circle cx="${CX}" cy="${CY}" r="196" fill="none" stroke="${t.ice}" stroke-opacity=".14"/><path d="M${CX - 196} ${CY}H${CX + 196}M${CX} ${CY - 196}V${CY + 196}" stroke="${t.ice}" stroke-opacity=".08"/>`;
  for (let k = 0; k < 36; k++) {
    const aa = (k * 10 * Math.PI) / 180;
    const l = k % 9 === 0 ? 10 : 5;
    instrument += `<path d="M${n1(CX + 196 * Math.cos(aa))} ${n1(CY + 196 * Math.sin(aa))}L${n1(CX + (196 - l) * Math.cos(aa))} ${n1(CY + (196 - l) * Math.sin(aa))}" stroke="${t.ice}" stroke-opacity=".22"/>`;
  }
  const body = `${gridDefs(t, 'g3')}<defs><radialGradient id="og"><stop offset="0" stop-color="${t.ice}" stop-opacity=".22"/><stop offset="1" stop-color="${t.ice}" stop-opacity="0"/></radialGradient></defs>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="11" fill="url(#g3)"/>
${hd.svg}
<circle cx="${CX}" cy="${CY}" r="200" fill="url(#og)"/>
${instrument}
${rings}
<circle class="halo" cx="${CX}" cy="${CY}" r="44" fill="${t.ice}" fill-opacity=".1"/>
${wireStill({ cx: CX, cy: CY, r: 34, t, theta: 0.6 })}
${planets}
<text class="rv" x="618" y="94" font-size="13" letter-spacing="2" fill="${t.mute}" style="animation-delay:1s">ORBITING @${esc(clip(String(cfg.handle), 26))}</text>
${legend}
${live && repos.length ? `<text x="618" y="${h - 44}" font-size="13" fill="${t.mute}">orbit dalam = push terbaru</text><text x="618" y="${h - 26}" font-size="13" fill="${t.mute}">ukuran = bintang · warna = bahasa</text>` : ''}
${scan.svg}`;
  const css = [SCRAMBLE_CSS, scan.css, hd.css].join('\n');
  const anim = [REVEAL_ANIM(T), '.op{animation:sp 40s linear infinite}', '.pc{animation:sp 40s linear infinite reverse}', '.halo{animation:pl 3.6s ease-in-out infinite}', KF.sp(), KF.pl(), KF.dr(T), '.ed{animation:dr 24s ease-in-out infinite both;stroke-dasharray:1;stroke-dashoffset:0}', scan.anim, hd.anim].join('\n');
  const desc = repos.length ? `Repo publik: ${repos.map((r) => `${r.name} (${r.language ?? 'tanpa bahasa'}, ${r.stars || 0} bintang)`).join('; ')}` : 'Belum ada repo untuk ditampilkan';
  return frame({ w, h, t, title: 'Repo Orbit: repositori sebagai planet', desc, body, css, anim });
}
