package expo.modules.rizewidgets

import android.content.Context
import android.widget.RemoteViews

/**
 * Döviz, Altın ve Çay: dolar, euro, gram altın (TCMB + ons altın) ve yaş çay alım fiyatı.
 * Kart Ekonomi, çay satırı Çay sekmesini açar.
 *
 * - Dikey (2×2, 2×3): sembol rozetli satırlar yüksekliği eşit paylaşır; yer varsa 4. satır yaş çay.
 * - Geniş (4×1, 4×2): değerler ince ayraçlarla yan yana; yer varsa başlık ve altta yaş çay.
 */
class MarketsWidgetProvider : BaseWidgetProvider() {
  override val kind = Kinds.MARKETS
  override val defaultSize = WidgetSize(110, 110)

  private data class Cell(val root: Int, val badgeBox: Int, val badgeBg: Int, val badge: Int, val label: Int, val value: Int, val divider: Int?)

  private val cells = listOf(
    Cell(R.id.rw_m0, R.id.rw_m0_badge_box, R.id.rw_m0_badge_bg, R.id.rw_m0_badge, R.id.rw_m0_label, R.id.rw_m0_value, null),
    Cell(R.id.rw_m1, R.id.rw_m1_badge_box, R.id.rw_m1_badge_bg, R.id.rw_m1_badge, R.id.rw_m1_label, R.id.rw_m1_value, R.id.rw_m1_div),
    Cell(R.id.rw_m2, R.id.rw_m2_badge_box, R.id.rw_m2_badge_bg, R.id.rw_m2_badge, R.id.rw_m2_label, R.id.rw_m2_value, R.id.rw_m2_div),
  )

  override fun build(context: Context, snapshot: Snapshot?, style: WidgetStyle, size: WidgetSize): RemoteViews {
    val scale = style.textScale
    val wide = size.width >= 250 * scale && size.height < 200 * scale
    val views = RemoteViews(context.packageName, if (wide) R.layout.rw_markets_wide else R.layout.rw_markets)
    card(views, context, style, "economy")
    header(views, style)

    val m = snapshot?.markets
    val rows = m?.rows.orEmpty()
    visible(views, R.id.rw_rows, rows.isNotEmpty())
    visible(views, R.id.rw_empty, rows.isEmpty())
    if (m == null || rows.isEmpty()) {
      views.setTextViewText(R.id.rw_updated, "")
      visible(views, R.id.rw_tea, false)
      views.setContentDescription(android.R.id.background, "Piyasalar. ${context.getString(R.string.rw_open_app)}")
      return views
    }

    // Bülten tarihi (ör. "21 Kas"); yoksa verinin alındığı saat. Dar kartta yalnızca tarih sığar.
    val updated = m.date?.let { if (wide) "$it · TCMB" else it } ?: TimeText.saved(m.savedAt)
    views.setTextViewText(R.id.rw_updated, updated)
    visible(views, R.id.rw_updated, wide || size.width >= 165 * scale)
    // Geniş ve alçak (4×1) kartta başlık gizlenir; yalnızca değerler kalır.
    visible(views, R.id.rw_header, !wide || size.height >= 120 * scale)

    // Dar dikey kartta büyük yazıyla rozetler gizlenir; etiket ve değer tam sığar.
    val badges = wide || scale <= 1.05f || size.width >= 200 * scale
    visible(views, R.id.rw_tea_badge_box, badges)
    cells.forEachIndexed { i, c ->
      visible(views, c.badgeBox, badges)
      val row = rows.getOrNull(i)
      visible(views, c.root, row != null)
      c.divider?.let {
        visible(views, it, row != null)
        style.background(views, it) { p -> p.divider }
      }
      if (row == null) return@forEachIndexed
      views.setTextViewText(c.badge, symbol(row.code))
      // Dar dikey kartta "Gram altın" değere sığmaz: "Altın" (değer gram fiyatıdır; sesli okumada tam ad).
      val narrow = !wide && size.width < 200 * scale
      views.setTextViewText(c.label, if (narrow && row.code == "XAU") "Altın" else row.label)
      views.setTextViewText(c.value, row.value)
      style.tint(views, c.badgeBg, WidgetStyle::soft)
      style.text(views, c.badge, if (wide) 9f else 11f) { it.accent }
      style.text(views, c.label, if (wide) 12f else 13f) { it.muted }
      style.text(views, c.value, if (wide) 17f else 16f) { it.text }
    }

    // Yaş çay: dikeyde 4. satır, genişte alt satır; yalnızca yeterince yer varsa.
    val tea = m.tea?.let(::teaParts)
    val showTea = tea != null && size.height >= (if (wide) 150 else 170) * scale
    visible(views, R.id.rw_tea, showTea)
    if (showTea && tea != null) {
      // Dar kartta birim sığmaz: "35,00 ₺"; yer varsa "35,00 ₺/kg".
      val value = if (wide || size.width >= 200 * scale) tea.second else tea.second.removeSuffix("/kg")
      views.setTextViewText(R.id.rw_tea_label, "Yaş çay")
      views.setTextViewText(R.id.rw_tea_text, value)
      style.tint(views, R.id.rw_tea_badge_bg, WidgetStyle::soft)
      style.tint(views, R.id.rw_tea_icon) { it.accent }
      style.text(views, R.id.rw_tea_label, if (wide) 12f else 13f) { it.muted }
      style.text(views, R.id.rw_tea_text, if (wide) 13f else 16f) { it.text }
      views.setOnClickPendingIntent(R.id.rw_tea, Links.pending(context, requestCode(1), "tea"))
      views.setContentDescription(R.id.rw_tea, "${m.tea?.replace("₺/kg", "lira kilogram")}. Çay sekmesini açar.")
    }
    views.setContentDescription(android.R.id.background, "${m.a11y} Ekonomi sekmesini açar.")
    return views
  }

  /** Satır rozeti: para birimi sembolü; altın için kimyasal simgesi. */
  private fun symbol(code: String): String = when (code) {
    "USD" -> "$"
    "EUR" -> "€"
    "XAU" -> "Au"
    else -> code.take(2)
  }

  /** "2026 yaş çay: 35,00 ₺/kg" → ("2026 yaş çay", "35,00 ₺/kg"). */
  private fun teaParts(text: String): Pair<String, String>? {
    val i = text.indexOf(": ")
    return if (i > 0) text.substring(0, i) to text.substring(i + 2) else null
  }
}
