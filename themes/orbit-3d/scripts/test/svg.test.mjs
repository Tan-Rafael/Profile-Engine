import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { EMPTY_DATA } from '../generate.mjs';
import { monthFromEvents } from '../lib/github.mjs';
import { axisTicks } from '../lib/journey.mjs';
import { THEMES, buildAssets, enabledPanels, esc, heroSvg, journeySvg, orbitSvg, pulseSvg, stackSvg, staleAssets } from '../lib/svg.mjs';
import { DAY, FIXTURE_CFG, NOW, assertWellFormedSvg, contrast, decodeEntities, liveData, prEvent, pushEvent, pushEventNoCount, rawRepo } from './helpers.mjs';

const R = (name, language, stars, created, pushed) => rawRepo(name, { language, stargazers_count: stars, created_at: created, pushed_at: pushed });
const REPOS = [
  R('alpha', 'Python', 3, '2025-03-02T00:00:00Z', '2026-12-17T00:00:00Z'),
  R('beta', 'Python', 0, '2025-09-20T00:00:00Z', '2026-12-05T00:00:00Z'),
  R('gamma', 'Blade', 1, '2025-06-11T00:00:00Z', '2026-06-01T00:00:00Z'),
  R('delta', 'JavaScript', 0, '2026-02-10T00:00:00Z', '2026-11-30T00:00:00Z'),
  R('epsilon', 'Jupyter Notebook', 0, '2026-10-01T00:00:00Z', '2026-12-10T00:00:00Z'),
  R('zeta', 'Objective-C++', 0, '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z'),
  R('eta', 'TypeScript', 0, '2026-11-05T00:00:00Z', '2026-12-02T00:00:00Z'),
];
const EVENTS = [
  pushEvent('2026-12-18T01:00:00Z', 9, 'fixture-user/alpha'),
  pushEvent('2026-12-17T01:00:00Z', 3, 'fixture-user/alpha'),
  pushEvent('2026-12-10T01:00:00Z', 5, 'fixture-user/beta'),
  pushEvent('2026-11-25T01:00:00Z', 2, 'fixture-user/gamma'),
  prEvent('2026-12-12T01:00:00Z', 'opened', 'org/ext'),
];
const sample = await liveData(FIXTURE_CFG, { repos: REPOS, events: EVENTS });
const zero = await liveData(FIXTURE_CFG, { repos: [], user: { login: 'fixture-user', followers: 0, following: 0, public_repos: 0 } });
const HOSTILE = '</title><script>alert(1)</script>"&\'<img src=x onerror=alert(2)>';
const hostileCfg = { ...FIXTURE_CFG, name: HOSTILE, handle: HOSTILE, tagline: { id: HOSTILE } };
const hostile = await liveData(hostileCfg, { repos: [R(HOSTILE, HOSTILE, 5, '2025-01-01T00:00:00Z', '2026-12-01T00:00:00Z'), R('x', null, 0, '2025-02-01T00:00:00Z', '2026-12-01T00:00:00Z')], events: [pushEvent('2026-12-17T01:00:00Z', 2, `fixture-user/${HOSTILE}`)] });
const stress = await liveData(FIXTURE_CFG, {
  user: { login: 'fixture-user', name: null, followers: 56789, following: 1, public_repos: 1234 },
  repos: ['an-extremely-long-repository-name-for-testing', 'x', 'Another_Very_Long_Name_With_Case', 'repo-4', 'repo-5', 'repo-6'].map((n, i) => R(n, ['Jupyter Notebook', 'TypeScript', 'C++', 'Objective-C++', null, 'Rust'][i], i === 0 ? 1234 : i, '2025-01-05T00:00:00Z', `2026-12-1${i}T00:00:00Z`)),
  events: Array.from({ length: 12000 }, () => pushEvent('2026-12-17T10:00:00Z', 1, 'fixture-user/an-extremely-long-repository-name-for-testing')).slice(0, 300),
});

// jendela 30 hari yang melintasi tahun baru, dan banyak bahasa (lebih dari yang muat di legenda)
const CROSS_NOW = Date.parse('2027-01-10T05:00:00Z');
const crossYear = { ...sample, now: CROSS_NOW, month: monthFromEvents([pushEvent('2027-01-09T01:00:00Z', 3, 'fixture-user/alpha'), pushEvent('2026-12-20T01:00:00Z', 5, 'fixture-user/beta')], CROSS_NOW, 'fixture-user') };
const manyLangs = { ...sample, languages: Array.from({ length: 12 }, (_, i) => ({ name: `Bahasa-${i}`, percent: i < 4 ? 9 : 8 })) };

const DATASETS = { kosong: EMPTY_DATA, contoh: sample, nol: zero, berbahaya: hostile, ekstrem: stress, 'lintas-tahun': crossYear, 'banyak-bahasa': manyLangs };
const cfgFor = (name) => (name === 'berbahaya' ? hostileCfg : FIXTURE_CFG);
const allAssets = () => Object.entries(DATASETS).flatMap(([name, data]) => Object.entries(buildAssets(cfgFor(name), data)).map(([file, svg]) => [`${name}:${file}`, svg]));

/* ---------- pembantu: pembacaan ringan SVG buatan sendiri ---------- */

/** Membuang blok @media (prefers-reduced-motion:no-preference){...}; mengembalikan sisanya (CSS dan badan). */
function withoutMotion(svg) {
  const key = '@media (prefers-reduced-motion:no-preference){';
  assert.equal(svg.split(key).length, 2, 'tepat satu blok no-preference');
  const start = svg.indexOf(key);
  let depth = 0;
  let i = svg.indexOf('{', start);
  for (; i < svg.length; i++) {
    if (svg[i] === '{') depth++;
    else if (svg[i] === '}' && --depth === 0) break;
  }
  return { rest: svg.slice(0, start) + svg.slice(i + 1), block: svg.slice(start, i + 1) };
}

const attrOf = (attrs, k) => new RegExp(`\\s${k}="([^"]*)"`).exec(attrs)?.[1];

