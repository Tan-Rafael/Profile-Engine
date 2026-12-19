import assert from 'node:assert/strict';
import test from 'node:test';
import { GhError, activityFromContributions, activityFromEvents, aggregateLanguages, fetchProfileData, orderRepos, visibleRepos, weekStart } from '../lib/github.mjs';
import { DAY, NOW, fakeFetch, githubHandler, pushEvent, rawRepo, rawUser } from './helpers.mjs';

const MON = Date.parse('2026-12-14T00:00:00Z');

test('weekStart: Senin 00:00 UTC sebagai awal minggu', () => {
  assert.equal(weekStart(NOW), MON);
  assert.equal(weekStart(Date.parse('2026-12-20T23:59:59Z')), MON); // Minggu masih minggu yang sama
  assert.equal(weekStart(Date.parse('2026-12-21T00:00:00Z')), MON + 7 * DAY);
  assert.equal(weekStart(MON), MON);
});

test('visibleRepos: fork, arsip, dan repo tersembunyi (tanpa peduli huruf besar) disaring', () => {
  const list = [rawRepo('a'), rawRepo('Tan-Rafael'), rawRepo('b', { fork: true }), rawRepo('old', { archived: true }), rawRepo('c')];
  assert.deepEqual(visibleRepos(list, { hidden: ['tan-rafael'] }).map((r) => r.name), ['a', 'c']);
  assert.deepEqual(visibleRepos(list, { hidden: ['tan-rafael'], includeArchived: true }).map((r) => r.name), ['a', 'old', 'c']);
  assert.deepEqual(visibleRepos([]), []);
});

test('orderRepos: pin lebih dulu sesuai urutan, lalu terbaru di-push, lalu nama; tidak mengubah masukan', () => {
  const list = [rawRepo('b', { pushed_at: '2026-01-01T00:00:00Z' }), rawRepo('a', { pushed_at: '2026-01-01T00:00:00Z' }), rawRepo('new', { pushed_at: '2026-12-01T00:00:00Z' }), rawRepo('Pinned-Two'), rawRepo('pinned-one')];
  const copy = structuredClone(list);
  assert.deepEqual(orderRepos(list, ['pinned-one', 'pinned-two']).map((r) => r.name), ['pinned-one', 'Pinned-Two', 'new', 'a', 'b']);
  assert.deepEqual(list, copy);
  assert.deepEqual(orderRepos(list).map((r) => r.name), ['new', 'pinned-one', 'Pinned-Two', 'a', 'b']);
});

test('aggregateLanguages: tanpa bahasa -> kosong; repo tanpa bahasa diabaikan', () => {
  assert.deepEqual(aggregateLanguages([]), []);
  assert.deepEqual(aggregateLanguages([rawRepo('a', { language: null })]), []);
  assert.deepEqual(aggregateLanguages([rawRepo('a', { language: 'Python' }), rawRepo('b', { language: null })]), [{ name: 'Python', count: 1, percent: 100 }]);
});

test('aggregateLanguages: lima teratas + "Lainnya", urut menurun, imbang urut abjad', () => {
  const names = ['G', 'F', 'E', 'D', 'C', 'B', 'A'];
  const list = names.map((n) => rawRepo(n.toLowerCase(), { language: n }));
  list.push(rawRepo('x', { language: 'A' }), rawRepo('y', { language: 'A' }));
  const rows = aggregateLanguages(list, { top: 5 });
  assert.deepEqual(rows.map((r) => r.name), ['A', 'B', 'C', 'D', 'E', 'Lainnya']);
  assert.equal(rows.at(-1).other, true);
  assert.equal(rows.at(-1).count, 2);
  assert.equal(rows.reduce((s, r) => s + r.percent, 0), 100);
});

