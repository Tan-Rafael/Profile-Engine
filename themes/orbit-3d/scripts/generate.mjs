#!/usr/bin/env node
/**
 * Membuat ulang aset README profil (gambar SVG gelap/terang) dan mengisi daerah otomatis di README.md
 * dari data publik GitHub. Dijalankan terjadwal oleh .github/workflows/update-profile.yml, atau manual.
 *
 *   node scripts/generate.mjs                  # ambil data, tulis aset + README bila berubah
 *   node scripts/generate.mjs --empty          # tanpa jaringan: aset berstatus "belum ada data"
 *   node scripts/generate.mjs --check          # tidak menulis; keluar 1 bila ada yang akan berubah
 *   opsi lain: --config <berkas>  --api-base <url>  --strict
 *
 * Token (opsional) hanya dari variabel lingkungan GITHUB_TOKEN atau GH_TOKEN (otomatis ada di GitHub Actions); tidak pernah
 * dari argumen, tidak pernah dicetak atau ditulis. Kegagalan sementara (jaringan, batas laju) tidak merusak profil: aset
 * lama dipertahankan. Pengguna yang tidak ditemukan selalu gagal. --strict menggagalkan semua kegagalan.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { aggregateLanguages, fetchProfileData, GhError, orderRepos, visibleRepos } from './lib/github.mjs';
import { applyReadme, safeHttps } from './lib/readme.mjs';
import { buildAssets, staleAssets } from './lib/svg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(here, '..');

/** Membaca dan memeriksa profile.config.json. Melempar Error berpesan jelas bila salah. */
export function loadConfig(file) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`Tidak bisa membaca ${file}: ${e instanceof Error ? e.message : e}`);
  }
  const fail = (m) => {
    throw new Error(`profile.config.json: ${m}`);
  };
  if (typeof raw.handle !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(raw.handle)) fail('"handle" harus username GitHub yang valid');
  if (typeof raw.name !== 'string' || !raw.name.trim()) fail('"name" wajib diisi');
  if (typeof raw.tagline?.id !== 'string') fail('"tagline.id" wajib berupa teks');
  const weeks = raw.weeks ?? 12;
  if (!Number.isInteger(weeks) || weeks < 4 || weeks > 26) fail('"weeks" harus bilangan bulat 4 sampai 26');
  const maxProjects = raw.maxProjects ?? 6;
  if (!Number.isInteger(maxProjects) || maxProjects < 1 || maxProjects > 12) fail('"maxProjects" harus bilangan bulat 1 sampai 12');
  if (raw.portfolioUrl && !safeHttps(String(raw.portfolioUrl))) fail('"portfolioUrl" harus URL https:// tanpa spasi dan tanpa tanda kurung atau kutip (atau kosong)');
  for (const k of ['pinned', 'hiddenRepos', 'monthHiddenRepos']) if (raw[k] !== undefined && !(Array.isArray(raw[k]) && raw[k].every((x) => typeof x === 'string'))) fail(`"${k}" harus daftar teks`);
  if (raw.sections !== undefined && !(raw.sections && typeof raw.sections === 'object' && !Array.isArray(raw.sections) && Object.values(raw.sections).every((v) => typeof v === 'boolean'))) fail('"sections" harus objek berisi true/false (pulse, orbit, journey, stack, projects)');
  return { ...raw, weeks, maxProjects, pinned: raw.pinned ?? [], hiddenRepos: raw.hiddenRepos ?? [], includeArchived: Boolean(raw.includeArchived), sections: raw.sections ?? {} };
}

/** Daftar repo teratas 30 hari menyembunyikan monthHiddenRepos (bila tidak diisi: sama dengan hiddenRepos); total kontribusi tetap utuh. */
function monthWithoutHidden(month, hiddenRepos) {
  if (!month?.repos?.length) return month ?? null;
  const hide = new Set((hiddenRepos ?? []).map((h) => String(h).toLowerCase()));
  return { ...month, repos: month.repos.filter((r) => !hide.has(String(r.name).toLowerCase())) };
}

/** Data mentah -> bentuk yang dipakai pembangun SVG dan README. */
export function shape(cfg, raw) {
  const shown = visibleRepos(raw.repos, { hidden: cfg.hiddenRepos, includeArchived: cfg.includeArchived });
  return { now: raw.now ?? null, user: raw.user, repos: shown, projects: orderRepos(shown, cfg.pinned).slice(0, cfg.maxProjects), languages: aggregateLanguages(shown, { top: 5 }), activity: raw.activity, month: monthWithoutHidden(raw.month, cfg.monthHiddenRepos ?? cfg.hiddenRepos), notes: raw.notes };
}

export const EMPTY_DATA = { empty: true, now: null, user: null, repos: [], projects: [], languages: [], activity: null, month: null, notes: [] };

