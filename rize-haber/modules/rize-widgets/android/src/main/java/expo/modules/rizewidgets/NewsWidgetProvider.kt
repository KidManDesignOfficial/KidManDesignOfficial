package expo.modules.rizewidgets

import android.content.Context
import android.widget.RemoteViews

/**
 * Son Haberler. Satıra dokununca o haber, başlığa dokununca Haberler sekmesi açılır.
 *
 * - Alçak (4×1): simge rozeti ve en yeni haber (rw_news_small).
 * - 4×2 ve üstü: başlık satırı ve yüksekliğe göre 1–4 haber; görünen satırlar yüksekliği eşit paylaşır,
 *   aralarında ince ayraç olur (rw_news). Her satırda kaynak vurgu renginde, yayın zamanı sağda.
 */
class NewsWidgetProvider : BaseWidgetProvider() {
  override val kind = Kinds.NEWS
  override val defaultSize = WidgetSize(250, 110)

  private val rows = listOf(
    Row(R.id.rw_n0, R.id.rw_n0_title, R.id.rw_n0_source, R.id.rw_n0_ago, null),
    Row(R.id.rw_n1, R.id.rw_n1_title, R.id.rw_n1_source, R.id.rw_n1_ago, R.id.rw_n1_div),
    Row(R.id.rw_n2, R.id.rw_n2_title, R.id.rw_n2_source, R.id.rw_n2_ago, R.id.rw_n2_div),
    Row(R.id.rw_n3, R.id.rw_n3_title, R.id.rw_n3_source, R.id.rw_n3_ago, R.id.rw_n3_div),
  )

  /**
   * Yüksekliğe sığan haber sayısı. RemoteViews metni ölçemez; başlığın kaç satır tutacağı genişlik ve
   * harf sayısından (14sp'de ortalama ~6.8dp/harf) tahmin edilir, satır yükseklikleri toplanır. Böylece
   * 2 satırlık başlıklar kaynak satırını kırpmaz, kısa başlıklarda ise daha çok haber sığar.
   */
  private fun fit(items: List<NewsRow>, size: WidgetSize, scale: Float): Int {
    val available = size.height - 52f // üst/alt boşluk + başlık satırı
    val perLine = ((size.width - 32) / (6.8f * scale)).coerceAtLeast(10f)
    var used = 0f
    var count = 0
    for (item in items.take(rows.size)) {
      val lines = if (item.title.length > perLine) 2 else 1
      val height = 13f + lines * 19.5f * scale + 3f + 16f * scale + 1f
      if (count > 0 && used + height > available) break
      used += height
      count++
    }
    return count.coerceAtLeast(1)
  }

  private data class Row(val root: Int, val title: Int, val source: Int, val ago: Int, val divider: Int?)

  override fun build(context: Context, snapshot: Snapshot?, style: WidgetStyle, size: WidgetSize): RemoteViews {
    val small = size.height < 110 * style.textScale
    val views = RemoteViews(context.packageName, if (small) R.layout.rw_news_small else R.layout.rw_news)
    card(views, context, style, "news")
    header(views, style)
    views.setOnClickPendingIntent(R.id.rw_header, Links.pending(context, requestCode(1), "news"))

    val news = snapshot?.news
    val items = news?.items.orEmpty()
    visible(views, R.id.rw_empty, items.isEmpty())
    visible(views, if (small) R.id.rw_n0 else R.id.rw_rows, items.isNotEmpty())
    if (news == null || items.isEmpty()) {
      views.setTextViewText(R.id.rw_updated, "")
      views.setContentDescription(R.id.rw_header, "Rize Haber. ${context.getString(R.string.rw_open_app)}")
      return views
    }
    val saved = TimeText.saved(news.savedAt)
    views.setTextViewText(R.id.rw_updated, saved)
    views.setContentDescription(R.id.rw_header, "Rize Haber, son haberler. Güncelleme $saved. Haberler sekmesini açar.")

    val count = if (small) 1 else fit(items, size, style.textScale)
    rows.forEachIndexed { i, row ->
      val show = i < count
      visible(views, row.root, show)
      row.divider?.let {
        visible(views, it, show)
        style.background(views, it) { p -> p.divider }
      }
      if (!show) return@forEachIndexed
      val item = items[i]
      val ago = item.publishedAt?.let { TimeText.ago(it) }
      views.setTextViewText(row.title, item.title)
      views.setTextViewText(row.source, item.source.ifBlank { "Rize Haber" })
      views.setTextViewText(row.ago, ago ?: "")
      visible(views, row.ago, ago != null)
      // Tek haber sığıyorsa başlık 3 satıra kadar uzayabilir; çok alçak tek satırlık düzende 1 satır.
      val lines = when {
        small -> if (size.height >= 76 * style.textScale) 2 else 1
        count == 1 && size.height >= 130 * style.textScale -> 3
        else -> 2
      }
      views.setInt(row.title, "setMaxLines", lines)
      style.text(views, row.title, 14f) { it.text }
      style.text(views, row.source, 12f) { it.accent }
      style.text(views, row.ago, 12f) { it.muted }
      views.setOnClickPendingIntent(row.root, Links.pending(context, requestCode(10 + i), "news", item.url))
      val meta = listOfNotNull(item.source.ifBlank { null }, ago).joinToString(", ")
      views.setContentDescription(row.root, "Haber: ${item.title}. $meta. Açmak için dokunun.")
    }
    return views
  }
}