test('aggregateLanguages: persen selalu bilangan bulat dengan jumlah tepat 100 (500 sebaran acak)', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 500; n++) {
    const kinds = 1 + Math.floor(rnd() * 9);
    const list = [];
    for (let k = 0; k < kinds; k++) for (let c = 0, m = 1 + Math.floor(rnd() * 12); c < m; c++) list.push(rawRepo(`r${k}-${c}`, { language: `L${k}` }));
    const rows = aggregateLanguages(list);
    assert.equal(rows.reduce((s, r) => s + r.percent, 0), 100, JSON.stringify(rows));
    assert.ok(rows.length <= 6);
    for (const r of rows) assert.ok(Number.isInteger(r.percent) && r.percent >= 0);
    const named = rows.filter((r) => !r.other);
    for (let i = 1; i < named.length; i++) assert.ok(named[i - 1].count >= named[i].count);
  }
});

test('activityFromEvents: penempatan per minggu, bobot push, jenis lain dan waktu tak sah diabaikan', () => {
  const ev = [
    pushEvent('2026-12-15T10:00:00Z', 3), // minggu ini
    { type: 'PushEvent', created_at: '2026-12-16T10:00:00Z', payload: { commits: [{}, {}] } }, // pakai panjang commits
    { type: 'PushEvent', created_at: '2026-12-16T11:00:00Z', payload: {} }, // minimal 1
    { type: 'PullRequestEvent', created_at: '2026-12-08T10:00:00Z', payload: {} }, // minggu lalu
    { type: 'IssueCommentEvent', created_at: '2026-12-09T10:00:00Z' },
    { type: 'WatchEvent', created_at: '2026-12-15T10:00:00Z' }, // bukan aktivitas kode
    { type: 'ForkEvent', created_at: '2026-12-15T10:00:00Z' },
    pushEvent('2027-01-05T00:00:00Z', 9), // masa depan
    pushEvent('2025-01-01T00:00:00Z', 9), // terlalu lama
    pushEvent('bukan-tanggal', 9),
    null,
  ];
  const a = activityFromEvents(ev, NOW, 12);
  assert.equal(a.source, 'events');
  assert.equal(a.weeks.length, 12);
  assert.equal(a.weeks[11], 3 + 2 + 1);
  assert.equal(a.weeks[10], 2);
  assert.equal(a.total, 8);
  assert.equal(a.weeks.slice(0, 10).reduce((s, v) => s + v, 0), 0);
});

test('activityFromEvents: batas minggu tepat (Minggu 23:59:59 vs Senin 00:00:00) dan jumlah minggu bebas', () => {
  const a = activityFromEvents([pushEvent('2026-12-13T23:59:59Z'), pushEvent('2026-12-14T00:00:00Z')], NOW, 12);
  assert.equal(a.weeks[10], 1);
  assert.equal(a.weeks[11], 1);
  assert.equal(activityFromEvents([], NOW, 4).weeks.length, 4);
  assert.equal(activityFromEvents([pushEvent('2026-12-15T00:00:00Z')], NOW, 26).weeks.length, 26);
  // satu minggu paling awal masih tertangkap, satu hari sebelumnya tidak
  const first = MON - 11 * 7 * DAY;
  const edge = activityFromEvents([pushEvent(new Date(first).toISOString()), pushEvent(new Date(first - 1000).toISOString())], NOW, 12);
  assert.equal(edge.weeks[0], 1);
  assert.equal(edge.total, 1);
});

test('activityFromContributions: menjumlah per minggu, menolak angka negatif/tak sah dan hari di masa depan', () => {
  const days = [
    { date: '2026-12-14', contributionCount: 2 },
    { date: '2026-12-15', contributionCount: 5 },
    { date: '2026-12-07', count: 4 },
    { date: '2026-12-08', contributionCount: -3 },
    { date: '2026-12-09', contributionCount: 'x' },
    { date: '2026-12-19', contributionCount: 50 }, // setelah NOW
    { date: 'salah', contributionCount: 9 },
  ];
  const a = activityFromContributions(days, NOW, 12);
  assert.equal(a.source, 'contributions');
  assert.equal(a.weeks[11], 7);
  assert.equal(a.weeks[10], 4);
  assert.equal(a.total, 11);
});

