// Alat bantu uji (bukan berkas uji: namanya tidak berakhiran .test.mjs). Hanya data rekaan untuk fixture;
// tidak ada isi yang ikut terbit ke profil.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shape } from '../generate.mjs';
import { fetchProfileData } from '../lib/github.mjs';

export const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DAY = 86400000;
/** Jumat 18 Des 2026 05:00 UTC; minggu itu dimulai Senin 14 Des. */
export const NOW = Date.parse('2026-12-18T05:00:00Z');

export const FIXTURE_CFG = {
  handle: 'fixture-user',
  name: 'Fixture Person',
  tagline: { id: 'Belajar Python', en: 'Learning Python' },
  portfolioUrl: '',
  pinned: [],
  hiddenRepos: [],
  includeArchived: false,
  maxProjects: 6,
  weeks: 12,
  sections: { pulse: true, orbit: true, journey: true, stack: true, projects: true },
};

/**
 * Templat README untuk uji. Sengaja ditanam di sini: tes dijalankan di Action sebelum generator, jadi hasilnya tidak
 * boleh bergantung pada README.md atau profile.config.json milik repo (yang bebas Anda ubah).
 */
export const FIXTURE_README = [
  '<div align="center">',
  '',
  '<picture>',
  '  <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg">',
  '  <img alt="Chen Cai Lian (@Tan-Rafael): Python, menuju AI Engineer" src="assets/header-light.svg" width="100%">',
  '</picture>',
  '',
  '</div>',
  '',
  '<!--',
  '  Bagian di antara penanda AUTO diisi otomatis oleh GitHub Actions dari data publik GitHub; jangan disunting di sana.',
  '  Teks lain di berkas ini bebas Anda ubah. Pengaturan ada di profile.config.json.',
  '-->',
  '',
  '## Halo, saya Chen Cai Lian',
  '',
  'Saya belajar dan membangun dengan **Python**, dengan cita-cita menjadi **AI Engineer**.',
  '',
  '<!-- AUTO:links:start -->',
  '<!-- AUTO:links:end -->',
  '',
  '**Tech:** Python',
  '',
  '## Denyut kontribusi / Contribution pulse',
  '',
  '<!-- AUTO:visuals:start -->',
  '<!-- AUTO:visuals:end -->',
  '',
  '## Proyek / Projects',
  '',
  '<!-- AUTO:projects:start -->',
  '<!-- AUTO:projects:end -->',
  '',
  '## Perjalanan / Journey',
  '',
  '<!-- AUTO:journey:start -->',
  '<!-- AUTO:journey:end -->',
  '',
  '## Temukan saya',
  '',
  '- GitHub: [@Tan-Rafael](https://github.com/Tan-Rafael)',
  '',
  '<details>',
  '<summary>English</summary>',
  '',
  "## Hi, I'm Chen Cai Lian",
  '',
  'I learn and build with **Python**, with the goal of becoming an **AI Engineer**.',
  '',
  '**Tech:** Python',
  '',
  'Find me on GitHub: [@Tan-Rafael](https://github.com/Tan-Rafael)',
  '',
  '</details>',
  '',
  '<sub>Gambar animasi, ringkasan 30 hari, dan tabel proyek diperbarui otomatis dari data publik GitHub. / Animated panels, the 30-day summary and the project table are refreshed automatically from public GitHub data.</sub>',
  '',
].join('\n');

