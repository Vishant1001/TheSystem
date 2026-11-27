package com.thesystem.app.resttimer

/**
 * The native rest timer's state (Phase 2.5, N6). Pure data and arithmetic, so
 * the rules are unit-tested without a device (RestTimerStateTest).
 *
 * [id] is the in-app timer's start instant (ms), which lets the app tell
 * "the timer I started" from an old one when it reconciles.
 */
data class RestTimerState(
    val id: Long,
    val endsAt: Long,
    /** The longest this rest may run (the app's max rest), as an instant. */
    val maxEndsAt: Long,
    val stepSeconds: Int,
    val status: Status,
    val texts: Texts,
) {
    enum class Status { RUNNING, OVER, SKIPPED }

    /** Every word the notifications show; they come from the app's copy. */
    data class Texts(
        val title: String,
        val plusLabel: String,
        val skipLabel: String,
        val overTitle: String,
        val overBody: String,
        val ongoingChannel: String,
        val overChannel: String,
    )

    /** "+15 s" from the shade: one step longer, never past the maximum. */
    fun extended(): RestTimerState = copy(endsAt = minOf(endsAt + stepSeconds * 1000L, maxEndsAt))

    fun skipped(): RestTimerState = copy(status = Status.SKIPPED)

    fun over(): RestTimerState = copy(status = Status.OVER)

    /** After a reboot: a rest still running resumes, one that ended meanwhile is over. */
    fun afterReboot(nowMs: Long): RestTimerState =
        if (status == Status.RUNNING && endsAt <= nowMs) over() else this

    fun isRunningAt(nowMs: Long): Boolean = status == Status.RUNNING && endsAt > nowMs
}
