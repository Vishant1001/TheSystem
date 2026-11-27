package com.thesystem.app.reliability

import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Settings -> Notifications -> Reliability (Phase 2.5, N8): what Android
 * currently allows this app, and the settings screens that fix it. Many
 * phones delay or kill alarms of apps under battery optimisation.
 * Read-only apart from opening Android's own settings screens.
 */
@CapacitorPlugin(name = "Reliability")
class ReliabilityPlugin : Plugin() {
    @PluginMethod
    fun status(call: PluginCall) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val power = context.getSystemService(PowerManager::class.java)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
        call.resolve(
            JSObject()
                .put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
                .put("exactAlarms", exact)
                .put("batteryUnrestricted", power.isIgnoringBatteryOptimizations(context.packageName)),
        )
    }

    /** target: "notifications" | "exactAlarms" | "battery". */
    @PluginMethod
    fun open(call: PluginCall) {
        val packageUri = Uri.fromParts("package", context.packageName, null)
        val appDetails = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
        val intent = when (call.getString("target")) {
            "notifications" ->
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            "exactAlarms" ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri)
                } else {
                    appDetails
                }
            // The app's own page: Battery -> Unrestricted lives there on every phone.
            "battery" -> appDetails
            else -> {
                call.reject("INVALID_RELIABILITY_TARGET")
                return
            }
        }
        if (!start(context, intent) && !start(context, appDetails)) {
            call.reject("SETTINGS_UNAVAILABLE")
            return
        }
        call.resolve()
    }

    private fun start(context: Context, intent: Intent): Boolean =
        try {
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (missing: ActivityNotFoundException) {
            // Some phones lack a screen: the caller falls back to the app's page.
            false
        }
}
