package com.thesystem.app.resttimer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * The shade's +15 s and Skip, a swiped-away countdown, the rest-over alarm, and boot (alarms do not
 * survive a reboot). Runs with the app closed; the app learns about changes
 * through RestTimerController.listener or when it next reconciles.
 */
class RestTimerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            RestTimerController.ACTION_EXTEND -> RestTimerController.extend(context)
            RestTimerController.ACTION_SKIP -> RestTimerController.skip(context)
            RestTimerController.ACTION_OVER -> RestTimerController.over(context)
            RestTimerController.ACTION_DISMISSED -> RestTimerController.dismissed(context)
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            -> RestTimerController.restoreAfterBoot(context)
        }
    }
}
