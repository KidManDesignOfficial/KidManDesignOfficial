package expo.modules.rizewidgets

import android.content.Context
import android.widget.RemoteViews

/**
 * Hava Durumu: seçili konumun anlık havası. Dokununca Hava sekmesi açılır.
 *
 * - Alçak ve dar (2×1): sıcaklık ve simge, altında durum (rw_weather_mini).
 * - Alçak ve geniş (4×1): simge · sıcaklık · durum ve konum tek satırda (rw_weather_small).
 * - 2×2 ve üstü: üstte konum ve durum simgesi, altta büyük sıcaklık, durum, en yüksek/düşük; yer varsa
 *   hissedilen ve yağış. Genişse sağda yarı saydam panelde önümüzdeki 4 zaman dilimi (rw_weather).
 * - Veri 3 saatten eskiyse alındığı an yazılır ("dün 14:05 verisi"): eski hava güncel sanılmasın.
 */
class WeatherWidgetProvider : BaseWidgetProvider() {
  override val kind = Kinds.WEATHER
  override val defaultSize = WidgetSize(110, 110)

  private val hourIds = listOf(
    Triple(R.id.rw_h0_time, R.id.rw_h0_icon, R.id.rw_h0_temp),
    Triple(R.id.rw_h1_time, R.id.rw_h1_icon, R.id.rw_h1_temp),
    Triple(R.id.rw_h2_time, R.id.rw_h2_icon, R.id.rw_h2_temp),
    Triple(R.id.rw_h3_time, R.id.rw_h3_icon, R.id.rw_h3_temp),
  )

  override fun build(context: Context, snapshot: Snapshot?, style: WidgetStyle, size: WidgetSize): RemoteViews {
    val small = size.height < 120 * style.textScale
    val mini = small && size.width < 230 * style.textScale
    val layout = when {
      mini -> R.layout.rw_weather_mini
      small -> R.layout.rw_weather_small
      else -> R.layout.rw_weather
    }
    val views = RemoteViews(context.packageName, layout)
    card(views, context, style, "weather", fill = true)
    val onFill: (Palette) -> Int = { it.onFill }
    val muted: (Palette) -> Int = WidgetStyle::onFillMuted
    style.tint(views, R.id.rw_icon, onFill)

    val w = snapshot?.weather
    val now = System.currentTimeMillis()
    val stale = w != null && now - w.savedAt > 3 * 3600_000L
    val savedNote = w?.let { "${TimeText.saved(it.savedAt, now)} verisi" }

    if (small) {
      style.text(views, R.id.rw_temp, if (mini) 32f else 36f, onFill)
      style.text(views, R.id.rw_label, if (mini) 13f else 14f, onFill)
      style.text(views, R.id.rw_place, 12f, muted)
      if (w == null) return empty(context, views)
      views.setTextViewText(R.id.rw_temp, w.temp)
      views.setImageViewResource(R.id.rw_icon, icon(w.icon))
      views.setTextViewText(R.id.rw_label, w.label)
      // Genişse konumun yanında en yüksek/düşük; veri eskiyse yerine alındığı an.
      val extra = if (stale) savedNote else if (size.width >= 250 * style.textScale) arrows(w.hiLo) else null
      views.setTextViewText(R.id.rw_place, listOfNotNull(w.place, extra).joinToString(" · "))
      views.setContentDescription(android.R.id.background, describe(w, emptyList(), stale, savedNote))
      return views
    }

    val compact = size.height < 160 * style.textScale
    style.tint(views, R.id.rw_place_icon, onFill)
    style.text(views, R.id.rw_place, 14f, onFill)
    style.text(views, R.id.rw_temp, if (compact) 42f else 50f, onFill)
    style.text(views, R.id.rw_label, 15f, onFill)
    style.text(views, R.id.rw_detail, 12f, muted)
    if (w == null) {
      visible(views, R.id.rw_hours, false)
      return empty(context, views)
    }

    views.setTextViewText(R.id.rw_place, w.place)
    views.setTextViewText(R.id.rw_temp, w.temp)
    views.setImageViewResource(R.id.rw_icon, icon(w.icon))
    views.setTextViewText(R.id.rw_label, w.label)
    // 1. satır en yüksek/düşük; yeterince yer varsa 2. satır hissedilen ve yağış (ya da verinin yaşı).
    val tall = size.height >= 170 * style.textScale
    val second = if (stale) savedNote else if (tall) w.detail.ifBlank { null } else null
    val lines = listOfNotNull(arrows(w.hiLo), second)
    views.setTextViewText(R.id.rw_detail, lines.joinToString("\n"))
    views.setInt(R.id.rw_detail, "setMaxLines", lines.size.coerceAtLeast(1))
    visible(views, R.id.rw_detail, lines.isNotEmpty())

    // Geniş widget: sağda 4 zaman dilimi.
    val wide = size.width >= 260 * style.textScale && w.hours.size >= hourIds.size
    visible(views, R.id.rw_hours, wide)
    if (wide) {
      hourIds.forEachIndexed { i, (time, image, temp) ->
        val h = w.hours[i]
        views.setTextViewText(time, h.time)
        views.setTextViewText(temp, h.temp)
        views.setImageViewResource(image, icon(h.icon))
        style.textMax(views, time, 12f, 1.1f, muted)
        style.textMax(views, temp, 15f, 1.15f, onFill)
        style.tint(views, image, onFill)
      }
    }
    views.setContentDescription(android.R.id.background, describe(w, if (wide) w.hours else emptyList(), stale, savedNote))
    return views
  }

