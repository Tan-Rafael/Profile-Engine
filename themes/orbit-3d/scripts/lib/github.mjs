// Pengambilan dan pengolahan data publik GitHub. Nol dependensi: memakai fetch bawaan Node 22.

export class GhError extends Error {
  /** kind: notfound | ratelimit | http | network | parse */
  constructor(kind, message) {
    super(message);
    this.name = 'GhError';
    this.kind = kind;
  }
}

const DAY = 86400000;

/** Awal minggu (Senin 00:00 UTC) dari sebuah waktu. */
export const weekStart = (t) => {
  const d = new Date(t);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY;
};

/** Repo yang layak ditampilkan: bukan fork, bukan yang disembunyikan, arsip hanya bila diminta. */
export function visibleRepos(repos, { hidden = [], includeArchived = false } = {}) {
  const hide = new Set(hidden.map((h) => h.toLowerCase()));
  return repos.filter((r) => !r.fork && !hide.has(String(r.name).toLowerCase()) && (includeArchived || !r.archived));
}

/** Urutan tampil: yang di-pin lebih dulu (urutan dipertahankan), sisanya dari yang terakhir di-push. */
export function orderRepos(repos, pinned = []) {
  const pin = pinned.map((p) => p.toLowerCase());
  const rank = (r) => {
    const i = pin.indexOf(String(r.name).toLowerCase());
    return i < 0 ? Infinity : i;
  };
  return [...repos].sort((a, b) => rank(a) - rank(b) || Date.parse(b.pushed_at ?? 0) - Date.parse(a.pushed_at ?? 0) || String(a.name).localeCompare(String(b.name)));
}