/** Kotak perkiraan semua <text> (font monospasi, lebar huruf 0,6 em). `rotating` = di dalam grup yang berputar. */
function textBoxes(svg) {
  const w = Number(/<svg [^>]*\swidth="(\d+)"/.exec(svg)[1]);
  const h = Number(/<svg [^>]*\sheight="(\d+)"/.exec(svg)[1]);
  const tag = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g;
  const stack = [];
  const boxes = [];
  let m;
  while ((m = tag.exec(svg))) {
    const [, close, name, attrs, self] = m;
    if (close) {
      stack.pop();
      continue;
    }
    if (name === 'style') {
      stack.push({ name, rotating: false });
      tag.lastIndex = svg.indexOf('</style>', tag.lastIndex);
      continue;
    }
    const rotating = (stack.at(-1)?.rotating ?? false) || (name === 'g' && /transform-origin/.test(attrs));
    if (name === 'text') {
      const end = svg.indexOf('</text>', tag.lastIndex);
      const content = decodeEntities(svg.slice(tag.lastIndex, end).replace(/<[^>]+>/g, ''));
      tag.lastIndex = end + '</text>'.length;
      const fs = Number(attrOf(attrs, 'font-size'));
      assert.ok(fs > 0, `<text> tanpa font-size: ${content}`);
      const x = Number(attrOf(attrs, 'x'));
      const y = Number(attrOf(attrs, 'y'));
      const width = [...content].length * (0.6 * fs + Number(attrOf(attrs, 'letter-spacing') ?? 0));
      const anchor = attrOf(attrs, 'text-anchor') ?? 'start';
      const x0 = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      boxes.push({ x0, x1: x0 + width, y0: y - fs * 0.78, y1: y + fs * 0.22, fs, content, cls: attrOf(attrs, 'class') ?? '', rotating });
      continue;
    }
    if (!self) stack.push({ name, rotating });
  }
  return { w, h, boxes };
}

const sfRow = (svg, y) => [...svg.matchAll(new RegExp(`<text class="sf" x="([\\d.]+)" y="${y}" font-size="\\d+"[^>]*>([^<]*)</text>`, 'g'))].sort((a, b) => a[1] - b[1]).map((m) => decodeEntities(m[2])).join('');
const descOf = (svg) => decodeEntities(/<desc id="d">([^<]*)<\/desc>/.exec(svg)[1]);
const titleOf = (svg) => decodeEntities(/<title id="t">([^<]*)<\/title>/.exec(svg)[1]);
const plainTexts = (svg) => [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, '')));

/* ---------- bentuk, keamanan, aksesibilitas ---------- */

test('paket aset: sepuluh berkas (lima panel x gelap/terang), semuanya well-formed untuk semua keadaan data', () => {
  for (const [name, data] of Object.entries(DATASETS)) {
    const entries = Object.entries(buildAssets(cfgFor(name), data));
    assert.deepEqual(entries.map(([f]) => f).sort(), ['header', 'journey', 'orbit', 'pulse', 'stack'].flatMap((n) => [`assets/${n}-dark.svg`, `assets/${n}-light.svg`]).sort(), name);
    for (const [file, svg] of entries) assertWellFormedSvg(svg, `${name}:${file}`);
  }
});