test('activityFromContributions: kontribusi hari ini ikut dihitung sejak awal hari UTC (bukan baru setelah tengah hari)', () => {
  const early = Date.parse('2026-12-18T00:30:00Z');
  const a = activityFromContributions([{ date: '2026-12-18', contributionCount: 7 }, { date: '2026-12-19', contributionCount: 9 }], early, 12);
  assert.equal(a.weeks[11], 7);
  assert.equal(a.total, 7, 'besok tetap dibuang');
});

test('fetchProfileData: bentuk hasil, pemetaan repo, dan aktivitas dari peristiwa publik', async () => {
  const f = fakeFetch(githubHandler({ user: rawUser({ followers: 5, public_repos: 2 }), repos: [rawRepo('a', { stargazers_count: 2, description: null, language: null }), rawRepo('b', { fork: true })], events: [pushEvent('2026-12-15T10:00:00Z', 2)] }));
  const r = await fetchProfileData({ user: 'fixture-user', apiBase: 'https://api.example.test/', fetchFn: f, now: NOW, weeks: 12 });
  assert.deepEqual(r.user, { login: 'fixture-user', name: 'Fixture Person', followers: 5, following: 1, publicRepos: 2, url: 'https://github.com/fixture-user' });
  assert.equal(r.repos.length, 2);
  assert.deepEqual(r.repos[0], { name: 'a', url: 'https://github.com/fixture-user/a', description: '', language: null, stars: 2, forks: 0, fork: false, archived: false, pushed_at: '2026-12-01T00:00:00Z' });
  assert.equal(r.repos[1].fork, true);
  assert.equal(r.activity.source, 'events');
  assert.equal(r.activity.total, 2);
  assert.deepEqual(r.notes, []);
  // tanpa token: tidak ada Authorization dan tidak ada panggilan GraphQL
  assert.ok(f.calls.every((c) => !('Authorization' in c.headers) && !c.url.endsWith('/graphql')));
  assert.ok(f.calls.every((c) => c.url.startsWith('https://api.example.test/users/')), 'garis miring akhir apiBase dinormalkan');
});

test('fetchProfileData: nama pengguna di-URL-encode', async () => {
  const f = fakeFetch(() => ({ status: 404, json: {} }));
  await assert.rejects(fetchProfileData({ user: 'a/b c', fetchFn: f, now: NOW }), (e) => e instanceof GhError && e.kind === 'notfound');
  assert.equal(f.calls[0].url, 'https://api.github.com/users/a%2Fb%20c');
});

test('fetchProfileData: halaman repo kedua diminta hanya bila halaman pertama penuh (100)', async () => {
  const many = Array.from({ length: 130 }, (_, i) => rawRepo(`r${i}`));
  const f = fakeFetch(githubHandler({ repos: many }));
  const r = await fetchProfileData({ user: 'fixture-user', fetchFn: f, now: NOW });
  assert.equal(r.repos.length, 130);
  assert.equal(f.calls.filter((c) => c.url.includes('/repos?')).length, 2);
  const few = fakeFetch(githubHandler({ repos: many.slice(0, 5) }));
  await fetchProfileData({ user: 'fixture-user', fetchFn: few, now: NOW });
  assert.equal(few.calls.filter((c) => c.url.includes('/repos?')).length, 1);
});

