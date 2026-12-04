package org.livepeer.app.design

import android.content.ContentValues
import android.content.Context
import android.os.Environment
import android.provider.MediaStore
import android.view.LayoutInflater
import android.widget.Toast
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.video.videoFrameMillis
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.livepeer.app.R

/** A video's opening frame, for a tile that has no still of it. The image loader keeps it, so a grid reads a file once. */
@Composable
fun VideoFrame(address: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val request = remember(address) { ImageRequest.Builder(context).data(absolute(address)).videoFrameMillis(100).build() }
    AsyncImage(model = request, contentDescription = null, contentScale = ContentScale.Crop, modifier = modifier)
}

/**
 * A video played where it sits, with the system's controls. It starts by itself, since it only appears once
 * someone has pressed Play, and stops when the app leaves the front or the tile leaves the screen. When
 * the phone's own decoder gives up on it, it is tried once more with Android's built-in one, which is slower
 * but plays what the first couldn't. One that still won't play says so and steps aside, so the Play button
 * is there to try again.
 */
@OptIn(UnstableApi::class)
@Composable
fun VideoStage(address: String, modifier: Modifier = Modifier, onEnded: () -> Unit = {}) {
    val context = LocalContext.current
    val ended by rememberUpdatedState(onEnded)
    var builtIn by remember(address) { mutableStateOf(false) }
    val player = remember(address, builtIn) {
        val decoders = MediaCodecSelector { type, secure, tunneling ->
            MediaCodecSelector.DEFAULT.getDecoderInfos(type, secure, tunneling).sortedByDescending { builtIn && it.softwareOnly }
        }
        ExoPlayer.Builder(context, DefaultRenderersFactory(context).setEnableDecoderFallback(true).setMediaCodecSelector(decoders)).build().apply {
            setMediaItem(MediaItem.fromUri(absolute(address)))
            playWhenReady = true
            prepare()
        }
    }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) ended()
            }

            override fun onPlayerError(error: PlaybackException) {
                if (!builtIn && error.errorCode in PlaybackException.ERROR_CODE_DECODER_INIT_FAILED..PlaybackException.ERROR_CODE_DECODING_RESOURCES_RECLAIMED) {
                    builtIn = true
                    return
                }
                Toast.makeText(context, "That video didn’t play. Try again.", Toast.LENGTH_SHORT).show()
                ended()
            }
        }
        player.addListener(listener)
        onDispose {
            player.removeListener(listener)
            player.release()
        }
    }
    LifecycleStartEffect(player) {
        onStopOrDispose { player.pause() }
    }
    AndroidView(
        factory = { LayoutInflater.from(it).inflate(R.layout.video_stage, null) as PlayerView },
        update = { it.player = player },
        modifier = modifier.background(Color.Black),
    )
}

/** The round button that starts a video, set on a shade so it reads over footage of any brightness. */
@Composable
fun PlayButton(modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(modifier.size(56.dp).pressable(round = true, onClick = onClick).semantics { contentDescription = "Play" }, contentAlignment = Alignment.Center) {
        Box(Modifier.size(48.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(28.dp))
        }
    }
}

/** The file's ending, from what the server says it is, or the usual one for its kind. */
fun mediaFileExtension(mimeType: String?, video: Boolean): String = when (mimeType?.substringBefore(';')?.trim()?.lowercase()) {
    "image/jpeg" -> "jpg"
    "image/png" -> "png"
    "image/webp" -> "webp"
    "video/quicktime" -> "mov"
    "video/mp4" -> "mp4"
    else -> if (video) "mp4" else "png"
}

/**
 * Puts a picture or a video someone made into the phone's own photos, in a folder with the app's name. The
 * system lets an app add files of its own there without being given permission to read anyone else's.
 * Answers whether it was saved; nothing is left behind when it wasn't.
 */
suspend fun saveToPhotos(context: Context, http: OkHttpClient, address: String, video: Boolean): Boolean = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    var entry: android.net.Uri? = null
    try {
        http.newCall(Request.Builder().url(absolute(address)).build()).execute().use { response ->
            if (!response.isSuccessful) return@withContext false
            val type = response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase()
            val ending = mediaFileExtension(type, video)
            val folder = context.getString(R.string.app_name)
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, "${context.getString(R.string.app_name)}-${System.currentTimeMillis()}.$ending")
                put(MediaStore.MediaColumns.MIME_TYPE, type?.takeIf { it.startsWith(if (video) "video/" else "image/") } ?: if (video) "video/mp4" else "image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${if (video) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES}/$folder")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val collection = if (video) MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) else MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            val made = resolver.insert(collection, values) ?: return@withContext false
            entry = made
            resolver.openOutputStream(made)?.use { out -> response.body.byteStream().copyTo(out) } ?: error("No way to write the file")
            // Shown to the person, and to other apps, only once it is whole.
            resolver.update(made, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            true
        }
    } catch (error: Exception) {
        entry?.let { resolver.delete(it, null, null) }
        false
    }
}
