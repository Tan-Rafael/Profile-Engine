import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { EMPTY_DATA } from '../generate.mjs';
import { applyReadme, cell, renderLinks, renderProjects, renderVisuals, replaceRegion, safeHttps } from '../lib/readme.mjs';
import { FIXTURE_CFG, PKG_ROOT, liveData, rawRepo } from './helpers.mjs';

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
  const md = renderProjects(FIXTURE_CFG, data);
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
  const md = renderProjects(FIXTURE_CFG, bad);
  assert.ok(!md.includes('javascript:'));
  assert.match(md, /\| evil \| d \| Python \| 1 \|/);
  assert.match(renderProjects(FIXTURE_CFG, EMPTY_DATA), /Belum ada repositori publik/);
  assert.match(renderProjects(FIXTURE_CFG, { empty: false, projects: [] }), /Belum ada repositori publik/);
  assert.equal(renderProjects({ ...FIXTURE_CFG, sections: { projects: false } }, bad), '');
});

test('renderVisuals: gambar sesuai bagian aktif, teks alternatif informatif dan di-escape', async () => {
  const data = await liveData(FIXTURE_CFG, { repos: [rawRepo('a', { language: 'C"><b>', stargazers_count: 2 })] });
  const html = renderVisuals(FIXTURE_CFG, data);
  assert.equal(html.split('\n').length, 3);
  assert.match(html, /srcset="assets\/stats-dark\.svg"/);
  assert.match(html, /src="assets\/activity-light\.svg"/);
  assert.match(html, /alt="GitHub stats: 4 public repos, 2 stars, 2 followers"/);
  assert.ok(!html.includes('<b>'), 'bahasa hostile tidak boleh lolos ke atribut');
  assert.match(html, /alt="Languages: C&quot;&gt;&lt;b&gt; 100%"/);
  const none = renderVisuals({ ...FIXTURE_CFG, sections: { stats: false, languages: false, activity: true } }, data);
  assert.equal(none.split('\n').length, 1);
  assert.match(none, /activity-dark/);
  assert.match(renderVisuals(FIXTURE_CFG, EMPTY_DATA), /alt="GitHub stats \(belum ada data\)"/);
});

test('applyReadme: mengisi tiga daerah, idempoten, teks di luar penanda tidak tersentuh', async () => {
  const data = await liveData({ ...FIXTURE_CFG, portfolioUrl: 'https://contoh.github.io/' }, { repos: [rawRepo('a')] });
  const cfg = { ...FIXTURE_CFG, portfolioUrl: 'https://contoh.github.io/' };
  const once = applyReadme(TEMPLATE, cfg, data);
  assert.equal(applyReadme(once, cfg, data), once);
  assert.match(once, /<!-- AUTO:links:start -->\n\[\*\*Buka portfolio/);
  assert.match(once, /<!-- AUTO:projects:start -->\n\| Proyek/);
  const strip = (t) => t.replace(/<!-- AUTO:(\w+):start -->[\s\S]*?<!-- AUTO:\1:end -->/g, '');
  assert.equal(strip(once), strip(TEMPLATE));
  // beralih dari data hidup ke kosong membersihkan tabel tanpa meninggalkan sisa
  const back = applyReadme(once, { ...cfg, portfolioUrl: '' }, EMPTY_DATA);
  assert.ok(!back.includes('| Proyek / Project'));
  assert.ok(!back.includes('Buka portfolio'));
});

test('README.md paket punya ketiga daerah otomatis berurutan dan bagian English tetap ada', () => {
  const readme = fs.readFileSync(path.join(PKG_ROOT, 'README.md'), 'utf8');
  const idx = ['links', 'visuals', 'projects'].map((n) => {
    const s = readme.indexOf(`<!-- AUTO:${n}:start -->`);
    const e = readme.indexOf(`<!-- AUTO:${n}:end -->`);
    assert.ok(s > -1 && e > s, `penanda ${n}`);
    return s;
  });
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
  assert.match(readme, /<details>\s*<summary>English<\/summary>/);
  assert.match(readme, /assets\/header-dark\.svg/);
  assert.ok(!/<script/i.test(readme));
});
