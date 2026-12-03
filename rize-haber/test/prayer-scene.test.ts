// İmsakiye sahnesi: her vaktin göğü okunaklı (beyaz yazı), vakit → gökyüzü eşlemesi eksiksiz.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BACKDROPS } from '../src/backdrops.ts';
import { PRAYER_KEYS, epochOf } from '../src/prayer.ts';
import { BODY_BAND, LAMP, PRAYER_SKY, SKY_PHASES, clockPhase, phaseOf } from '../src/prayerScene.ts';
import { luminance } from '../src/weatherScene.ts';

function relLum(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}
const whiteContrast = (hex: string) => 1.05 / (relLum(hex) + 0.05);

test('her vaktin göğü: başlık gökyüzüyle kesintisiz, çerçeve ve gökyüzü beyaz yazıya uygun', () => {
  for (const phase of SKY_PHASES) {
    const s = PRAYER_SKY[phase];
    assert.equal(s.sky.length, s.stops.length, phase);
    assert.equal(s.chrome.header, s.sky[0], phase);
    for (const c of [s.chrome.header, s.chrome.footer]) {
      assert.ok(whiteContrast(c) >= 7, `${phase}: çerçeve ${c} beyaz yazıyla en az 7:1`);
      assert.ok(luminance(c) < 0.36, `${phase}: çerçeve koyu`);
    }
    for (const c of s.sky) assert.ok(whiteContrast(c) >= 4.5, `${phase}: gökyüzü ${c} en az 4.5:1`);
    // Her vakitte cami silueti var; sahur ve iftar vakitlerinde pencereleri yanar.
    const mosque = s.effects.find((e) => e.type === 'mosque');
    assert.ok(mosque && mosque.type === 'mosque', `${phase}: cami`);
    assert.equal(mosque.window === LAMP, ['seher', 'aksam', 'gece'].includes(phase), `${phase}: pencereler`);
    // Güneş ve hilal ilçe çiplerinin ardına düşmez; güneş çekirdeği yarı saydamdır.
    for (const e of s.effects) {
      const body = e.type === 'crescent' || (e.type === 'glow' && e.core);
      if (!body) continue;
      assert.ok(e.y >= BODY_BAND.min && e.y <= BODY_BAND.max, `${phase}: gök cismi ${e.y}`);
      if (e.type === 'glow') assert.match(e.core ?? '', /^rgba\(\d+,\d+,\d+,0\.[0-7]\d*\)$/, `${phase}: çekirdek yarı saydam`);
    }
  }
});

test('her vakit bir göğe eşlenir; altı vakit altı farklı gök', () => {
  const phases = PRAYER_KEYS.map(phaseOf);
  assert.equal(new Set(phases).size, 6);
  assert.deepEqual(new Set(phases), new Set(SKY_PHASES));
});

test('saate göre kaba gök (veri yokken): Türkiye saatiyle', () => {
  const at = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return clockPhase(epochOf('2026-12-03', h * 60 + m));
  };
  assert.equal(at('03:00'), 'gece');
  assert.equal(at('06:00'), 'seher');
  assert.equal(at('09:00'), 'sabah');
  assert.equal(at('13:00'), 'ogle');
  assert.equal(at('16:00'), 'ikindi');
  assert.equal(at('18:00'), 'aksam');
  assert.equal(at('22:00'), 'gece');
});

test('İmsakiye arka planları: özgün sahne vakit göğü, seher seçeneği aynı sahneyi kullanır', () => {
  const list = BACKDROPS.prayer;
  assert.equal(list[0].id, 'vakit');
  assert.equal(list.find((b) => b.id === 'seher')?.scene, PRAYER_SKY.seher);
  for (const b of list) {
    for (const e of b.scene?.effects ?? []) {
      if (e.type === 'mosque') assert.ok(e.size > 0 && e.size < 0.2 && e.base > 0.3 && e.base < 0.9, b.id);
      if (e.type === 'crescent') assert.ok(e.size >= 24 && e.size <= 96, b.id);
    }
  }
});
