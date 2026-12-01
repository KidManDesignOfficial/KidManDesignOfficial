import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ACCENTS, buildColors, type AccentId } from '../src/colors.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const accents = Object.keys(ACCENTS) as AccentId[];

test('Zemin renkleri önceki sürümlerin Klasik görünümüyle birebir aynı', () => {
  const light = buildColors('cay', false);
  const dark = buildColors('cay', true);
  assert.equal(light.background, '#F4F6F5');
  assert.equal(light.card, '#FFFFFF');
  assert.equal(light.primarySoft, '#e4ede7');
  assert.equal(dark.background, '#0F1311');
  assert.equal(dark.card, '#1A201C');
  assert.equal(dark.header, '#124626');
});

test('Her renk açık ve koyu görünümde okunur (WCAG AA)', () => {
  for (const accent of accents) {
    for (const isDark of [false, true]) {
      const c = buildColors(accent, isDark);
      const where = `${accent}/${isDark ? 'koyu' : 'açık'}`;
      assert.ok(contrast(c.text, c.background) >= 7, `${where}: metin/zemin`);
      assert.ok(contrast(c.text, c.card) >= 7, `${where}: metin/kart`);
      assert.ok(contrast(c.textMuted, c.card) >= 4.5, `${where}: soluk metin/kart ${contrast(c.textMuted, c.card).toFixed(2)}`);
      assert.ok(contrast(c.textMuted, c.background) >= 4.5, `${where}: soluk metin/zemin`);
      assert.ok(contrast(c.primary, c.card) >= 3, `${where}: vurgu/kart ${contrast(c.primary, c.card).toFixed(2)}`);
      assert.ok(contrast('#FFFFFF', c.header) >= 4.5, `${where}: üst çubuk yazısı`);
      assert.ok(contrast(c.text, c.primarySoft) >= 7, `${where}: metin/seçili satır`);
      assert.equal(c.isDark, isDark);
    }
  }
});

test('Tema seçimi kaldırıldı: Ayarlar’da yok, ayarlarda saklanmaz', () => {
  const settingsScreen = read('src/screens/SettingsScreen.tsx');
  assert.ok(!/>Tema</.test(settingsScreen), 'Ayarlar → Görünüm’de “Tema” başlığı yok');
  assert.ok(!/ThemeOption|PALETTE/.test(settingsScreen), 'tema seçeneği bileşeni yok');
  const theme = read('src/theme.tsx');
  assert.ok(!/^\s+palette:/m.test(theme), 'ayar modelinde palette alanı yok (eski kayıttaki değer düşer)');
  assert.ok(!/PALETTE|PaletteId/.test(read('src/colors.ts')), 'renk modülünde tema paletleri yok');
});
