import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_DATA } from '../generate.mjs';
import { monthFromEvents } from '../lib/github.mjs';
import { applyReadme, cell, renderJourney, renderLinks, renderMonthText, renderProjects, renderVisuals, replaceRegion, safeHttps } from '../lib/readme.mjs';
import { FIXTURE_CFG, FIXTURE_README, NOW, issueEvent, liveData, prEvent, pushEvent, pushEventNoCount, rawRepo, reviewEvent } from './helpers.mjs';

const TABLE = (md) => md.split('\n\n').at(-1); // tabel proyek: blok terakhir setelah gambar orbit
const TEMPLATE = ['# Judul', '', 'Teks bebas sebelum.', '', '<!-- AUTO:links:start -->', 'lama', '<!-- AUTO:links:end -->', '', 'Tengah *bebas* | dengan simbol', '', '<!-- AUTO:visuals:start -->', '<!-- AUTO:visuals:end -->', '', '## Proyek', '', '<!-- AUTO:projects:start -->', 'lama juga', '<!-- AUTO:projects:end -->', '', 'Penutup bebas.', ''].join('\n');

test('replaceRegion: hanya isi di antara penanda yang berubah, teks lain utuh sampai ke byte', () => {
  const out = replaceRegion(TEMPLATE, 'projects', 'baris 1\nbaris 2');
  assert.equal(out, TEMPLATE.replace('lama juga', 'baris 1\nbaris 2'));
  assert.ok(out.startsWith('# Judul\n\nTeks bebas sebelum.'));
  assert.ok(out.endsWith('Penutup bebas.\n'));
});

test('replaceRegion: idempoten, bisa dipakai berulang dengan hasil sama', () => {
  const once = replaceRegion(TEMPLATE, 'visuals', '<p>x</p>');
  assert.equal(replaceRegion(once, 'visuals', '<p>x</p>'), once);
  assert.notEqual(replaceRegion(once, 'visuals', '<p>y</p>'), once);
});

test('replaceRegion: isi kosong meninggalkan penanda berdampingan dan tetap bisa diisi lagi', () => {
  const blank = replaceRegion(TEMPLATE, 'links', '   \n');
  assert.match(blank, /<!-- AUTO:links:start -->\n<!-- AUTO:links:end -->/);
  assert.match(replaceRegion(blank, 'links', 'baru'), /<!-- AUTO:links:start -->\nbaru\n<!-- AUTO:links:end -->/);
});

test('replaceRegion: penanda hilang atau terbalik -> galat yang menyebut penandanya', () => {
  assert.throws(() => replaceRegion('tanpa penanda', 'projects', 'x'), /AUTO:projects:start/);
  assert.throws(() => replaceRegion('<!-- AUTO:projects:start -->\nx', 'projects', 'x'), /tidak ditemukan/);
  assert.throws(() => replaceRegion('<!-- AUTO:projects:end -->\nx\n<!-- AUTO:projects:start -->', 'projects', 'x'), /tidak ditemukan/);
});

test('replaceRegion: tanda "$" di isi dipakai apa adanya (bukan pola pengganti)', () => {
  const out = replaceRegion(TEMPLATE, 'projects', 'harga $& dan $1 dan $$');
  assert.match(out, /harga \$& dan \$1 dan \$\$/);
});

