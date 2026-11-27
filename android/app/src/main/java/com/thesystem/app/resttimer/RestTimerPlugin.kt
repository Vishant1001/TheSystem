package com.thesystem.app.resttimer

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The app's side of the native rest timer (ADR-12: only src/platform/native.ts
 * calls it). Methods: show, clear, current. Events: "changed" (the shade or
 * the alarm changed the timer) and "route" (a rest notification was tapped).
 */
@CapacitorPlugin(name = "RestTimer")
class RestTimerPlugin : Plugin() {
    override fun load() {
        RestTimerController.listener = { state -> notifyListeners("changed", toJs(state)) }
    }

    override fun handleOnDestroy() {
        RestTimerController.listener = null
    }

    /**
     * A tapped rest notification. Capacitor also replays the launch intent
     * here (BridgeActivity.load), before the app has registered its listener,
     * so the event is kept until the app listens (retainUntilConsumed).
     */
    override fun handleOnNewIntent(intent: Intent) {
        val route = intent.getStringExtra(RestTimerController.EXTRA_ROUTE) ?: return
        intent.removeExtra(RestTimerController.EXTRA_ROUTE)
        notifyListeners("route", JSObject().put("route", route), true)
    }

    @PluginMethod
    fun show(call: PluginCall) {
        val texts = call.getObject("texts")
        val id = call.getLong("id")
        val endsAt = call.getLong("endsAt")
        val maxEndsAt = call.getLong("maxEndsAt")
        val stepSeconds = call.getInt("stepSeconds")
        if (texts == null || id == null || endsAt == null || maxEndsAt == null || stepSeconds == null) {
            call.reject("INVALID_REST_TIMER")
            return
        }
        val state = RestTimerState(
            id = id,
            endsAt = endsAt,
            maxEndsAt = maxEndsAt,
            stepSeconds = stepSeconds,
            status = RestTimerState.Status.RUNNING,
            texts = RestTimerState.Texts(
                title = texts.getString("title") ?: "",
                plusLabel = texts.getString("plusLabel") ?: "",
                skipLabel = texts.getString("skipLabel") ?: "",
                overTitle = texts.getString("overTitle") ?: "",
                overBody = texts.getString("overBody") ?: "",
                ongoingChannel = texts.getString("ongoingChannel") ?: "",
                overChannel = texts.getString("overChannel") ?: "",
            ),
        )
        RestTimerController.show(context, state)
        call.resolve()
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        RestTimerController.clear(context)
        call.resolve()
    }

    @PluginMethod
    fun current(call: PluginCall) {
        call.resolve(toJs(RestTimerController.current(context)))
    }


    private fun toJs(state: RestTimerState?): JSObject {
        val result = JSObject()
        if (state == null) return result.put("timer", null)
        return result.put(
            "timer",
            JSObject()
                .put("id", state.id)
                .put("endsAt", state.endsAt)
                .put("status", state.status.name.lowercase()),
        )
    }
}
