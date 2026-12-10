package uts.sdk.modules.camsQrScanner

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.SurfaceTexture
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.params.MeteringRectangle
import android.media.Image
import android.media.ImageReader
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Range
import android.util.Size
import android.util.TypedValue
import android.view.GestureDetector
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.dcloud.zxing2.BarcodeFormat
import com.dcloud.zxing2.BinaryBitmap
import com.dcloud.zxing2.DecodeHintType
import com.dcloud.zxing2.InvertedLuminanceSource
import com.dcloud.zxing2.PlanarYUVLuminanceSource
import com.dcloud.zxing2.ReaderException
import com.dcloud.zxing2.common.GlobalHistogramBinarizer
import com.dcloud.zxing2.common.HybridBinarizer
import com.dcloud.zxing2.qrcode.QRCodeReader
import io.dcloud.uts.UTSAndroid
import java.util.EnumMap
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * High-resolution native Android Camera2 QR scanner for Campusly.
 *
 * Parity with the H5 scanner (attendance-scan.vue):
 * - Selects the highest supported rear-camera YUV_420_888 resolution up to 4K UHD
 *   with automatic stream-tier fallback if a device rejects the top combination.
 * - Exposes real hardware zoom via CONTROL_ZOOM_RATIO (API 30+, engaging optical
 *   telephoto lenses on multi-camera phones) and SCALER_CROP_REGION (API 21-29).
 * - Supports pinch-to-zoom, double-tap zoom preset toggle, tap-to-focus, torch
 *   toggle, resolution badge, and right-side vertical reset / - / + zoom pill.
 * - Uses DCloud's bundled com.dcloud.zxing2 QRCodeReader (zero external Maven deps).
 */
object CamsCamera2QrScanner {
    private const val ERR_CANCELLED = 1001
    private const val ERR_UNAVAILABLE = 1002
    private const val ERR_PERMISSION = 1003
    private const val ERR_CAMERA = 1004
    private const val ERR_BUSY = 1005

    private const val DEFAULT_HINT =
        "Keep the whole QR inside the frame — it refreshes every few seconds."

    private val sessionLock = Any()
    @Volatile
    private var activeSession: ScannerSession? = null

    fun open(
        hint: String?,
        onSuccess: (String, String) -> Unit,
        onFail: (Int, String) -> Unit
    ) {
        val activity = UTSAndroid.getUniActivity()
        if (activity == null || activity.isFinishing || activity.isDestroyed) {
            onFail(ERR_UNAVAILABLE, "Native camera host activity is unavailable.")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        ) {
            onFail(ERR_PERMISSION, "Camera permission denied.")
            return
        }

        val resolvedHint = if (hint != null && hint.trim().isNotEmpty()) hint.trim() else DEFAULT_HINT

        activity.runOnUiThread {
            if (activity.isFinishing || activity.isDestroyed) {
                onFail(ERR_UNAVAILABLE, "Native camera host activity is unavailable.")
                return@runOnUiThread
            }
            val session = synchronized(sessionLock) {
                val existing = activeSession
                if (existing != null && existing.isOpen()) {
                    null
                } else {
                    val created = ScannerSession(activity, resolvedHint, onSuccess, onFail)
                    activeSession = created
                    created
                }
            }
            if (session == null) {
                onFail(ERR_BUSY, "Camera scanner is already open.")
                return@runOnUiThread
            }
            session.show()
        }
    }

    internal fun clearSession(session: ScannerSession) {
        synchronized(sessionLock) {
            if (activeSession === session) {
                activeSession = null
            }
        }
    }

    private data class StreamTier(
        val analysisSize: Size,
        val previewSize: Size
    )

    internal class ScannerSession(
        private val activity: Activity,
        private val hintText: String,
        private val onSuccess: (String, String) -> Unit,
        private val onFail: (Int, String) -> Unit
    ) {
        companion object {
            private const val ZOOM_STEP = 0.5f
            private const val MAX_EXPOSED_ZOOM = 10.0f
            private const val MAX_ANALYSIS_LONG_EDGE = 4096
            private const val MAX_ANALYSIS_SHORT_EDGE = 3072
            private const val MAX_FRAME_DURATION_NS = 75_000_000L // >= ~13.3 fps
        }

        private val mainHandler = Handler(Looper.getMainLooper())
        private val settled = AtomicBoolean(false)
        private val isDecoding = AtomicBoolean(false)
        private val isClosing = AtomicBoolean(false)

        private var dialog: Dialog? = null
        private var rootLayout: FrameLayout? = null
        private var textureView: TextureView? = null
        private var topBar: FrameLayout? = null
        private var resolutionChip: TextView? = null
        private var torchButton: ImageView? = null
        private var zoomPill: LinearLayout? = null
        private var zoomResetBtn: ImageView? = null
        private var zoomOutBtn: TextView? = null
        private var zoomValueText: TextView? = null
        private var zoomInBtn: TextView? = null
        private var hintPill: TextView? = null
        private var loadingOverlay: TextView? = null
        private var focusRingView: FocusRingView? = null

        private var cameraThread: HandlerThread? = null
        private var cameraHandler: Handler? = null
        private var decodeThread: HandlerThread? = null
        private var decodeHandler: Handler? = null

        private var cameraManager: CameraManager? = null
        private var cameraId: String? = null
        private var cameraCharacteristics: CameraCharacteristics? = null
        private var cameraDevice: CameraDevice? = null
        private var captureSession: CameraCaptureSession? = null
        private var previewRequestBuilder: CaptureRequest.Builder? = null
        private var imageReader: ImageReader? = null

        private var streamTiers: List<StreamTier> = emptyList()
        private var currentTierIndex = 0
        private var activePreviewSize: Size = Size(1920, 1080)
        private var activeAnalysisSize: Size = Size(1920, 1080)
        private var activeResolutionLabel: String = ""

        private var sensorOrientation = 90
        private var sensorActiveArray: Rect? = null
        private var useZoomRatioApi = false
        private var zoomMin = 1.0f
        private var zoomMax = 1.0f
        @Volatile
        private var currentZoom = 1.0f
        private var lastPresetZoom = 1.0f
        private var pinchStartZoom = 1.0f
        private var pinchScaleProduct = 1.0f
        private var isPinching = false

        private var hasFlash = false
        @Volatile
        private var torchEnabled = false
        private var maxAfRegions = 0
        private var afResetRunnable: Runnable? = null

        // Decoder state (accessed strictly on decodeThread)
        private val qrReader = QRCodeReader()
        private val baseDecodeHints: Map<DecodeHintType, Any> = EnumMap<DecodeHintType, Any>(DecodeHintType::class.java).apply {
            put(DecodeHintType.POSSIBLE_FORMATS, listOf(BarcodeFormat.QR_CODE))
            put(DecodeHintType.CHARACTER_SET, "UTF-8")
        }
        private val harderDecodeHints: Map<DecodeHintType, Any> = EnumMap<DecodeHintType, Any>(DecodeHintType::class.java).apply {
            put(DecodeHintType.POSSIBLE_FORMATS, listOf(BarcodeFormat.QR_CODE))
            put(DecodeHintType.CHARACTER_SET, "UTF-8")
            put(DecodeHintType.TRY_HARDER, true)
        }
        private var yBuffer = ByteArray(0)
        private var halfYBuffer = ByteArray(0)
        private var decodeFrameCount = 0

        private var pauseHook: (() -> Unit)? = null
        private var resumeHook: (() -> Unit)? = null
        private var destroyHook: (() -> Unit)? = null

        fun isOpen(): Boolean = !settled.get() && dialog?.isShowing == true

        fun show() {
            try {
                cameraManager = activity.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
                if (cameraManager == null) {
                    finishError(ERR_UNAVAILABLE, "Camera service is unavailable on this device.")
                    return
                }
                if (!selectRearCamera()) {
                    finishError(ERR_UNAVAILABLE, "No usable rear camera was found.")
                    return
                }

                startBackgroundThreads()
                registerLifecycleHooks()
                buildAndShowDialog()
            } catch (e: Throwable) {
                finishError(ERR_CAMERA, e.message ?: "Unable to initialize camera scanner.")
            }
        }

        private fun selectRearCamera(): Boolean {
            val manager = cameraManager ?: return false
            val ids = manager.cameraIdList
            if (ids.isEmpty()) return false

            var chosenId: String? = null
            var chosenChars: CameraCharacteristics? = null
            for (id in ids) {
                val chars = manager.getCameraCharacteristics(id)
                val facing = chars.get(CameraCharacteristics.LENS_FACING)
                if (facing == CameraCharacteristics.LENS_FACING_BACK) {
                    chosenId = id
                    chosenChars = chars
                    break
                }
            }
            if (chosenId == null) {
                chosenId = ids[0]
                chosenChars = manager.getCameraCharacteristics(chosenId)
            }

            cameraId = chosenId
            cameraCharacteristics = chosenChars
            val chars = chosenChars ?: return false

            sensorOrientation = chars.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
            sensorActiveArray = chars.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)
            hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            maxAfRegions = chars.get(CameraCharacteristics.CONTROL_MAX_REGIONS_AF) ?: 0

            configureZoomCapabilities(chars)
            streamTiers = buildStreamTiers(chars)
            if (streamTiers.isEmpty()) {
                return false
            }
            currentTierIndex = 0
            activeAnalysisSize = streamTiers[0].analysisSize
            activePreviewSize = streamTiers[0].previewSize
            return true
        }

