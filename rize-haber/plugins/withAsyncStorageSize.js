/**
 * Android'de AsyncStorage veritabanı sınırını 6 MB'tan 25 MB'a çıkarır.
 *
 * Uygulama çevrimdışı kullanım için haber, Rizespor (ESPN yanıtları), namaz vakti ve 3B harita verisini
 * saklar; bugünkü toplam ~2 MB'tır ve anahtar sayısı sabittir. Sınır dolarsa SQLite yazmaları sessizce
 * başarısız olur ve ayarlar da kaydedilemez; pay bırakmak için sınır yükseltilir (yalnızca üst sınırdır,
 * yer ayırmaz).
 */
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'AsyncStorage_db_size_in_MB';
const SIZE_MB = '25';

function apply(props) {
  const rest = props.filter((p) => !(p.type === 'property' && p.key === KEY));
  rest.push({ type: 'property', key: KEY, value: SIZE_MB });
  return rest;
}

module.exports = function withAsyncStorageSize(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = apply(cfg.modResults);
    return cfg;
  });
};

module.exports.apply = apply;
