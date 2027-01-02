// Orkestrator gambar README profil: lima panel animasi (hero, pulse, orbit, journey, stack), masing-masing versi gelap dan terang.
// Murni (data masuk, string keluar), tanpa dependensi. Batasan GitHub: gambar README dirender sebagai <img>, jadi tanpa skrip,
// tanpa font/gambar luar, hanya font sistem. Semua animasi memakai CSS di dalam SVG dan dimatikan oleh "kurangi gerakan".
import { heroSvg } from './hero.mjs';
import { THEMES, esc } from './kit.mjs';
import { journeySvg } from './journey.mjs';
import { orbitSvg } from './orbit.mjs';
import { pulseSvg } from './pulse.mjs';
import { stackSvg } from './stack.mjs';

export { THEMES, esc, heroSvg, journeySvg, orbitSvg, pulseSvg, stackSvg };

export const THEME_NAMES = ['dark', 'light'];

/** Panel yang aktif menurut cfg.sections. Kunci lama (stats/languages/activity) dipetakan ke `stack`, `projects` ke `orbit`. */
export function enabledPanels(cfg) {
  const s = cfg?.sections ?? {};
  const legacyOff = s.stats === false && s.languages === false && s.activity === false;
  return {
    pulse: s.pulse !== false,
    orbit: s.orbit === undefined ? s.projects !== false : s.orbit !== false,
    journey: s.journey !== false,
    stack: s.stack === undefined ? !legacyOff : s.stack !== false,
  };
}

/** Berkas aset bentuk lama (sebelum panel animasi) yang dihapus saat generate. */
export const LEGACY_ASSETS = ['stats', 'languages', 'activity'].flatMap((n) => THEME_NAMES.map((th) => `assets/${n}-${th}.svg`));

/** Semua aset yang dibuat: { 'assets/<nama>-<tema>.svg': teks SVG }. Header (hero) selalu ada. */
export function buildAssets(cfg, data) {
  const on = enabledPanels(cfg);
  const files = {};
  for (const theme of THEME_NAMES) {
    files[`assets/header-${theme}.svg`] = heroSvg(theme, cfg, data);
    if (on.pulse) files[`assets/pulse-${theme}.svg`] = pulseSvg(theme, data);
    if (on.orbit) files[`assets/orbit-${theme}.svg`] = orbitSvg(theme, cfg, data);
    if (on.journey) files[`assets/journey-${theme}.svg`] = journeySvg(theme, cfg, data);
    if (on.stack) files[`assets/stack-${theme}.svg`] = stackSvg(theme, data, cfg.weeks ?? 12);
  }
  return files;
}

/** Aset yang tidak lagi dibuat (bentuk lama dan panel yang dimatikan): boleh dihapus bila ada. Daftar tetap, bukan dari masukan. */
export function staleAssets(cfg) {
  const on = enabledPanels(cfg);
  const gone = [...LEGACY_ASSETS];
  for (const [name, enabled] of Object.entries(on)) if (!enabled) for (const th of THEME_NAMES) gone.push(`assets/${name}-${th}.svg`);
  return gone;
}
