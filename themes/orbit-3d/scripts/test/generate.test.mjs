import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { leaksToken, loadConfig, parseArgs, run, shape } from '../generate.mjs';
import { FIXTURE_CFG, NOW, PKG_ROOT, fakeFetch, githubHandler, makeSandbox, pushEvent, rawRepo, rawUser, runCli, startMockApi } from './helpers.mjs';

const TOKEN = 'ghp_FAKE_TOKEN_FOR_TESTS_0123456789';
const ASSETS = ['header', 'stats', 'languages', 'activity'].flatMap((n) => [`assets/${n}-dark.svg`, `assets/${n}-light.svg`]);
const REPOS = [rawRepo('alpha', { language: 'Python', stargazers_count: 2, pushed_at: '2026-12-10T00:00:00Z' }), rawRepo('beta', { language: 'Blade', pushed_at: '2026-12-12T00:00:00Z' }), rawRepo('forked', { fork: true }), rawRepo('fixture-user')];

function withConfig(obj, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-'));
  try {
    const file = path.join(dir, 'c.json');
    fs.writeFileSync(file, typeof obj === 'string' ? obj : JSON.stringify(obj));
    return fn(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('loadConfig: konfigurasi bawaan paket valid dan memuat nilai bawaan', () => {
  const cfg = loadConfig(path.join(PKG_ROOT, 'profile.config.json'));
  assert.equal(cfg.handle, 'Tan-Rafael');
  assert.equal(cfg.name, 'Chen Cai Lian');
  assert.equal(cfg.weeks, 12);
  assert.equal(cfg.portfolioUrl, '', 'portfolioUrl harus kosong sampai situs benar-benar terbit');
  assert.deepEqual(cfg.pinned, []);
});

test('loadConfig: nilai bawaan terisi untuk yang tidak ditulis', () => {
  const cfg = withConfig({ handle: 'abc', name: 'N', tagline: { id: 't' } }, loadConfig);
  assert.deepEqual([cfg.weeks, cfg.maxProjects, cfg.pinned, cfg.hiddenRepos, cfg.includeArchived, cfg.sections], [12, 6, [], [], false, {}]);
});

test('loadConfig: setiap kesalahan memberi pesan yang menyebut kolomnya', () => {
  const ok = { handle: 'abc', name: 'N', tagline: { id: 't' } };
  const bad = (patch, re) => assert.throws(() => withConfig({ ...ok, ...patch }, loadConfig), re);
  bad({ handle: '' }, /"handle"/);
  bad({ handle: '-awal' }, /"handle"/);
  bad({ handle: 'a b' }, /"handle"/);
  bad({ handle: 'x'.repeat(40) }, /"handle"/);
  bad({ handle: 5 }, /"handle"/);
  bad({ name: '   ' }, /"name"/);
  bad({ tagline: {} }, /"tagline\.id"/);
  bad({ weeks: 3 }, /"weeks"/);
  bad({ weeks: 27 }, /"weeks"/);
  bad({ weeks: 8.5 }, /"weeks"/);
  bad({ maxProjects: 0 }, /"maxProjects"/);
  bad({ maxProjects: 13 }, /"maxProjects"/);
  bad({ portfolioUrl: 'http://tidak-https.test' }, /"portfolioUrl"/);
  bad({ portfolioUrl: 'https://a.b/c d' }, /"portfolioUrl"/);
  bad({ portfolioUrl: 'https://a.b/c)' }, /"portfolioUrl"/);
  bad({ pinned: 'satu' }, /"pinned"/);
  bad({ hiddenRepos: [1] }, /"hiddenRepos"/);
  assert.throws(() => withConfig('{bukan json', loadConfig), /Tidak bisa membaca/);
  assert.throws(() => loadConfig(path.join(os.tmpdir(), 'tidak-ada-berkas.json')), /Tidak bisa membaca/);
  assert.doesNotThrow(() => withConfig({ ...ok, portfolioUrl: 'https://tan-rafael.github.io/' }, loadConfig));
});

test('shape: menyembunyikan fork/arsip/repo tersembunyi, mengurutkan pin, dan membatasi jumlah proyek', async () => {
  const raw = { user: { login: 'u' }, repos: [{ name: 'a', fork: false, archived: false, pushed_at: '2026-01-01T00:00:00Z' }, { name: 'b', fork: false, archived: false, pushed_at: '2026-06-01T00:00:00Z' }, { name: 'c', fork: false, archived: false, pushed_at: '2026-03-01T00:00:00Z' }, { name: 'skip', fork: false, archived: false }, { name: 'frk', fork: true }, { name: 'arc', fork: false, archived: true }], activity: null, notes: [] };
  const s = shape({ ...FIXTURE_CFG, hiddenRepos: ['skip'], pinned: ['a'], maxProjects: 2 }, raw);
  assert.deepEqual(s.projects.map((r) => r.name), ['a', 'b']);
  assert.deepEqual(s.repos.map((r) => r.name), ['a', 'b', 'c']);
});

test('leaksToken: terdeteksi apa adanya maupun setelah tanda baca di-escape atau dipisah entitas', () => {
  assert.equal(leaksToken('teks biasa', TOKEN), false);
  assert.equal(leaksToken(`xx ${TOKEN} yy`, TOKEN), true);
  assert.equal(leaksToken(TOKEN.replaceAll('_', '\\_'), TOKEN), true, 'garis bawah di-escape Markdown');
  assert.equal(leaksToken(TOKEN.replaceAll('_', '&#95;'), TOKEN), true, 'entitas HTML');
  assert.equal(leaksToken(`${TOKEN.slice(0, 20)} \n | ${TOKEN.slice(20)}`, TOKEN), true, 'dipisah spasi atau tanda baca');
  assert.equal(leaksToken('&#99999999999; &#x110000; &#0; tidak membuat galat', TOKEN), false, 'entitas di luar rentang tidak melempar');
  assert.equal(leaksToken(`xx ${TOKEN}`, ''), false, 'tanpa token tidak ada yang dicek');
  assert.equal(leaksToken('abc', 'abc'), true);
  assert.equal(leaksToken('xxabcxx', 'abc'), true, 'token pendek tetap dicek apa adanya');
  assert.equal(leaksToken('a b c', 'abc'), false, 'token pendek tidak dicek dalam bentuk alfanumerik (cegah salah deteksi)');
});

test('parseArgs: token hanya dari lingkungan, tidak pernah dari argumen', () => {
  assert.equal(parseArgs([], { GITHUB_TOKEN: 'dari-env' }).token, 'dari-env');
  assert.equal(parseArgs([], { GH_TOKEN: 'gh-env' }).token, 'gh-env');
  assert.equal(parseArgs([], { GITHUB_TOKEN: 'a', GH_TOKEN: 'b' }).token, 'a');
  assert.equal(parseArgs(['--token', 'rahasia', '--token=lain'], {}).token, undefined);
  assert.equal(parseArgs([], {}).token, undefined);
});

test('parseArgs: opsi dan nilai bawaan', () => {
  const a = parseArgs(['--empty', '--check', '--strict', '--config', 'x.json', '--api-base', 'http://127.0.0.1:1'], {});
  assert.deepEqual([a.empty, a.check, a.strict, a.config, a.apiBase], [true, true, true, 'x.json', 'http://127.0.0.1:1']);
  const d = parseArgs([], {});
  assert.deepEqual([d.empty, d.check, d.strict, d.config, d.apiBase], [false, false, false, undefined, 'https://api.github.com']);
  assert.equal(parseArgs(['--config', '--empty'], {}).config, undefined, 'nilai yang diawali -- bukan nilai opsi');
});

test('run: mode --empty menulis delapan aset dan mengisi README tanpa jaringan, lalu idempoten', async () => {
  const sb = makeSandbox();
  try {
    const failFetch = fakeFetch(() => new Error('jaringan tidak boleh dipakai'));
    const r1 = await run({ root: sb.root, empty: true, fetchFn: failFetch });
    assert.equal(r1.status, 'empty');
    assert.equal(r1.exitCode, 0);
    assert.equal(failFetch.calls.length, 0);
    for (const f of ASSETS) assert.ok(sb.exists(f), f);
    assert.match(sb.read('README.md'), /Belum ada repositori publik/);
    assert.match(sb.read('README.md'), /belum ada data/);
    const r2 = await run({ root: sb.root, empty: true });
    assert.deepEqual(r2.changed, []);
    assert.match(r2.message, /Tidak ada perubahan/);
  } finally {
    sb.cleanup();
  }
});

test('run: mode hidup menulis aset dan tabel dari data, menyaring fork dan repo tersembunyi, lalu idempoten', async () => {
  const sb = makeSandbox({ hiddenRepos: ['fixture-user'] });
  try {
    const mk = () => fakeFetch(githubHandler({ repos: REPOS, events: [pushEvent('2026-12-15T10:00:00Z', 4)] }));
    const r1 = await run({ root: sb.root, fetchFn: mk(), now: NOW });
    assert.equal(r1.status, 'live');
    assert.equal(r1.exitCode, 0);
    assert.match(r1.message, /2 repo ditampilkan, 2 bahasa, 4 aktivitas/);
    assert.equal(r1.changed.length, 9);
    const readme = sb.read('README.md');
    assert.match(readme, /\| \[beta\]\(https:\/\/github\.com\/fixture-user\/beta\)/);
    assert.match(readme, /\| \[alpha\]\(/);
    assert.ok(readme.indexOf('[beta]') < readme.indexOf('[alpha]'), 'yang terakhir di-push tampil lebih dulu');
    assert.ok(!readme.includes('forked'));
    assert.ok(!/\[fixture-user\]\(/.test(readme));
    assert.match(sb.read('assets/languages-dark.svg'), /Python <tspan[^>]*>50%/);
    assert.match(sb.read('assets/stats-dark.svg'), />2<\/text>/);
    const r2 = await run({ root: sb.root, fetchFn: mk(), now: NOW });
    assert.deepEqual(r2.changed, []);
    assert.match(r2.message, /Tidak ada perubahan/);
  } finally {
    sb.cleanup();
  }
});

test('run: --check tidak menulis apa pun dan melapor exit 1 bila ada perubahan, 0 bila sudah sinkron', async () => {
  const sb = makeSandbox();
  try {
    const before = sb.files();
    const c1 = await run({ root: sb.root, empty: true, check: true });
    assert.equal(c1.exitCode, 1);
    assert.ok(c1.changed.length > 0);
    assert.match(c1.message, /akan berubah/);
    assert.deepEqual(sb.files(), before, '--check tidak boleh membuat berkas');
    await run({ root: sb.root, empty: true });
    const c2 = await run({ root: sb.root, empty: true, check: true });
    assert.equal(c2.exitCode, 0);
    assert.deepEqual(c2.changed, []);
  } finally {
    sb.cleanup();
  }
});

test('run: pengguna tidak ditemukan selalu gagal (exit 1) dan tidak menulis apa pun', async () => {
  const sb = makeSandbox();
  try {
    const before = sb.files();
    const r = await run({ root: sb.root, fetchFn: fakeFetch(() => ({ status: 404 })), now: NOW });
    assert.equal(r.status, 'failed');
    assert.equal(r.exitCode, 1);
    assert.match(r.message, /\(notfound\)/);
    assert.deepEqual(sb.files(), before);
  } finally {
    sb.cleanup();
  }
});

test('run: gangguan sementara mempertahankan aset lama (exit 0); --strict menggagalkannya', async () => {
  const sb = makeSandbox();
  try {
    await run({ root: sb.root, fetchFn: fakeFetch(githubHandler({ repos: REPOS })), now: NOW });
    const snapshot = Object.fromEntries(sb.files().map((f) => [f, sb.read(f)]));
    for (const [label, handler, kind] of [['jaringan putus', () => new Error('ECONNRESET'), 'network'], ['batas laju', () => ({ status: 403, headers: { 'x-ratelimit-remaining': '0' } }), 'ratelimit'], ['galat server', () => ({ status: 503 }), 'http']]) {
      const r = await run({ root: sb.root, fetchFn: fakeFetch(handler), now: NOW });
      assert.equal(r.status, 'kept', label);
      assert.equal(r.exitCode, 0, label);
      assert.match(r.message, new RegExp(`\\(${kind}\\).*Aset lama dipertahankan`), label);
      const strict = await run({ root: sb.root, fetchFn: fakeFetch(handler), now: NOW, strict: true });
      assert.equal(strict.exitCode, 1, label);
      assert.equal(strict.status, 'failed', label);
    }
    assert.deepEqual(Object.fromEntries(sb.files().map((f) => [f, sb.read(f)])), snapshot, 'tidak ada berkas yang berubah selama gangguan');
  } finally {
    sb.cleanup();
  }
});

test('run: gangguan saat belum ada aset sama sekali menghasilkan versi "belum ada data" dengan catatan', async () => {
  const sb = makeSandbox();
  try {
    const r = await run({ root: sb.root, fetchFn: fakeFetch(() => new Error('offline')), now: NOW });
    assert.equal(r.status, 'empty');
    assert.equal(r.exitCode, 0);
    assert.match(r.message, /gagal diambil \(network\)/);
    for (const f of ASSETS) assert.ok(sb.exists(f), f);
  } finally {
    sb.cleanup();
  }
});

test('run: bila token muncul di keluaran, penulisan dibatalkan dan tidak ada berkas yang ditulis', async () => {
  const sb = makeSandbox();
  try {
    const before = sb.files();
    const leaky = [rawRepo('x', { description: `catatan ${TOKEN} bocor` })];
    await assert.rejects(run({ root: sb.root, token: TOKEN, fetchFn: fakeFetch(githubHandler({ repos: leaky, graphql: () => ({ status: 404 }) })), now: NOW }), /Token muncul/);
    assert.deepEqual(sb.files(), before);
  } finally {
    sb.cleanup();
  }
});

test('run: README tanpa penanda atau tanpa berkas -> galat jelas, aset tidak ditulis', async () => {
  const sb = makeSandbox();
  try {
    fs.writeFileSync(path.join(sb.root, 'README.md'), '# tanpa penanda\n');
    await assert.rejects(run({ root: sb.root, empty: true }), /Penanda .* tidak ditemukan/);
    assert.ok(!sb.exists('assets/header-dark.svg'));
    fs.rmSync(path.join(sb.root, 'README.md'));
    await assert.rejects(run({ root: sb.root, empty: true }), /README\.md tidak ada/);
  } finally {
    sb.cleanup();
  }
});

test('run: teks buatan tangan di README tetap utuh setelah pembaruan berulang', async () => {
  const sb = makeSandbox();
  try {
    const marker = 'Kalimat tulisan tangan yang tidak boleh berubah.';
    fs.appendFileSync(path.join(sb.root, 'README.md'), `\n${marker}\n`);
    await run({ root: sb.root, empty: true });
    await run({ root: sb.root, fetchFn: fakeFetch(githubHandler({ repos: REPOS })), now: NOW });
    await run({ root: sb.root, fetchFn: fakeFetch(githubHandler({ repos: [] })), now: NOW });
    assert.ok(sb.read('README.md').includes(marker));
    assert.ok(sb.read('README.md').includes('## Halo, saya Chen Cai Lian'));
  } finally {
    sb.cleanup();
  }
});

// ---------- CLI sungguhan lawan server HTTP lokal (proses terpisah, spawn async) ----------

const calendar = (days) => ({ json: { data: { user: { contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays: days }] } } } } } });

test('CLI dengan token: token dikirim hanya ke server API, GraphQL dipakai, dan token tidak bocor ke berkas/stdout/stderr', async () => {
  const api = await startMockApi(githubHandler({ repos: REPOS, events: [pushEvent(new Date().toISOString(), 50)], graphql: () => calendar([{ date: new Date().toISOString().slice(0, 10), contributionCount: 7 }]) }));
  const sb = makeSandbox({ hiddenRepos: ['fixture-user'] });
  try {
    const r = await runCli(sb.root, ['--api-base', api.url], { GITHUB_TOKEN: TOKEN });
    assert.equal(r.code, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /Data fixture-user: 2 repo ditampilkan, 2 bahasa, 7 aktivitas/);
    assert.ok(api.calls.some((c) => c.url === '/graphql' && c.method === 'POST'));
    assert.ok(api.calls.every((c) => c.headers.authorization === `Bearer ${TOKEN}`));
    assert.match(sb.read('assets/activity-dark.svg'), /\(contributions\)/);
    for (const f of sb.files()) assert.ok(!sb.read(f).includes(TOKEN), `token bocor di ${f}`);
    assert.ok(!r.stdout.includes(TOKEN) && !r.stderr.includes(TOKEN));
    const again = await runCli(sb.root, ['--api-base', api.url], { GITHUB_TOKEN: TOKEN });
    assert.equal(again.code, 0);
    assert.match(again.stdout, /Tidak ada perubahan/);
  } finally {
    sb.cleanup();
    await api.close();
  }
});

test('CLI tanpa token: tidak ada header Authorization dan tidak ada panggilan GraphQL; aktivitas dari peristiwa publik', async () => {
  const api = await startMockApi(githubHandler({ repos: REPOS, events: [pushEvent(new Date().toISOString(), 3)] }));
  const sb = makeSandbox();
  try {
    const r = await runCli(sb.root, ['--api-base', api.url]);
    assert.equal(r.code, 0, `${r.stdout}\n${r.stderr}`);
    assert.ok(api.calls.length >= 3);
    assert.ok(api.calls.every((c) => !('authorization' in c.headers)));
    assert.ok(api.calls.every((c) => c.url !== '/graphql'));
    assert.match(sb.read('assets/activity-light.svg'), /\(public events\)/);
    assert.match(r.stdout, /3 aktivitas/);
  } finally {
    sb.cleanup();
    await api.close();
  }
});

test('CLI: token di argumen diabaikan (tidak dikirim, tidak dicetak)', async () => {
  const api = await startMockApi(githubHandler({ repos: REPOS }));
  const sb = makeSandbox();
  try {
    const r = await runCli(sb.root, ['--api-base', api.url, '--token', 'ARGUMEN_RAHASIA_123']);
    assert.equal(r.code, 0, `${r.stdout}\n${r.stderr}`);
    assert.ok(api.calls.every((c) => !('authorization' in c.headers)));
    assert.ok(!r.stdout.includes('ARGUMEN_RAHASIA_123') && !r.stderr.includes('ARGUMEN_RAHASIA_123'));
  } finally {
    sb.cleanup();
    await api.close();
  }
});

test('CLI: pengguna tidak ditemukan -> exit 1 dengan pesan di stderr', async () => {
  const api = await startMockApi(() => ({ status: 404, json: { message: 'Not Found' } }));
  const sb = makeSandbox();
  try {
    const r = await runCli(sb.root, ['--api-base', api.url]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Gagal mengambil data GitHub untuk fixture-user \(notfound\)/);
    assert.ok(!sb.exists('assets/header-dark.svg'));
  } finally {
    sb.cleanup();
    await api.close();
  }
});

test('CLI: server tidak bisa dihubungi -> exit 0 dan aset lama utuh; --strict -> exit 1', async () => {
  const live = await startMockApi(githubHandler({ repos: REPOS }));
  const sb = makeSandbox();
  try {
    assert.equal((await runCli(sb.root, ['--api-base', live.url])).code, 0);
    const before = Object.fromEntries(sb.files().map((f) => [f, sb.read(f)]));
    await live.close(); // sekarang koneksi ditolak
    const kept = await runCli(sb.root, ['--api-base', live.url]);
    assert.equal(kept.code, 0, `${kept.stdout}\n${kept.stderr}`);
    assert.match(kept.stdout, /Aset lama dipertahankan/);
    const strict = await runCli(sb.root, ['--api-base', live.url, '--strict']);
    assert.equal(strict.code, 1);
    assert.deepEqual(Object.fromEntries(sb.files().map((f) => [f, sb.read(f)])), before);
  } finally {
    sb.cleanup();
    await live.close();
  }
});

test('CLI: --empty bekerja offline dan --check melapor exit 1 sampai berkas sinkron', async () => {
  const sb = makeSandbox();
  try {
    const pending = await runCli(sb.root, ['--empty', '--check']);
    assert.equal(pending.code, 1);
    assert.ok(!sb.exists('assets/header-dark.svg'));
    const wrote = await runCli(sb.root, ['--empty']);
    assert.equal(wrote.code, 0, wrote.stderr);
    assert.ok(sb.exists('assets/header-dark.svg'));
    assert.equal((await runCli(sb.root, ['--empty', '--check'])).code, 0);
  } finally {
    sb.cleanup();
  }
});

test('CLI: konfigurasi salah -> exit 1 dan pesan yang menyebut kolom', async () => {
  const sb = makeSandbox({ weeks: 99 });
  try {
    const r = await runCli(sb.root, ['--empty']);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /"weeks"/);
  } finally {
    sb.cleanup();
  }
});

test('CLI: dijalankan dari folder lain tetap memakai paket tempat skrip berada', async () => {
  const sb = makeSandbox();
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'cwd-'));
  try {
    const { spawn } = await import('node:child_process');
    const out = await new Promise((resolve, reject) => {
      const c = spawn(process.execPath, [path.join(sb.root, 'scripts/generate.mjs'), '--empty'], { cwd: elsewhere, env: { PATH: process.env.PATH ?? '' } });
      let err = '';
      c.stderr.on('data', (d) => (err += d));
      c.on('error', reject);
      c.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(out.code, 0, out.err);
    assert.ok(sb.exists('assets/header-dark.svg'));
    assert.deepEqual(fs.readdirSync(elsewhere), []);
  } finally {
    sb.cleanup();
    fs.rmSync(elsewhere, { recursive: true, force: true });
  }
});

test('data rekaan tidak mengandung identitas sungguhan selain konfigurasi bawaan paket', () => {
  assert.equal(rawUser().login, 'fixture-user');
  assert.ok(!JSON.stringify(REPOS).includes('Tan-Rafael'));
});
