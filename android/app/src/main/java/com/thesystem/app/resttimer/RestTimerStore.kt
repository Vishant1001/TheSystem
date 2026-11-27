package com.thesystem.app.resttimer

import android.content.Context
import org.json.JSONObject

/**
 * The rest timer persisted in SharedPreferences, so the receiver can act on
 * it with the app closed and after a reboot.
 */
internal object RestTimerStore {
    private const val PREFS = "rest_timer"
    private const val KEY = "state"

    fun read(context: Context): RestTimerState? {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
        return try {
            val json = JSONObject(raw)
            val texts = json.getJSONObject("texts")
            RestTimerState(
                id = json.getLong("id"),
                endsAt = json.getLong("endsAt"),
                maxEndsAt = json.getLong("maxEndsAt"),
                stepSeconds = json.getInt("stepSeconds"),
                status = RestTimerState.Status.valueOf(json.getString("status")),
                dismissed = json.optBoolean("dismissed", false),
                texts = RestTimerState.Texts(
                    title = texts.getString("title"),
                    plusLabel = texts.getString("plusLabel"),
                    skipLabel = texts.getString("skipLabel"),
                    overTitle = texts.getString("overTitle"),
                    overBody = texts.getString("overBody"),
                    ongoingChannel = texts.getString("ongoingChannel"),
                    overChannel = texts.getString("overChannel"),
                ),
            )
        } catch (unreadable: Exception) {
            // An unreadable record is no timer.
            null
        }
    }

    fun write(context: Context, state: RestTimerState?) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        if (state == null) {
            prefs.remove(KEY).apply()
            return
        }
        val texts = JSONObject()
            .put("title", state.texts.title)
            .put("plusLabel", state.texts.plusLabel)
            .put("skipLabel", state.texts.skipLabel)
            .put("overTitle", state.texts.overTitle)
            .put("overBody", state.texts.overBody)
            .put("ongoingChannel", state.texts.ongoingChannel)
            .put("overChannel", state.texts.overChannel)
        val json = JSONObject()
            .put("id", state.id)
            .put("endsAt", state.endsAt)
            .put("maxEndsAt", state.maxEndsAt)
            .put("stepSeconds", state.stepSeconds)
            .put("status", state.status.name)
            .put("dismissed", state.dismissed)
            .put("texts", texts)
        prefs.putString(KEY, json.toString()).apply()
    }
}
