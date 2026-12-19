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
export async function fetchProfileData({ user, token, apiBase = 'https://api.github.com', fetchFn = fetch, now = Date.now(), weeks = 12, maxPages = 2 }) {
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
  const notes = [];
  if (token) {
    try {
      const from = new Date(weekStart(now) - (weeks - 1) * 7 * DAY).toISOString();
      const query = 'query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}';
      const res = await fetchFn(`${base}/graphql`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { login: user, from, to: new Date(now).toISOString() } }) });
      if (!res.ok) throw new Error(`GraphQL ${res.status}`);
      const body = await res.json();
      const days = body?.data?.user?.contributionsCollection?.contributionCalendar?.weeks?.flatMap((w) => w.contributionDays) ?? [];
      if (days.length) activity = activityFromContributions(days, now, weeks);
      else notes.push('kalender kontribusi kosong');
    } catch (e) {
      notes.push(`kalender kontribusi gagal (${e instanceof Error ? e.message : 'tak dikenal'})`);
    }
  }
  if (!activity) {
    try {
      const events = await getJson(fetchFn, `${base}/users/${encodeURIComponent(user)}/events/public?per_page=100`, headers);
      activity = activityFromEvents(Array.isArray(events) ? events : [], now, weeks);
    } catch (e) {
      if (e instanceof GhError && e.kind === 'notfound') throw e;
      notes.push('peristiwa publik gagal diambil');
      activity = { weeks: new Array(weeks).fill(0), total: 0, source: 'none' };
    }
  }
  return {
    user: { login: u.login, name: u.name ?? null, followers: u.followers ?? 0, following: u.following ?? 0, publicRepos: u.public_repos ?? repos.length, url: u.html_url ?? `https://github.com/${u.login}` },
    repos: repos.map((r) => ({
      name: r.name,
      url: r.html_url,
      description: r.description ?? '',
      language: r.language ?? null,
      stars: r.stargazers_count ?? 0,
      forks: r.forks_count ?? 0,
      fork: Boolean(r.fork),
      archived: Boolean(r.archived),
      pushed_at: r.pushed_at ?? null,
    })),
    activity,
    notes,
  };
}