test('cell: satu baris, pemformat Markdown di-escape, HTML dinetralkan', () => {
  assert.equal(cell('a|b'), 'a\\|b');
  assert.equal(cell('baris 1\r\nbaris 2\n\n  3'), 'baris 1 baris 2 3');
  assert.equal(cell('*tebal* _miring_ `kode` [t](u) ~coret~'), '\\*tebal\\* \\_miring\\_ \\`kode\\` \\[t\\](u) \\~coret\\~');
  assert.equal(cell('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(cell('Tom & Jerry &amp; co'), 'Tom &amp; Jerry &amp;amp; co');
  assert.equal(cell('back\\slash'), 'back\\\\slash');
});

test('safeHttps: hanya https tanpa karakter yang bisa memutus tautan Markdown', () => {
  assert.equal(safeHttps('https://github.com/x/y'), 'https://github.com/x/y');
  assert.equal(safeHttps('https://x.github.io/portfolio/?a=1#b'), 'https://x.github.io/portfolio/?a=1#b');
  for (const bad of ['http://a.b', 'javascript:alert(1)', 'https://a.b/c d', 'https://a.b/c)d', 'https://a.b/(c', 'https://a.b/"x"', 'https://a.b/<x>', 'https://a.b/`x', 'https://a.b/[x]', 'ftp://a.b', '', null, undefined, 5]) assert.equal(safeHttps(bad), null, String(bad));
});

test('renderLinks: kosong bila portfolioUrl kosong atau tidak aman; dwibahasa bila valid', () => {
  assert.equal(renderLinks({ portfolioUrl: '' }), '');
  assert.equal(renderLinks({}), '');
  assert.equal(renderLinks({ portfolioUrl: 'javascript:alert(1)' }), '');
  assert.equal(renderLinks({ portfolioUrl: 'http://tidak-aman.test' }), '');
  const ok = renderLinks({ portfolioUrl: ' https://contoh.github.io/ ' });
  assert.match(ok, /\[\*\*Buka portfolio 3D interaktif\*\*\]\(https:\/\/contoh\.github\.io\/\)/);
  assert.match(ok, /\[\*\*Open my interactive 3D portfolio\*\*\]\(https:\/\/contoh\.github\.io\/\)/);
});

test('renderProjects: tabel dengan baris per repo, karakter tabel di-escape, deskripsi dipotong 140', async () => {
  const data = await liveData(FIXTURE_CFG, {
    repos: [
      rawRepo('a', { description: 'punya | pipa\nbaris dua <b>tebal</b>', stargazers_count: 7, language: 'Python' }),
      rawRepo('b', { description: 'x'.repeat(300), language: null }),
      rawRepo('c', { description: null }),
    ],
  });
  const md = TABLE(renderProjects(FIXTURE_CFG, data));
  const lines = md.split('\n');
  assert.equal(lines[0], '| Proyek / Project | Deskripsi / Description | Bahasa / Language | ★ |');
  assert.equal(lines[1], '|---|---|---|---:|');
  assert.equal(lines.length, 5);
  for (const l of lines.slice(2)) assert.equal((l.match(/(?<!\\)\|/g) ?? []).length, 5, `jumlah kolom salah: ${l}`);
  assert.match(md, /\| \[a\]\(https:\/\/github\.com\/fixture-user\/a\) \| punya \\\| pipa baris dua &lt;b&gt;tebal&lt;\/b&gt; \| Python \| 7 \|/);
  assert.match(md, new RegExp(`\\| x{139}… \\| — \\| 0 \\|`));
  assert.match(md, /\| \[c\]\([^)]+\) \| — \| Python \| 0 \|/);
});

test('renderProjects: URL tidak aman tidak dijadikan tautan; kosong/dimatikan diberi perlakuan jujur', () => {
  const bad = { empty: false, projects: [{ name: 'evil', url: 'javascript:alert(1)', description: 'd', language: 'Python', stars: 1 }] };
  const md = TABLE(renderProjects(FIXTURE_CFG, bad));
  assert.ok(!md.includes('javascript:'));
  assert.match(md, /\| evil \| d \| Python \| 1 \|/);
  assert.match(renderProjects(FIXTURE_CFG, EMPTY_DATA), /Belum ada repositori publik/);
  assert.match(renderProjects(FIXTURE_CFG, { empty: false, projects: [] }), /Belum ada repositori publik/);
  assert.equal(renderProjects({ ...FIXTURE_CFG, sections: { projects: false, orbit: false } }, bad), '');
  assert.ok(!renderProjects({ ...FIXTURE_CFG, sections: { projects: false } }, bad).includes('| Proyek'), 'projects:false juga mematikan orbit (bawaan) dan tabel');
});

const pics = (html) => [...html.matchAll(/srcset="assets\/(\w+)-dark\.svg"/g)].map((m) => m[1]);
const alts = (html) => [...html.matchAll(/ alt="([^"]*)"/g)].map((m) => m[1]);

const richEvents = [
  pushEvent('2026-12-18T01:00:00Z', 6, 'fixture-user/alpha'),
  pushEvent('2026-12-17T01:00:00Z', 3, 'fixture-user/beta'),
  prEvent('2026-12-16T01:00:00Z', 'opened', 'org/ext'),
  issueEvent('2026-12-15T01:00:00Z', 'opened', 'fixture-user/alpha'),
  reviewEvent('2026-12-14T01:00:00Z', 'org/ext'),
];

test('renderVisuals: pulse (gambar + ringkasan teks) lalu stack; alt informatif dan di-escape; journey hanya bila diminta', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a', { language: 'C"><b>', stargazers_count: 2 })], events: richEvents });
  const html = renderVisuals(FIXTURE_CFG, data);
  assert.deepEqual(pics(html), ['pulse', 'stack']);
  assert.ok(html.indexOf('pulse-dark') < html.indexOf('**30 hari terakhir') && html.indexOf('**30 hari terakhir') < html.indexOf('stack-dark'), 'urutan: gambar pulse, teks, gambar stack');
  assert.match(html, /src="assets\/pulse-light\.svg"/);
  assert.match(html, /src="assets\/stack-light\.svg"/);
  assert.match(html, /alt="Monthly pulse: 12 kontribusi dalam 30 hari terakhir \(19 Nov – 18 Des 2026\); repo teratas alpha, beta, org\/ext"/);
  assert.match(html, /alt="Stack: C&quot;&gt;&lt;b&gt; 100%; 4 public repos, 2 stars, 2 followers"/);
  assert.ok(!html.includes('<b>'), 'bahasa hostile tidak boleh lolos ke atribut');
  assert.deepEqual(pics(renderVisuals(FIXTURE_CFG, data, { withJourney: true })), ['pulse', 'journey', 'stack']);
  assert.deepEqual(pics(renderVisuals({ ...FIXTURE_CFG, sections: { pulse: false } }, data, { withJourney: true })), ['journey', 'stack']);
  assert.deepEqual(pics(renderVisuals({ ...FIXTURE_CFG, sections: { pulse: false, stack: false, journey: false } }, data)), []);
  assert.equal(renderVisuals({ ...FIXTURE_CFG, sections: { pulse: false, stack: false } }, data), '');
});

