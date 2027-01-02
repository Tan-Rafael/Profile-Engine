import assert from 'node:assert/strict';
import test from 'node:test';
import { GhError, PROFILE_QUERY, activityFromContributions, activityFromEvents, aggregateLanguages, fetchProfileData, monthFromEvents, monthFromGraphql, monthWindow, orderRepos, visibleRepos, weekStart } from '../lib/github.mjs';
import { DAY, NOW, fakeFetch, githubHandler, issueEvent, prEvent, profileGraphql, pushEvent, pushEventNoCount, rawRepo, rawUser, reviewEvent } from './helpers.mjs';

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
  assert.deepEqual(r.user, { login: 'fixture-user', name: 'Fixture Person', followers: 5, following: 1, publicRepos: 2, url: 'https://github.com/fixture-user', createdAt: '2024-11-08T00:00:00Z' });
  assert.equal(r.now, NOW);
  assert.equal(r.repos.length, 2);
  assert.deepEqual(r.repos[0], { name: 'a', url: 'https://github.com/fixture-user/a', description: '', language: null, stars: 2, forks: 0, fork: false, archived: false, createdAt: '2025-03-02T00:00:00Z', pushed_at: '2026-12-01T00:00:00Z' });
  assert.equal(r.repos[1].fork, true);
  assert.equal(r.activity.source, 'events');
  assert.equal(r.activity.total, 2);
  assert.equal(r.month.source, 'events');
  assert.equal(r.month.total, 2);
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
  // ringkasan 30 hari: tidak ada data (bukan 0 kontribusi): jendela tercatat tetapi hari kosong dan sumber 'none'
  assert.deepEqual(r.month, { from: '2026-11-19', to: '2026-12-18', days: [], total: 0, kinds: null, commitUnit: 'commit', repos: [], restricted: 0, source: 'none', truncated: false });
});

const calendar = (days) => profileGraphql({ days });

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

/* ---------- ringkasan 30 hari ---------- */

test('monthWindow: 30 hari UTC berurutan berakhir di hari now (inklusif), batas tengah malam dan tahun kabisat tepat', () => {
  const w = monthWindow(NOW);
  assert.equal(w.keys.length, 30);
  assert.equal(w.from, '2026-11-19');
  assert.equal(w.to, '2026-12-18');
  for (let i = 1; i < w.keys.length; i++) assert.equal(Date.parse(w.keys[i]) - Date.parse(w.keys[i - 1]), DAY, `hari ke-${i}`);
  const edge = monthWindow(Date.parse('2027-01-05T23:59:59Z'));
  assert.deepEqual([edge.from, edge.to], ['2026-12-07', '2027-01-05']);
  assert.equal(monthWindow(Date.parse('2027-01-06T00:00:00Z')).to, '2027-01-06', 'tepat tengah malam sudah hari baru');
  assert.equal(monthWindow(Date.parse('2028-03-01T00:00:00Z')).from, '2028-02-01', 'Februari 2028 (kabisat) punya 29 hari');
  assert.equal(monthWindow(Date.parse('2027-03-01T00:00:00Z')).from, '2027-01-31', 'Februari 2027 punya 28 hari');
  assert.equal(monthWindow(NOW, 7).keys.length, 7);
});