export const rawUser = (over = {}) => ({ login: 'fixture-user', name: 'Fixture Person', followers: 2, following: 1, public_repos: 4, html_url: 'https://github.com/fixture-user', created_at: '2024-11-08T00:00:00Z', ...over });
export const rawRepo = (name, over = {}) => ({
  name,
  html_url: `https://github.com/fixture-user/${name}`,
  description: `Deskripsi ${name}`,
  language: 'Python',
  stargazers_count: 0,
  forks_count: 0,
  fork: false,
  archived: false,
  created_at: '2025-03-02T00:00:00Z',
  pushed_at: '2026-12-01T00:00:00Z',
  ...over,
});
export const pushEvent = (iso, size = 1, repo = 'fixture-user/a') => ({ type: 'PushEvent', created_at: iso, repo: { name: repo }, payload: { size } });
/** Bentuk PushEvent yang dikirim API publik GitHub sekarang: tanpa size, distinct_size, dan commits. */
export const pushEventNoCount = (iso, repo = 'fixture-user/a') => ({ type: 'PushEvent', created_at: iso, repo: { name: repo }, payload: { repository_id: 1, push_id: 2, ref: 'refs/heads/main', head: 'a'.repeat(40), before: 'b'.repeat(40) } });
export const prEvent = (iso, action = 'opened', repo = 'fixture-user/a') => ({ type: 'PullRequestEvent', created_at: iso, repo: { name: repo }, payload: { action } });
export const issueEvent = (iso, action = 'opened', repo = 'fixture-user/a') => ({ type: 'IssuesEvent', created_at: iso, repo: { name: repo }, payload: { action } });
export const reviewEvent = (iso, repo = 'fixture-user/a') => ({ type: 'PullRequestReviewEvent', created_at: iso, repo: { name: repo }, payload: { action: 'created' } });

/** Balasan GraphQL palsu bentuk akhir: alias span (kalender N minggu) dan month (ringkasan 30 hari). */
export function profileGraphql({ days = [], kinds = {}, byRepo = {}, restricted = 0, spanDays } = {}) {
  const cal = (d) => ({ contributionCalendar: { weeks: [{ contributionDays: d }] } });
  return {
    json: {
      data: {
        user: {
          span: cal(spanDays ?? days),
          month: {
            totalCommitContributions: kinds.commits ?? 0,
            totalIssueContributions: kinds.issues ?? 0,
            totalPullRequestContributions: kinds.pullRequests ?? 0,
            totalPullRequestReviewContributions: kinds.reviews ?? 0,
            restrictedContributionsCount: restricted,
            ...cal(days),
            commitContributionsByRepository: byRepo.commits ?? [],
            issueContributionsByRepository: byRepo.issues ?? [],
            pullRequestContributionsByRepository: byRepo.pullRequests ?? [],
            pullRequestReviewContributionsByRepository: byRepo.reviews ?? [],
          },
        },
      },
    },
  };
}

/** Penangan HTTP palsu yang meniru bagian API GitHub yang dipakai generator. */
export function githubHandler({ user = rawUser(), repos = [], events = [], graphql } = {}) {
  return (call) => {
    const u = new URL(call.url, 'http://placeholder.invalid');
    if (u.pathname === `/users/${user.login}`) return { json: user };
    if (u.pathname === `/users/${user.login}/repos`) {
      const page = Number(u.searchParams.get('page') ?? 1);
      return { json: repos.slice((page - 1) * 100, page * 100) };
    }
    if (u.pathname === `/users/${user.login}/events/public`) {
      const page = Number(u.searchParams.get('page') ?? 1);
      return { json: events.slice((page - 1) * 100, page * 100) };
    }
    if (u.pathname === '/graphql' && call.method === 'POST') return graphql ? graphql(call) : { status: 404, json: { message: 'Not Found' } };
    return { status: 404, json: { message: 'Not Found' } };
  };
}

/** fetch palsu: handler mengembalikan {status,json,raw,headers} atau melempar/mengembalikan Error. */
export function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const call = { url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body };
    calls.push(call);
    const r = handler(call);
    if (r instanceof Error) throw r;
    return new Response(r.raw ?? JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json', ...(r.headers ?? {}) } });
  };
  fn.calls = calls;
  return fn;
}

/** Data "hidup" berbentuk akhir (sama seperti yang dipakai generator) dari API palsu. */
export async function liveData(cfg, { user = rawUser(), repos = [], events = [], graphql, token } = {}) {
  const raw = await fetchProfileData({ user: user.login, token, apiBase: 'https://api.example.test', fetchFn: fakeFetch(githubHandler({ user, repos, events, graphql })), now: NOW, weeks: cfg.weeks });
  return shape(cfg, raw);
}

/** Server HTTP lokal sungguhan (untuk menguji CLI lewat proses terpisah). */
export async function startMockApi(handler) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const call = { method: req.method, url: req.url, headers: req.headers, body };
      calls.push(call);
      const r = handler(call) ?? { status: 404, json: { message: 'Not Found' } };
      res.writeHead(r.status ?? 200, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(r.raw ?? JSON.stringify(r.json ?? {}));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    calls,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections?.();
        server.close(() => ok());
      }),
  };
}