test('tema gelap dan terang berbeda hanya pada warna; struktur dan angka sama', () => {
  const files = buildAssets(FIXTURE_CFG, sample);
  for (const n of ['header', 'pulse', 'orbit', 'journey', 'stack']) {
    const [d, l] = [files[`assets/${n}-dark.svg`], files[`assets/${n}-light.svg`]];
    assert.notEqual(d, l, n);
    const noColor = (s) => s.replace(/#[0-9a-fA-F]{3,8}\b/g, '#');
    assert.equal(noColor(d), noColor(l), `${n}: selain warna harus identik`);
  }
});

test('aset aman: tanpa skrip, tautan, gambar luar, font luar, penangan peristiwa; hanya rujukan lokal url(#...)', () => {
  for (const [file, svg] of allAssets()) {
    assert.ok(!/<script/i.test(svg), `${file}: <script`);
    assert.ok(!/<foreignObject/i.test(svg), `${file}: <foreignObject`);
    assert.ok(!/<image\b/i.test(svg), `${file}: <image`);
    assert.ok(!/<(?:use|a|iframe|object|embed)\b/i.test(svg), `${file}: elemen yang bisa memuat sumber luar`);
    assert.ok(!/<[A-Za-z][^<>]*\son[a-z]+\s*=/i.test(svg), `${file}: penangan on*= di dalam tag`);
    assert.ok(!/<[A-Za-z][^<>]*\s(?:xlink:)?href\s*=/i.test(svg), `${file}: href di dalam tag`);
    assert.ok(!/@import|@font-face/i.test(svg), `${file}: @import/@font-face`);
    assert.ok(!/javascript:|data:text/i.test(svg), `${file}: skema berbahaya`);
    const urls = [...svg.matchAll(/https?:\/\/[^\s"')]+/g)].map((m) => m[0]);
    assert.deepEqual(urls, ['http://www.w3.org/2000/svg'], `${file}: URL selain namespace: ${urls}`);
    for (const m of svg.matchAll(/url\(([^)]*)\)/g)) assert.match(m[1], /^#[\w-]+$/, `${file}: url() harus rujukan lokal`);
  }
});

test('string berbahaya (nama, handle, tagline, repo, bahasa) di-escape di semua panel', () => {
  for (const [file, svg] of allAssets().filter(([f]) => f.startsWith('berbahaya:'))) {
    assertWellFormedSvg(svg, file);
    assert.ok(!/<script/i.test(svg) && !/<img/i.test(svg), file);
    assert.ok(!svg.includes('"&\''), `${file}: kutip dan & mentah`);
  }
  assert.equal(esc(HOSTILE), '&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;&quot;&amp;&#39;&lt;img src=x onerror=alert(2)&gt;');
  const orbit = orbitSvg('dark', hostileCfg, hostile);
  assert.ok(plainTexts(orbit).some((t) => t.includes('<script>') || t.includes('</title>')) || /&lt;/.test(orbit), 'teks hostile tampil sebagai teks (terpotong), bukan markup');
});

test('setiap aset punya role="img", judul, dan deskripsi tak kosong', () => {
  for (const [file, svg] of allAssets()) {
    assert.match(svg, /<svg [^>]*role="img" aria-labelledby="t d">/, file);
    assert.match(svg, /<title id="t">[^<]+<\/title>/, `${file}: title`);
    assert.match(svg, /<desc id="d">[^<]+<\/desc>/, `${file}: desc`);
  }
});

/* ---------- gerak dikurangi (prefers-reduced-motion) ---------- */

test('semua animasi hanya ada di dalam blok no-preference: tanpa blok itu, tampilan statis lengkap', () => {
  for (const [file, svg] of allAssets()) {
    const { rest, block } = withoutMotion(svg);
    assert.ok(!/@keyframes/.test(rest), `${file}: @keyframes di luar blok`);
    assert.ok(!/animation(?!-delay|-duration)\s*:|animation-name|transition/.test(rest.replace(/style="[^"]*"/g, (s) => s.replace(/animation-(delay|duration):[^;"]*/g, ''))), `${file}: aturan animasi di luar blok`);
    assert.ok(!/<animate/.test(rest.replace(/<g class="live">[\s\S]*?<\/g>/, '')), `${file}: SMIL harus di grup .live`);
    assert.ok(/@keyframes/.test(block), `${file}: blok gerak harus berisi keyframes`);
  }
});

test('SMIL (ikosahedron putar) hanya di grup .live yang tersembunyi secara bawaan; bentuk diam tampil bila gerak dikurangi', () => {
  const svg = heroSvg('dark', FIXTURE_CFG, sample);
  const { rest, block } = withoutMotion(svg);
  assert.match(rest, /\.live\{display:none\}/);
  assert.match(block, /\.still\{display:none\}/);
  assert.match(block, /\.live\{display:inline\}/);
  const live = /<g class="live">([\s\S]*?)<\/g><\/g>|<g class="live">([\s\S]*?)<\/g>/.exec(svg);
  assert.ok(live, 'grup .live ada');
  assert.ok(/<animate\b/.test(svg));
  assert.match(svg, /<g class="still">/);
});

test('tiap nama animasi yang dipakai punya @keyframes (tidak ada animasi yang diam-diam mati)', () => {
  for (const [file, svg] of allAssets()) {
    const { block } = withoutMotion(svg);
    const defined = new Set([...block.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
    const used = new Set([...block.matchAll(/animation(?:-name)?:\s*([A-Za-z][\w-]*)\b/g)].map((m) => m[1]).filter((n) => n !== 'none'));
    for (const u of used) assert.ok(defined.has(u), `${file}: animasi "${u}" dipakai tetapi tidak didefinisikan`);
  }
});

test('semua animasi berulang tanpa henti dengan siklus wajar (<= 120 dtk) dan jeda awal tidak melebihi siklus', () => {
  for (const [file, svg] of allAssets()) {
    const { block } = withoutMotion(svg);
    for (const m of block.matchAll(/animation:[^;}]*/g)) {
      const durs = [...m[0].matchAll(/(\d*\.?\d+)s/g)].map((x) => Number(x[1]));
      assert.ok(durs.length && durs[0] > 0 && durs[0] <= 120, `${file}: ${m[0]}`);
      assert.match(m[0], /infinite/, `${file}: ${m[0]}`);
    }
    for (const m of svg.matchAll(/animation-delay:(\d*\.?\d+)s/g)) assert.ok(Number(m[1]) <= 30, `${file}: jeda ${m[1]}s`);
  }
});

/* ---------- ukuran, determinisme ---------- */

test('ukuran: tiap SVG < 60 KB, seluruh paket < 200 KB (batas gambar GitHub 5 MB)', () => {
  for (const [file, svg] of allAssets()) assert.ok(Buffer.byteLength(svg) < 60 * 1024, `${file} ${Buffer.byteLength(svg)} byte`);
  const total = Object.values(buildAssets(FIXTURE_CFG, sample)).reduce((s, v) => s + Buffer.byteLength(v), 0);
  assert.ok(total < 200 * 1024, `total ${total}`);
});

test('deterministik: masukan sama -> keluaran sama persis, tidak membaca jam saat data.now ada', () => {
  const a = buildAssets(FIXTURE_CFG, sample);
  const fake = mock.method(Date, 'now', () => 1);
  try {
    const b = buildAssets(FIXTURE_CFG, sample);
    fake.mock.mockImplementation(() => 4102444800000);
    const c = buildAssets(FIXTURE_CFG, sample);
    assert.deepEqual(a, b);
    assert.deepEqual(a, c);
  } finally {
    fake.mock.restore();
  }
  assert.deepEqual(buildAssets(FIXTURE_CFG, EMPTY_DATA), buildAssets(FIXTURE_CFG, EMPTY_DATA));
});

/* ---------- konfigurasi panel ---------- */

test('enabledPanels dan staleAssets: kunci baru, kunci lama, dan bawaan', () => {
  assert.deepEqual(enabledPanels({}), { pulse: true, orbit: true, journey: true, stack: true });
  assert.deepEqual(enabledPanels({ sections: { pulse: false, orbit: false, journey: false, stack: false } }), { pulse: false, orbit: false, journey: false, stack: false });
  assert.equal(enabledPanels({ sections: { stats: false, languages: false, activity: false } }).stack, false);
  assert.equal(enabledPanels({ sections: { stats: false, languages: true, activity: false } }).stack, true, 'cukup satu kunci lama aktif');
  assert.equal(enabledPanels({ sections: { stats: false, languages: false, activity: false, stack: true } }).stack, true, 'kunci baru menang');
  assert.equal(enabledPanels({ sections: { projects: false } }).orbit, false, 'projects:false mematikan orbit bila orbit tidak dinyatakan');
  assert.equal(enabledPanels({ sections: { projects: false, orbit: true } }).orbit, true);
  const stale = staleAssets({ sections: { pulse: false } });
  assert.ok(stale.includes('assets/stats-dark.svg') && stale.includes('assets/pulse-light.svg') && !stale.includes('assets/orbit-dark.svg'));
  assert.ok(stale.every((f) => /^assets\/[a-z]+-(dark|light)\.svg$/.test(f)), 'hanya nama tetap dari daftar');
  const files = Object.keys(buildAssets({ ...FIXTURE_CFG, sections: { pulse: false, orbit: false, journey: false, stack: false } }, sample)).sort();
  assert.deepEqual(files, ['assets/header-dark.svg', 'assets/header-light.svg'], 'header selalu ada');
});

/* ---------- warna ---------- */

test('kontras: teks >= 4.5:1 dan warna seri >= 3:1 terhadap latar dan panel, di kedua tema', () => {
  for (const [name, t] of Object.entries(THEMES)) {
    for (const bg of [t.bg, t.panel]) {
      for (const key of ['ink', 'mute', 'ice', 'amber']) assert.ok(contrast(t[key], bg) >= 4.5, `${name}.${key}/${bg} ${contrast(t[key], bg).toFixed(2)}`);
      t.series.forEach((c, i) => assert.ok(contrast(c, bg) >= 3, `${name}.series[${i}]/${bg} ${contrast(c, bg).toFixed(2)}`));
    }
  }
});

/* ---------- tata letak: tidak ada teks keluar bingkai atau saling menimpa ---------- */

/** Semua teks di dalam bingkai, berukuran >= 11px, dan tidak saling menimpa (kotak perkiraan monospasi). */
function checkLayout(file, svg) {
  const { w, h, boxes } = textBoxes(svg);
  const still = boxes.filter((b) => b.cls !== 'sc');
  for (const b of boxes) {
    assert.ok(b.fs >= 11, `${file}: "${b.content}" terlalu kecil (${b.fs}px)`);
    assert.ok(b.x0 >= 0 && b.x1 <= w && b.y0 >= 0 && b.y1 <= h, `${file}: "${b.content}" keluar bingkai (${b.x0.toFixed(0)}..${b.x1.toFixed(0)} x ${b.y0.toFixed(0)}..${b.y1.toFixed(0)} dalam ${w}x${h})`);
  }
  const flat = still.filter((b) => !b.rotating);
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      const a = flat[i];
      const b = flat[j];
      const hit = a.x0 + 1 < b.x1 - 1 && b.x0 + 1 < a.x1 - 1 && a.y0 + 2 < b.y1 - 2 && b.y0 + 2 < a.y1 - 2;
      assert.ok(!hit, `${file}: "${a.content}" menimpa "${b.content}"`);
    }
  }
}

