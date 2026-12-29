package expo.modules.ponto.camara

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.ExifInterface
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Câmara do NOTHING (CameraX): fotografia e vídeo, câmara de trás e da frente, flash (automático, ligado,
 * desligado) ou lanterna no vídeo, e grelha de terços. Devolve o ficheiro ao módulo NothingCamara
 * (CamaraModule.kt), que o entrega ao JavaScript. Fotografias reduzidas ao lado máximo pedido, com a rotação
 * aplicada. O vídeo só grava som se a app já tiver a autorização do microfone.
 *
 * Fica numa pasta de código à parte (src/camerax) porque precisa das bibliotecas do CameraX no build.gradle.
 */
class CamaraActivity : ComponentActivity() {
    companion object {
        const val EXTRA_MODE = "mode"
        const val EXTRA_FACING = "facing"
        const val EXTRA_GRID = "grid"
        const val EXTRA_VIDEO = "allowVideo"
        const val EXTRA_MAX_SIDE = "maxSide"
        const val EXTRA_QUALITY = "quality"
        const val RESULT_URI = "uri"
        const val RESULT_KIND = "kind"
        const val RESULT_W = "width"
        const val RESULT_H = "height"
        const val RESULT_DURATION = "duration"
        const val RESULT_ERROR = "error"
        private val RED = Color.parseColor("#E5322D")
    }

    private val io = Executors.newSingleThreadExecutor()
    private val ui = Handler(Looper.getMainLooper())
    private lateinit var previewView: PreviewView
    private lateinit var shutter: View
    private lateinit var flashBtn: TextView
    private lateinit var gridBtn: TextView
    private lateinit var modeBtn: TextView
    private lateinit var timerText: TextView
    private lateinit var grid: GridOverlay
    private var provider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var imageCapture: ImageCapture? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var recording: Recording? = null
    private var recordStart = 0L
    private var front = false
    private var video = false
    private var allowVideo = false
    private var flash = ImageCapture.FLASH_MODE_AUTO
    private var torch = false
    private var busy = false
    private var maxSide = 0
    private var quality = 88

