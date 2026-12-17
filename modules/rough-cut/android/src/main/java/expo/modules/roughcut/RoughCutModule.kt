package expo.modules.roughcut

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File

class SegmentRecord : Record {
  @Field var uri: String = ""
  @Field var startSec: Double = 0.0
  @Field var endSec: Double = 0.0
}

/** Mirrors the JS CutPlan (src/domain/cutPlan.ts). */
class CutPlanRecord : Record {
  @Field var segments: List<SegmentRecord> = emptyList()
  @Field var audio: String = "original"
  @Field var musicUri: String? = null
  @Field var width: Int = 1080
  @Field var height: Int = 1920
  @Field var fps: Int = 30
}

class RoughCutModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RoughCut")

    Events("onProgress")

    OnDestroy {
      mainHandler.post {
        transformer?.cancel()
        finish()
      }
    }

    // Transformer must be created and driven from a Looper thread; use the main looper.
    AsyncFunction("render") { plan: CutPlanRecord, outPath: String, promise: Promise ->
      if (transformer != null) {
        promise.reject("ERR_BUSY", "A video is already being rendered", null)
        return@AsyncFunction
      }
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "React context unavailable", null)
        return@AsyncFunction
      }
      val composition = try {
        buildComposition(plan)
      } catch (e: Exception) {
        promise.reject("ERR_PLAN", e.message ?: "Invalid cut plan", e)
        return@AsyncFunction
      }
      val path = outPath.removePrefix("file://")
      File(path).parentFile?.mkdirs()
      File(path).delete()

      val t = Transformer.Builder(context)
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            finish()
            sendEvent("onProgress", mapOf("fraction" to 1.0))
            promise.resolve("file://$path")
          }

          override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            finish()
            File(path).delete()
            promise.reject(
              "ERR_RENDER",
              "Render failed (${exportException.errorCodeName}): ${exportException.message}",
              exportException,
            )
          }
        })
        .build()
      transformer = t
      try {
        t.start(composition, path)
      } catch (e: Exception) {
        finish()
        promise.reject("ERR_RENDER", "Render failed to start: ${e.message}", e)
        return@AsyncFunction
      }
      sendEvent("onProgress", mapOf("fraction" to 0.0))
      mainHandler.postDelayed(pollProgress, PROGRESS_INTERVAL_MS)
    }.runOnQueue(Queues.MAIN)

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

  private val mainHandler = Handler(Looper.getMainLooper())
  private var transformer: Transformer? = null
  private val progressHolder = ProgressHolder()

  private val pollProgress: Runnable = object : Runnable {
    override fun run() {
      val t = transformer ?: return
      if (t.getProgress(progressHolder) == Transformer.PROGRESS_STATE_AVAILABLE) {
        sendEvent("onProgress", mapOf("fraction" to progressHolder.progress / 100.0))
      }
      mainHandler.postDelayed(this, PROGRESS_INTERVAL_MS)
    }
  }

  private fun finish() {
    mainHandler.removeCallbacks(pollProgress)
    transformer = null
  }

  private fun buildComposition(plan: CutPlanRecord): Composition {
    require(plan.segments.isNotEmpty()) { "Nothing to render: no shots have a chosen clip" }
    val music = plan.audio == "music"
    val musicUri = plan.musicUri
    require(!music || !musicUri.isNullOrEmpty()) { "Music audio needs a music file" }

    val videoEffects: List<Effect> = listOf(
      FrameDropEffect.createDefaultFrameDropEffect(plan.fps.toFloat()),
      Presentation.createForWidthAndHeight(plan.width, plan.height, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP),
    )
    val items = plan.segments.map { seg ->
      require(seg.endSec > seg.startSec) { "Empty segment for ${seg.uri}" }
      val mediaItem = MediaItem.Builder()
        .setUri(seg.uri)
        .setClippingConfiguration(
          MediaItem.ClippingConfiguration.Builder()
            .setStartPositionUs(toUs(seg.startSec))
            .setEndPositionUs(toUs(seg.endSec))
            .build(),
        )
        .build()
      EditedMediaItem.Builder(mediaItem)
        .setRemoveAudio(music)
        .setEffects(Effects(emptyList(), videoEffects))
        .build()
    }

    val videoTracks = if (music) setOf(C.TRACK_TYPE_VIDEO) else setOf(C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_AUDIO)
    // Declaring AUDIO here forces an audio track, so gallery clips without audio get silence.
    val clipSequence = EditedMediaItemSequence.Builder(videoTracks).addItems(items).build()
    val sequences = mutableListOf(clipSequence)
    if (music) {
      // A looping sequence repeats until the non-looping (clip) sequence ends, then is cut there.
      val musicItem = EditedMediaItem.Builder(MediaItem.fromUri(musicUri!!)).setRemoveVideo(true).build()
      sequences += EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
        .addItem(musicItem)
        .setIsLooping(true)
        .build()
    }
    return Composition.Builder(sequences)
      .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
      .build()
  }

  private fun toUs(sec: Double): Long = Math.round(sec * 1_000_000)

  private companion object {
    const val PROGRESS_INTERVAL_MS = 250L
  }
}