const alnum = (s) => String(s).replace(/[^A-Za-z0-9]/g, '');
const codePoint = (n) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ');
const unentity = (s) =>
  s
    .replace(/&#x([\da-f]+);/gi, (_, h) => codePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[n]);
/** Token terlihat di teks, termasuk bila tanda baca di-escape (mis. "_" menjadi "\_"), ditulis sebagai entitas HTML, atau dipisah spasi. */
export function leaksToken(text, token) {
  if (!token) return false;
  if (text.includes(token)) return true;
  const t = alnum(token);
  return t.length >= 16 && alnum(unentity(text)).includes(t);
}

function writeIfChanged(file, text) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}

/** Inti yang dipakai CLI dan uji. Mengembalikan { status, exitCode, changed, message }. */
export async function run(opts) {
  const root = path.resolve(opts.root ?? DEFAULT_ROOT);
  const cfg = loadConfig(path.resolve(root, opts.config ?? 'profile.config.json'));
  const readmePath = path.join(root, 'README.md');
  if (!fs.existsSync(readmePath)) throw new Error(`README.md tidak ada di ${root}`);

  let data = EMPTY_DATA;
  let status = 'empty';
  let note = '';
  let fatal = false;
  if (!opts.empty) {
    try {
      data = shape(cfg, await fetchProfileData({ user: cfg.handle, token: opts.token, apiBase: opts.apiBase, fetchFn: opts.fetchFn, now: opts.now, weeks: cfg.weeks }));
      status = 'live';
      if (data.notes.length) note = ` Catatan: ${data.notes.join('; ')}.`;
    } catch (e) {
      const kind = e instanceof GhError ? e.kind : 'network';
      fatal = Boolean(opts.strict) || kind === 'notfound';
      const hasAssets = fs.existsSync(path.join(root, 'assets/header-dark.svg'));
      const reason = e instanceof Error ? e.message : 'galat tak dikenal';
      if (fatal) return { status: 'failed', exitCode: 1, changed: [], message: `Gagal mengambil data GitHub untuk ${cfg.handle} (${kind}): ${reason}.` };
      if (hasAssets) return { status: 'kept', exitCode: 0, changed: [], message: `Gagal mengambil data GitHub (${kind}): ${reason}. Aset lama dipertahankan.` };
      note = ` Data GitHub gagal diambil (${kind}): ${reason}. Dibuat versi "belum ada data"; jalankan lagi nanti.`;
    }
  }

  const outputs = buildAssets(cfg, data);
  outputs['README.md'] = applyReadme(fs.readFileSync(readmePath, 'utf8'), cfg, data);
  if (opts.token) for (const [f, text] of Object.entries(outputs)) if (leaksToken(text, opts.token)) throw new Error(`Token muncul di ${f}; penulisan dibatalkan.`);

  const changed = [];
  for (const [rel, text] of Object.entries(outputs)) {
    const file = path.join(root, rel);
    const differs = !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text;
    if (!differs) continue;
    changed.push(rel);
    if (!opts.check) writeIfChanged(file, text);
  }
  // aset lama (bentuk sebelum panel animasi) dan panel yang dimatikan: hanya nama dari daftar tetap, tidak pernah dari masukan
  const removed = staleAssets(cfg).filter((rel) => !(rel in outputs) && fs.existsSync(path.join(root, rel)));
  if (!opts.check) for (const rel of removed) fs.rmSync(path.join(root, rel), { force: true });
  const touched = changed.length + removed.length;
  const verb = opts.check ? 'akan berubah' : 'diperbarui';
  const gone = removed.length ? `${changed.length ? ' ' : ''}${removed.length} berkas lama ${opts.check ? 'akan dihapus' : 'dihapus'}: ${removed.join(', ')}.` : '';
  const live = status === 'live' ? `Data ${cfg.handle}: ${data.repos.length} repo ditampilkan, ${data.languages.length} bahasa, ${data.activity.total} aktivitas (${cfg.weeks} minggu), ${data.month?.days?.length ? `${data.month.total} kontribusi (30 hari, sumber ${data.month.source})` : 'ringkasan 30 hari belum tersedia'}.` : status === 'empty' ? 'Mode "belum ada data".' : '';
  const message = `${live}${note} ${touched ? `${changed.length ? `${changed.length} berkas ${verb}: ${changed.join(', ')}.` : ''}${gone}` : 'Tidak ada perubahan.'}`.trim();
  return { status, exitCode: opts.check && touched ? 1 : 0, changed, removed, message };
}

export function parseArgs(argv, env) {
  const get = (f) => {
    const i = argv.indexOf(f);
    return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined;
  };
  return { config: get('--config'), apiBase: get('--api-base') ?? 'https://api.github.com', empty: argv.includes('--empty'), check: argv.includes('--check'), strict: argv.includes('--strict'), token: env.GITHUB_TOKEN || env.GH_TOKEN || undefined };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const r = await run(parseArgs(process.argv.slice(2), process.env));
    (r.exitCode === 0 ? console.log : console.error)(r.message);
    process.exit(r.exitCode);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
