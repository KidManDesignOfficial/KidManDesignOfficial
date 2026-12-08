package expo.modules.rizewidgets

import android.content.Context
import android.widget.RemoteViews
import java.util.Locale

/**
 * Çaykur Rizespor: canlı maç, yeni biten maçın skoru ya da sıradaki maç (src/widgets/snapshot.ts pickMatch).
 *
 * - 4×2 ve üstü: skor tabelası; takım rozetleri (baş harf, Rizespor dolu vurgu renginde), ortada saat ya
 *   da skor ve altında gün/dakika, en altta stat ya da sonuç. Canlı maçta sağ üstte kırmızı "CANLI".
 * - Alçak (4×1): rozet · takım · saat/skor · takım · rozet tek satırda (rw_rizespor_small).
 *
 * Durum yazısı her çizimde saate göre yeniden hesaplanır: başlama saati gelen maç "Başladı" olur;
 * canlı skor 20 dakikadan eskiyse "CANLI" yerine "Son durum" yazar (skor yanıltıcı biçimde güncel görünmez).
 */
class RizesporWidgetProvider : BaseWidgetProvider() {
  override val kind = Kinds.RIZESPOR
  override val defaultSize = WidgetSize(250, 110)

  override fun build(context: Context, snapshot: Snapshot?, style: WidgetStyle, size: WidgetSize): RemoteViews {
    val small = size.height < 120 * style.textScale
    val views = RemoteViews(context.packageName, if (small) R.layout.rw_rizespor_small else R.layout.rw_rizespor)
    card(views, context, style, "rizespor")
    header(views, style)
    style.text(views, R.id.rw_status, 12f) { it.muted }
    style.text(views, R.id.rw_live, 11f) { _ -> 0xFFFFFFFF.toInt() }
    // Takım adları dar sütunda sözcük ortasından bölünmesin: dar kartta küçük yazı, ölçek sınırlı.
    val narrow = size.width < 300 * style.textScale
    val nameSize = if (small) 13f else if (narrow) 12f else 13f
    val nameScale = if (small || narrow) 1.1f else 1.3f
    style.textMax(views, R.id.rw_home, nameSize, nameScale) { it.text }
    style.textMax(views, R.id.rw_away, nameSize, nameScale) { it.text }
    style.text(views, R.id.rw_center, if (small) 24f else 28f) { it.text }
    style.text(views, R.id.rw_center_sub, 12f) { it.accent }
    style.text(views, R.id.rw_sub, 12f) { it.muted }

    val m = snapshot?.rizespor
    visible(views, R.id.rw_score_row, m != null)
    visible(views, R.id.rw_sub, m != null && !small)
    visible(views, R.id.rw_empty, m == null)
    if (m == null) {
      views.setTextViewText(R.id.rw_status, "")
      views.setContentDescription(android.R.id.background, "Çaykur Rizespor. ${context.getString(R.string.rw_open_app)}")
      return views
    }

    val now = System.currentTimeMillis()
    val day = TimeText.day(m.kickoff, now)
    val clock = TimeText.clock(m.kickoff)
    var live = false
    val status: String
    val center: String
    val centerSub: String
    val sub: String
    val spoken: String
    when (m.state) {
      "in" -> {
        live = now - m.savedAt < 20 * 60_000
        status = if (live) "" else "Son durum"
        center = m.score ?: "–"
        centerSub = if (small && live) "CANLI · ${m.status}" else m.status
        sub = m.venue ?: "Güncel skor için dokunun"
        spoken = "${if (live) "Canlı maç" else "Son bilinen durum"}, ${m.status}: ${m.home} ${spokenScore(m.score)} ${m.away}."
      }
      "post" -> {
        status = "Maç sonu"
        center = m.score ?: "–"
        val result = when (m.result) {
          "G" -> "Galibiyet"
          "B" -> "Beraberlik"
          "M" -> "Mağlubiyet"
          else -> null
        }
        centerSub = if (small) listOfNotNull("MS", day).joinToString(" · ") else "MS"
        sub = listOfNotNull(day, result).joinToString(" · ")
        spoken = "Maç sonucu, $day: ${m.home} ${spokenScore(m.score)} ${m.away}.${result?.let { " $it." } ?: ""}"
      }
      else -> {
        // Saati açıklanmamış maç: kaynağın yer tutucu saati gösterilmez, geri sayım yapılmaz.
        val tbd = m.timeTbd
        val started = !tbd && now >= m.kickoff
        // Geri sayım yalnızca son 24 saatte; daha uzaksa gün zaten skor yerinde yazar ("Yarın", "Cmt 6 Ara").
        status = when {
          started -> "Başladı"
          !tbd && m.kickoff - now < 24 * 3600_000L -> "${TimeText.until(m.kickoff, now)} sonra"
          else -> ""
        }
        center = if (tbd) "—" else clock
        centerSub = if (started) "Başladı" else day
        sub = if (tbd) "Saat belli değil" else m.venue ?: day
        spoken = "Sıradaki maç: ${m.home} – ${m.away}, ${TimeText.dayLong(m.kickoff, now)}" +
          (if (tbd) ", saati henüz belli değil" else " saat $clock") +
          (m.venue?.let { ", $it" } ?: "") + "." + (if (started) " Maç başladı; skor için dokunun." else "")
      }
    }
    views.setTextViewText(R.id.rw_status, status)
    visible(views, R.id.rw_status, status.isNotEmpty())
    visible(views, R.id.rw_live, live)
    views.setTextViewText(R.id.rw_home, m.home)
    views.setTextViewText(R.id.rw_away, m.away)
    views.setTextViewText(R.id.rw_center, center)
    views.setTextViewText(R.id.rw_center_sub, centerSub)
    views.setTextViewText(R.id.rw_sub, sub)
    // Canlı maçta dakika anlam taşıyan kırmızıyla öne çıkar (tek renk düzeninde de).
    if (live) views.setTextColor(R.id.rw_center_sub, WidgetStyle.LIVE)

    // Rozetler: Rizespor dolu vurgu renginde, rakip yumuşak tonda.
    badge(views, style, R.id.rw_home_badge_bg, R.id.rw_home_badge, m.home, ours = m.rizesporHome, small = small)
    badge(views, style, R.id.rw_away_badge_bg, R.id.rw_away_badge, m.away, ours = !m.rizesporHome, small = small)

    views.setContentDescription(android.R.id.background, "Çaykur Rizespor. $spoken Rizespor sekmesini açar.")
    return views
  }

  private fun badge(views: RemoteViews, style: WidgetStyle, bg: Int, text: Int, team: String, ours: Boolean, small: Boolean) {
    views.setTextViewText(text, initial(team))
    if (ours) {
      style.tint(views, bg) { it.fill }
      style.text(views, text, if (small) 14f else 17f) { it.onFill }
    } else {
      style.tint(views, bg, WidgetStyle::soft)
      style.text(views, text, if (small) 14f else 17f) { it.accent }
    }
  }

  /**
   * Takımın ayırt edici sözcüğünün baş harfi: "Çaykur Rizespor" → R, "Trabzonspor" → T,
   * "İstanbul Başakşehir FK" → B (kısa ek ve sponsor adı yerine son anlamlı sözcük).
   */
  private fun initial(team: String): String {
    val words = team.split(' ').filter { it.isNotBlank() }
    val word = words.lastOrNull { it.length >= 3 } ?: words.firstOrNull() ?: return "?"
    return word.take(1).uppercase(Locale.forLanguageTag("tr"))
  }

  /** "2 – 1" → "2, 1" (ekran okuyucu tireyi "eksi" diye okumasın). */
  private fun spokenScore(score: String?): String = score?.replace(" – ", ", ") ?: ""
}
