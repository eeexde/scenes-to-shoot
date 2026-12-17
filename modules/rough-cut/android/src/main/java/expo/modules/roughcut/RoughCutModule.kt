package expo.modules.roughcut

import android.media.MediaMetadataRetriever
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RoughCutModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RoughCut")

    AsyncFunction("probe") { uri: String ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_NO_CONTEXT", "React context unavailable", null)
      val retriever = MediaMetadataRetriever()
      try {
        val parsed = Uri.parse(uri)
        if (parsed.scheme == null || parsed.scheme == "file") {
          retriever.setDataSource(parsed.path ?: uri)
        } else {
          retriever.setDataSource(context, parsed)
        }
        fun num(key: Int): Double? = retriever.extractMetadata(key)?.toDoubleOrNull()

        val durationMs = num(MediaMetadataRetriever.METADATA_KEY_DURATION) ?: 0.0
        val rawW = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH) ?: 0.0
        val rawH = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT) ?: 0.0
        val rotation = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toInt() ?: 0
        val swap = rotation == 90 || rotation == 270
        val durationSec = durationMs / 1000.0

        val captureFps = num(MediaMetadataRetriever.METADATA_KEY_CAPTURE_FRAMERATE)
        val frameCount = num(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)
        val fps = when {
          captureFps != null && captureFps > 0 -> captureFps
          frameCount != null && frameCount > 0 && durationSec > 0 -> frameCount / durationSec
          else -> 30.0
        }

        mapOf(
          "durationSec" to durationSec,
          "width" to (if (swap) rawH else rawW),
          "height" to (if (swap) rawW else rawH),
          "fps" to fps,
        )
      } catch (e: CodedException) {
        throw e
      } catch (e: Exception) {
        throw CodedException("ERR_PROBE", "Could not probe $uri: ${e.message}", e)
      } finally {
        retriever.release()
      }
    }
  }
}
