import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_DATA } from '../generate.mjs';
import { THEMES, activitySvg, buildAssets, esc, headerSvg, languagesSvg, statsSvg } from '../lib/svg.mjs';
import { FIXTURE_CFG, assertWellFormedSvg, contrast, decodeEntities, liveData, pushEvent, rawRepo } from './helpers.mjs';

const repos = [
  rawRepo('a', { language: 'Python', stargazers_count: 3 }),
  rawRepo('b', { language: 'Python' }),
  rawRepo('c', { language: 'Blade' }),
  rawRepo('d', { language: 'JavaScript' }),
  rawRepo('e', { language: 'Jupyter Notebook' }),
  rawRepo('f', { language: 'Objective-C++' }),
  rawRepo('g', { language: 'TypeScript' }),
];
const sample = await liveData(FIXTURE_CFG, { repos, events: [pushEvent('2026-12-15T10:00:00Z', 4)] });

const ALL = (cfg = FIXTURE_CFG, data = sample) => Object.entries(buildAssets(cfg, data));

test('semua aset well-formed: data kosong dan data contoh, tema gelap dan terang', () => {
  for (const data of [EMPTY_DATA, sample]) {
    const entries = ALL(FIXTURE_CFG, data);
    assert.equal(entries.length, 8);
    for (const [file, svg] of entries) assertWellFormedSvg(svg, file);
  }
});

