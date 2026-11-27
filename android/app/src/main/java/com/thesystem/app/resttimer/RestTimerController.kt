package com.thesystem.app.resttimer

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.thesystem.app.MainActivity
import com.thesystem.app.R

/**
 * Everything the rest timer does natively (Phase 2.5, N6), shared by the
 * plugin (the app) and the receiver (the shade's buttons, the alarm, a
 * reboot), so it works with the app closed or swiped away.
 *
 * - The countdown is an ongoing, silent notification whose chronometer is
 *   drawn by the system (no foreground service): setUsesChronometer +
 *   setChronometerCountDown with `when` = the end.
 * - The end is an exact alarm (setAlarmClock: fires on time, in Doze, with
 *   the screen off). It replaces the countdown with the alerting "Rest over"
 *   (same notification id), so nothing is ever left counting upward;
 *   setTimeoutAfter removes the countdown at the end as a second guard.
 */
object RestTimerController {
    const val NOTIFICATION_ID = 7201
    const val ACTION_EXTEND = "com.thesystem.app.resttimer.EXTEND"
    const val ACTION_SKIP = "com.thesystem.app.resttimer.SKIP"
    const val ACTION_OVER = "com.thesystem.app.resttimer.OVER"
    const val ACTION_DISMISSED = "com.thesystem.app.resttimer.DISMISSED"
    const val EXTRA_ROUTE = "com.thesystem.app.ROUTE"
    /** The logger: where a rest notification opens the app. */
    const val LOGGER_ROUTE = "/log/workout"

    private const val CHANNEL_ONGOING = "rest_timer"
    private const val CHANNEL_OVER = "rest_over"
    /** The countdown disappears this long after its end even if the alarm is late. */
    private const val TIMEOUT_GRACE_MS = 2_000L

    /** Set by the plugin while the app runs, so shade actions reach the in-app timer. */
    @Volatile
    var listener: ((RestTimerState?) -> Unit)? = null

    fun current(context: Context): RestTimerState? = RestTimerStore.read(context)

    /**
     * From the app: start a rest, or update it after the in-app -/+ buttons.
     * The app also re-sends its timer whenever it starts; a countdown the
     * hunter swiped away stays hidden then (RestTimerState.resolveShow).
     */
    fun show(context: Context, state: RestTimerState) {
        val decision = RestTimerState.resolveShow(RestTimerStore.read(context), state, System.currentTimeMillis()) ?: return
        RestTimerStore.write(context, decision.state)
        scheduleAlarm(context, decision.state.endsAt)
        if (decision.postCountdown) postCountdown(context, decision.state)
    }

    /**
     * The countdown was swiped away (its deleteIntent). The rest and its
     * alarm go on; nothing re-posts the countdown until the app changes the
     * timer. Swipes after the end (the countdown times out) change nothing.
     */
    fun dismissed(context: Context) {
        val state = RestTimerStore.read(context) ?: return
        val next = state.dismissedAt(System.currentTimeMillis()) ?: return
        save(context, next)
    }

    /** From the app: the timer was stopped or cleared there. */
    fun clear(context: Context) {
        cancelAlarm(context)
        val state = RestTimerStore.read(context)
        if (state != null && state.status == RestTimerState.Status.RUNNING) {
            NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        }
        RestTimerStore.write(context, null)
    }

    fun extend(context: Context) = update(context) { if (it.isRunningAt(System.currentTimeMillis())) it.extended() else null }

    fun skip(context: Context) {
        val state = RestTimerStore.read(context) ?: return
        cancelAlarm(context)
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        save(context, state.skipped())
    }

    /** The alarm: replace the countdown with the alerting "Rest over". */
    fun over(context: Context) {
        val state = RestTimerStore.read(context) ?: return
        if (state.status != RestTimerState.Status.RUNNING) return
        save(context, state.over())
        if (!canNotify(context)) return
        ensureChannels(context, state.texts)
        val notification = NotificationCompat.Builder(context, CHANNEL_OVER)
            .setSmallIcon(R.drawable.ic_stat_system)
            .setContentTitle(state.texts.overTitle)
            .setContentText(state.texts.overBody)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openApp(context))
            .build()
        notifySafely(context, notification)
    }

    /** After a reboot alarms are gone: resume a running rest, settle an ended one. */
    fun restoreAfterBoot(context: Context) {
        val state = RestTimerStore.read(context) ?: return
        val now = System.currentTimeMillis()
        val restored = state.afterReboot(now)
        RestTimerStore.write(context, restored)
        if (!restored.isRunningAt(now)) return
        scheduleAlarm(context, restored.endsAt)
        if (!restored.dismissed) postCountdown(context, restored)
    }

    private fun update(context: Context, change: (RestTimerState) -> RestTimerState?) {
        val state = RestTimerStore.read(context) ?: return
        val next = change(state) ?: return
        save(context, next)
        scheduleAlarm(context, next.endsAt)
        postCountdown(context, next)
    }

    private fun save(context: Context, state: RestTimerState) {
        RestTimerStore.write(context, state)
        listener?.invoke(state)
    }

    private fun postCountdown(context: Context, state: RestTimerState) {
        if (!canNotify(context)) return
        ensureChannels(context, state.texts)
        val now = System.currentTimeMillis()
        val notification = NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_system)
            .setContentTitle(state.texts.title)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setWhen(state.endsAt)
            .setShowWhen(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setTimeoutAfter(state.endsAt - now + TIMEOUT_GRACE_MS)
            .setContentIntent(openApp(context))
            // Swiping it away (Android 14+) is recorded, not undone: see dismissed().
            .setDeleteIntent(broadcast(context, ACTION_DISMISSED))
            .addAction(0, state.texts.plusLabel, broadcast(context, ACTION_EXTEND))
            .addAction(0, state.texts.skipLabel, broadcast(context, ACTION_SKIP))
            .build()
        notifySafely(context, notification)
    }

    private fun canNotify(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    private fun notifySafely(context: Context, notification: android.app.Notification) {
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
        } catch (denied: SecurityException) {
            // Permission withdrawn between the check and the post: nothing to show.
        }
    }

    private fun ensureChannels(context: Context, texts: RestTimerState.Texts) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java)
        // Silent: the countdown must never make a sound or pop up.
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ONGOING, texts.ongoingChannel, NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            },
        )
        // Alerting: default sound and vibration, heads-up.
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_OVER, texts.overChannel, NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true)
            },
        )
    }

    private fun scheduleAlarm(context: Context, endsAt: Long) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val over = broadcast(context, ACTION_OVER)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
            // Not allowed exact alarms (should not happen: USE_EXACT_ALARM / SCHEDULE_EXACT_ALARM).
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endsAt, over)
            return
        }
        alarms.setAlarmClock(AlarmManager.AlarmClockInfo(endsAt, openApp(context)), over)
    }

    private fun cancelAlarm(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(broadcast(context, ACTION_OVER))
    }

    private fun broadcast(context: Context, action: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            action.hashCode(),
            Intent(context, RestTimerReceiver::class.java).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun openApp(context: Context): PendingIntent =
        PendingIntent.getActivity(
            context,
            LOGGER_ROUTE.hashCode(),
            Intent(context, MainActivity::class.java)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(EXTRA_ROUTE, LOGGER_ROUTE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
}
