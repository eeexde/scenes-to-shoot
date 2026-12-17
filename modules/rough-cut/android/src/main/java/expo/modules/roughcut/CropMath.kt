package expo.modules.roughcut

/** Pixel rectangle, right/bottom exclusive. Plain Kotlin so it is testable on the JVM. */
data class Rect(val left: Int, val top: Int, val right: Int, val bottom: Int) {
  val width: Int get() = right - left
  val height: Int get() = bottom - top
}

object CropMath {
  /**
   * Largest centered region of a srcW x srcH frame with the dstW:dstH aspect ratio. This is the
   * region Media3's Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP keeps before scaling to dstW x dstH.
   */
  fun centerCrop(srcW: Int, srcH: Int, dstW: Int = 1080, dstH: Int = 1920): Rect {
    require(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0) { "Sizes must be positive" }
    // Compare srcW/srcH with dstW/dstH without floating point.
    return if (srcW.toLong() * dstH > srcH.toLong() * dstW) {
      val w = (srcH.toLong() * dstW / dstH).toInt()
      val left = (srcW - w) / 2
      Rect(left, 0, left + w, srcH)
    } else {
      val h = (srcW.toLong() * dstH / dstW).toInt()
      val top = (srcH - h) / 2
      Rect(0, top, srcW, top + h)
    }
  }
}
