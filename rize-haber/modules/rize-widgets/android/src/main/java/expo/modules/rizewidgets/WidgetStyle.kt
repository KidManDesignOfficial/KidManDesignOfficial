package expo.modules.rizewidgets

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.util.TypedValue
import android.widget.RemoteViews

/**
 * Widget'ın renklerini ve yazı boyutlarını uygular.
 *
 * - Renkler uygulamanın temasından gelir (vurgu rengi, "Tek renk" düzeni). Tema "Sistem" ise
 *   Android 12+ telefonda iki renk birden verilir ve sistem, koyu moda geçildiği an doğru olanı seçer
 *   (`setColorInt`); daha eski sürümlerde widget çizildiği andaki mod kullanılır.
 * - Yazılar `sp` birimindedir, yani telefonun yazı boyutu ayarına uyar; üstüne uygulamadaki
 *   "Yazı boyutu" ayarı (Büyük / Çok büyük) da uygulanır.
 */
class WidgetStyle(context: Context, snapshot: Snapshot?) {
  private val theme: Theme = snapshot?.theme ?: DEFAULT_THEME
  private val scale: Float = snapshot?.textScale ?: 1f
  private val systemNight: Boolean =
    (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  /** Sistem moduna uyan çift renk kullanılabilir mi? */
  private val dual: Boolean = theme.mode == "system" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

  private val night: Boolean = when (theme.mode) {
    "dark" -> true
    "light" -> false
    else -> systemNight
  }

  /** Şu anki moddaki palet (çift renk desteklenmiyorsa ya da tek renk gerekiyorsa). */
  val palette: Palette get() = if (night) theme.dark else theme.light

  private fun apply(views: RemoteViews, id: Int, method: String, role: (Palette) -> Int) {
    if (dual && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorInt(id, method, role(theme.light), role(theme.dark))
    } else {
      views.setInt(id, method, role(palette))
    }
  }

  fun textColor(views: RemoteViews, id: Int, role: (Palette) -> Int) = apply(views, id, "setTextColor", role)

  /** Simge ya da arka plan şeklini (ImageView) renklendirir. */
  fun tint(views: RemoteViews, id: Int, role: (Palette) -> Int) = apply(views, id, "setColorFilter", role)

  fun background(views: RemoteViews, id: Int, role: (Palette) -> Int) = apply(views, id, "setBackgroundColor", role)

  /** Metin rengi + boyutu. */
  fun text(views: RemoteViews, id: Int, sp: Float, role: (Palette) -> Int) {
    views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp * scale)
    textColor(views, id, role)
  }

  /**
   * Metin rengi + boyutu; uygulamadaki yazı ölçeği en fazla [maxScale] kadar uygulanır. Dar sütunlara
   * sığması gereken kısa metinler (saat paneli, takım adları) için: taşıp sözcük ortasından bölünmesinler.
   */
  fun textMax(views: RemoteViews, id: Int, sp: Float, maxScale: Float, role: (Palette) -> Int) {
    views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp * minOf(scale, maxScale))
    textColor(views, id, role)
  }

  /** Yazı ölçeği büyüdükçe dar widget'ta daha az satır sığar. */
  val textScale: Float get() = scale

  companion object Roles {
    /**
     * Vurgunun yumuşak tonu: simge rozetleri ve düğme zeminleri (uygulamadaki seçili satır tonu gibi).
     * Kart zeminine karıştırılarak hesaplanır; açık/koyu ve tek renk düzeninde kendiliğinden uyar.
     */
    fun soft(p: Palette): Int = mix(p.accent, p.bg, if (isLight(p.bg)) 0.85f else 0.78f)

    /** Dolu zemin üzerindeki ikincil metin (ör. %88 opak beyaz). */
    fun onFillMuted(p: Palette): Int = (p.onFill and 0x00FFFFFF) or (0xE0 shl 24)

    /** Canlı maç etiketi: anlam taşıyan kırmızı; tek renk düzeninde de korunur. */
    val LIVE: Int = Color.parseColor("#D93636")

    fun mix(a: Int, b: Int, t: Float): Int {
      fun ch(x: Int, y: Int) = Math.round(x + (y - x) * t)
      return Color.rgb(ch(Color.red(a), Color.red(b)), ch(Color.green(a), Color.green(b)), ch(Color.blue(a), Color.blue(b)))
    }

    private fun isLight(c: Int): Boolean = (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) > 140

    /** Uygulama hiç açılmadıysa: Klasik palet, Çay Yeşili (src/colors.ts ile aynı; test/widgets.test.ts denetler). */
    val DEFAULT_THEME = Theme(
      mode = "system",
      light = Palette(
        bg = Color.parseColor("#FFFFFF"),
        text = Color.parseColor("#16201A"),
        muted = Color.parseColor("#5E6B63"),
        accent = Color.parseColor("#1B6B3A"),
        fill = Color.parseColor("#1B6B3A"),
        onFill = Color.WHITE,
        divider = Color.parseColor("#DCE3DE"),
      ),
      dark = Palette(
        bg = Color.parseColor("#1A201C"),
        text = Color.parseColor("#E8EDEA"),
        muted = Color.parseColor("#9AA79F"),
        accent = Color.parseColor("#4CAF73"),
        fill = Color.parseColor("#124626"),
        onFill = Color.WHITE,
        divider = Color.parseColor("#2C3530"),
      ),
    )
  }
}
