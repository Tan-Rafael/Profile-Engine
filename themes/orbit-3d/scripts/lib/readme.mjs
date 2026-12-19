// Mengisi daerah otomatis di README.md. Teks di luar penanda tidak pernah disentuh, jadi bebas disunting.

const marks = (name) => ({ start: `<!-- AUTO:${name}:start -->`, end: `<!-- AUTO:${name}:end -->` });

export function replaceRegion(text, name, content) {
  const { start, end } = marks(name);
  const i = text.indexOf(start);
  const j = text.indexOf(end);
  if (i < 0 || j < 0 || j < i) throw new Error(`Penanda ${start} ... ${end} tidak ditemukan di README.md`);
  const body = String(content).trim();
  return `${text.slice(0, i + start.length)}\n${body ? `${body}\n` : ''}${text.slice(j)}`;
}

const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Teks bebas (mis. deskripsi repo) di dalam sel tabel: satu baris, pemformat Markdown di-escape, HTML dinetralkan. */
export const cell = (s) =>
  String(s)
    .replace(/\s+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'))
    .replace(/[\\`*_[\]~|]/g, (c) => `\\${c}`)
    .trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** Hanya URL https tanpa spasi dan tanda yang bisa memutus tautan Markdown; selain itu tidak dijadikan tautan. */
export const safeHttps = (u) => (typeof u === 'string' && /^https:\/\/[^\s<>"'`()\\[\]]+$/.test(u) ? u : null);

const picture = (name, alt) =>
  `<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/${name}-dark.svg"><img alt="${attr(alt)}" src="assets/${name}-light.svg" width="100%"></picture></p>`;

export function renderVisuals(cfg, data) {
  const empty = !data || data.empty;
  const parts = [];
  if (cfg.sections?.stats !== false) {
    const alt = empty ? 'GitHub stats (belum ada data)' : `GitHub stats: ${data.user.publicRepos} public repos, ${data.repos.reduce((s, r) => s + (r.fork ? 0 : r.stars), 0)} stars, ${data.user.followers} followers`;
    parts.push(picture('stats', alt));
  }
  if (cfg.sections?.languages !== false) parts.push(picture('languages', empty || !data.languages.length ? 'Languages (belum ada data)' : `Languages: ${data.languages.map((l) => `${l.name} ${l.percent}%`).join(', ')}`));
  if (cfg.sections?.activity !== false) parts.push(picture('activity', empty ? 'Activity (belum ada data)' : `Activity: ${data.activity.total} dalam ${cfg.weeks ?? 12} minggu`));
  return parts.join('\n');
}

export function renderProjects(cfg, data) {
  if (cfg.sections?.projects === false) return '';
  const list = data && !data.empty ? data.projects : [];
  if (!list.length) return '_Belum ada repositori publik yang bisa ditampilkan. / No public repositories to show yet._';
  const rows = list.map((r) => {
    const href = safeHttps(r.url);
    return `| ${href ? `[${cell(r.name)}](${href})` : cell(r.name)} | ${cell(clip(String(r.description ?? ''), 140)) || '—'} | ${r.language ? cell(r.language) : '—'} | ${Number(r.stars) || 0} |`;
  });
  return ['| Proyek / Project | Deskripsi / Description | Bahasa / Language | ★ |', '|---|---|---|---:|', ...rows].join('\n');
}

export function renderLinks(cfg) {
  const url = safeHttps(String(cfg.portfolioUrl ?? '').trim());
  if (!url) return '';
  return `[**Buka portfolio 3D interaktif**](${url}) &nbsp;/&nbsp; [**Open my interactive 3D portfolio**](${url})`;
}

export function applyReadme(text, cfg, data) {
  let out = replaceRegion(text, 'links', renderLinks(cfg));
  out = replaceRegion(out, 'visuals', renderVisuals(cfg, data));
  return replaceRegion(out, 'projects', renderProjects(cfg, data));
}