    private val askCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) startCamera() else fail("sem-autorizacao")
    }

    private fun dp(v: Float) = (v * resources.displayMetrics.density).roundToInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        front = intent.getStringExtra(EXTRA_FACING) == "frente"
        allowVideo = intent.getBooleanExtra(EXTRA_VIDEO, false)
        video = allowVideo && intent.getStringExtra(EXTRA_MODE) == "video"
        maxSide = intent.getIntExtra(EXTRA_MAX_SIDE, 0).coerceIn(0, 8000)
        quality = intent.getIntExtra(EXTRA_QUALITY, 88).coerceIn(40, 100)
        setContentView(build(intent.getBooleanExtra(EXTRA_GRID, false)))
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startCamera()
        else askCamera.launch(Manifest.permission.CAMERA)
    }

    private fun label(text: String, desc: String, onClick: () -> Unit): TextView = TextView(this).apply {
        this.text = text
        contentDescription = desc
        textSize = 15f
        setTextColor(Color.WHITE)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        gravity = Gravity.CENTER
        val p = dp(12f)
        setPadding(p, dp(10f), p, dp(10f))
        minHeight = dp(44f)
        background = GradientDrawable().apply { cornerRadius = dp(22f).toFloat(); setColor(Color.parseColor("#66000000")) }
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    private fun build(gridOn: Boolean): View {
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        previewView = PreviewView(this).apply { scaleType = PreviewView.ScaleType.FILL_CENTER }
        root.addView(previewView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        grid = GridOverlay(this).apply { visibility = if (gridOn) View.VISIBLE else View.GONE }
        root.addView(grid, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12f), dp(36f), dp(12f), dp(8f))
        }
        top.addView(label("Fechar", "Fechar a câmara") { setResult(Activity.RESULT_CANCELED); finish() })
        top.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        flashBtn = label(flashText(), "Flash") { toggleFlash() }
        top.addView(flashBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(8f) })
        gridBtn = label("Grelha", "Grelha de terços") { grid.visibility = if (grid.visibility == View.VISIBLE) View.GONE else View.VISIBLE }
        top.addView(gridBtn)
        root.addView(top, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))

        timerText = TextView(this).apply {
            textSize = 16f
            setTextColor(Color.WHITE)
            visibility = View.GONE
            background = GradientDrawable().apply { cornerRadius = dp(14f).toFloat(); setColor(RED) }
            setPadding(dp(12f), dp(4f), dp(12f), dp(4f))
        }
        root.addView(timerText, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = dp(96f) })

        val bottom = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(20f), dp(12f), dp(20f), dp(40f))
        }
        modeBtn = label(if (video) "Vídeo" else "Foto", "Mudar entre fotografia e vídeo") { toggleMode() }
        modeBtn.visibility = if (allowVideo) View.VISIBLE else View.INVISIBLE
        bottom.addView(modeBtn, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        shutter = View(this).apply {
            contentDescription = if (video) "Gravar" else "Fotografar"
            isClickable = true
            isFocusable = true
            setOnClickListener { onShutter() }
        }
        paintShutter(false)
        bottom.addView(shutter, LinearLayout.LayoutParams(dp(76f), dp(76f)).apply { marginStart = dp(16f); marginEnd = dp(16f) })
        bottom.addView(label("Virar", "Trocar entre a câmara de trás e a da frente") { front = !front; bind() }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(bottom, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
        return root
    }

    private fun paintShutter(recordingNow: Boolean) {
        shutter.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(if (recordingNow || video) RED else Color.WHITE)
            setStroke(dp(4f), Color.parseColor("#CCFFFFFF"))
        }
        shutter.contentDescription = if (video) (if (recordingNow) "Parar a gravação" else "Gravar") else "Fotografar"
    }

    private fun flashText(): String = if (video) (if (torch) "Luz ligada" else "Luz desligada") else when (flash) {
        ImageCapture.FLASH_MODE_ON -> "Flash ligado"
        ImageCapture.FLASH_MODE_OFF -> "Flash desligado"
        else -> "Flash automático"
    }

    private fun toggleFlash() {
        if (video) {
            torch = !torch
            camera?.cameraControl?.enableTorch(torch)
        } else {
            flash = when (flash) {
                ImageCapture.FLASH_MODE_AUTO -> ImageCapture.FLASH_MODE_ON
                ImageCapture.FLASH_MODE_ON -> ImageCapture.FLASH_MODE_OFF
                else -> ImageCapture.FLASH_MODE_AUTO
            }
            imageCapture?.flashMode = flash
        }
        flashBtn.text = flashText()
    }

    private fun toggleMode() {
        if (recording != null || busy) return
        video = !video
        torch = false
        modeBtn.text = if (video) "Vídeo" else "Foto"
        flashBtn.text = flashText()
        paintShutter(false)
        bind()
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            try {
                provider = future.get()
                bind()
            } catch (e: Exception) {
                fail("sem-camara")
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun bind() {
        val p = provider ?: return
        val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
        try {
            p.unbindAll()
            camera = if (video) {
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.SD)))
                    .build()
                val vc = VideoCapture.withOutput(recorder)
                videoCapture = vc
                imageCapture = null
                p.bindToLifecycle(this, selector, preview, vc)
            } else {
                val ic = ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).setFlashMode(flash).build()
                imageCapture = ic
                videoCapture = null
                p.bindToLifecycle(this, selector, preview, ic)
            }
            if (video && torch) camera?.cameraControl?.enableTorch(true)
        } catch (e: Exception) {
            // Câmara da frente inexistente, por exemplo: volta à de trás.
            if (front) { front = false; bind() } else fail("sem-camara")
        }
    }

    private fun outFile(ext: String): File {
        val dir = File(cacheDir, "camara").apply { mkdirs() }
        return File(dir, "NOTHING_${System.currentTimeMillis()}.$ext")
    }

    private fun onShutter() {
        if (busy) return
        if (video) { if (recording == null) startRecording() else recording?.stop(); return }
        val ic = imageCapture ?: return
        busy = true
        shutter.alpha = 0.5f
        val file = outFile("jpg")
        val opts = ImageCapture.OutputFileOptions.Builder(file).build()
        ic.takePicture(opts, io, object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                val size = try { finishPhoto(file) } catch (e: Exception) { intArrayOf(0, 0) }
                ui.post { done(file, "foto", size[0], size[1], 0L) }
            }

            override fun onError(exc: ImageCaptureException) {
                ui.post { busy = false; shutter.alpha = 1f }
            }
        })
    }

    /** Aplica a rotação do EXIF e reduz ao lado máximo pedido. Devolve a largura e a altura finais. */
    private fun finishPhoto(file: File): IntArray {
        val exif = ExifInterface(file.absolutePath)
        val rot = when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        val w0 = bounds.outWidth
        val h0 = bounds.outHeight
        val longest = max(w0, h0)
        if ((maxSide <= 0 || longest <= maxSide) && rot == 0f) return if (rot == 90f || rot == 270f) intArrayOf(h0, w0) else intArrayOf(w0, h0)
        var sample = 1
        if (maxSide > 0) while (longest / (sample * 2) >= maxSide) sample *= 2
        val src = BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return intArrayOf(w0, h0)
        val k = if (maxSide > 0) minOf(1f, maxSide.toFloat() / max(src.width, src.height)) else 1f
        val m = Matrix().apply { postScale(k, k); if (rot != 0f) postRotate(rot) }
        val out = Bitmap.createBitmap(src, 0, 0, src.width, src.height, m, true)
        if (out !== src) src.recycle()
        FileOutputStream(file).use { out.compress(Bitmap.CompressFormat.JPEG, quality, it) }
        val size = intArrayOf(out.width, out.height)
        out.recycle()
        return size
    }

    private val tick = object : Runnable {
        override fun run() {
            if (recording == null) return
            val s = ((SystemClock.elapsedRealtime() - recordStart) / 1000).toInt()
            timerText.text = String.format("%d:%02d", s / 60, s % 60)
            ui.postDelayed(this, 500L)
        }
    }

    @SuppressLint("MissingPermission")
    private fun startRecording() {
        val vc = videoCapture ?: return
        val file = outFile("mp4")
        var pending = vc.output.prepareRecording(this, FileOutputOptions.Builder(file).build())
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) pending = pending.withAudioEnabled()
        recordStart = SystemClock.elapsedRealtime()
        recording = pending.start(ContextCompat.getMainExecutor(this)) { ev ->
            if (ev is VideoRecordEvent.Finalize) {
                val dur = (SystemClock.elapsedRealtime() - recordStart).coerceAtLeast(0L)
                recording = null
                timerText.visibility = View.GONE
                paintShutter(false)
                if (!ev.hasError() || file.length() > 0) done(file, "video", 0, 0, dur) else { busy = false }
            }
        }
        timerText.visibility = View.VISIBLE
        paintShutter(true)
        ui.post(tick)
    }

    private fun done(file: File, kind: String, w: Int, h: Int, duration: Long) {
        val data = Intent()
            .putExtra(RESULT_URI, Uri.fromFile(file).toString())
            .putExtra(RESULT_KIND, kind)
            .putExtra(RESULT_W, w)
            .putExtra(RESULT_H, h)
            .putExtra(RESULT_DURATION, duration)
        setResult(Activity.RESULT_OK, data)
        finish()
    }

    private fun fail(code: String) {
        setResult(Activity.RESULT_CANCELED, Intent().putExtra(RESULT_ERROR, code))
        finish()
    }

    override fun onDestroy() {
        try { recording?.stop() } catch (e: Exception) {}
        recording = null
        ui.removeCallbacksAndMessages(null)
        io.shutdown()
        super.onDestroy()
    }
}

/** Grelha de terços por cima da pré-visualização. */
class GridOverlay(ctx: Context) : View(ctx) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#80FFFFFF"); strokeWidth = ctx.resources.displayMetrics.density }
    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        for (i in 1..2) {
            canvas.drawLine(w * i / 3f, 0f, w * i / 3f, h, paint)
            canvas.drawLine(0f, h * i / 3f, w, h * i / 3f, paint)
        }
    }
}