test('fetchProfileData: setiap jenis kegagalan menjadi GhError dengan kind yang tepat', async () => {
  const kind = async (handler) => {
    try {
      await fetchProfileData({ user: 'fixture-user', fetchFn: fakeFetch(handler), now: NOW });
    } catch (e) {
      assert.ok(e instanceof GhError, `bukan GhError: ${e}`);
      return e.kind;
    }
    return 'ok';
  };
  assert.equal(await kind(() => ({ status: 404 })), 'notfound');
  assert.equal(await kind(() => ({ status: 429 })), 'ratelimit');
  assert.equal(await kind(() => ({ status: 403, headers: { 'x-ratelimit-remaining': '0' } })), 'ratelimit');
  assert.equal(await kind(() => ({ status: 403 })), 'http');
  assert.equal(await kind(() => ({ status: 500 })), 'http');
  assert.equal(await kind(() => new Error('ECONNREFUSED')), 'network');
  assert.equal(await kind(() => ({ raw: '<html>bukan json' })), 'parse');
  assert.equal(await kind(() => ({ json: { tanpa: 'login' } })), 'parse');
  const base = githubHandler();
  assert.equal(await kind((c) => (c.url.includes('/repos') ? { json: { bukan: 'larik' } } : base(c))), 'parse');
  assert.equal(await kind((c) => (c.url.includes('/repos') ? { status: 500 } : base(c))), 'http');
});

test('fetchProfileData: kegagalan peristiwa publik tidak menggagalkan, dicatat di notes', async () => {
  const base = githubHandler({ repos: [rawRepo('a')] });
  const r = await fetchProfileData({ user: 'fixture-user', fetchFn: fakeFetch((c) => (c.url.includes('/events/') ? { status: 500 } : base(c))), now: NOW });
  assert.equal(r.activity.source, 'none');
  assert.equal(r.activity.total, 0);
  assert.equal(r.activity.weeks.length, 12);
  assert.deepEqual(r.notes, ['peristiwa publik gagal diambil']);
  assert.equal(r.repos.length, 1);
});

const calendar = (days) => ({ json: { data: { user: { contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays: days }] } } } } } });

test('fetchProfileData: dengan token memakai kalender kontribusi; token hanya di header dan tidak bocor ke hasil', async () => {
  const token = 'ghp_FAKE_TOKEN_FOR_TESTS_0123456789';
  const f = fakeFetch(githubHandler({ repos: [rawRepo('a')], events: [pushEvent('2026-12-15T10:00:00Z', 99)], graphql: () => calendar([{ date: '2026-12-15', contributionCount: 6 }]) }));
  const r = await fetchProfileData({ user: 'fixture-user', token, apiBase: 'https://api.example.test', fetchFn: f, now: NOW });
  assert.equal(r.activity.source, 'contributions');
  assert.equal(r.activity.total, 6);
  assert.ok(f.calls.length >= 3);
  assert.ok(f.calls.every((c) => c.headers.Authorization === `Bearer ${token}`));
  const gql = f.calls.find((c) => c.url === 'https://api.example.test/graphql');
  assert.equal(gql.method, 'POST');
  assert.equal(JSON.parse(gql.body).variables.login, 'fixture-user');
  assert.ok(!JSON.stringify(r).includes(token));
  assert.ok(!gql.body.includes(token), 'token tidak boleh ada di badan permintaan');
});

test('fetchProfileData: GraphQL gagal atau kosong -> catatan dan kembali ke peristiwa publik', async () => {
  const run = (graphql) => fetchProfileData({ user: 'fixture-user', token: 't', fetchFn: fakeFetch(githubHandler({ events: [pushEvent('2026-12-15T10:00:00Z', 2)], graphql })), now: NOW });
  const failed = await run(() => ({ status: 502 }));
  assert.equal(failed.activity.source, 'events');
  assert.equal(failed.activity.total, 2);
  assert.match(failed.notes[0], /kalender kontribusi gagal \(GraphQL 502\)/);
  const blank = await run(() => ({ json: { data: { user: null } } }));
  assert.equal(blank.activity.source, 'events');
  assert.deepEqual(blank.notes, ['kalender kontribusi kosong']);
  const thrown = await run(() => new Error('putus'));
  assert.match(thrown.notes[0], /kalender kontribusi gagal \(putus\)/);
});