/** Skrip paket + README dan konfigurasi fixture di folder sementara, tanpa aset hasil generate. */
export function makeSandbox(cfgOverride = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-readme-'));
  const scriptsDir = path.join(PKG_ROOT, 'scripts');
  fs.cpSync(scriptsDir, path.join(root, 'scripts'), { recursive: true, filter: (src) => path.relative(scriptsDir, src).split(path.sep)[0] !== 'test' });
  fs.writeFileSync(path.join(root, 'README.md'), FIXTURE_README);
  fs.writeFileSync(path.join(root, 'profile.config.json'), `${JSON.stringify({ ...FIXTURE_CFG, ...cfgOverride }, null, 2)}\n`);
  return {
    root,
    read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8'),
    exists: (rel) => fs.existsSync(path.join(root, rel)),
    files: () => {
      const out = [];
      const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) walk(p);
          else out.push(path.relative(root, p));
        }
      };
      walk(root);
      return out;
    },
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

/** Menjalankan CLI sebagai proses terpisah (async: server tiruan hidup di proses ini). Lingkungan sengaja minimal. */
export function runCli(root, args = [], env = {}, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/generate.mjs'), ...args], { cwd: root, env: { PATH: process.env.PATH ?? '', ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`CLI melewati ${timeoutMs} ms\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

const ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/;

/** Pemeriksa XML minimal untuk SVG buatan generator: tag seimbang, atribut berkutip dan unik, entitas sah, satu akar. */
export function assertWellFormedSvg(svg, label = 'svg') {
  assert.ok(svg.startsWith('<svg '), `${label}: harus diawali <svg`);
  const tagRe = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[A-Za-z_:][\w:.-]*="[^"<]*")*)\s*(\/?)>/y;
  const stack = [];
  const ids = new Set();
  let i = 0;
  let closedRootAt = -1;
  while (i < svg.length) {
    if (svg[i] === '<') {
      tagRe.lastIndex = i;
      const m = tagRe.exec(svg);
      assert.ok(m, `${label}: tag tidak valid di posisi ${i}: ${svg.slice(i, i + 70)}`);
      const [all, close, name, attrs, self] = m;
      assert.ok(!ENTITY.test(attrs), `${label}: entitas tidak sah di atribut <${name}>`);
      const names = [...attrs.matchAll(/\s([A-Za-z_:][\w:.-]*)="/g)].map((x) => x[1]);
      assert.equal(new Set(names).size, names.length, `${label}: atribut ganda di <${name}>`);
      const id = /\sid="([^"]*)"/.exec(attrs)?.[1];
      if (id !== undefined) {
        assert.ok(!ids.has(id), `${label}: id ganda "${id}"`);
        ids.add(id);
      }
      if (close) assert.equal(stack.pop(), name, `${label}: penutup </${name}> tidak cocok`);
      else if (!self) stack.push(name);
      i += all.length;
      if (!stack.length && closedRootAt < 0) closedRootAt = i;
      if (!close && !self && name === 'style') {
        const end = svg.indexOf('</style>', i);
        assert.ok(end > -1, `${label}: <style> tidak ditutup`);
        assert.ok(!svg.slice(i, end).includes('<'), `${label}: "<" di dalam <style>`);
        i = end;
      }
    } else {
      const next = svg.indexOf('<', i);
      const text = svg.slice(i, next < 0 ? svg.length : next);
      if (closedRootAt >= 0 && i >= closedRootAt) assert.ok(!text.trim(), `${label}: teks setelah elemen akar`);
      assert.ok(!ENTITY.test(text), `${label}: "&" tanpa entitas di teks: ${text.slice(0, 60)}`);
      i = next < 0 ? svg.length : next;
    }
  }
  assert.equal(stack.length, 0, `${label}: tag belum ditutup: ${stack.join(',')}`);
  assert.ok(closedRootAt > 0, `${label}: akar tidak pernah ditutup`);
}

const lin = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
/** Rasio kontras WCAG antara dua warna #rrggbb. */
export const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

export const decodeEntities = (s) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[e]);