        private fun configureZoomCapabilities(chars: CameraCharacteristics) {
            useZoomRatioApi = false
            zoomMin = 1.0f
            zoomMax = 1.0f
            currentZoom = 1.0f
            lastPresetZoom = 1.0f

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val range: Range<Float>? = chars.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)
                if (range != null && range.upper.isFinite() && range.upper > 1.0f) {
                    useZoomRatioApi = true
                    zoomMin = if (range.lower <= 1.0f) 1.0f else roundTenth(range.lower)
                    val cappedMax = min(range.upper, MAX_EXPOSED_ZOOM)
                    zoomMax = max(zoomMin, floorTenth(cappedMax))
                    currentZoom = zoomMin
                    return
                }
            }

            val maxDigital = chars.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: 1.0f
            if (maxDigital.isFinite() && maxDigital > 1.0f && sensorActiveArray != null) {
                useZoomRatioApi = false
                zoomMin = 1.0f
                zoomMax = max(1.0f, floorTenth(min(maxDigital, MAX_EXPOSED_ZOOM)))
                currentZoom = 1.0f
            }
        }

        private fun buildStreamTiers(chars: CameraCharacteristics): List<StreamTier> {
            val map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP) ?: return emptyList()
            val yuvSizes = map.getOutputSizes(android.graphics.ImageFormat.YUV_420_888)?.toList().orEmpty()
            val previewSizes = map.getOutputSizes(SurfaceTexture::class.java)?.toList().orEmpty()
            if (yuvSizes.isEmpty() || previewSizes.isEmpty()) return emptyList()

            val metrics = activity.resources.displayMetrics
            val screenLong = max(metrics.widthPixels, metrics.heightPixels)
            val screenShort = min(metrics.widthPixels, metrics.heightPixels)
            val previewMaxLong = max(screenLong, 1920)
            val previewMaxShort = max(screenShort, 1080)

            val boundedYuv = yuvSizes.filter { size ->
                val longEdge = max(size.width, size.height)
                val shortEdge = min(size.width, size.height)
                longEdge in 640..MAX_ANALYSIS_LONG_EDGE && shortEdge in 480..MAX_ANALYSIS_SHORT_EDGE
            }

            val fastBoundedYuv = boundedYuv.filter { size ->
                val minDuration = try {
                    map.getOutputMinFrameDuration(android.graphics.ImageFormat.YUV_420_888, size)
                } catch (_: Throwable) {
                    0L
                }
                minDuration <= 0L || minDuration <= MAX_FRAME_DURATION_NS
            }

            val analysisPool = when {
                fastBoundedYuv.isNotEmpty() -> fastBoundedYuv
                boundedYuv.isNotEmpty() -> boundedYuv
                else -> yuvSizes
            }.sortedWith(
                // Prefer true 4K UHD (3840x2160, matching web ideal 3840x2160 & native
                // 30fps 4K video ISP pipeline), then highest supported resolution downward.
                compareByDescending<Size> { it.width == 3840 && it.height == 2160 }
                    .thenByDescending { it.width.toLong() * it.height.toLong() }
                    .thenBy { ratioDistanceToCommon(it) }
            )

            // Build distinct descending resolution tiers so onConfigureFailed steps
            // down meaningfully (e.g. 4K UHD -> other max -> 1440p -> 1080p -> 720p).
            val selectedAnalysis = mutableListOf<Size>()
            val uhd4k = analysisPool.firstOrNull { it.width == 3840 && it.height == 2160 }
            if (uhd4k != null) {
                selectedAnalysis.add(uhd4k)
            }
            val bucketCaps = listOf(4096, 3840, 2600, 1920, 1280, 720)
            for (cap in bucketCaps) {
                val match = analysisPool.firstOrNull { size ->
                    max(size.width, size.height) <= cap &&
                        selectedAnalysis.none { it.width == size.width && it.height == size.height }
                }
                if (match != null) {
                    selectedAnalysis.add(match)
                }
            }
            if (selectedAnalysis.isEmpty()) {
                selectedAnalysis.add(analysisPool.first())
            }

            val tiers = mutableListOf<StreamTier>()
            for (analysis in selectedAnalysis) {
                val analysisRatio = analysis.width.toFloat() / analysis.height.toFloat()
                val previewCandidates = previewSizes.filter { p ->
                    val longEdge = max(p.width, p.height)
                    val shortEdge = min(p.width, p.height)
                    longEdge <= previewMaxLong && shortEdge <= previewMaxShort &&
                        longEdge <= max(analysis.width, analysis.height)
                }.ifEmpty {
                    previewSizes.filter { p ->
                        max(p.width, p.height) <= 1920 && min(p.width, p.height) <= 1080
                    }
                }.ifEmpty { previewSizes }

                // Prefer matching aspect ratio (within 6%) and highest preview clarity.
                val ratioMatched = previewCandidates.filter { p ->
                    val pr = p.width.toFloat() / p.height.toFloat()
                    abs(pr - analysisRatio) <= 0.06f
                }
                val bestPreview = (if (ratioMatched.isNotEmpty()) ratioMatched else previewCandidates)
                    .sortedWith(
                        compareBy<Size> { abs((it.width.toFloat() / it.height.toFloat()) - analysisRatio) }
                            .thenByDescending { it.width.toLong() * it.height.toLong() }
                    )
                    .first()

                tiers.add(StreamTier(analysis, bestPreview))
            }

            // Always include a conservative 720p/VGA fallback if not already present.
            val fallbackPreview = previewSizes
                .filter { max(it.width, it.height) <= 1280 }
                .maxByOrNull { it.width.toLong() * it.height.toLong() }
                ?: previewSizes.minByOrNull { it.width.toLong() * it.height.toLong() }
            val fallbackAnalysis = yuvSizes
                .filter { max(it.width, it.height) <= 1280 && max(it.width, it.height) >= 640 }
                .maxByOrNull { it.width.toLong() * it.height.toLong() }
                ?: yuvSizes.minByOrNull { it.width.toLong() * it.height.toLong() }

            if (fallbackAnalysis != null && fallbackPreview != null) {
                val exists = tiers.any {
                    it.analysisSize.width == fallbackAnalysis.width &&
                        it.analysisSize.height == fallbackAnalysis.height &&
                        it.previewSize.width == fallbackPreview.width &&
                        it.previewSize.height == fallbackPreview.height
                }
                if (!exists) {
                    tiers.add(StreamTier(fallbackAnalysis, fallbackPreview))
                }
            }

            return tiers
        }

        private fun ratioDistanceToCommon(size: Size): Float {
            val r = max(size.width, size.height).toFloat() / max(1, min(size.width, size.height)).toFloat()
            return min(abs(r - (16f / 9f)), abs(r - (4f / 3f)))
        }

        @SuppressLint("ClickableViewAccessibility")
        @Suppress("DEPRECATION")
        private fun buildAndShowDialog() {
            val dlg = Dialog(activity, android.R.style.Theme_Black_NoTitleBar)
            dlg.requestWindowFeature(Window.FEATURE_NO_TITLE)
            dlg.setCancelable(true)
            dlg.setCanceledOnTouchOutside(false)

            val root = FrameLayout(activity).apply {
                setBackgroundColor(Color.BLACK)
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            }

            val preview = TextureView(activity).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }
            root.addView(preview)

            val focusView = FocusRingView(activity).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }
            root.addView(focusView)

            val loading = TextView(activity).apply {
                text = "Starting camera…"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                gravity = Gravity.CENTER
                background = makePillDrawable(Color.argb(148, 0, 0, 0), Color.argb(46, 255, 255, 255), dp(1), dp(22).toFloat())
                setPadding(dp(18), dp(10), dp(18), dp(10))
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
                )
            }
            root.addView(loading)

            // Top overlay bar (Back button on left, resolution chip + optional torch on right)
            val topContainer = FrameLayout(activity).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.TOP
                )
            }

            val backBtn = TextView(activity).apply {
                text = "Back"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                gravity = Gravity.CENTER
                minHeight = dp(40)
                setPadding(dp(18), dp(8), dp(18), dp(8))
                background = makePillDrawable(Color.argb(148, 0, 0, 0), Color.argb(82, 255, 255, 255), dp(1), dp(20).toFloat())
                setOnClickListener { cancelAndDismiss() }
                applyPressFeedback(this)
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.START or Gravity.CENTER_VERTICAL
                )
            }
            topContainer.addView(backBtn)

            val topRightGroup = LinearLayout(activity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.END or Gravity.CENTER_VERTICAL
                )
            }

            val resChip = TextView(activity).apply {
                text = ""
                visibility = View.GONE
                setTextColor(Color.argb(235, 255, 255, 255))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                setPadding(dp(10), dp(6), dp(10), dp(6))
                background = makePillDrawable(Color.argb(140, 0, 0, 0), Color.argb(56, 255, 255, 255), dp(1), dp(999).toFloat())
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            }
            topRightGroup.addView(resChip)

            val flashBtn = ImageView(activity).apply {
                visibility = if (hasFlash) View.VISIBLE else View.GONE
                scaleType = ImageView.ScaleType.CENTER_INSIDE
                setImageDrawable(TorchIconDrawable(dp(18), false))
                contentDescription = "Toggle flashlight"
                background = makeCircleDrawable(Color.argb(148, 0, 0, 0), Color.argb(72, 255, 255, 255), dp(1))
                setPadding(dp(10), dp(10), dp(10), dp(10))
                setOnClickListener { toggleTorch() }
                applyPressFeedback(this)
                layoutParams = LinearLayout.LayoutParams(dp(40), dp(40)).apply {
                    marginStart = dp(8)
                }
            }
            topRightGroup.addView(flashBtn)
            topContainer.addView(topRightGroup)
            root.addView(topContainer)

            // Right-side vertical zoom pill (exact parity with web attendance-scan.vue)
            val pill = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                visibility = if (zoomMax > zoomMin) View.VISIBLE else View.GONE
                setPadding(dp(6), dp(8), dp(6), dp(8))
                background = makePillDrawable(Color.argb(140, 0, 0, 0), Color.argb(58, 255, 255, 255), dp(1), dp(999).toFloat())
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.END or Gravity.CENTER_VERTICAL
                ).apply {
                    marginEnd = dp(12)
                }
            }

            val resetBtn = ImageView(activity).apply {
                scaleType = ImageView.ScaleType.CENTER_INSIDE
                setImageDrawable(ResetZoomIconDrawable(dp(18)))
                contentDescription = "Reset zoom"
                background = makeCircleDrawable(Color.argb(50, 255, 255, 255), Color.TRANSPARENT, 0)
                setPadding(dp(11), dp(11), dp(11), dp(11))
                setOnClickListener { applyZoom(zoomMin) }
                applyPressFeedback(this)
                layoutParams = LinearLayout.LayoutParams(dp(42), dp(42)).apply {
                    bottomMargin = dp(8)
                }
            }
            pill.addView(resetBtn)

            val outBtn = TextView(activity).apply {
                text = "−"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                gravity = Gravity.CENTER
                contentDescription = "Zoom out"
                background = makeAccentCircleDrawable()
                setOnClickListener { applyZoom(currentZoom - ZOOM_STEP) }
                applyPressFeedback(this)
                layoutParams = LinearLayout.LayoutParams(dp(42), dp(42)).apply {
                    bottomMargin = dp(6)
                }
            }
            pill.addView(outBtn)

            val zoomLabel = TextView(activity).apply {
                text = formatZoom(currentZoom)
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    dp(44),
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = dp(2)
                    bottomMargin = dp(8)
                }
            }
            pill.addView(zoomLabel)

            val inBtn = TextView(activity).apply {
                text = "+"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                gravity = Gravity.CENTER
                contentDescription = "Zoom in"
                background = makeAccentCircleDrawable()
                setOnClickListener { applyZoom(currentZoom + ZOOM_STEP) }
                applyPressFeedback(this)
                layoutParams = LinearLayout.LayoutParams(dp(42), dp(42))
            }
            pill.addView(inBtn)
            root.addView(pill)

            // Bottom hint pill
            val hint = TextView(activity).apply {
                text = hintText
                setTextColor(Color.argb(242, 255, 255, 255))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                gravity = Gravity.CENTER
                setPadding(dp(16), dp(10), dp(16), dp(10))
                background = makePillDrawable(Color.argb(148, 0, 0, 0), Color.argb(46, 255, 255, 255), dp(1), dp(20).toFloat())
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                ).apply {
                    marginStart = dp(20)
                    marginEnd = dp(20)
                }
            }
            root.addView(hint)

            dialog = dlg
            rootLayout = root
            textureView = preview
            topBar = topContainer
            resolutionChip = resChip
            torchButton = flashBtn
            zoomPill = pill
            zoomResetBtn = resetBtn
            zoomOutBtn = outBtn
            zoomValueText = zoomLabel
            zoomInBtn = inBtn
            hintPill = hint
            loadingOverlay = loading
            focusRingView = focusView

            updateZoomUi()
            setupGestures(preview)
            applySafeAreaInsets(root, topContainer, hint)

            preview.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
                    configureTransform(width, height)
                    openCameraOnWorker()
                }

                override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
                    configureTransform(width, height)
                }

                override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                    closeCameraOnWorker()
                    return true
                }

                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit
            }

            dlg.setContentView(root)
            dlg.window?.let { win ->
                win.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                win.setBackgroundDrawable(ColorDrawable(Color.BLACK))
                win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                win.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    val lp = win.attributes
                    lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    win.attributes = lp
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    win.setDecorFitsSystemWindows(false)
                } else {
                    win.decorView.systemUiVisibility = (
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        )
                }
                win.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
                win.statusBarColor = Color.TRANSPARENT
                win.navigationBarColor = Color.TRANSPARENT
            }

            dlg.setOnCancelListener { cancelAndDismiss() }
            dlg.setOnKeyListener { _, keyCode, event ->
                if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
                    cancelAndDismiss()
                    true
                } else {
                    false
                }
            }

            dlg.show()
        }

        private fun applySafeAreaInsets(root: FrameLayout, topBar: FrameLayout, hint: TextView) {
            fun applyPadding(topInset: Int, bottomInset: Int) {
                val topLp = topBar.layoutParams as FrameLayout.LayoutParams
                topLp.topMargin = topInset + dp(12)
                topLp.marginStart = dp(14)
                topLp.marginEnd = dp(14)
                topBar.layoutParams = topLp

                val hintLp = hint.layoutParams as FrameLayout.LayoutParams
                hintLp.bottomMargin = bottomInset + dp(20)
                hint.layoutParams = hintLp
            }

            // Immediate fallback before WindowInsets dispatch
            applyPadding(getFallbackStatusBarHeight(), dp(12))

            root.setOnApplyWindowInsetsListener { _, insets ->
                val topInset: Int
                val bottomInset: Int
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    topInset = max(bars.top, getFallbackStatusBarHeight())
                    bottomInset = bars.bottom
                } else {
                    @Suppress("DEPRECATION")
                    val sysTop = insets.systemWindowInsetTop
                    @Suppress("DEPRECATION")
                    val sysBottom = insets.systemWindowInsetBottom
                    val cutoutTop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        insets.displayCutout?.safeInsetTop ?: 0
                    } else {
                        0
                    }
                    topInset = max(max(sysTop, cutoutTop), getFallbackStatusBarHeight())
                    bottomInset = sysBottom
                }
                applyPadding(topInset, bottomInset)
                insets
            }
            root.requestApplyInsets()
        }

        private fun getFallbackStatusBarHeight(): Int {
            val resId = activity.resources.getIdentifier("status_bar_height", "dimen", "android")
            return if (resId > 0) activity.resources.getDimensionPixelSize(resId) else dp(24)
        }

        @SuppressLint("ClickableViewAccessibility")
        private fun setupGestures(target: TextureView) {
            val scaleDetector = ScaleGestureDetector(
                activity,
                object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                    override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                        if (zoomMax <= zoomMin) return false
                        isPinching = true
                        pinchStartZoom = currentZoom
                        pinchScaleProduct = 1.0f
                        return true
                    }

                    override fun onScale(detector: ScaleGestureDetector): Boolean {
                        if (zoomMax <= zoomMin) return false
                        pinchScaleProduct *= detector.scaleFactor
                        applyZoom(pinchStartZoom * pinchScaleProduct)
                        return true
                    }

                    override fun onScaleEnd(detector: ScaleGestureDetector) {
                        isPinching = false
                    }
                }
            )

            val tapDetector = GestureDetector(
                activity,
                object : GestureDetector.SimpleOnGestureListener() {
                    override fun onDown(e: MotionEvent): Boolean = true

                    override fun onDoubleTap(e: MotionEvent): Boolean {
                        if (zoomMax <= zoomMin) return false
                        toggleZoomPreset()
                        return true
                    }

                    override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                        if (!isPinching) {
                            triggerTapToFocus(e.x, e.y)
                        }
                        return true
                    }
                }
            )

            target.setOnTouchListener { _, event ->
                scaleDetector.onTouchEvent(event)
                if (!scaleDetector.isInProgress) {
                    tapDetector.onTouchEvent(event)
                }
                true
            }
        }

        private fun startBackgroundThreads() {
            cameraThread = HandlerThread("CamsQrCamera").apply { start() }
            cameraHandler = Handler(cameraThread!!.looper)
            decodeThread = HandlerThread("CamsQrDecode").apply { start() }
            decodeHandler = Handler(decodeThread!!.looper)
        }

        private fun registerLifecycleHooks() {
            val onPause: () -> Unit = {
                if (!settled.get()) {
                    closeCameraOnWorker()
                }
            }
            val onResume: () -> Unit = {
                if (!settled.get() && dialog?.isShowing == true) {
                    val tv = textureView
                    if (tv != null && tv.isAvailable) {
                        openCameraOnWorker()
                    }
                }
            }
            val onDestroy: () -> Unit = {
                cancelAndDismiss()
            }
            pauseHook = onPause
            resumeHook = onResume
            destroyHook = onDestroy
            UTSAndroid.onAppActivityPause(onPause)
            UTSAndroid.onAppActivityResume(onResume)
            UTSAndroid.onAppActivityDestroy(onDestroy)
        }

        private fun unregisterLifecycleHooks() {
            pauseHook?.let { UTSAndroid.offAppActivityPause(it) }
            resumeHook?.let { UTSAndroid.offAppActivityResume(it) }
            destroyHook?.let { UTSAndroid.offAppActivityDestroy(it) }
            pauseHook = null
            resumeHook = null
            destroyHook = null
        }

        @SuppressLint("MissingPermission")
        private fun openCameraOnWorker() {
            val handler = cameraHandler ?: return
            handler.post {
                if (settled.get() || isClosing.get() || cameraDevice != null) return@post
                val id = cameraId ?: return@post
                val manager = cameraManager ?: return@post
                try {
                    manager.openCamera(
                        id,
                        object : CameraDevice.StateCallback() {
                            override fun onOpened(camera: CameraDevice) {
                                if (settled.get() || isClosing.get()) {
                                    safeCloseDevice(camera)
                                    return
                                }
                                cameraDevice = camera
                                createSessionForCurrentTier()
                            }

                            override fun onDisconnected(camera: CameraDevice) {
                                safeCloseDevice(camera)
                                if (cameraDevice === camera) {
                                    cameraDevice = null
                                }
                            }

                            override fun onError(camera: CameraDevice, error: Int) {
                                safeCloseDevice(camera)
                                if (cameraDevice === camera) {
                                    cameraDevice = null
                                }
                                finishError(ERR_CAMERA, "Camera hardware error ($error).")
                            }
                        },
                        handler
                    )
                } catch (e: SecurityException) {
                    finishError(ERR_PERMISSION, "Camera permission denied.")
                } catch (e: CameraAccessException) {
                    finishError(ERR_CAMERA, e.message ?: "Unable to access camera.")
                } catch (e: Throwable) {
                    finishError(ERR_CAMERA, e.message ?: "Unable to open camera.")
                }
            }
        }

        @Suppress("DEPRECATION")
        private fun createSessionForCurrentTier() {
            val camera = cameraDevice ?: return
            val handler = cameraHandler ?: return
            val tv = textureView ?: return
            val surfaceTexture = tv.surfaceTexture ?: return

            if (currentTierIndex >= streamTiers.size) {
                finishError(ERR_CAMERA, "Unable to configure a supported camera stream.")
                return
            }

            val tier = streamTiers[currentTierIndex]
            activeAnalysisSize = tier.analysisSize
            activePreviewSize = tier.previewSize

            closeReaderAndSessionOnly()

            try {
                surfaceTexture.setDefaultBufferSize(tier.previewSize.width, tier.previewSize.height)
                mainHandler.post {
                    val view = textureView
                    if (view != null && view.width > 0 && view.height > 0) {
                        configureTransform(view.width, view.height)
                    }
                }

                val previewSurface = Surface(surfaceTexture)
                val reader = ImageReader.newInstance(
                    tier.analysisSize.width,
                    tier.analysisSize.height,
                    android.graphics.ImageFormat.YUV_420_888,
                    2
                )
                reader.setOnImageAvailableListener({ r -> onFrameAvailable(r) }, decodeHandler)
                imageReader = reader

                val builder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                    addTarget(previewSurface)
                    addTarget(reader.surface)
                    configureBaseRequestParams(this)
                }
                previewRequestBuilder = builder

                camera.createCaptureSession(
                    listOf(previewSurface, reader.surface),
                    object : CameraCaptureSession.StateCallback() {
                        override fun onConfigured(session: CameraCaptureSession) {
                            if (settled.get() || isClosing.get() || cameraDevice == null) {
                                try {
                                    session.close()
                                } catch (_: Throwable) {
                                }
                                return
                            }
                            captureSession = session
                            applyZoomToBuilder(builder)
                            applyTorchToBuilder(builder)
                            try {
                                session.setRepeatingRequest(builder.build(), null, handler)
                                val label = "${tier.analysisSize.width}×${tier.analysisSize.height}"
                                activeResolutionLabel = label
                                mainHandler.post {
                                    loadingOverlay?.visibility = View.GONE
                                    resolutionChip?.text = label
                                    resolutionChip?.visibility = View.VISIBLE
                                    updateZoomUi()
                                }
                            } catch (e: Throwable) {
                                finishError(ERR_CAMERA, e.message ?: "Unable to start camera preview.")
                            }
                        }

                        override fun onConfigureFailed(session: CameraCaptureSession) {
                            if (settled.get() || isClosing.get()) return
                            currentTierIndex += 1
                            if (currentTierIndex < streamTiers.size) {
                                createSessionForCurrentTier()
                            } else {
                                finishError(ERR_CAMERA, "Camera rejected all resolution configurations.")
                            }
                        }
                    },
                    handler
                )
            } catch (e: Throwable) {
                currentTierIndex += 1
                if (currentTierIndex < streamTiers.size) {
                    createSessionForCurrentTier()
                } else {
                    finishError(ERR_CAMERA, e.message ?: "Unable to configure camera preview.")
                }
            }
        }

        private fun configureBaseRequestParams(builder: CaptureRequest.Builder) {
            builder.set(CaptureRequest.CONTROL_MODE, CameraMetadata.CONTROL_MODE_AUTO)
            builder.set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON)
            builder.set(CaptureRequest.CONTROL_AWB_MODE, CameraMetadata.CONTROL_AWB_MODE_AUTO)

            val afModes = cameraCharacteristics
                ?.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES)
                ?: IntArray(0)
            val chosenAf = when {
                afModes.contains(CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE) ->
                    CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE
                afModes.contains(CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_VIDEO) ->
                    CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_VIDEO
                afModes.contains(CameraMetadata.CONTROL_AF_MODE_AUTO) ->
                    CameraMetadata.CONTROL_AF_MODE_AUTO
                else -> CameraMetadata.CONTROL_AF_MODE_OFF
            }
            builder.set(CaptureRequest.CONTROL_AF_MODE, chosenAf)
        }

        private fun applyZoomToBuilder(builder: CaptureRequest.Builder) {
            if (zoomMax <= zoomMin) return
            val zoom = currentZoom
            if (useZoomRatioApi && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.set(CaptureRequest.CONTROL_ZOOM_RATIO, zoom)
            } else {
                val active = sensorActiveArray ?: return
                val cropW = max(1, (active.width() / zoom).roundToInt())
                val cropH = max(1, (active.height() / zoom).roundToInt())
                val dx = (active.width() - cropW) / 2
                val dy = (active.height() - cropH) / 2
                builder.set(
                    CaptureRequest.SCALER_CROP_REGION,
                    Rect(active.left + dx, active.top + dy, active.left + dx + cropW, active.top + dy + cropH)
                )
            }
        }

        private fun applyTorchToBuilder(builder: CaptureRequest.Builder) {
            if (!hasFlash) return
            builder.set(
                CaptureRequest.FLASH_MODE,
                if (torchEnabled) CameraMetadata.FLASH_MODE_TORCH else CameraMetadata.FLASH_MODE_OFF
            )
        }

        private fun applyZoom(target: Float) {
            if (zoomMax <= zoomMin || settled.get()) return
            val clamped = clampZoom(roundTenth(target))
            if (clamped == currentZoom) return
            currentZoom = clamped
            updateZoomUi()
            cameraHandler?.post {
                val session = captureSession ?: return@post
                val builder = previewRequestBuilder ?: return@post
                try {
                    applyZoomToBuilder(builder)
                    session.setRepeatingRequest(builder.build(), null, cameraHandler)
                } catch (_: Throwable) {
                    // Camera may be closing or reconfiguring.
                }
            }
        }

        private fun toggleZoomPreset() {
            if (currentZoom > zoomMin) {
                lastPresetZoom = currentZoom
                applyZoom(zoomMin)
            } else {
                val target = if (lastPresetZoom > zoomMin) lastPresetZoom else zoomMin + ZOOM_STEP
                applyZoom(target)
            }
        }

        private fun toggleTorch() {
            if (!hasFlash || settled.get()) return
            torchEnabled = !torchEnabled
            torchButton?.let { btn ->
                btn.setImageDrawable(TorchIconDrawable(dp(18), torchEnabled))
                btn.background = if (torchEnabled) {
                    makeAccentCircleDrawable()
                } else {
                    makeCircleDrawable(Color.argb(148, 0, 0, 0), Color.argb(72, 255, 255, 255), dp(1))
                }
            }
            cameraHandler?.post {
                val session = captureSession ?: return@post
                val builder = previewRequestBuilder ?: return@post
                try {
                    applyTorchToBuilder(builder)
                    session.setRepeatingRequest(builder.build(), null, cameraHandler)
                } catch (_: Throwable) {
                }
            }
        }

        private fun triggerTapToFocus(viewX: Float, viewY: Float) {
            val tv = textureView ?: return
            if (tv.width <= 0 || tv.height <= 0 || settled.get()) return

            focusRingView?.showAt(viewX, viewY)

            if (maxAfRegions <= 0) return
            val active = sensorActiveArray ?: return

            // Map normalized view coordinates to sensor coordinates (accounting for rotation).
            val nx = (viewX / tv.width.toFloat()).coerceIn(0f, 1f)
            val ny = (viewY / tv.height.toFloat()).coerceIn(0f, 1f)
            val (sx, sy) = when (sensorOrientation) {
                90 -> Pair(ny, 1f - nx)
                270 -> Pair(1f - ny, nx)
                180 -> Pair(1f - nx, 1f - ny)
                else -> Pair(nx, ny)
            }

            // Respect current zoom region when API < 30 uses SCALER_CROP_REGION.
            val regionBase = if (!useZoomRatioApi && currentZoom > 1.0f) {
                val cw = max(1, (active.width() / currentZoom).roundToInt())
                val ch = max(1, (active.height() / currentZoom).roundToInt())
                val dx = (active.width() - cw) / 2
                val dy = (active.height() - ch) / 2
                Rect(active.left + dx, active.top + dy, active.left + dx + cw, active.top + dy + ch)
            } else {
                active
            }

            val cx = regionBase.left + (sx * regionBase.width()).roundToInt()
            val cy = regionBase.top + (sy * regionBase.height()).roundToInt()
            val halfSize = max(100, min(regionBase.width(), regionBase.height()) / 10)
            val focusRect = Rect(
                (cx - halfSize).coerceIn(regionBase.left, regionBase.right - 1),
                (cy - halfSize).coerceIn(regionBase.top, regionBase.bottom - 1),
                (cx + halfSize).coerceIn(regionBase.left + 1, regionBase.right),
                (cy + halfSize).coerceIn(regionBase.top + 1, regionBase.bottom)
            )
            if (focusRect.width() <= 0 || focusRect.height() <= 0) return

            cameraHandler?.post {
                val session = captureSession ?: return@post
                val builder = previewRequestBuilder ?: return@post
                try {
                    val metering = arrayOf(MeteringRectangle(focusRect, MeteringRectangle.METERING_WEIGHT_MAX))
                    builder.set(CaptureRequest.CONTROL_AF_REGIONS, metering)
                    builder.set(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_AUTO)
                    builder.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_START)
                    session.capture(builder.build(), null, cameraHandler)

                    builder.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_IDLE)
                    session.setRepeatingRequest(builder.build(), null, cameraHandler)

                    afResetRunnable?.let { cameraHandler?.removeCallbacks(it) }
                    val resetTask = Runnable {
                        val s = captureSession ?: return@Runnable
                        val b = previewRequestBuilder ?: return@Runnable
                        try {
                            configureBaseRequestParams(b)
                            b.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_IDLE)
                            applyZoomToBuilder(b)
                            applyTorchToBuilder(b)
                            s.setRepeatingRequest(b.build(), null, cameraHandler)
                        } catch (_: Throwable) {
                        }
                    }
                    afResetRunnable = resetTask
                    cameraHandler?.postDelayed(resetTask, 2000L)
                } catch (_: Throwable) {
                }
            }
        }

        private fun updateZoomUi() {
            val supported = zoomMax > zoomMin
            zoomPill?.visibility = if (supported) View.VISIBLE else View.GONE
            if (!supported) return

            zoomValueText?.text = formatZoom(currentZoom)
            val canZoomOut = currentZoom > zoomMin + 0.01f
            val canZoomIn = currentZoom < zoomMax - 0.01f

            zoomResetBtn?.isEnabled = canZoomOut
            zoomResetBtn?.alpha = if (canZoomOut) 1.0f else 0.35f

            zoomOutBtn?.isEnabled = canZoomOut
            zoomOutBtn?.alpha = if (canZoomOut) 1.0f else 0.35f

            zoomInBtn?.isEnabled = canZoomIn
            zoomInBtn?.alpha = if (canZoomIn) 1.0f else 0.35f
        }

        private fun configureTransform(viewWidth: Int, viewHeight: Int) {
            val tv = textureView ?: return
            if (viewWidth <= 0 || viewHeight <= 0) return

            val rotation = getDisplayRotation()
            val matrix = Matrix()
            val centerX = viewWidth / 2f
            val centerY = viewHeight / 2f

            val previewW = activePreviewSize.width.toFloat()
            val previewH = activePreviewSize.height.toFloat()
            if (previewW <= 0f || previewH <= 0f) return

            if (rotation == Surface.ROTATION_90 || rotation == Surface.ROTATION_270) {
                val viewRect = RectF(0f, 0f, viewWidth.toFloat(), viewHeight.toFloat())
                val bufferRect = RectF(0f, 0f, previewH, previewW)
                bufferRect.offset(centerX - bufferRect.centerX(), centerY - bufferRect.centerY())
                matrix.setRectToRect(viewRect, bufferRect, Matrix.ScaleToFit.FILL)
                val scale = max(viewHeight.toFloat() / previewH, viewWidth.toFloat() / previewW)
                matrix.postScale(scale, scale, centerX, centerY)
                matrix.postRotate((90 * (rotation - 2)).toFloat(), centerX, centerY)
            } else {
                // In portrait (ROTATION_0 / ROTATION_180), TextureView already rotates the
                // camera buffer by sensorOrientation and stretches it to fill viewWidth x viewHeight.
                // Undo the stretch with uniform center-crop scaling so the feed is crisp and edge-to-edge.
                val swapped = sensorOrientation == 90 || sensorOrientation == 270
                val uprightW = if (swapped) previewH else previewW
                val uprightH = if (swapped) previewW else previewH
                val coverScale = max(viewWidth.toFloat() / uprightW, viewHeight.toFloat() / uprightH)
                val scaleX = (uprightW * coverScale) / viewWidth.toFloat()
                val scaleY = (uprightH * coverScale) / viewHeight.toFloat()
                matrix.setScale(scaleX, scaleY, centerX, centerY)
                if (rotation == Surface.ROTATION_180) {
                    matrix.postRotate(180f, centerX, centerY)
                }
            }

            tv.setTransform(matrix)
        }

        @Suppress("DEPRECATION")
        private fun getDisplayRotation(): Int {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                activity.display?.rotation ?: Surface.ROTATION_0
            } else {
                activity.windowManager.defaultDisplay.rotation
            }
        }

        private fun onFrameAvailable(reader: ImageReader) {
            val image: Image = try {
                reader.acquireLatestImage()
            } catch (_: Throwable) {
                null
            } ?: return

            if (settled.get() || isClosing.get() || !isDecoding.compareAndSet(false, true)) {
                image.close()
                return
            }

            val width = image.width
            val height = image.height
            val copied = try {
                extractLuminancePlane(image, width, height)
            } catch (_: Throwable) {
                false
            } finally {
                image.close()
            }

            if (!copied || settled.get() || isClosing.get()) {
                isDecoding.set(false)
                return
            }

            try {
                val decoded = decodeQrMultiPass(yBuffer, width, height)
                if (decoded != null && decoded.isNotEmpty()) {
                    finishSuccess(decoded)
                }
            } catch (_: Throwable) {
                // Keep scanning next frame.
            } finally {
                isDecoding.set(false)
            }
        }

        private fun extractLuminancePlane(image: Image, width: Int, height: Int): Boolean {
            val plane = image.planes.firstOrNull() ?: return false
            val buffer = plane.buffer
            val rowStride = plane.rowStride
            val pixelStride = plane.pixelStride
            val needed = width * height
            if (needed <= 0) return false
            if (yBuffer.size != needed) {
                yBuffer = ByteArray(needed)
            }

            buffer.rewind()
            if (pixelStride == 1 && rowStride == width) {
                buffer.get(yBuffer, 0, needed)
                return true
            }

            if (pixelStride == 1) {
                var dstOffset = 0
                val limit = buffer.limit()
                for (row in 0 until height) {
                    val srcOffset = row * rowStride
                    if (srcOffset + width > limit) return false
                    buffer.position(srcOffset)
                    buffer.get(yBuffer, dstOffset, width)
                    dstOffset += width
                }
                return true
            }

            var dstOffset = 0
            val limit = buffer.limit()
            for (row in 0 until height) {
                val rowStart = row * rowStride
                for (col in 0 until width) {
                    val idx = rowStart + col * pixelStride
                    if (idx >= limit) return false
                    yBuffer[dstOffset++] = buffer.get(idx)
                }
            }
            return true
        }

        private fun decodeQrMultiPass(yData: ByteArray, width: Int, height: Int): String? {
            decodeFrameCount += 1

            // Pass 1: Center 68% crop at full 1:1 native sensor resolution (true 4K clarity
            // for small/distant volunteer QR codes without paying full-frame 8MP overhead).
            val cropW = ((width * 0.68f).roundToInt()).coerceIn(min(width, 320), width)
            val cropH = ((height * 0.68f).roundToInt()).coerceIn(min(height, 320), height)
            val cropLeft = (width - cropW) / 2
            val cropTop = (height - cropH) / 2

            val centerSource = PlanarYUVLuminanceSource(
                yData, width, height, cropLeft, cropTop, cropW, cropH, false
            )
            tryDecode(BinaryBitmap(HybridBinarizer(centerSource)), baseDecodeHints)?.let { return it }

            // Pass 2: Full-viewport coverage so QRs near screen edges decode immediately.
            // Downsample 2x only when > 1920px wide to keep per-frame latency crisp (~25ms).
            val fullSource = if (max(width, height) > 1920) {
                val hw = width / 2
                val hh = height / 2
                downsample2x(yData, width, height, hw, hh)
                PlanarYUVLuminanceSource(halfYBuffer, hw, hh, 0, 0, hw, hh, false)
            } else {
                PlanarYUVLuminanceSource(yData, width, height, 0, 0, width, height, false)
            }
            tryDecode(BinaryBitmap(HybridBinarizer(fullSource)), baseDecodeHints)?.let { return it }

            // Pass 3: Alternating enhanced passes for glossy phone screens, dark-mode QRs,
            // skewed/dense codes, and full-frame 1:1 native scan for tiny off-center QRs.
            return when (decodeFrameCount % 4) {
                0 -> tryDecode(BinaryBitmap(GlobalHistogramBinarizer(centerSource)), baseDecodeHints)
                1 -> tryDecode(BinaryBitmap(HybridBinarizer(InvertedLuminanceSource(centerSource))), baseDecodeHints)
                2 -> tryDecode(BinaryBitmap(HybridBinarizer(centerSource)), harderDecodeHints)
                else -> {
                    val nativeFull = PlanarYUVLuminanceSource(yData, width, height, 0, 0, width, height, false)
                    tryDecode(BinaryBitmap(HybridBinarizer(nativeFull)), baseDecodeHints)
                }
            }
        }

        private fun downsample2x(src: ByteArray, srcW: Int, srcH: Int, dstW: Int, dstH: Int) {
            val needed = dstW * dstH
            if (halfYBuffer.size != needed) {
                halfYBuffer = ByteArray(needed)
            }
            var dstIdx = 0
            for (y in 0 until dstH) {
                val srcRow = (y * 2) * srcW
                for (x in 0 until dstW) {
                    halfYBuffer[dstIdx++] = src[srcRow + x * 2]
                }
            }
        }

        private fun tryDecode(bitmap: BinaryBitmap, hints: Map<DecodeHintType, Any>): String? {
            return try {
                qrReader.decode(bitmap, hints).text
            } catch (_: ReaderException) {
                null
            } finally {
                qrReader.reset()
            }
        }

        private fun closeReaderAndSessionOnly() {
            afResetRunnable?.let { cameraHandler?.removeCallbacks(it) }
            afResetRunnable = null
            try {
                captureSession?.close()
            } catch (_: Throwable) {
            }
            captureSession = null
            previewRequestBuilder = null
            try {
                imageReader?.setOnImageAvailableListener(null, null)
                imageReader?.close()
            } catch (_: Throwable) {
            }
            imageReader = null
        }

        private fun closeCameraOnWorker() {
            val handler = cameraHandler ?: return
            handler.post {
                closeReaderAndSessionOnly()
                safeCloseDevice(cameraDevice)
                cameraDevice = null
            }
        }

        private fun safeCloseDevice(device: CameraDevice?) {
            try {
                device?.close()
            } catch (_: Throwable) {
            }
        }

        private fun finishSuccess(text: String) {
            if (!settled.compareAndSet(false, true)) return
            val resolution = activeResolutionLabel
            mainHandler.post {
                try {
                    rootLayout?.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                } catch (_: Throwable) {
                }
                teardown()
                onSuccess(text, resolution)
            }
        }

        private fun cancelAndDismiss() {
            if (!settled.compareAndSet(false, true)) return
            mainHandler.post {
                teardown()
                onFail(ERR_CANCELLED, "scanCode:fail cancel")
            }
        }

        private fun finishError(code: Int, message: String) {
            if (!settled.compareAndSet(false, true)) return
            mainHandler.post {
                teardown()
                onFail(code, message)
            }
        }

        private fun teardown() {
            isClosing.set(true)
            unregisterLifecycleHooks()
            clearSession(this)

            val camHandler = cameraHandler
            val camThread = cameraThread
            val decThread = decodeThread
            cameraHandler = null
            cameraThread = null
            decodeHandler = null
            decodeThread = null

            if (camHandler != null) {
                camHandler.post {
                    closeReaderAndSessionOnly()
                    safeCloseDevice(cameraDevice)
                    cameraDevice = null
                    camThread?.quitSafely()
                }
            } else {
                closeReaderAndSessionOnly()
                safeCloseDevice(cameraDevice)
                cameraDevice = null
                camThread?.quitSafely()
            }
            decThread?.quitSafely()

            try {
                dialog?.setOnCancelListener(null)
                dialog?.setOnKeyListener(null)
                if (dialog?.isShowing == true) {
                    dialog?.dismiss()
                }
            } catch (_: Throwable) {
            }
            dialog = null
        }

        private fun clampZoom(value: Float): Float = min(zoomMax, max(zoomMin, value))

        private fun roundTenth(value: Float): Float = (value * 10f).roundToInt() / 10f

        private fun floorTenth(value: Float): Float = kotlin.math.floor(value * 10f) / 10f

        private fun formatZoom(value: Float): String = String.format(Locale.US, "%.1f×", value)

        private fun dp(value: Int): Int {
            return TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value.toFloat(),
                activity.resources.displayMetrics
            ).roundToInt()
        }

        @SuppressLint("ClickableViewAccessibility")
        private fun applyPressFeedback(view: View) {
            view.setOnTouchListener { v, event ->
                if (!v.isEnabled) return@setOnTouchListener false
                when (event.action) {
                    MotionEvent.ACTION_DOWN -> {
                        v.animate().scaleX(0.92f).scaleY(0.92f).setDuration(70).start()
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.animate().scaleX(1f).scaleY(1f).setDuration(90).start()
                    }
                }
                false
            }
        }

        private fun makePillDrawable(fillColor: Int, strokeColor: Int, strokePx: Int, radiusPx: Float): GradientDrawable {
            return GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = radiusPx
                setColor(fillColor)
                if (strokePx > 0 && strokeColor != Color.TRANSPARENT) {
                    setStroke(strokePx, strokeColor)
                }
            }
        }

        private fun makeCircleDrawable(fillColor: Int, strokeColor: Int, strokePx: Int): GradientDrawable {
            return GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(fillColor)
                if (strokePx > 0 && strokeColor != Color.TRANSPARENT) {
                    setStroke(strokePx, strokeColor)
                }
            }
        }

        private fun makeAccentCircleDrawable(): GradientDrawable {
            return GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#E63946"), Color.parseColor("#FF8C42"))
            ).apply {
                shape = GradientDrawable.OVAL
            }
        }
    }

    /** Crisp animated focus ring shown when the user taps to focus on a QR screen. */
    private class FocusRingView(context: Context) : View(context) {
        private val density = context.resources.displayMetrics.density
        private val ringRadius = 32f * density
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f * density
            color = Color.WHITE
        }
        private var cx = -1f
        private var cy = -1f
        private var ringAlpha = 0
        private val hideRunnable = Runnable {
            ringAlpha = 0
            invalidate()
        }

        fun showAt(x: Float, y: Float) {
            removeCallbacks(hideRunnable)
            cx = x
            cy = y
            ringAlpha = 230
            invalidate()
            postDelayed(hideRunnable, 700L)
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (ringAlpha <= 0 || cx < 0f || cy < 0f) return
            paint.alpha = ringAlpha
            canvas.drawCircle(cx, cy, ringRadius, paint)
        }
    }

    /** Vector-crisp circular reload arrow for the reset-zoom button. */
    private class ResetZoomIconDrawable(private val sizePx: Int) : Drawable() {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = max(2f, sizePx * 0.12f)
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }

        override fun getIntrinsicWidth(): Int = sizePx
        override fun getIntrinsicHeight(): Int = sizePx

        override fun draw(canvas: Canvas) {
            val b = bounds
            val w = b.width().toFloat()
            val h = b.height().toFloat()
            val pad = w * 0.16f
            val arcRect = RectF(b.left + pad, b.top + pad, b.right - pad, b.bottom - pad)
            canvas.drawArc(arcRect, -55f, 295f, false, paint)

            val headX = b.right - pad * 1.15f
            val headY = b.top + pad * 1.35f
            val arrow = w * 0.18f
            val path = Path().apply {
                moveTo(headX - arrow, headY)
                lineTo(headX, headY)
                lineTo(headX, headY - arrow)
            }
            canvas.drawPath(path, paint)
        }

        override fun setAlpha(alpha: Int) {
            paint.alpha = alpha
        }

        override fun setColorFilter(colorFilter: ColorFilter?) {
            paint.colorFilter = colorFilter
        }

        @Deprecated("Deprecated in Java")
        override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }

    /** Vector-crisp lightning bolt icon for the flashlight toggle button. */
    private class TorchIconDrawable(
        private val sizePx: Int,
        private val active: Boolean
    ) : Drawable() {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = if (active) Paint.Style.FILL else Paint.Style.STROKE
            strokeWidth = max(2f, sizePx * 0.1f)
            strokeJoin = Paint.Join.ROUND
            strokeCap = Paint.Cap.ROUND
        }

        override fun getIntrinsicWidth(): Int = sizePx
        override fun getIntrinsicHeight(): Int = sizePx

        override fun draw(canvas: Canvas) {
            val b = bounds
            val w = b.width().toFloat()
            val h = b.height().toFloat()
            val path = Path().apply {
                moveTo(b.left + w * 0.56f, b.top + h * 0.08f)
                lineTo(b.left + w * 0.22f, b.top + h * 0.54f)
                lineTo(b.left + w * 0.48f, b.top + h * 0.54f)
                lineTo(b.left + w * 0.42f, b.top + h * 0.92f)
                lineTo(b.left + w * 0.78f, b.top + h * 0.44f)
                lineTo(b.left + w * 0.52f, b.top + h * 0.44f)
                close()
            }
            canvas.drawPath(path, paint)
        }

        override fun setAlpha(alpha: Int) {
            paint.alpha = alpha
        }

        override fun setColorFilter(colorFilter: ColorFilter?) {
            paint.colorFilter = colorFilter
        }

        @Deprecated("Deprecated in Java")
        override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }
}