test('aset aman: tanpa skrip, tautan, gambar luar, font luar, atau penangan peristiwa', () => {
  for (const [file, svg] of ALL()) {
    assert.ok(!/<script/i.test(svg), `${file}: <script`);
    assert.ok(!/<foreignObject/i.test(svg), `${file}: <foreignObject`);
    assert.ok(!/<image\b/i.test(svg), `${file}: <image`);
    assert.ok(!/\son[a-z]+\s*=/i.test(svg), `${file}: penangan on*=`);
    assert.ok(!/\b(?:xlink:)?href\s*=/i.test(svg), `${file}: href`);
    assert.ok(!/@import|@font-face/i.test(svg), `${file}: @import/@font-face`);
    assert.ok(!/javascript:/i.test(svg), `${file}: javascript:`);
    const urls = [...svg.matchAll(/https?:\/\/[^\s"')]+/g)].map((m) => m[0]);
    assert.deepEqual(urls, ['http://www.w3.org/2000/svg'], `${file}: URL selain namespace: ${urls}`);
    for (const m of svg.matchAll(/url\(([^)]*)\)/g)) assert.match(m[1], /^#[\w-]+$/, `${file}: url() harus rujukan lokal`);
  }
});

test('setiap aset punya judul, deskripsi, role="img", dan menghormati prefers-reduced-motion', () => {
  for (const [file, svg] of ALL()) {
    assert.match(svg, /role="img"/, file);
    assert.match(svg, /<title id="t">[^<]+<\/title>/, `${file}: title`);
    assert.match(svg, /<desc id="d">[^<]*<\/desc>/, `${file}: desc`);
    assert.match(svg, /@media \(prefers-reduced-motion: reduce\)\{\*\{animation:none!important\}\}/, `${file}: reduced motion`);
  }
});

test('ukuran tiap SVG kecil (< 12 KB) dan hasilnya deterministik', () => {
  const a = buildAssets(FIXTURE_CFG, sample);
  const b = buildAssets(FIXTURE_CFG, sample);
  assert.deepEqual(a, b);
  for (const [file, svg] of Object.entries(a)) assert.ok(Buffer.byteLength(svg) < 12 * 1024, `${file} ${Buffer.byteLength(svg)} byte`);
});

test('string berbahaya di-escape di semua aset (nama, tagline, bahasa)', async () => {
  const hostile = '</title><script>alert(1)</script>"&\'';
  const cfg = { ...FIXTURE_CFG, name: hostile, tagline: { id: hostile, en: hostile } };
  const data = await liveData(cfg, { repos: [rawRepo('x', { language: '"><script>alert(2)</script>' })] });
  for (const [file, svg] of ALL(cfg, data)) {
    assertWellFormedSvg(svg, file);
    assert.ok(!/<script/i.test(svg), file);
  }
  assert.equal(esc(hostile), '&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;&quot;&amp;&#39;');
});

test('kontras: teks >= 4.5:1 dan warna seri/batang >= 3:1 terhadap latar, di kedua tema', () => {
  for (const [name, t] of Object.entries(THEMES)) {
    for (const key of ['ink', 'mute', 'ice', 'amber']) assert.ok(contrast(t[key], t.bg) >= 4.5, `${name}.${key} ${contrast(t[key], t.bg).toFixed(2)}`);
    t.series.forEach((c, i) => assert.ok(contrast(c, t.bg) >= 3, `${name}.series[${i}] ${contrast(c, t.bg).toFixed(2)}`));
  }
});

test('nama dan tagline panjang dipotong sehingga tidak menabrak ikosahedron', () => {
  const cfg = { ...FIXTURE_CFG, name: 'N'.repeat(120), tagline: { id: 'T'.repeat(120), en: '' } };
  const svg = headerSvg('dark', cfg);
  assertWellFormedSvg(svg);
  const texts = [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, '')));
  assert.ok(texts.some((t) => /^N{1,39}…$/.test(t)), `nama harus dipotong 40 huruf: ${texts}`);
  assert.ok(texts.some((t) => /^T{1,47}… ▌$/.test(t)), `tagline harus dipotong 48 huruf: ${texts}`);
});

test('ukuran huruf nama mengecil untuk nama panjang tetapi tidak di bawah 34px', () => {
  const size = (name) => Number(/font-size="(\d+)" font-weight="800"/.exec(headerSvg('dark', { ...FIXTURE_CFG, name }))[1]);
  assert.equal(size('Chen Cai Lian'), 60);
  assert.ok(size('Seorang Nama Yang Sangat Panjang Sekali') < 60);
  assert.equal(size('N'.repeat(80)), 34);
});

test('legenda bahasa tidak menabrak kolom sebelahnya, termasuk nama bahasa panjang', () => {
  const svg = languagesSvg('dark', sample);
  assertWellFormedSvg(svg);
  const items = [...svg.matchAll(/<text class="m" x="([\d.]+)" y="97" font-size="16" fill="[^"]+">([^<]*) <tspan[^>]*>(\d+)%<\/tspan><\/text>/g)].map((m) => ({ x: Number(m[1]), chars: decodeEntities(m[2]).length + 1 + m[3].length + 1 }));
  assert.ok(items.length >= 5, `legenda ${items.length}`);
  items.forEach((it, i) => {
    const right = it.x + it.chars * 9.7;
    const limit = i + 1 < items.length ? items[i + 1].x - 14 : 1160;
    assert.ok(right <= limit, `butir ${i}: ujung ${right.toFixed(0)} > batas ${limit.toFixed(0)}`);
  });
  const total = [...svg.matchAll(/<rect x="([\d.]+)" y="50" width="([\d.]+)" height="14" fill=/g)].map((m) => Number(m[2]));
  assert.ok(Math.abs(total.reduce((a, b) => a + b, 0) - 1120) < 4 + total.length, 'lebar bar gabungan harus mengisi 1120');
});

test('keadaan kosong: bahasa tanpa data menampilkan pesan, bukan batang', () => {
  const svg = languagesSvg('light', EMPTY_DATA);
  assertWellFormedSvg(svg);
  assert.match(svg, /Belum ada repo publik dengan bahasa terdeteksi/);
  assert.ok(!/<clipPath/.test(svg));
});

test('statistik: angka sesuai data, bintang tidak menghitung fork, kosong tampil "–"', async () => {
  const data = await liveData(FIXTURE_CFG, { user: { login: 'fixture-user', followers: 9, following: 0, public_repos: 3 }, repos: [rawRepo('a', { stargazers_count: 5 }), rawRepo('b', { stargazers_count: 100, fork: true })] });
  const text = (svg) => [...svg.matchAll(/<text class="m" x="[\d.]+" y="58"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  assert.deepEqual(text(statsSvg('dark', data)), ['3', '5', '9', '0']);
  assert.deepEqual(text(statsSvg('dark', EMPTY_DATA)), ['–', '–', '–', '–']);
});

for (const weeks of [4, 8, 12, 26]) {
  test(`aktivitas ${weeks} minggu: batang di dalam area, tidak saling menimpa, label konsisten`, () => {
    const bins = Array.from({ length: weeks }, (_, i) => (i % 3 === 0 ? 0 : (i * 7) % 23 + 1));
    const svg = activitySvg('dark', { activity: { weeks: bins, total: bins.reduce((a, b) => a + b, 0), source: 'events' } }, weeks);
    assertWellFormedSvg(svg);
    const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3"/g)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
    assert.equal(rects.length, weeks);
    rects.forEach((r, i) => {
      assert.ok(r.x >= 39.9 && r.x + r.w <= 1160.1, `batang ${i} keluar area: ${r.x}..${r.x + r.w}`);
      assert.ok(r.w <= 96.1, `batang ${i} terlalu lebar: ${r.w}`);
      assert.ok(r.y >= 0 && r.y + r.h <= 130, `batang ${i} keluar vertikal`);
      if (i) assert.ok(r.x >= rects[i - 1].x + rects[i - 1].w + 5, `batang ${i} menimpa sebelumnya`);
    });
    const first = rects[0].x;
    const last = rects.at(-1).x + rects.at(-1).w;
    assert.match(svg, new RegExp(`<text class="m" x="${first.toFixed(1).replace(/\.0$/, '')}" y="152"[^>]*>${weeks}w ago</text>`));
    assert.match(svg, new RegExp(`<text class="m" x="${last.toFixed(1).replace(/\.0$/, '')}" y="152"[^>]*text-anchor="end"[^>]*>this week</text>`));
  });
}

test('aktivitas: batang minggu ini berwarna aksen dan minggu kosong berupa garis tipis', () => {
  const svg = activitySvg('dark', { activity: { weeks: [0, 5, 0, 9], total: 14, source: 'contributions' } }, 4);
  const fills = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" rx="3" fill="(#[0-9a-f]{6})"/g)].map((m) => ({ h: +m[1], fill: m[2] }));
  assert.equal(fills[0].h, 2);
  assert.equal(fills[0].fill, THEMES.dark.line);
  assert.equal(fills[3].fill, THEMES.dark.amber);
  assert.equal(fills[1].fill, THEMES.dark.ice);
  assert.match(svg, /\(contributions\)/);
});

test('aktivitas nol: pesan jujur "belum ada aktivitas publik"', () => {
  const svg = activitySvg('light', { activity: { weeks: new Array(12).fill(0), total: 0, source: 'events' } }, 12);
  assert.match(svg, /Belum ada aktivitas publik dalam 12 minggu terakhir/);
  assertWellFormedSvg(svg);
});

test('buildAssets mengikuti bagian yang diaktifkan; header selalu ada', () => {
  const only = Object.keys(buildAssets({ ...FIXTURE_CFG, sections: { stats: false, languages: false, activity: true } }, sample)).sort();
  assert.deepEqual(only, ['assets/activity-dark.svg', 'assets/activity-light.svg', 'assets/header-dark.svg', 'assets/header-light.svg']);
  assert.equal(Object.keys(buildAssets({ ...FIXTURE_CFG, sections: {} }, sample)).length, 8);
});

test('header memakai nama dan tagline dari konfigurasi, bukan dari API', async () => {
  const data = await liveData(FIXTURE_CFG, { user: { login: 'fixture-user', name: 'Nama Dari API', followers: 0, following: 0, public_repos: 0 } });
  const svg = buildAssets({ ...FIXTURE_CFG, name: 'Dari Konfigurasi' }, data)['assets/header-dark.svg'];
  assert.match(svg, />Dari Konfigurasi</);
  assert.ok(!svg.includes('Nama Dari API'));
});