  /** Veri yoksa: başlık ve "uygulamayı açın" yönlendirmesi (sıcaklık yerine boş çizgi gösterilmez). */
  private fun empty(context: Context, views: RemoteViews): RemoteViews {
    views.setImageViewResource(R.id.rw_icon, R.drawable.rw_ic_weather)
    views.setTextViewText(R.id.rw_place, context.getString(R.string.rw_weather_label))
    views.setTextViewText(R.id.rw_temp, "")
    visible(views, R.id.rw_temp, false)
    views.setTextViewText(R.id.rw_label, context.getString(R.string.rw_open_app))
    views.setInt(R.id.rw_label, "setMaxLines", 3)
    visible(views, R.id.rw_detail, false)
    views.setContentDescription(android.R.id.background, "${context.getString(R.string.rw_weather_label)}. ${context.getString(R.string.rw_open_app)}")
    return views
  }

  private fun describe(w: WeatherData, hours: List<Hour>, stale: Boolean, savedNote: String?): String {
    val next = if (hours.isEmpty()) "" else
      " Önümüzdeki saatler: " + hours.joinToString(", ") { "${it.time} ${it.temp.replace("°", " derece")}" } + "."
    val age = if (stale && savedNote != null) " Bu, $savedNote." else ""
    return "${w.a11y}$next$age Hava sekmesini açar."
  }

  /** "14° / 8°" → "↑14°  ↓8°" (en yüksek / en düşük). */
  private fun arrows(hiLo: String?): String? {
    val parts = hiLo?.split(" / ") ?: return null
    return if (parts.size == 2) "↑${parts[0]}  ↓${parts[1]}" else hiLo
  }

  private fun icon(name: String): Int = when (name) {
    "sunny" -> R.drawable.rw_ic_sunny
    "moon" -> R.drawable.rw_ic_moon
    "partly" -> R.drawable.rw_ic_partly
    "partly_night" -> R.drawable.rw_ic_partly_night
    "rain" -> R.drawable.rw_ic_rain
    "snow" -> R.drawable.rw_ic_snow
    "storm" -> R.drawable.rw_ic_storm
    else -> R.drawable.rw_ic_cloudy
  }
}