/** Bahasa utama per repo (bukan byte kode): jumlah repo per bahasa, persen, dan sisanya digabung jadi "Lainnya". */
export function aggregateLanguages(repos, { top = 5 } = {}) {
  const counts = new Map();
  for (const r of repos) if (r.language) counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (!total) return [];
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const head = sorted.slice(0, top);
  const rest = sorted.slice(top).reduce((s, [, n]) => s + n, 0);
  const rows = head.map(([name, n]) => ({ name, count: n }));
  if (rest) rows.push({ name: 'Lainnya', count: rest, other: true });
  // persen bulat yang jumlahnya tepat 100 (metode sisa terbesar)
  const raw = rows.map((r) => (r.count / total) * 100);
  const floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  raw
    .map((v, i) => [v - Math.floor(v), i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => {
      if (left-- > 0) floor[i]++;
    });
  return rows.map((r, i) => ({ ...r, percent: floor[i] }));
}

const EVENT_WEIGHT = {
  PushEvent: (p) => Math.max(1, Number(p?.size ?? p?.commits?.length ?? 1) || 1),
  PullRequestEvent: () => 1,
  PullRequestReviewEvent: () => 1,
  PullRequestReviewCommentEvent: () => 1,
  IssuesEvent: () => 1,
  IssueCommentEvent: () => 1,
  CommitCommentEvent: () => 1,
};

function emptyWeeks(now, weeks) {
  const end = weekStart(now);
  return Array.from({ length: weeks }, (_, i) => end - (weeks - 1 - i) * 7 * DAY);
}

/** Aktivitas per minggu dari peristiwa publik (API hanya menyimpan sekitar 90 hari terakhir). */
export function activityFromEvents(events, now, weeks = 12) {
  const starts = emptyWeeks(now, weeks);
  const bins = new Array(weeks).fill(0);
  for (const e of events) {
    const w = EVENT_WEIGHT[e?.type];
    const t = Date.parse(e?.created_at);
    if (!w || Number.isNaN(t) || t > now) continue;
    const i = Math.floor((weekStart(t) - starts[0]) / (7 * DAY));
    if (i >= 0 && i < weeks) bins[i] += w(e.payload);
  }
  return { weeks: bins, total: bins.reduce((a, b) => a + b, 0), source: 'events' };
}

/** Aktivitas per minggu dari kalender kontribusi (GraphQL, perlu token). */
export function activityFromContributions(days, now, weeks = 12) {
  const starts = emptyWeeks(now, weeks);
  const bins = new Array(weeks).fill(0);
  for (const d of days) {
    // awal hari UTC: kontribusi "hari ini" ikut dihitung sejak hari itu dimulai, bukan baru setelah tengah hari
    const t = Date.parse(`${d.date}T00:00:00Z`);
    if (Number.isNaN(t) || t > now) continue;
    const i = Math.floor((weekStart(t) - starts[0]) / (7 * DAY));
    if (i >= 0 && i < weeks) bins[i] += Math.max(0, Number(d.contributionCount ?? d.count ?? 0) || 0);
  }
  return { weeks: bins, total: bins.reduce((a, b) => a + b, 0), source: 'contributions' };
}

/* ---------- ringkasan 30 hari terakhir ---------- */

const startOfDay = (t) => Math.floor(t / DAY) * DAY;
export const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
const num = (v) => Math.max(0, Math.trunc(Number(v) || 0));

/** 30 hari UTC berurutan yang berakhir pada hari `now` (inklusif). */
export function monthWindow(now, days = 30) {
  const end = startOfDay(now);
  const keys = Array.from({ length: days }, (_, i) => dayKey(end - (days - 1 - i) * DAY));
  return { from: keys[0], to: keys[days - 1], keys };
}

const REPO_FULL = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
/** Baris repo untuk ringkasan: repo milik sendiri tampil tanpa pemilik; URL selalu dibangun dari nama yang sudah divalidasi. */
function repoRow(full, count, login) {
  if (typeof full !== 'string' || !REPO_FULL.test(full) || !(count > 0)) return null;
  const [owner, name] = full.split('/');
  return { name: owner.toLowerCase() === String(login).toLowerCase() ? name : full, url: `https://github.com/${full}`, count };
}
const byCountThenName = (a, b) => b.count - a.count || a.name.localeCompare(b.name);

function emptyMonth(now, days, source = 'none') {
  const { from, to } = monthWindow(now, days);
  return { from, to, days: [], total: 0, kinds: null, commitUnit: 'commit', repos: [], restricted: 0, source, truncated: false };
}

/** Payload push menyebut jumlah commit? (API publik GitHub yang sekarang tidak lagi menyertakannya: hanya ada "ada push".) */
const pushHasCount = (p) => (p?.size != null && Number.isFinite(Number(p.size))) || Array.isArray(p?.commits);

/**
 * Ringkasan 30 hari dari peristiwa publik (cadangan tanpa token). Hanya peristiwa publik, maksimal 300 terakhir / 90 hari dari API.
 * `commitUnit` = 'commit' bila semua push membawa jumlah commit, selain itu 'push' (satu push dihitung 1) supaya label jujur.
 */
export function monthFromEvents(events, now, login, { days = 30, truncated = false } = {}) {
  const { from, to, keys } = monthWindow(now, days);
  const perDay = new Map(keys.map((k) => [k, 0]));
  const kinds = { commits: 0, pullRequests: 0, issues: 0, reviews: 0 };
  let counted = 0;
  let uncounted = 0;
  const perRepo = new Map();
  for (const e of events) {
    const w = EVENT_WEIGHT[e?.type];
    const t = Date.parse(e?.created_at);
    if (!w || Number.isNaN(t) || t > now) continue;
    const key = dayKey(t);
    if (!perDay.has(key)) continue;
    const n = w(e.payload);
    perDay.set(key, perDay.get(key) + n);
    if (e.type === 'PushEvent') {
      kinds.commits += n;
      if (pushHasCount(e.payload)) counted++;
      else uncounted++;
    } else if (e.type === 'PullRequestEvent' && e.payload?.action === 'opened') kinds.pullRequests += 1;
    else if (e.type === 'IssuesEvent' && e.payload?.action === 'opened') kinds.issues += 1;
    else if (e.type === 'PullRequestReviewEvent') kinds.reviews += 1;
    const full = e.repo?.name;
    if (typeof full === 'string') perRepo.set(full, (perRepo.get(full) ?? 0) + n);
  }
  const dayRows = keys.map((date) => ({ date, count: perDay.get(date) }));
  const repos = [...perRepo].map(([full, c]) => repoRow(full, c, login)).filter(Boolean).sort(byCountThenName).slice(0, 10);
  const commitUnit = counted > 0 && uncounted === 0 ? 'commit' : 'push';
  return { from, to, days: dayRows, total: dayRows.reduce((s, d) => s + d.count, 0), kinds, commitUnit, repos, restricted: 0, source: 'events', truncated };
}

const BY_REPO = ['commitContributionsByRepository', 'issueContributionsByRepository', 'pullRequestContributionsByRepository', 'pullRequestReviewContributionsByRepository'];

/** Ringkasan 30 hari dari satu contributionsCollection GraphQL. Repo privat tidak pernah ikut daftar. */
export function monthFromGraphql(col, now, login, { days = 30 } = {}) {
  const { from, to, keys } = monthWindow(now, days);
  const perDay = new Map(keys.map((k) => [k, 0]));
  for (const w of col?.contributionCalendar?.weeks ?? []) for (const d of w?.contributionDays ?? []) if (perDay.has(d?.date)) perDay.set(d.date, num(d.contributionCount));
  const dayRows = keys.map((date) => ({ date, count: perDay.get(date) }));
  const perRepo = new Map();
  for (const key of BY_REPO) {
    for (const x of Array.isArray(col?.[key]) ? col[key] : []) {
      const r = x?.repository;
      if (!r || r.isPrivate || typeof r.nameWithOwner !== 'string') continue;
      const c = x.contributions;
      // contributions komit = satu simpul per hari berkomit: jumlah komit ada di commitCount, bukan totalCount
      const n = Array.isArray(c?.nodes) && c.nodes.length ? c.nodes.reduce((s, y) => s + num(y?.commitCount ?? 1), 0) : num(c?.totalCount);
      perRepo.set(r.nameWithOwner, (perRepo.get(r.nameWithOwner) ?? 0) + n);
    }
  }
  const repos = [...perRepo].map(([full, c]) => repoRow(full, c, login)).filter(Boolean).sort(byCountThenName).slice(0, 10);
  const kinds = { commits: num(col?.totalCommitContributions), pullRequests: num(col?.totalPullRequestContributions), issues: num(col?.totalIssueContributions), reviews: num(col?.totalPullRequestReviewContributions) };
  return { from, to, days: dayRows, total: dayRows.reduce((s, d) => s + d.count, 0), kinds, commitUnit: 'commit', repos, restricted: num(col?.restrictedContributionsCount), source: 'contributions', truncated: false };
}

const REPO_SEL = 'repository{nameWithOwner isPrivate} contributions{totalCount}';
const CAL = 'contributionCalendar{weeks{contributionDays{date contributionCount}}}';
const MONTH_SEL = `totalCommitContributions totalIssueContributions totalPullRequestContributions totalPullRequestReviewContributions restrictedContributionsCount ${CAL} commitContributionsByRepository(maxRepositories:10){repository{nameWithOwner isPrivate} contributions(first:31){totalCount nodes{commitCount}}} issueContributionsByRepository(maxRepositories:10){${REPO_SEL}} pullRequestContributionsByRepository(maxRepositories:10){${REPO_SEL}} pullRequestReviewContributionsByRepository(maxRepositories:10){${REPO_SEL}}`;
/** Satu permintaan: kalender N minggu (span) + ringkasan 30 hari (month). Hanya membaca data publik profil. */
export const PROFILE_QUERY = `query($login:String!,$from:DateTime!,$mfrom:DateTime!,$to:DateTime!){user(login:$login){span:contributionsCollection(from:$from,to:$to){${CAL}} month:contributionsCollection(from:$mfrom,to:$to){${MONTH_SEL}}}}`;

/** Peristiwa publik sampai maxPages halaman. Halaman >1 yang gagal tidak menggagalkan: hasil ditandai terpotong. */
async function fetchEvents({ fetchFn, base, user, headers, now, days, maxPages = 3 }) {
  const items = [];
  let lastFull = false;
  for (let page = 1; page <= maxPages; page++) {
    let batch;
    try {
      batch = await getJson(fetchFn, `${base}/users/${encodeURIComponent(user)}/events/public?per_page=100&page=${page}`, headers);
    } catch (e) {
      // halaman >1 hanya diminta bila halaman sebelumnya penuh, jadi lastFull masih true di sini: hasil ditandai terpotong
      if (page === 1) throw e;
      break;
    }
    if (!Array.isArray(batch)) break;
    items.push(...batch);
    lastFull = batch.length >= 100;
    if (!lastFull) break;
  }
  const times = items.map((e) => Date.parse(e?.created_at)).filter((t) => !Number.isNaN(t));
  const windowStart = Date.parse(`${monthWindow(now, days).from}T00:00:00Z`);
  const truncated = lastFull && (!times.length || Math.min(...times) > windowStart);
  return { items, truncated };
}

const rateInfo = (res) => ({ remaining: res.headers.get('x-ratelimit-remaining'), reset: res.headers.get('x-ratelimit-reset') });

async function getJson(fetchFn, url, headers) {
  let res;
  try {
    res = await fetchFn(url, { headers });
  } catch (e) {
    throw new GhError('network', e instanceof Error ? e.message : 'jaringan gagal');
  }
  if (res.status === 404) throw new GhError('notfound', 'Pengguna tidak ditemukan');
  if (res.status === 429 || (res.status === 403 && rateInfo(res).remaining === '0')) throw new GhError('ratelimit', 'Batas laju API GitHub tercapai');
  if (!res.ok) throw new GhError('http', `API GitHub membalas ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new GhError('parse', 'Balasan API bukan JSON yang valid');
  }
}

/** Mengambil dan merangkum data publik satu pengguna. Token (opsional) hanya dikirim ke apiBase. */
export async function fetchProfileData({ user, token, apiBase = 'https://api.github.com', fetchFn = fetch, now = Date.now(), weeks = 12, maxPages = 2, monthDays = 30 }) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'profile-readme-generator' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const base = apiBase.replace(/\/+$/, '');
  const u = await getJson(fetchFn, `${base}/users/${encodeURIComponent(user)}`, headers);
  if (!u || typeof u.login !== 'string') throw new GhError('parse', 'Data pengguna tidak valid');

  const repos = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await getJson(fetchFn, `${base}/users/${encodeURIComponent(user)}/repos?per_page=100&sort=pushed&type=owner&page=${page}`, headers);
    if (!Array.isArray(batch)) throw new GhError('parse', 'Daftar repo tidak valid');
    repos.push(...batch);
    if (batch.length < 100) break;
  }

  let activity = null;
  let month = null;
  const notes = [];
  if (token) {
    try {
      const win = monthWindow(now, monthDays);
      const from = new Date(weekStart(now) - (weeks - 1) * 7 * DAY).toISOString();
      const res = await fetchFn(`${base}/graphql`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: PROFILE_QUERY, variables: { login: user, from, mfrom: `${win.from}T00:00:00Z`, to: new Date(now).toISOString() } }) });
      if (!res.ok) throw new Error(`GraphQL ${res.status}`);
      const body = await res.json();
      if (Array.isArray(body?.errors) && body.errors.length) throw new Error(`GraphQL: ${String(body.errors[0]?.message ?? 'galat').slice(0, 120)}`);
      const col = body?.data?.user;
      const days = col?.span?.contributionCalendar?.weeks?.flatMap((w) => w.contributionDays) ?? [];
      if (!days.length || !col?.month) notes.push('kalender kontribusi kosong');
      else {
        activity = activityFromContributions(days, now, weeks);
        month = monthFromGraphql(col.month, now, u.login, { days: monthDays });
      }
    } catch (e) {
      notes.push(`kalender kontribusi gagal (${e instanceof Error ? e.message : 'tak dikenal'})`);
    }
  }
  if (!activity || !month) {
    try {
      const ev = await fetchEvents({ fetchFn, base, user, headers, now, days: monthDays });
      activity = activityFromEvents(ev.items, now, weeks);
      month = monthFromEvents(ev.items, now, u.login, { days: monthDays, truncated: ev.truncated });
      if (ev.truncated) notes.push('peristiwa publik terpotong (hanya 300 terbaru), angka 30 hari bisa kurang dari sebenarnya');
    } catch (e) {
      if (e instanceof GhError && e.kind === 'notfound') throw e;
      notes.push('peristiwa publik gagal diambil');
      activity = { weeks: new Array(weeks).fill(0), total: 0, source: 'none' };
      month = emptyMonth(now, monthDays);
    }
  }
  return {
    now,
    user: { login: u.login, name: u.name ?? null, followers: u.followers ?? 0, following: u.following ?? 0, publicRepos: u.public_repos ?? repos.length, url: u.html_url ?? `https://github.com/${u.login}`, createdAt: u.created_at ?? null },
    repos: repos.map((r) => ({
      name: r.name,
      url: r.html_url,
      description: r.description ?? '',
      language: r.language ?? null,
      stars: r.stargazers_count ?? 0,
      forks: r.forks_count ?? 0,
      fork: Boolean(r.fork),
      archived: Boolean(r.archived),
      createdAt: r.created_at ?? null,
      pushed_at: r.pushed_at ?? null,
    })),
    activity,
    month,
    notes,
  };
}