test('monthFromEvents: hitungan harian, jenis kontribusi, dan repo teratas dari peristiwa publik', () => {
  const ev = [
    pushEvent('2026-12-18T01:00:00Z', 3, 'fixture-user/a'),
    pushEvent('2026-12-18T04:59:59Z', 2, 'fixture-user/b'),
    pushEvent('2026-11-19T00:00:00Z', 4, 'fixture-user/a'), // hari pertama jendela
    pushEvent('2026-11-18T23:59:59Z', 9, 'fixture-user/a'), // sedetik sebelum jendela
    prEvent('2026-12-10T10:00:00Z', 'opened', 'other-org/lib'),
    prEvent('2026-12-10T11:00:00Z', 'closed', 'other-org/lib'), // ikut hari, tidak dihitung sebagai PR baru
    issueEvent('2026-12-11T10:00:00Z', 'opened', 'fixture-user/b'),
    issueEvent('2026-12-11T11:00:00Z', 'closed', 'fixture-user/b'),
    reviewEvent('2026-12-12T10:00:00Z', 'other-org/lib'),
    { type: 'IssueCommentEvent', created_at: '2026-12-13T10:00:00Z', repo: { name: 'fixture-user/a' } },
    { type: 'WatchEvent', created_at: '2026-12-13T10:00:00Z', repo: { name: 'fixture-user/a' } }, // bukan aktivitas kode
    pushEvent('2026-12-19T00:00:00Z', 50), // masa depan
    pushEvent('bukan-tanggal', 9),
    null,
  ];
  const m = monthFromEvents(ev, NOW, 'Fixture-User'); // huruf besar/kecil login tidak berpengaruh
  assert.equal(m.source, 'events');
  assert.equal(m.truncated, false);
  assert.equal(m.restricted, 0);
  assert.equal(m.days.length, 30);
  assert.deepEqual([m.from, m.to], ['2026-11-19', '2026-12-18']);
  const at = (d) => m.days.find((x) => x.date === d).count;
  assert.deepEqual([at('2026-12-18'), at('2026-11-19'), at('2026-12-10'), at('2026-12-11'), at('2026-12-12'), at('2026-12-13')], [5, 4, 2, 2, 1, 1]);
  assert.equal(m.total, 15);
  assert.equal(m.total, m.days.reduce((s, d) => s + d.count, 0), 'total = jumlah harian');
  assert.deepEqual(m.kinds, { commits: 9, pullRequests: 1, issues: 1, reviews: 1 });
  assert.deepEqual(m.repos, [
    { name: 'a', url: 'https://github.com/fixture-user/a', count: 8 },
    { name: 'b', url: 'https://github.com/fixture-user/b', count: 4 },
    { name: 'other-org/lib', url: 'https://github.com/other-org/lib', count: 3 },
  ]);
});

test('monthFromEvents: nama repo yang tidak sah tidak masuk daftar (tetap dihitung per hari); tanda terpotong diteruskan', () => {
  const ev = ['x', 'a/b/c', '<script>/x', 'o/<b>', '', null, 42].map((name) => pushEvent('2026-12-17T10:00:00Z', 1, name));
  const m = monthFromEvents(ev, NOW, 'fixture-user', { truncated: true });
  assert.equal(m.total, 7);
  assert.deepEqual(m.repos, []);
  assert.equal(m.truncated, true);
  assert.deepEqual(monthFromEvents([], NOW, 'u').kinds, { commits: 0, pullRequests: 0, issues: 0, reviews: 0 });
  assert.equal(monthFromEvents([], NOW, 'u').total, 0);
});

test('monthFromEvents: urutan repo imbang mengikuti nama, paling banyak 10 repo', () => {
  const ev = Array.from({ length: 14 }, (_, i) => pushEvent('2026-12-17T10:00:00Z', 1, `fixture-user/r${String.fromCharCode(110 - i)}`));
  const m = monthFromEvents(ev, NOW, 'fixture-user');
  assert.equal(m.repos.length, 10);
  assert.deepEqual(m.repos.map((r) => r.name), [...m.repos.map((r) => r.name)].sort());
});

const repoCol = (nameWithOwner, totalCount, extra = {}, isPrivate = false) => ({ repository: { nameWithOwner, isPrivate }, contributions: { totalCount, ...extra } });

