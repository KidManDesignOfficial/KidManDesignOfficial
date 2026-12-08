// Yapılandırma eklentileri: üretilen Android projesine doğru ve tekrarlanabilir biçimde işlenir mi?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const services = require('../plugins/withoutUnusedServices.js');
const storage = require('../plugins/withAsyncStorageSize.js');
const plugins: unknown[] = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.plugins;

type Service = { $: Record<string, string> };
const manifest = () => ({
  manifest: {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
    application: [{ $: {}, service: [{ $: { 'android:name': 'expo.modules.notifications.service.ExpoFirebaseMessagingService' } }] as Service[] }],
  },
});

test('Kullanılmayan konum servisleri birleşik manifestten çıkarılır', () => {
  const out = services.apply(manifest());
  assert.equal(out.manifest.$['xmlns:tools'], 'http://schemas.android.com/tools');
  const list: Service[] = out.manifest.application[0].service;
  for (const name of services.REMOVE) {
    assert.ok(list.some((s) => s.$['android:name'] === name && s.$['tools:node'] === 'remove'), `${name} kaldırılır`);
  }
  // Uygulamanın kendi servislerine dokunulmaz.
  assert.ok(list.some((s) => s.$['android:name'].endsWith('ExpoFirebaseMessagingService') && !s.$['tools:node']));
  // İki kez uygulansa da yinelenen kayıt oluşmaz.
  assert.equal(services.apply(out).manifest.application[0].service.length, list.length);
  assert.throws(() => services.apply({ manifest: { $: {} } }), /<application> bulunamadı/);
});

test('AsyncStorage sınırı gradle.properties içine bir kez yazılır', () => {
  const base = [{ type: 'property', key: 'android.useAndroidX', value: 'true' }];
  const once = storage.apply(base);
  const twice = storage.apply(once);
  const hits = twice.filter((p: { key?: string }) => p.key === 'AsyncStorage_db_size_in_MB');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].value, '25');
  assert.ok(Number(hits[0].value) > 6, 'kütüphane varsayılanı (6 MB) yükseltilir');
  assert.ok(twice.some((p: { key?: string }) => p.key === 'android.useAndroidX'), 'diğer ayarlar korunur');
});

test('Eklentiler app.json içinde kayıtlı', () => {
  for (const p of ['./plugins/withReleaseSigning', './plugins/withoutUnusedServices', './plugins/withAsyncStorageSize']) {
    assert.ok(plugins.includes(p), `${p} app.json → plugins`);
  }
});
