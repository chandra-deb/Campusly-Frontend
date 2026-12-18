package uts.sdk.modules.camsFcm

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

/**
 * Firebase Cloud Messaging bridge for Campusly.
 *
 * `index.uts` calls into this object, and [CamsFirebaseMessagingService]
 * forwards Firebase callbacks here so they can reach the JS layer via handlers
 * registered from `index.uts`.
 *
 * Business decisions (consent, login state, token upload, routing) stay in JS.
 * This object owns the Android notification channel, one-time notification
 * display, tap PendingIntent and pending-tap handoff across cold starts.
 */
object CamsFcm {
    private const val ERR_INIT = 1001
    private const val ERR_TOKEN = 1002
    private const val CHANNEL_ID = "cams_activity_notifications"
    private const val CHANNEL_NAME = "Campusly notifications"
    private const val CHANNEL_DESCRIPTION = "Waitlist promotions, activity reminders and new activities"
    private const val PREFS_NAME = "cams_fcm_prefs"
    private const val KEY_PENDING_TAP = "pending_notification_tap"
    const val EXTRA_TAP_DATA = "cams_fcm_tap_data"
    const val ACTION_TAP = "uts.sdk.modules.camsFcm.NOTIFICATION_TAP"

    @Volatile
    private var tokenHandler: ((String) -> Unit)? = null

    @Volatile
    private var messageHandler: ((String, String, String) -> Unit)? = null

    @Volatile
    private var tapHandler: ((String) -> Unit)? = null

    fun init(context: Context, onSuccess: () -> Unit, onFail: (Int, String) -> Unit) {
        ensureChannel(context)
        try {
            FirebaseMessaging.getInstance().isAutoInitEnabled = true
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val token = task.result
                if (task.isSuccessful && token != null) {
                    notifyToken(token)
                    onSuccess()
                } else {
                    onFail(ERR_TOKEN, task.exception?.message ?: "FCM token unavailable")
                }
            }
        } catch (e: Exception) {
            onFail(ERR_INIT, e.message ?: "FCM initialization failed")
        }
    }

    fun getToken(onSuccess: (String) -> Unit, onFail: (Int, String) -> Unit) {
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val token = task.result
                if (task.isSuccessful && token != null) {
                    onSuccess(token)
                } else {
                    onFail(ERR_TOKEN, task.exception?.message ?: "FCM token unavailable")
                }
            }
        } catch (e: Exception) {
            onFail(ERR_INIT, e.message ?: "FCM token request failed")
        }
    }

    fun deleteToken(onSuccess: () -> Unit, onFail: (Int, String) -> Unit) {
        try {
            FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener { task ->
                if (task.isSuccessful) {
                    onSuccess()
                } else {
                    onFail(ERR_TOKEN, task.exception?.message ?: "FCM token deletion failed")
                }
            }
        } catch (e: Exception) {
            onFail(ERR_INIT, e.message ?: "FCM token deletion failed")
        }
    }

    fun getNotificationPermissionStatus(context: Context): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return "not_required"
        }
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
        return if (granted) "granted" else "denied"
    }

    fun setTokenHandler(handler: ((String) -> Unit)?) {
        tokenHandler = handler
    }

    fun setMessageHandler(handler: ((String, String, String) -> Unit)?) {
        messageHandler = handler
    }

    fun setTapHandler(handler: ((String) -> Unit)?) {
        tapHandler = handler
    }

    fun consumePendingTap(context: Context): String? {
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val data = prefs.getString(KEY_PENDING_TAP, null)
        if (data != null) {
            prefs.edit().remove(KEY_PENDING_TAP).apply()
        }
        return data
    }

    internal fun notifyToken(token: String) {
        tokenHandler?.invoke(token)
    }

    internal fun deliverMessage(context: Context, message: RemoteMessage) {
        val dataMap = message.data ?: emptyMap()
        val data = JSONObject()
        dataMap.forEach { (key, value) -> data.put(key, value) }
        val dataJson = data.toString()
        val title = message.notification?.title ?: dataMap["title"] ?: "Campusly"
        val body = message.notification?.body ?: dataMap["body"] ?: ""

        // Forward to JS for foreground UI handling; native displays the single
        // visible notification (data-only messages are never auto-displayed).
        messageHandler?.invoke(title, body, dataJson)
        if (title.isNotEmpty() || body.isNotEmpty()) {
            showNotification(context, title, body, dataJson)
        }
    }

    internal fun handleTap(context: Context, payload: String?) {
        if (payload.isNullOrEmpty()) return
        val handler = tapHandler
        if (handler != null) {
            handler(payload)
        } else {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putString(KEY_PENDING_TAP, payload).apply()
        }
        launchApp(context)
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH,
        )
        channel.description = CHANNEL_DESCRIPTION
        manager.createNotificationChannel(channel)
    }

    private fun showNotification(context: Context, title: String, body: String, dataJson: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }
        ensureChannel(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return

        val tapIntent = Intent(context, CamsNotificationTapReceiver::class.java).apply {
            action = ACTION_TAP
            putExtra(EXTRA_TAP_DATA, dataJson)
        }
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            dataJson.hashCode(),
            tapIntent,
            pendingFlags,
        )
        val smallIcon = context.applicationInfo.icon.takeIf { it != 0 }
            ?: android.R.drawable.ic_dialog_info
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(smallIcon)
            .setContentTitle(title.ifEmpty { "Campusly" })
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
        manager.notify(
            (System.currentTimeMillis() and 0x7fffffff).toInt(),
            builder.build(),
        )
    }

    private fun launchApp(context: Context) {
        val launchIntent = context.packageManager
            .getLaunchIntentForPackage(context.packageName)
            ?.apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP,
                )
            } ?: return
        try {
            context.startActivity(launchIntent)
        } catch (_: Exception) {
            // Launching the UI from a notification tap is best-effort.
        }
    }
}

class CamsFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        CamsFcm.notifyToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        CamsFcm.deliverMessage(applicationContext, message)
    }
}

class CamsNotificationTapReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val payload = intent.getStringExtra(CamsFcm.EXTRA_TAP_DATA)
        CamsFcm.handleTap(context.applicationContext, payload)
    }
}