test('monthFromGraphql: hari di luar jendela dibuang, angka tak sah menjadi 0, repo digabung dari empat koleksi, repo privat tidak pernah ikut', () => {
  const col = {
    totalCommitContributions: 90,
    totalIssueContributions: 2,
    totalPullRequestContributions: 6,
    totalPullRequestReviewContributions: 5,
    restrictedContributionsCount: 4,
    contributionCalendar: {
      weeks: [
        {
          contributionDays: [
            { date: '2026-11-17', contributionCount: 99 }, // sebelum jendela
            { date: '2026-11-19', contributionCount: 3 },
            { date: '2026-12-18', contributionCount: 5 },
            { date: '2026-12-10', contributionCount: -4 },
            { date: '2026-12-11', contributionCount: 'x' },
            { date: '2026-12-19', contributionCount: 7 }, // setelah jendela
          ],
        },
      ],
    },
    // komit: totalCount = jumlah HARI berkomit; jumlah komit sebenarnya ada di nodes[].commitCount
    commitContributionsByRepository: [repoCol('fixture-user/a', 2, { nodes: [{ commitCount: 10 }, { commitCount: 5 }] }), repoCol('fixture-user/secret-repo', 1, { nodes: [{ commitCount: 99 }] }, true), repoCol('org/lib', 3)],
    issueContributionsByRepository: [repoCol('fixture-user/a', 2)],
    pullRequestContributionsByRepository: [repoCol('fixture-user/b', 4)],
    pullRequestReviewContributionsByRepository: [repoCol('org/lib', 1)],
  };
  const m = monthFromGraphql(col, NOW, 'fixture-user');
  assert.equal(m.source, 'contributions');
  assert.equal(m.days.length, 30);
  assert.equal(m.total, 8);
  assert.equal(m.days.find((d) => d.date === '2026-12-10').count, 0);
  assert.equal(m.days.find((d) => d.date === '2026-12-11').count, 0);
  assert.deepEqual(m.kinds, { commits: 90, pullRequests: 6, issues: 2, reviews: 5 });
  assert.equal(m.restricted, 4);
  assert.deepEqual(m.repos, [
    { name: 'a', url: 'https://github.com/fixture-user/a', count: 17 },
    { name: 'b', url: 'https://github.com/fixture-user/b', count: 4 },
    { name: 'org/lib', url: 'https://github.com/org/lib', count: 4 },
  ]);
  assert.ok(!JSON.stringify(m).includes('secret-repo'), 'nama repo privat tidak boleh bocor ke hasil');
});

test('monthFromGraphql: masukan kosong atau rusak tidak melempar dan menghasilkan 30 hari nol', () => {
  for (const bad of [undefined, null, {}, { contributionCalendar: null }, { commitContributionsByRepository: 'bukan larik', contributionCalendar: { weeks: [null, { contributionDays: null }, { contributionDays: [null, {}] }] } }]) {
    const m = monthFromGraphql(bad, NOW, 'u');
    assert.equal(m.days.length, 30);
    assert.equal(m.total, 0);
    assert.deepEqual(m.repos, []);
    assert.deepEqual(m.kinds, { commits: 0, pullRequests: 0, issues: 0, reviews: 0 });
  }
});

test('PROFILE_QUERY: dua alias (span dan month), memilih isPrivate dan commitCount, hanya variabel yang dipakai', () => {
  assert.match(PROFILE_QUERY, /^query\(\$login:String!,\$from:DateTime!,\$mfrom:DateTime!,\$to:DateTime!\)/);
  assert.match(PROFILE_QUERY, /span:contributionsCollection\(from:\$from,to:\$to\)/);
  assert.match(PROFILE_QUERY, /month:contributionsCollection\(from:\$mfrom,to:\$to\)/);
  for (const f of ['totalCommitContributions', 'totalIssueContributions', 'totalPullRequestContributions', 'totalPullRequestReviewContributions', 'restrictedContributionsCount', 'commitContributionsByRepository', 'issueContributionsByRepository', 'pullRequestContributionsByRepository', 'pullRequestReviewContributionsByRepository', 'isPrivate', 'nameWithOwner', 'commitCount']) assert.ok(PROFILE_QUERY.includes(f), f);
  assert.ok(!/mutation/i.test(PROFILE_QUERY), 'hanya membaca');
  assert.equal((PROFILE_QUERY.match(/\{/g) ?? []).length, (PROFILE_QUERY.match(/\}/g) ?? []).length, 'kurung kurawal seimbang');
});