test('tata letak: setiap teks berada di dalam bingkai, berukuran >= 11px, dan tidak menimpa teks lain', () => {
  for (const [file, svg] of allAssets()) checkLayout(file, svg);
});

test('nama dan tagline sangat panjang dipotong sehingga tidak masuk ke area ikosahedron (x > 560)', () => {
  const cfg = { ...FIXTURE_CFG, name: 'N'.repeat(120), tagline: { id: 'T'.repeat(120) } };
  const svg = heroSvg('dark', cfg, sample);
  assertWellFormedSvg(svg);
  const { boxes } = textBoxes(svg);
  const nameGlyphs = boxes.filter((b) => b.cls === 'sf' && b.y1 > 100 && b.y1 < 200 && /^[N…]$/.test(b.content));
  assert.ok(nameGlyphs.length > 20 && nameGlyphs.length <= 32, `jumlah huruf nama ${nameGlyphs.length}`);
  assert.ok(Math.max(...nameGlyphs.map((b) => b.x1)) <= 560, 'nama harus berhenti sebelum ikosahedron');
  const words = boxes.filter((b) => b.cls === 'rv' && /^T+…?$/.test(b.content));
  assert.ok(words.length > 0 && Math.max(...words.map((b) => b.x1)) <= 560);
  assert.ok(plainTexts(svg).some((t) => /^T{39}…$/.test(t)), 'tagline dipotong 40 karakter');
  const size = (name) => Math.max(...textBoxes(heroSvg('dark', { ...FIXTURE_CFG, name }, sample)).boxes.filter((b) => b.cls === 'sf' && b.y1 > 100 && b.y1 < 200).map((b) => b.fs));
  assert.equal(size('Chen Cai Lian'), 64);
  assert.ok(size('Seorang Nama Yang Sangat Panjang') < 64);
  assert.equal(size('N'.repeat(80)), 26);
});

/* ---------- kecocokan visual dengan data ---------- */

