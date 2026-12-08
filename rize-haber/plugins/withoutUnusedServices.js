/**
 * Kullanılmayan kütüphane servislerini birleşik Android manifestinden çıkarır.
 *
 * `expo-location`, arka plan konum görevi ve konum ön plan servisi için iki `<service>` bildirir
 * (`foregroundServiceType="location"`). Uygulama arka planda konum kullanmaz, konum izinleri pakette
 * engellidir (app.json → blockedPermissions) ve Keşfet sekmesi kapalıdır. Bu servisler pakette kalırsa
 * Play Console'un ön plan servisi / konum denetimlerinde gereksiz soru işareti doğurur; burada
 * `tools:node="remove"` ile kaldırılır. CI'daki "İzinleri listele" adımı sonucu denetler.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const REMOVE = [
  'expo.modules.location.services.LocationTaskService',
  'expo.modules.location.next.locationForegroundService.LocationForegroundService',
];

function apply(manifest) {
  manifest.manifest.$ = manifest.manifest.$ ?? {};
  manifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  const app = manifest.manifest.application?.[0];
  if (!app) throw new Error('withoutUnusedServices: <application> bulunamadı');
  app.service = app.service ?? [];
  for (const name of REMOVE) {
    if (app.service.some((s) => s.$?.['android:name'] === name)) continue;
    app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  }
  return manifest;
}

module.exports = function withoutUnusedServices(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = apply(cfg.modResults);
    return cfg;
  });
};

module.exports.apply = apply;
module.exports.REMOVE = REMOVE;