test('fetchProfileData: dengan token, ringkasan 30 hari dari GraphQL satu permintaan (tanpa peristiwa publik), jendela dan variabel tepat', async () => {
  const days = [{ date: '2026-12-15', contributionCount: 6 }, { date: '2026-11-20', contributionCount: 2 }];
  const f = fakeFetch(githubHandler({ repos: [rawRepo('a')], events: [pushEvent('2026-12-15T10:00:00Z', 99)], graphql: () => profileGraphql({ days, kinds: { commits: 7, pullRequests: 1 }, byRepo: { commits: [repoCol('fixture-user/a', 1, { nodes: [{ commitCount: 7 }] })] }, restricted: 3 }) }));
  const r = await fetchProfileData({ user: 'fixture-user', token: 't0k', fetchFn: f, now: NOW });
  assert.equal(r.month.source, 'contributions');
  assert.equal(r.month.total, 8);
  assert.equal(r.month.restricted, 3);
  assert.deepEqual(r.month.kinds, { commits: 7, pullRequests: 1, issues: 0, reviews: 0 });
  assert.deepEqual(r.month.repos, [{ name: 'a', url: 'https://github.com/fixture-user/a', count: 7 }]);
  assert.equal(f.calls.filter((c) => c.url.endsWith('/graphql')).length, 1, 'satu permintaan GraphQL');
  assert.equal(f.calls.filter((c) => c.url.includes('/events/')).length, 0, 'tidak perlu peristiwa publik');
  const body = JSON.parse(f.calls.find((c) => c.url.endsWith('/graphql')).body);
  assert.deepEqual(body.variables, { login: 'fixture-user', from: new Date(MON - 11 * 7 * DAY).toISOString(), mfrom: '2026-11-19T00:00:00Z', to: new Date(NOW).toISOString() });
  assert.equal(body.query, PROFILE_QUERY);
});

test('fetchProfileData: galat di dalam balasan GraphQL (HTTP 200 + errors) -> catatan dan kembali ke peristiwa publik', async () => {
  const f = fakeFetch(githubHandler({ events: [pushEvent('2026-12-15T10:00:00Z', 2)], graphql: () => ({ json: { data: null, errors: [{ message: 'Resource not accessible by integration' }] } }) }));
  const r = await fetchProfileData({ user: 'fixture-user', token: 't', fetchFn: f, now: NOW });
  assert.equal(r.month.source, 'events');
  assert.equal(r.month.total, 2);
  assert.deepEqual(r.notes, ['kalender kontribusi gagal (GraphQL: Resource not accessible by integration)']);
});

const manyEvents = (n, iso = '2026-12-17T10:00:00Z') => Array.from({ length: n }, () => pushEvent(iso, 1));

test('fetchProfileData: peristiwa publik sampai 3 halaman bila halaman penuh; terpotong bila 300 terbaru belum menjangkau awal jendela', async () => {
  const f = fakeFetch(githubHandler({ events: manyEvents(300) }));
  const r = await fetchProfileData({ user: 'fixture-user', fetchFn: f, now: NOW });
  assert.equal(f.calls.filter((c) => c.url.includes('/events/')).length, 3);
  assert.equal(r.month.total, 300);
  assert.equal(r.month.truncated, true);
  assert.equal(r.activity.total, 300);
  assert.match(r.notes[0], /terpotong/);
  // halaman terakhir mencapai tanggal sebelum jendela: lengkap
  const full = [...manyEvents(299), pushEvent('2026-11-01T00:00:00Z', 1)];
  const ok = await fetchProfileData({ user: 'fixture-user', fetchFn: fakeFetch(githubHandler({ events: full })), now: NOW });
  assert.equal(ok.month.truncated, false);
  assert.deepEqual(ok.notes, []);
  assert.equal(ok.month.total, 299, 'yang sebelum jendela tidak dihitung');
  // halaman pertama tidak penuh: hanya satu permintaan
  const few = fakeFetch(githubHandler({ events: manyEvents(40) }));
  await fetchProfileData({ user: 'fixture-user', fetchFn: few, now: NOW });
  assert.equal(few.calls.filter((c) => c.url.includes('/events/')).length, 1);
});