test('pulse: 30 batang sebanding dengan hitungan harian, puncak ditandai, angka total dan jenis cocok dengan data', () => {
  const m = sample.month;
  assert.equal(m.days.length, 30);
  const svg = pulseSvg('dark', sample);
  const bars = [...svg.matchAll(/<rect class="bar( pk)?" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((x) => ({ pk: Boolean(x[1]), x: +x[2], y: +x[3], h: +x[5] }));
  assert.equal(bars.length, 30);
  const max = Math.max(...m.days.map((d) => d.count));
  const unit = bars[m.days.findIndex((d) => d.count === max)].h / max;
  m.days.forEach((d, i) => {
    if (d.count) assert.ok(Math.abs(bars[i].h - d.count * unit) < 0.15, `hari ${d.date}: tinggi ${bars[i].h} untuk ${d.count}`);
    else assert.equal(bars[i].h, 2, `hari kosong ${d.date} berupa garis tipis`);
    if (i) assert.ok(bars[i].x > bars[i - 1].x, 'urutan batang = urutan hari');
  });
  assert.deepEqual(bars.filter((b) => b.pk).map((b) => bars.indexOf(b)), [29], 'puncak = 18 Des (9 komit)');
  assert.equal(sfRow(svg, 176), String(m.total));
  assert.equal(descOf(svg), `30 hari terakhir (19 Nov – 18 Des 2026): ${m.total} kontribusi, ${m.kinds.commits} commit, ${m.kinds.pullRequests} pull request, ${m.kinds.issues} issue, ${m.kinds.reviews} review`);
  const texts = plainTexts(svg);
  for (const name of ['alpha', 'beta', 'gamma']) assert.ok(texts.includes(name), `repo teratas ${name}`);
  assert.ok(!texts.includes('org/ext'), 'hanya tiga repo teratas');
  assert.ok(texts.includes('sumber: peristiwa publik GitHub (maks. 90 hari)'));
});

test('pulse: sumber kalender kontribusi, kontribusi privat, tanda terpotong, dan jumlah angka besar muat', () => {
  const base = sample.month;
  const gql = pulseSvg('dark', { ...sample, month: { ...base, source: 'contributions', restricted: 7 } });
  assert.ok(plainTexts(gql).some((t) => t.startsWith('sumber: kalender kontribusi GitHub') && t.includes('termasuk 7 kontribusi privat')));
  const cut = pulseSvg('dark', { ...sample, month: { ...base, truncated: true } });
  assert.ok(plainTexts(cut).some((t) => /terpotong|tidak lengkap|300/.test(t)), plainTexts(cut).join(' | '));
  const big = pulseSvg('dark', { ...sample, month: { ...base, total: 1234567 } });
  assert.equal(sfRow(big, 176), '1234567');
  const { boxes } = textBoxes(big);
  assert.ok(Math.max(...boxes.filter((b) => b.cls === 'sf' && b.fs > 60).map((b) => b.x1)) <= 372, 'angka besar tidak masuk ke area batang');
});

test('pulse: keadaan jujur untuk tanpa data, nol kontribusi, dan sumber gagal', () => {
  assert.match(descOf(pulseSvg('dark', EMPTY_DATA)), /Belum ada data/);
  const failed = { ...sample, month: { ...sample.month, days: [], total: 0, kinds: null, repos: [], source: 'none' } };
  assert.match(descOf(pulseSvg('dark', failed)), /Belum ada data/);
  assert.ok(!/<rect class="bar/.test(pulseSvg('dark', failed)), 'tanpa data tidak ada batang');
  const z = pulseSvg('dark', zero);
  assert.match(descOf(z), /: 0 kontribusi, 0 push, 0 pull request, 0 issue, 0 review$/);
  assert.equal(sfRow(z, 176), '0');
  assert.equal([...z.matchAll(/<rect class="bar"/g)].length, 30);
  assert.ok(plainTexts(z).some((t) => /^Belum ada aktivitas publik dalam 30 hari terakhir\.$/.test(t)), plainTexts(z).join(' | '));
});

test('orbit: satu planet per repo (maks. 5), orbit makin jauh untuk push yang makin lama, warna = bahasa, legenda memuat bintang', () => {
  const projects = sample.projects.slice(0, 5);
  assert.deepEqual(projects.map((r) => r.name), ['alpha', 'epsilon', 'beta', 'eta', 'zeta']);
  const svg = orbitSvg('dark', FIXTURE_CFG, sample);
  const planets = [...svg.matchAll(/<g class="op" style="transform-origin:([\d.]+)px ([\d.]+)px;[^"]*"><circle [^>]*\/><circle cx="([\d.]+)" cy="([\d.]+)" r="(\d+)" fill="(#[0-9a-f]{6})"/gi)].map((m) => ({ R: Math.hypot(m[3] - m[1], m[4] - m[2]), r: +m[5], fill: m[6] }));
  assert.equal(planets.length, 5);
  planets.forEach((p, i) => assert.ok(Math.abs(p.R - (60 + 30 * i)) < 0.2, `planet ${i}: jari-jari orbit ${p.R}`));
  assert.equal(planets[0].fill, planets[2].fill, 'alpha dan beta sama-sama Python');
  assert.notEqual(planets[0].fill, planets[1].fill);
  assert.ok(planets[0].r > planets[1].r, 'repo berbintang lebih besar');
  const legend = plainTexts(svg);
  projects.forEach((r, i) => {
    assert.ok(legend.includes(`0${i + 1}  ${r.name}`), `legenda ${r.name}`);
    assert.ok(legend.some((t) => t.startsWith(`${r.language} · ★ ${r.stars} · push `)), `baris meta ${r.name}`);
  });
  assert.match(descOf(svg), /^Repo publik: alpha \(Python, 3 bintang\); epsilon/);
  assert.equal(orbitSvg('dark', FIXTURE_CFG, sample), orbitSvg('dark', FIXTURE_CFG, sample));
});

test('orbit: tanpa repo atau tanpa data menampilkan pesan, bukan planet', () => {
  for (const data of [EMPTY_DATA, zero]) {
    const svg = orbitSvg('dark', FIXTURE_CFG, data);
    assert.ok(!/class="op"/.test(svg));
    assert.ok(plainTexts(svg).some((t) => /^Belum ada/.test(t)), plainTexts(svg).join(' | '));
  }
});

test('journey: satu cabang per repo bertanggal, penomoran sama dengan orbit, urut menurut tanggal dibuat', () => {
  const svg = journeySvg('dark', FIXTURE_CFG, sample);
  assert.equal([...svg.matchAll(/class="ed"/g)].length, 2 + 5, 'aturan HUD + jalur utama + 5 cabang');
  const names = ['alpha', 'epsilon', 'beta', 'eta', 'zeta'];
  const number = Object.fromEntries(names.map((n, i) => [n, `0${i + 1}`]));
  const lanes = plainTexts(svg).filter((t) => /^0\d {2}/.test(t));
  assert.deepEqual(lanes, ['alpha', 'beta', 'epsilon', 'zeta', 'eta'].map((n) => `${number[n]}  ${n}`), 'urut: dibuat paling awal di atas');
  assert.match(descOf(svg), /^Akun dibuat 2024-11-08\. alpha dibuat 2025-03-02, push terakhir 2026-12-17; beta dibuat 2025-09-20/);
  assert.ok(plainTexts(svg).includes('sejak Nov 2024'));
});

test('journey: repo tanpa tanggal dilewati; tanpa tanggal akun atau tanpa repo -> pesan jujur', () => {
  const noDates = { ...sample, projects: sample.projects.map((r) => ({ ...r, createdAt: null })) };
  assert.ok(plainTexts(journeySvg('dark', FIXTURE_CFG, noDates)).some((t) => /^Belum ada/.test(t)));
  const noUser = { ...sample, user: { ...sample.user, createdAt: null } };
  assert.ok(plainTexts(journeySvg('dark', FIXTURE_CFG, noUser)).some((t) => /^Belum ada/.test(t)));
  for (const data of [EMPTY_DATA, zero]) assert.ok(plainTexts(journeySvg('dark', FIXTURE_CFG, data)).some((t) => /^Belum ada/.test(t)));
  const mixed = { ...sample, projects: sample.projects.map((r, i) => (i === 1 ? { ...r, createdAt: null } : r)) };
  assert.equal([...journeySvg('dark', FIXTURE_CFG, mixed).matchAll(/class="ed"/g)].length, 2 + 4);
});

test('axisTicks: bulanan <= 250 hari, kuartalan <= 800 hari, tahunan selebihnya; label tahun di Januari; maks. 8', () => {
  const t = (s) => Date.parse(`${s}T00:00:00Z`);
  const labels = (a, b) => axisTicks(t(a), t(b)).map((x) => x.label);
  assert.deepEqual(labels('2026-04-24', '2026-12-18'), ['Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']);
  assert.deepEqual(labels('2024-11-08', '2026-12-18'), ['2025', 'Apr', 'Jul', 'Okt', '2026', 'Apr', 'Jul', 'Okt']);
  assert.deepEqual(labels('2020-01-15', '2026-12-18'), ['2021', '2022', '2023', '2024', '2025', '2026']);
  assert.deepEqual(labels('2026-12-01', '2026-12-18'), []);
  assert.ok(labels('2000-01-01', '2026-12-18').length <= 8);
  const ticks = axisTicks(t('2025-06-01'), t('2026-12-18'));
  ticks.forEach((x, i) => assert.ok(x.t > t('2025-06-01') && x.t <= t('2026-12-18') && (!i || x.t > ticks[i - 1].t)));
});

test('stack: satu busur per bahasa dengan persen sesuai data; angka hitung cocok; bintang tidak menghitung fork', async () => {
  const svg = stackSvg('dark', sample, 12);
  const arcs = [...svg.matchAll(/<circle class="arc a(\d)"/g)];
  assert.equal(arcs.length, sample.languages.length);
  const legend = plainTexts(svg);
  for (const l of sample.languages) assert.ok(legend.includes(`${l.name} ${l.percent}%`), `${l.name} ${l.percent}%`);
  const stars = sample.repos.reduce((s, r) => s + (r.fork ? 0 : r.stars), 0);
  assert.match(descOf(svg), new RegExp(`^Bahasa utama: .*\\. ${sample.user.publicRepos} repo publik, ${stars} bintang, ${sample.user.followers} pengikut\\.$`));
  const withFork = await liveData(FIXTURE_CFG, { repos: [R('a', 'Python', 5, '2025-01-01T00:00:00Z', '2026-12-01T00:00:00Z'), rawRepo('f', { fork: true, stargazers_count: 100 })] });
  assert.match(descOf(stackSvg('dark', withFork, 12)), /, 5 bintang,/);
  const sparkBars = [...svg.matchAll(/<rect class="bar"/g)];
  assert.equal(sparkBars.length, 12, 'sparkline mingguan: satu batang per minggu');
  const wide = await liveData({ ...FIXTURE_CFG, weeks: 26 }, { repos: REPOS, events: EVENTS });
  assert.equal([...stackSvg('dark', wide, 26).matchAll(/<rect class="bar"/g)].length, 26);
});

test('stack: tanpa data dan tanpa bahasa menampilkan pesan jujur; angka besar muat', () => {
  assert.ok(plainTexts(stackSvg('dark', EMPTY_DATA, 12)).some((t) => /^Belum ada data/.test(t)));
  assert.ok(plainTexts(stackSvg('dark', zero, 12)).some((t) => /^Belum ada bahasa/.test(t)));
  assert.ok(!/class="arc/.test(stackSvg('dark', zero, 12)));
  const { boxes } = textBoxes(stackSvg('dark', stress, 12));
  assert.ok(boxes.every((b) => b.x1 <= 1000));
  const legend = plainTexts(stackSvg('dark', stress, 12));
  assert.ok(legend.includes('Jupyter Notebook 100%') || legend.some((t) => t.startsWith('Jupyter Notebook')), legend.join(' | '));
});

test('hero: judul memuat nama dan handle, deskripsi memuat tagline dan total 30 hari; tanpa data -> pesan jujur', () => {
  const svg = heroSvg('dark', FIXTURE_CFG, sample);
  assert.equal(titleOf(svg), `${FIXTURE_CFG.name} (@${FIXTURE_CFG.handle})`);
  assert.equal(descOf(svg), `${FIXTURE_CFG.tagline.id}. 30 hari terakhir: ${sample.month.total} kontribusi (19 Nov – 18 Des 2026)`);
  assert.ok(plainTexts(svg).includes('LAST 30 DAYS'));
  assert.equal(sfRow(svg, 304), String(sample.month.total), 'angka besar di hero = total 30 hari');
  const empty = heroSvg('dark', FIXTURE_CFG, EMPTY_DATA);
  assert.ok(plainTexts(empty).includes('belum ada data'));
  assert.ok(!/contributions/.test(plainTexts(empty).join(' ')));
});

/* ---------- celah yang ditemukan uji mutasi ---------- */

const rects = (svg, cls = 'bar') => [...svg.matchAll(new RegExp(`<rect class="${cls}( pk)?" x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*? fill="(#[0-9a-f]{6})"`, 'gi'))].map((x) => ({ pk: Boolean(x[1]), x: +x[2], y: +x[3], w: +x[4], h: +x[5], fill: x[6].toLowerCase() }));

test('pulse: batang tertinggi mengisi tinggi grafik penuh (160 px), setengah hitungan = setengah tinggi; puncak amber, hari berisi ice, hari kosong redup', () => {
  const t = THEMES.dark;
  const m = sample.month;
  const bars = rects(pulseSvg('dark', sample));
  assert.equal(bars.length, 30);
  const peak = bars.find((b) => b.pk);
  assert.equal(peak.h, 160);
  assert.equal(peak.fill, t.amber);
  bars.forEach((b, i) => {
    if (!b.pk) assert.equal(b.fill, m.days[i].count ? t.ice : t.line, `warna hari ${m.days[i].date}`);
  });
  const days = m.days.map((d, i) => ({ ...d, count: i === 3 ? 8 : i === 7 ? 4 : 0 }));
  const synth = rects(pulseSvg('dark', { ...sample, month: { ...m, days, total: 12 } }));
  assert.deepEqual([synth[3].h, synth[7].h, synth[0].h], [160, 80, 2]);
});

test('pulse: lebar batang dibatasi 16 px walau hari yang ditampilkan sedikit', () => {
  const m = sample.month;
  const few = rects(pulseSvg('dark', { ...sample, month: { ...m, days: m.days.slice(0, 7) } }));
  assert.equal(few.length, 7);
  assert.ok(few.every((b) => b.w <= 16), few.map((b) => b.w).join());
  const all = rects(pulseSvg('dark', sample));
  assert.ok(all.every((b) => b.w > 8 && b.w <= 16));
});

test('orbit: baris meta legenda memuat bahasa, bintang, dan umur push terakhir (bukan tanggal dibuat)', () => {
  const texts = plainTexts(orbitSvg('dark', FIXTURE_CFG, sample));
  for (const meta of ['Python · ★ 3 · push 1d', 'Jupyter Notebook · ★ 0 · push 8d', 'Python · ★ 0 · push 13d', 'TypeScript · ★ 0 · push 2w', 'Objective-C++ · ★ 0 · push 2w']) {
    assert.ok(texts.includes(meta), `${meta}\n${texts.join(' | ')}`);
  }
});

test('journey: akun baru (dibuat hari ini) tidak menghasilkan NaN; tanggal setelah "sekarang" dijepit ke ujung sumbu', () => {
  const now = sample.now;
  const iso = new Date(now).toISOString();
  const fresh = { ...sample, user: { ...sample.user, createdAt: iso }, projects: [{ ...sample.projects[0], createdAt: iso, pushed_at: iso }] };
  const svg = journeySvg('dark', FIXTURE_CFG, fresh);
  assertWellFormedSvg(svg);
  assert.ok(!/NaN|Infinity|undefined/.test(svg), 'tidak ada NaN pada koordinat');
  const skew = new Date(now + 3 * DAY).toISOString();
  const future = { ...sample, projects: [{ ...sample.projects[0], createdAt: skew, pushed_at: skew }, ...sample.projects.slice(1)] };
  const dots = [...journeySvg('dark', FIXTURE_CFG, future).matchAll(/<circle [^>]*cx="([\d.]+)" cy="([\d.]+)"/g)].filter((m) => +m[2] >= 100).map((m) => +m[1]);
  assert.ok(dots.length >= 4 && dots.every((x) => x >= 83.9 && x <= 736.1), dots.join());
});

test('journey: cabang repo yang push terakhirnya sama dengan tanggal dibuat hanya dipanjangkan 48 px (cukup untuk lengkungan dan penanda)', () => {
  const iso = '2025-03-02T00:00:00Z';
  const data = { ...sample, projects: [{ ...sample.projects[0], createdAt: iso, pushed_at: iso }] };
  const lane = /<path class="ed" pathLength="1" d="M([\d.]+) 120C[^"]*H([\d.]+)"/.exec(journeySvg('dark', FIXTURE_CFG, data));
  assert.ok(lane, 'jalur cabang ada');
  assert.ok(Math.abs(+lane[2] - +lane[1] - 48) < 0.11, `${lane[1]} -> ${lane[2]}`);
});

test('journey: keterangan simbol muncul bila ada cabang, dan tidak muncul pada keadaan kosong', () => {
  const note = 'titik di garis utama = repo dibuat · lingkaran = push terakhir';
  assert.ok(plainTexts(journeySvg('dark', FIXTURE_CFG, sample)).includes(note));
  assert.ok(!plainTexts(journeySvg('dark', FIXTURE_CFG, EMPTY_DATA)).includes(note));
  assert.ok(!plainTexts(journeySvg('dark', FIXTURE_CFG, { ...sample, projects: [] })).includes(note));
  const { h } = textBoxes(journeySvg('dark', FIXTURE_CFG, sample));
  const noNote = textBoxes(journeySvg('dark', FIXTURE_CFG, { ...sample, projects: [] }));
  assert.ok(h > noNote.h - 1, 'panel dengan cabang tidak lebih pendek');
});

test('orbit: judul menyebut jumlah repo yang ditampilkan dan jumlah publik hanya bila berbeda (fork, arsip, tersembunyi tidak ditampilkan)', () => {
  const shown = sample.repos.length;
  const right = (d) => plainTexts(orbitSvg('dark', FIXTURE_CFG, d)).find((x) => /public repos$/.test(x));
  assert.equal(right({ ...sample, user: { ...sample.user, publicRepos: shown + 2 } }), `${shown} shown · ${shown + 2} public repos`);
  assert.equal(right({ ...sample, user: { ...sample.user, publicRepos: shown } }), `${shown} public repos`);
  assert.equal(right({ ...sample, user: { ...sample.user, publicRepos: null } }), `${shown} public repos`);
  assert.equal(right({ ...sample, user: { ...sample.user, publicRepos: shown - 1 } }), `${shown} public repos`);
});

test('axisTicks: bila penanda lebih dari 8, yang ditampilkan adalah yang terbaru', () => {
  const t = (s) => Date.parse(`${s}T00:00:00Z`);
  assert.deepEqual(axisTicks(t('2026-01-31'), t('2026-10-08')).map((x) => x.label), ['Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt']);
});

test('stack: busur berurutan tanpa tumpang tindih, celah antar busur, satu bahasa = lingkaran penuh, pusat = bahasa teratas', () => {
  const langs = [{ name: 'Python', percent: 50 }, { name: 'Blade', percent: 30 }, { name: 'Go', percent: 20 }];
  const svg = stackSvg('dark', { ...sample, languages: langs }, 12);
  const arcs = [...svg.matchAll(/<circle class="arc a\d"[^>]*stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g)].map((m) => ({ len: +m[1], gap: +m[2], off: +m[3] }));
  assert.deepEqual(arcs.map((a) => a.off), [0, -50, -80]);
  assert.deepEqual(arcs.map((a) => a.len), [49.2, 29.2, 19.2]);
  arcs.forEach((a) => assert.ok(Math.abs(a.len + a.gap - 100) < 0.011));
  const one = [...stackSvg('dark', { ...sample, languages: [{ name: 'Python', percent: 100 }] }, 12).matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset/g)];
  assert.deepEqual([one[0][1], one[0][2]], ['100', '0']);
  const texts = plainTexts(svg);
  assert.ok(texts.includes('50%') && texts.includes('Python'), texts.join(' | '));
});

test('stack: sparkline mingguan setinggi 28 px untuk nilai tertinggi (setengah = 14, kosong = 2); legenda paling banyak 6 baris dan tetap di dalam bingkai', () => {
  const act = { weeks: [0, 4, 8, 2, 0, 0, 0, 0, 0, 0, 0, 8], total: 22, source: 'events' };
  const bars = rects(stackSvg('dark', { ...sample, activity: act }, 12));
  assert.deepEqual(bars.map((b) => b.h), [2, 14, 28, 7, 2, 2, 2, 2, 2, 2, 2, 28]);
  assert.equal(bars.at(-1).fill, THEMES.dark.amber, 'minggu terakhir beraksen');
  assert.equal(bars[2].fill, THEMES.dark.ice);
  const svg = stackSvg('dark', manyLangs, 12);
  assert.equal([...svg.matchAll(/<circle cx="290" /g)].length, 6);
  checkLayout('banyak-bahasa', svg);
});

test('stack: bintang tidak menghitung repo fork walau lolos ke data; label aktivitas memakai jumlah minggu konfigurasi saat data kosong', () => {
  const base = descOf(stackSvg('dark', sample, 12));
  const withFork = { ...sample, repos: [...sample.repos, { ...sample.repos[0], name: 'f', fork: true, stars: 100 }] };
  assert.equal(descOf(stackSvg('dark', withFork, 12)), base);
  assert.ok(plainTexts(buildAssets({ ...FIXTURE_CFG, weeks: 8 }, EMPTY_DATA)['assets/stack-dark.svg']).includes('ACTIVITY · 8W'));
  assert.ok(plainTexts(stackSvg('dark', EMPTY_DATA, 20)).includes('ACTIVITY · 20W'));
});

test('hero: handle lebih panjang dari 39 karakter dipotong', () => {
  const svg = heroSvg('dark', { ...FIXTURE_CFG, handle: 'h'.repeat(60) }, sample);
  const line = plainTexts(svg).find((t) => t.startsWith('~/'));
  assert.ok(line && [...line].length <= 41, line);
  checkLayout('hero-handle-panjang', svg);
});

test('rentang 30 hari yang melintasi tahun baru tampil lengkap (dua tahun) di hero, pulse, dan deskripsi', () => {
  const range = '12 Des 2026 – 10 Jan 2027';
  assert.deepEqual([crossYear.month.from, crossYear.month.to], ['2026-12-12', '2027-01-10']);
  for (const theme of ['dark', 'light']) {
    const hero = heroSvg(theme, FIXTURE_CFG, crossYear);
    const pulse = pulseSvg(theme, crossYear);
    assert.ok(descOf(hero).includes(`(${range})`), descOf(hero));
    assert.ok(descOf(pulse).includes(`(${range})`), descOf(pulse));
    assert.ok(plainTexts(hero).includes(range));
    assert.ok(plainTexts(pulse).includes(range));
    checkLayout(`lintas-tahun/${theme}/hero`, hero);
    checkLayout(`lintas-tahun/${theme}/pulse`, pulse);
  }
});

test('pulse: label jenis kontribusi jujur: "commits" bila jumlah commit diketahui, "pushes" bila hanya ada peristiwa push', async () => {
  assert.ok(plainTexts(pulseSvg('dark', sample)).includes('commits'));
  assert.ok(!plainTexts(pulseSvg('dark', sample)).includes('pushes'));
  const plain = await liveData(FIXTURE_CFG, { repos: REPOS, events: [pushEventNoCount('2026-12-17T10:00:00Z', 'fixture-user/alpha'), pushEventNoCount('2026-12-18T01:00:00Z', 'fixture-user/alpha')] });
  const svg = pulseSvg('dark', plain);
  assert.ok(plainTexts(svg).includes('pushes') && !plainTexts(svg).includes('commits'), plainTexts(svg).join(' | '));
  assert.match(descOf(svg), /: 2 kontribusi, 2 push, 0 pull request, 0 issue, 0 review$/);
  const gql = pulseSvg('dark', { ...plain, month: { ...plain.month, source: 'contributions', commitUnit: 'commit' } });
  assert.ok(plainTexts(gql).includes('commits'));
});