test('renderVisuals: tanpa data -> alt jujur "belum ada data" dan tanpa ringkasan teks', () => {
  const html = renderVisuals(FIXTURE_CFG, EMPTY_DATA);
  assert.deepEqual(alts(html), ['Monthly pulse (belum ada data)', 'Stack (belum ada data)']);
  assert.ok(!html.includes('30 hari terakhir'));
  assert.equal(renderMonthText(EMPTY_DATA), '');
  assert.equal(renderMonthText({ empty: false, month: null }), '');
  assert.equal(renderMonthText({ empty: false, month: { days: [] } }), '', 'sumber gagal (none) tidak ditulis sebagai 0 kontribusi');
});

test('renderMonthText: total, jenis, tabel repo teratas bertautan (maks. 5), sumber, kontribusi privat, tanda terpotong', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a')], events: richEvents });
  const md = renderMonthText(data);
  assert.match(md, /^\*\*30 hari terakhir \/ Last 30 days\*\* \(19 Nov – 18 Des 2026\): \*\*12\*\* kontribusi \/ contributions · 9 commit · 1 pull request · 1 issue · 1 review\n\n\| Repo teratas \(30 hari\) \/ Top repos \(30 days\) \| Kontribusi \/ Contributions \|\n\|---\|---:\|\n/);
  assert.match(md, /\| \[alpha\]\(https:\/\/github\.com\/fixture-user\/alpha\) \| 7 \|/);
  assert.match(md, /\| \[org\/ext\]\(https:\/\/github\.com\/org\/ext\) \| 2 \|/);
  assert.match(md, /_Sumber: peristiwa publik GitHub \(maks\. 90 hari, tanpa kontribusi privat\)\. \/ Source: public events API\._$/);
  const m = data.month;
  const many = { ...data, month: { ...m, repos: Array.from({ length: 9 }, (_, i) => ({ name: `r${i}`, url: `https://github.com/x/r${i}`, count: 9 - i })), truncated: true, restricted: 3 } };
  const md2 = renderMonthText(many);
  assert.equal(md2.split('\n').filter((l) => l.startsWith('| [')).length, 5);
  assert.match(md2, /termasuk 3 kontribusi privat \/ incl\. 3 private/);
  assert.match(md2, /hanya 300 peristiwa terbaru sehingga angka bisa kurang/);
  const gql = { ...data, month: { ...m, source: 'contributions' } };
  assert.ok(!renderMonthText(gql).includes('Sumber:'), 'sumber resmi tidak perlu catatan');
  const hostile = { ...data, month: { ...m, repos: [{ name: '<img src=x onerror=1>|`*_', url: 'javascript:alert(1)', count: 3 }] } };
  const md3 = renderMonthText(hostile);
  assert.ok(!md3.includes('<img') && !md3.includes('javascript:'), md3);
  assert.match(md3, /\| &lt;img src=x onerror=1&gt;\\\|\\`\\\*\\_ \| 3 \|/);
});

test('renderProjects: gambar orbit lebih dulu lalu tabel; alt menyebut repo; orbit bisa dimatikan sendiri', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('alpha'), rawRepo('beta')] });
  const md = renderProjects(FIXTURE_CFG, data);
  assert.ok(md.startsWith('<p align="center"><picture>'));
  assert.deepEqual(pics(md), ['orbit']);
  assert.deepEqual(alts(md), ['Repo orbit: alpha, beta']);
  assert.ok(md.indexOf('orbit-dark') < md.indexOf('| Proyek'));
  const tableOnly = renderProjects({ ...FIXTURE_CFG, sections: { orbit: false } }, data);
  assert.ok(tableOnly.startsWith('| Proyek / Project'));
  const orbitOnly = renderProjects({ ...FIXTURE_CFG, sections: { projects: false, orbit: true } }, data);
  assert.deepEqual(pics(orbitOnly), ['orbit']);
  assert.ok(!orbitOnly.includes('| Proyek'));
  assert.deepEqual(alts(renderProjects(FIXTURE_CFG, EMPTY_DATA)), ['Repo orbit (belum ada data)']);
});

test('renderJourney: gambar journey dengan alt; kosong bila dimatikan', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a'), rawRepo('b', { created_at: null })] });
  const html = renderJourney(FIXTURE_CFG, data);
  assert.deepEqual(pics(html), ['journey']);
  assert.deepEqual(alts(html), ['Journey: akun dibuat 2024-11, 1 repo ditampilkan sebagai cabang']);
  assert.equal(renderJourney({ ...FIXTURE_CFG, sections: { journey: false } }, data), '');
  assert.deepEqual(alts(renderJourney(FIXTURE_CFG, EMPTY_DATA)), ['Journey (belum ada data)']);
});

const TEMPLATE_J = TEMPLATE.replace('Penutup bebas.', '<!-- AUTO:journey:start -->\n<!-- AUTO:journey:end -->\n\nPenutup bebas.');

test('applyReadme: mengisi empat daerah, idempoten, teks di luar penanda tidak tersentuh', async () => {
  const cfg = { ...FIXTURE_CFG, portfolioUrl: 'https://contoh.github.io/' };
  const data = await liveData(cfg, { repos: [rawRepo('a')], events: richEvents });
  const once = applyReadme(TEMPLATE_J, cfg, data);
  assert.equal(applyReadme(once, cfg, data), once);
  assert.match(once, /<!-- AUTO:links:start -->\n\[\*\*Buka portfolio/);
  assert.match(once, /<!-- AUTO:visuals:start -->\n<p align="center"><picture>.*pulse-dark/);
  assert.match(once, /<!-- AUTO:projects:start -->\n<p align="center"><picture>.*orbit-dark/);
  assert.match(once, /<!-- AUTO:journey:start -->\n<p align="center"><picture>.*journey-dark/);
  assert.ok(!/<!-- AUTO:visuals:start -->[\s\S]*journey-dark[\s\S]*<!-- AUTO:visuals:end -->/.test(once), 'journey tidak ganda di visuals');
  const strip = (t) => t.replace(/<!-- AUTO:(\w+):start -->[\s\S]*?<!-- AUTO:\1:end -->/g, '');
  assert.equal(strip(once), strip(TEMPLATE_J));
  // beralih dari data hidup ke kosong membersihkan tabel dan ringkasan tanpa meninggalkan sisa
  const back = applyReadme(once, { ...cfg, portfolioUrl: '' }, EMPTY_DATA);
  assert.ok(!back.includes('| Proyek / Project') && !back.includes('Buka portfolio') && !back.includes('30 hari terakhir') && !back.includes('Top repos'));
  // blok Markdown dipisah baris kosong supaya tabel tidak ikut tertelan blok HTML di atasnya
  assert.match(once, /<\/picture><\/p>\n\n\*\*30 hari terakhir/);
  assert.match(once, /<\/picture><\/p>\n\n\| Proyek/);
});

test('applyReadme: template lama tanpa daerah journey tetap diterima (journey ikut di visuals)', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a')] });
  const out = applyReadme(TEMPLATE, FIXTURE_CFG, data);
  const visuals = /<!-- AUTO:visuals:start -->([\s\S]*?)<!-- AUTO:visuals:end -->/.exec(out)[1];
  assert.deepEqual(pics(visuals), ['pulse', 'journey', 'stack']);
  assert.equal(applyReadme(out, FIXTURE_CFG, data), out);
  assert.throws(() => applyReadme(`${TEMPLATE}\n<!-- AUTO:journey:end -->`, FIXTURE_CFG, data), /AUTO:journey:start/);
  assert.throws(() => applyReadme(TEMPLATE.replace('<!-- AUTO:projects:start -->', ''), FIXTURE_CFG, data), /AUTO:projects:start/);
});

test('templat README: keempat daerah otomatis berurutan dan bagian English tetap ada', () => {
  const readme = FIXTURE_README;
  const idx = ['links', 'visuals', 'projects', 'journey'].map((n) => {
    const s = readme.indexOf(`<!-- AUTO:${n}:start -->`);
    const e = readme.indexOf(`<!-- AUTO:${n}:end -->`);
    assert.ok(s > -1 && e > s, `penanda ${n}`);
    return s;
  });
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
  assert.match(readme, /<details>\s*<summary>English<\/summary>/);
  assert.match(readme, /assets\/header-dark\.svg/);
  assert.ok(!/<script/i.test(readme));
  assert.ok(NOW > 0);
});

/* ---------- celah yang ditemukan uji mutasi ---------- */

test('renderVisuals: alt gambar stack tidak menghitung bintang repo fork yang kebetulan ada di data', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a', { stargazers_count: 2 })], events: richEvents });
  const withFork = { ...data, repos: [...data.repos, { ...data.repos[0], name: 'f', fork: true, stars: 50 }] };
  assert.match(renderVisuals(FIXTURE_CFG, withFork), /alt="Stack: [^"]*; \d+ public repos, 2 stars,/);
});

test('renderMonthText dan alt pulse: rentang yang melintasi tahun baru memuat kedua tahun', async () => {
  const now = Date.parse('2027-01-10T05:00:00Z');
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a')], events: [] });
  const d = { ...data, now, month: monthFromEvents([pushEvent('2027-01-09T01:00:00Z', 3, 'fixture-user/a')], now, 'fixture-user') };
  assert.match(renderMonthText(d), /\(12 Des 2026 – 10 Jan 2027\)/);
  assert.match(renderVisuals(FIXTURE_CFG, d), /alt="Monthly pulse: 3 kontribusi dalam 30 hari terakhir \(12 Des 2026 – 10 Jan 2027\)/);
});

test('renderMonthText: tanpa jumlah commit di peristiwa publik, ringkasan menyebut "push" dan menjelaskan satu push dihitung 1', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a')], events: [pushEventNoCount('2026-12-17T10:00:00Z', 'fixture-user/a'), pushEventNoCount('2026-12-18T01:00:00Z', 'fixture-user/a')] });
  const md = renderMonthText(data);
  assert.match(md, /\*\*2\*\* kontribusi \/ contributions · 2 push · 0 pull request/);
  assert.ok(!/ commit ·/.test(md));
  assert.match(md, /satu push dihitung 1, bukan jumlah commit/);
  assert.match(md, /one push counts as 1, not the number of commits/);
  assert.match(renderMonthText(await liveData(FIXTURE_CFG, { repos: [rawRepo('a')], events: richEvents })), /· 9 commit ·/);
});
