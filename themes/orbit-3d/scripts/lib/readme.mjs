// Mengisi daerah otomatis di README.md. Teks di luar penanda tidak pernah disentuh, jadi bebas disunting.
import { fmtRange } from './kit.mjs';
import { enabledPanels } from './svg.mjs';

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

const live = (data) => Boolean(data && !data.empty);
const link = (r) => {
  const href = safeHttps(r.url);
  return href ? `[${cell(r.name)}](${href})` : cell(r.name);
};
const starsOf = (data) => data.repos.reduce((s, r) => s + (r.fork ? 0 : r.stars), 0);

const pulseAlt = (data) => {
  const m = live(data) ? data.month : null;
  if (!m?.days?.length) return 'Monthly pulse (belum ada data)';
  const top = m.repos.slice(0, 3).map((r) => r.name);
  return `Monthly pulse: ${m.total} kontribusi dalam 30 hari terakhir (${fmtRange(m.from, m.to)})${top.length ? `; repo teratas ${top.join(', ')}` : ''}`;
};
const orbitAlt = (data) => (live(data) && data.projects.length ? `Repo orbit: ${data.projects.slice(0, 5).map((r) => r.name).join(', ')}` : 'Repo orbit (belum ada data)');
const journeyAlt = (data) => {
  if (!live(data) || !data.user?.createdAt) return 'Journey (belum ada data)';
  return `Journey: akun dibuat ${String(data.user.createdAt).slice(0, 7)}, ${data.projects.filter((r) => r.createdAt).slice(0, 5).length} repo ditampilkan sebagai cabang`;
};
const stackAlt = (data) => (live(data) ? `Stack: ${data.languages.length ? data.languages.map((l) => `${l.name} ${l.percent}%`).join(', ') : 'belum ada bahasa'}; ${data.user.publicRepos} public repos, ${starsOf(data)} stars, ${data.user.followers} followers` : 'Stack (belum ada data)');

/** Ringkasan 30 hari sebagai teks biasa (bisa dipilih dan dibaca pembaca layar) plus tabel repo teratas dengan tautan. */
export function renderMonthText(data) {
  const m = live(data) ? data.month : null;
  if (!m?.days?.length) return '';
  const k = m.kinds;
  const head = `**30 hari terakhir / Last 30 days** (${fmtRange(m.from, m.to)}): **${m.total}** kontribusi / contributions${k ? ` · ${k.commits} ${m.commitUnit === 'push' ? 'push' : 'commit'} · ${k.pullRequests} pull request · ${k.issues} issue · ${k.reviews} review` : ''}${m.restricted > 0 ? ` · termasuk ${m.restricted} kontribusi privat / incl. ${m.restricted} private` : ''}`;
  const out = [head];
  const repos = m.repos.slice(0, 5);
  if (repos.length) out.push(['| Repo teratas (30 hari) / Top repos (30 days) | Kontribusi / Contributions |', '|---|---:|', ...repos.map((r) => `| ${link(r)} | ${r.count} |`)].join('\n'));
  if (m.source === 'events') {
    const push = m.commitUnit === 'push';
    out.push(`_Sumber: peristiwa publik GitHub (maks. 90 hari, tanpa kontribusi privat${push ? '; satu push dihitung 1, bukan jumlah commit' : ''})${m.truncated ? '; hanya 300 peristiwa terbaru sehingga angka bisa kurang' : ''}. / Source: public events API${push ? ', one push counts as 1, not the number of commits' : ''}${m.truncated ? ', latest 300 events only' : ''}._`);
  }
  return out.join('\n\n');
}

/** Isi daerah `visuals`: denyut 30 hari + ringkasan teks, lalu stack. Journey ikut di sini hanya bila README tidak punya daerah `journey`. */
export function renderVisuals(cfg, data, { withJourney = false } = {}) {
  const on = enabledPanels(cfg);
  const parts = [];
  if (on.pulse) {
    parts.push(picture('pulse', pulseAlt(data)));
    const text = renderMonthText(data);
    if (text) parts.push(text);
  }
  if (withJourney && on.journey) parts.push(picture('journey', journeyAlt(data)));
  if (on.stack) parts.push(picture('stack', stackAlt(data)));
  return parts.join('\n\n');
}

export function renderProjects(cfg, data) {
  const on = enabledPanels(cfg);
  const parts = [];
  if (on.orbit) parts.push(picture('orbit', orbitAlt(data)));
  if (cfg.sections?.projects !== false) {
    const list = live(data) ? data.projects : [];
    if (!list.length) parts.push('_Belum ada repositori publik yang bisa ditampilkan. / No public repositories to show yet._');
    else {
      const rows = list.map((r) => `| ${link(r)} | ${cell(clip(String(r.description ?? ''), 140)) || '—'} | ${r.language ? cell(r.language) : '—'} | ${Number(r.stars) || 0} |`);
      parts.push(['| Proyek / Project | Deskripsi / Description | Bahasa / Language | ★ |', '|---|---|---|---:|', ...rows].join('\n'));
    }
  }
  return parts.join('\n\n');
}

/** Daerah `journey` (opsional di README). */
export function renderJourney(cfg, data) {
  return enabledPanels(cfg).journey ? picture('journey', journeyAlt(data)) : '';
}

export function renderLinks(cfg) {
  const url = safeHttps(String(cfg.portfolioUrl ?? '').trim());
  if (!url) return '';
  return `[**Buka portfolio 3D interaktif**](${url}) &nbsp;/&nbsp; [**Open my interactive 3D portfolio**](${url})`;
}

/**
 * Mengisi daerah otomatis. `links`, `visuals`, `projects` wajib ada; `journey` opsional (README lama tanpa daerah itu
 * tetap jalan: gambar journey ikut di `visuals`). Penanda `journey` yang rusak (hanya satu sisi) tetap menjadi galat jelas.
 */
export function applyReadme(text, cfg, data) {
  const m = marks('journey');
  const hasJourney = text.includes(m.start) || text.includes(m.end);
  let out = replaceRegion(text, 'links', renderLinks(cfg));
  out = replaceRegion(out, 'visuals', renderVisuals(cfg, data, { withJourney: !hasJourney }));
  out = replaceRegion(out, 'projects', renderProjects(cfg, data));
  if (hasJourney) out = replaceRegion(out, 'journey', renderJourney(cfg, data));
  return out;
}
