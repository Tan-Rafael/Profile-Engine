import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, ago, clip, esc, fmtDay, fmtRange, n1, n2, pct, rng, wrapText } from '../lib/kit.mjs';
import { monthFromEvents } from '../lib/github.mjs';

test('fmtDay dan fmtRange: nama bulan Indonesia; tahun ditulis sekali bila satu tahun, dua kali bila melintasi tahun baru', () => {
  assert.equal(fmtDay('2026-01-05'), '5 Jan');
  assert.equal(fmtDay('2026-05-31'), '31 Mei');
  assert.equal(fmtDay('2026-08-01'), '1 Agu');
  assert.equal(fmtDay('2026-12-19'), '19 Des');
  assert.equal(fmtRange('2026-11-19', '2026-12-18'), '19 Nov – 18 Des 2026');
  assert.equal(fmtRange('2026-12-19', '2027-01-17'), '19 Des 2026 – 17 Jan 2027');
  assert.equal(fmtRange('2025-12-31', '2026-01-01'), '31 Des 2025 – 1 Jan 2026');
});

test('jendela 30 hari yang melintasi tahun baru tercermin di rentang yang ditampilkan', () => {
  const m = monthFromEvents([], Date.parse('2027-01-10T05:00:00Z'), 'u');
  assert.deepEqual([m.from, m.to], ['2026-12-12', '2027-01-10']);
  assert.equal(fmtRange(m.from, m.to), '12 Des 2026 – 10 Jan 2027');
});

test('ago: hari ini, hari (<14), minggu (<60 hari), bulan (<365), tahun; tanggal tak sah dan masa depan', () => {
  const now = Date.parse('2026-12-18T05:00:00Z');
  const at = (days) => new Date(now - days * DAY).toISOString();
  assert.equal(ago(new Date(now).toISOString(), now), 'hari ini');
  assert.equal(ago('2026-12-18T00:00:00Z', now), 'hari ini');
  assert.equal(ago('2026-12-17T23:59:59Z', now), '1d');
  assert.equal(ago(at(7), now), '7d');
  assert.equal(ago(at(13), now), '13d');
  assert.equal(ago(at(14), now), '2w');
  assert.equal(ago(at(59), now), '8w');
  assert.equal(ago(at(60), now), '2mo');
  assert.equal(ago(at(364), now), '12mo');
  assert.equal(ago(at(365), now), '1y');
  assert.equal(ago(at(800), now), '2y');
  assert.equal(ago('bukan-tanggal', now), '–');
  assert.equal(ago(new Date(now + 5 * DAY).toISOString(), now), 'hari ini', 'masa depan tidak menghasilkan angka negatif');
});

test('wrapText: baris tidak melebihi batas, urutan kata utuh, kata terlalu panjang dipotong dengan "…"', () => {
  const lines = wrapText('Belum ada repo publik untuk ditampilkan di sini sekarang juga', 20);
  assert.ok(lines.every((l) => l.length <= 20), lines.join(' | '));
  assert.equal(lines.join(' '), 'Belum ada repo publik untuk ditampilkan di sini sekarang juga');
  assert.deepEqual(wrapText('a b c', 3), ['a b', 'c']);
  assert.deepEqual(wrapText('a b c', 5), ['a b c']);
  assert.deepEqual(wrapText('x'.repeat(30), 10), [`${'x'.repeat(9)}…`]);
  assert.deepEqual(wrapText('', 10), []);
  assert.deepEqual(wrapText('   ', 10), []);
});

test('clip, esc, n1, n2, pct, rng: perilaku dasar yang dipakai semua panel', () => {
  assert.equal(clip('abcdef', 6), 'abcdef');
  assert.equal(clip('abcdefg', 6), 'abcde…');
  assert.equal(clip(12345, 3), '12…');
  assert.equal(esc(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(n1(1.25), '1.3');
  assert.equal(n1(2), '2');
  assert.equal(n2(1.005 + 0.0001), '1.01');
  assert.equal(pct(5, 20), 25);
  assert.equal(pct(1, 3), 33.333);
  const a = rng('benih');
  const b = rng('benih');
  const xs = Array.from({ length: 5 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b()), 'benih sama -> urutan sama');
  assert.ok(xs.every((v) => v >= 0 && v < 1));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, ((c) => () => c())(rng('lain'))));
});