test('fetchProfileData: halaman peristiwa ke-2 gagal tidak menggagalkan, hasil halaman 1 dipakai dan ditandai terpotong', async () => {
  const base = githubHandler({ events: manyEvents(250) });
  const f = fakeFetch((c) => (c.url.includes('/events/') && c.url.includes('page=2') ? { status: 502 } : base(c)));
  const r = await fetchProfileData({ user: 'fixture-user', fetchFn: f, now: NOW });
  assert.equal(r.month.source, 'events');
  assert.equal(r.month.total, 100);
  assert.equal(r.month.truncated, true);
  assert.equal(f.calls.filter((c) => c.url.includes('/events/')).length, 2, 'berhenti setelah galat');
});

test('fetchProfileData: hasil deterministik untuk masukan yang sama dan tidak mengubah daftar peristiwa masukan', async () => {
  const events = [pushEvent('2026-12-15T10:00:00Z', 3), prEvent('2026-12-16T10:00:00Z')];
  const copy = structuredClone(events);
  const run = () => fetchProfileData({ user: 'fixture-user', fetchFn: fakeFetch(githubHandler({ repos: [rawRepo('a')], events })), now: NOW });
  assert.deepEqual(await run(), await run());
  assert.deepEqual(events, copy);
});

/* ---------- celah yang ditemukan uji mutasi ---------- */

test('monthFromEvents: peristiwa yang lebih baru dari "sekarang" di hari yang sama tidak dihitung', () => {
  const ev = [pushEvent('2026-12-18T04:59:59Z', 2), pushEvent('2026-12-18T05:00:01Z', 40), prEvent('2026-12-18T09:00:00Z', 'opened')];
  const m = monthFromEvents(ev, NOW, 'fixture-user');
  assert.equal(m.total, 2);
  assert.deepEqual(m.kinds, { commits: 2, pullRequests: 0, issues: 0, reviews: 0 });
  assert.equal(m.days.at(-1).count, 2);
});

test('monthFromGraphql: repo dari keempat koleksi digabung lalu dibatasi 10 teratas (urut jumlah, lalu nama)', () => {
  const mk = (prefix, n, count, extra = {}) => Array.from({ length: n }, (_, i) => repoCol(`fixture-user/${prefix}${String(i).padStart(2, '0')}`, count, extra));
  const col = {
    commitContributionsByRepository: mk('c', 10, 5, { nodes: [{ commitCount: 5 }] }),
    pullRequestContributionsByRepository: mk('p', 10, 3),
    issueContributionsByRepository: mk('i', 10, 2),
    pullRequestReviewContributionsByRepository: mk('v', 10, 1),
  };
  const m = monthFromGraphql(col, NOW, 'fixture-user');
  assert.equal(m.repos.length, 10);
  assert.ok(m.repos.every((r) => /^c0\d$/.test(r.name) && r.count === 5), JSON.stringify(m.repos));
  assert.deepEqual(m.repos.map((r) => r.name), [...m.repos.map((r) => r.name)].sort());
});

