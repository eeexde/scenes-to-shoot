package expo.modules.roughcut

import org.junit.Assert.assertEquals
import org.junit.Test

class CropMathTest {
  @Test
  fun landscape4kGivesCentered9by16Region() {
    val r = CropMath.centerCrop(3840, 2160)
    // Full height, width = 2160 * 9 / 16 = 1215, centered.
    assertEquals(Rect(1312, 0, 2527, 2160), r)
    // Centered to within a pixel (odd leftover 2625 px).
    assertEquals(r.left.toDouble(), (3840 - r.right).toDouble(), 1.0)
    assertEquals(9.0 / 16.0, r.width.toDouble() / r.height, 0.001)
  }

  @Test
  fun exact9by16IsFullFrame() {
    assertEquals(Rect(0, 0, 1080, 1920), CropMath.centerCrop(1080, 1920))
  }

  @Test
  fun tallerThan9by16CropsTopAndBottom() {
    // 1080x2400 -> height 1920, 240 off each edge.
    assertEquals(Rect(0, 240, 1080, 2160), CropMath.centerCrop(1080, 2400))
  }
}