test('fetchProfileData: peristiwa publik 404 padahal pengguna ada (akun hilang di sela permintaan) -> GhError notfound, bukan data kosong', async () => {
  const base = githubHandler({});
  const f = fakeFetch((c) => (c.url.includes('/events/') ? { status: 404, json: { message: 'Not Found' } } : base(c)));
  await assert.rejects(fetchProfileData({ user: 'fixture-user', fetchFn: f, now: NOW }), (e) => e instanceof GhError && e.kind === 'notfound');
});

test('fetchProfileData: GraphQL punya kalender tetapi tanpa ringkasan bulan -> catatan "kosong" dan kembali ke peristiwa publik (bukan nol palsu)', async () => {
  const gql = () => ({ json: { data: { user: { span: { contributionCalendar: { weeks: [{ contributionDays: [{ date: '2026-12-15', contributionCount: 4 }] }] } } } } } });
  const f = fakeFetch(githubHandler({ events: [pushEvent('2026-12-15T10:00:00Z', 2)], graphql: gql }));
  const r = await fetchProfileData({ user: 'fixture-user', token: 't', fetchFn: f, now: NOW });
  assert.equal(r.month.source, 'events');
  assert.equal(r.month.total, 2);
  assert.equal(r.activity.source, 'events');
  assert.deepEqual(r.notes, ['kalender kontribusi kosong']);
});

test('fetchProfileData: halaman peristiwa ke-3 gagal juga ditandai terpotong dan memakai dua halaman pertama', async () => {
  const base = githubHandler({ events: manyEvents(300) });
  const f = fakeFetch((c) => (c.url.includes('/events/') && c.url.includes('page=3') ? { status: 500 } : base(c)));
  const r = await fetchProfileData({ user: 'fixture-user', fetchFn: f, now: NOW });
  assert.equal(r.month.total, 200);
  assert.equal(r.month.truncated, true);
  assert.match(r.notes[0], /terpotong/);
});

test('monthFromEvents: satuan "commit" hanya bila setiap push membawa jumlah commit; tanpa jumlah (API sekarang) satu push = 1 dan satuannya "push"', () => {
  const sized = monthFromEvents([pushEvent('2026-12-17T10:00:00Z', 4), pushEvent('2026-12-18T01:00:00Z', 2)], NOW, 'u');
  assert.equal(sized.commitUnit, 'commit');
  assert.equal(sized.kinds.commits, 6);
  const plain = monthFromEvents([pushEventNoCount('2026-12-17T10:00:00Z'), pushEventNoCount('2026-12-17T11:00:00Z'), pushEventNoCount('2026-12-18T01:00:00Z')], NOW, 'u');
  assert.equal(plain.commitUnit, 'push');
  assert.equal(plain.kinds.commits, 3, 'tiap push dihitung 1');
  assert.equal(plain.total, 3);
  const mixed = monthFromEvents([pushEvent('2026-12-17T10:00:00Z', 4), pushEventNoCount('2026-12-18T01:00:00Z')], NOW, 'u');
  assert.equal(mixed.commitUnit, 'push', 'campuran tidak boleh disebut commit');
  assert.equal(monthFromEvents([prEvent('2026-12-17T10:00:00Z')], NOW, 'u').commitUnit, 'push', 'tanpa push sama sekali: label aman untuk sumber peristiwa');
  assert.equal(monthFromEvents([{ type: 'PushEvent', created_at: '2026-12-17T10:00:00Z', repo: { name: 'u/a' }, payload: { commits: [{}, {}, {}] } }], NOW, 'u').commitUnit, 'commit', 'daftar commits juga dianggap membawa jumlah');
  assert.equal(monthFromEvents([{ type: 'PushEvent', created_at: '2026-12-17T10:00:00Z', repo: { name: 'u/a' }, payload: { size: null } }], NOW, 'u').commitUnit, 'push', 'size null bukan jumlah commit');
  assert.equal(monthFromGraphql({}, NOW, 'u').commitUnit, 'commit', 'kalender kontribusi selalu menghitung commit sungguhan');
});
