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
    /**
     * The hunter swiped the countdown away (Android 14+ allows it). The rest
     * goes on and its alarm still fires; the countdown stays hidden until the
     * app changes the timer (a new rest, or -/+ in the app).
     */
    val dismissed: Boolean = false,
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

    /** What the app's show() leads to: the state to keep, and whether to post the countdown. */
    data class ShowDecision(val state: RestTimerState, val postCountdown: Boolean)

    /** "+15 s" from the shade: one step longer, never past the maximum. */
    fun extended(): RestTimerState = copy(endsAt = minOf(endsAt + stepSeconds * 1000L, maxEndsAt))

    fun skipped(): RestTimerState = copy(status = Status.SKIPPED)

    fun over(): RestTimerState = copy(status = Status.OVER)

    /** The countdown was swiped away while the rest runs; null = nothing to record. */
    fun dismissedAt(nowMs: Long): RestTimerState? = if (isRunningAt(nowMs)) copy(dismissed = true) else null

    /** After a reboot: a rest still running resumes, one that ended meanwhile is over. */
    fun afterReboot(nowMs: Long): RestTimerState =
        if (status == Status.RUNNING && endsAt <= nowMs) over() else this

    fun isRunningAt(nowMs: Long): Boolean = status == Status.RUNNING && endsAt > nowMs

    companion object {
        /**
         * The app asks to show [requested] (it does so on every change of its
         * timer, and again whenever it starts). Null = ignore the request.
         * - a rest already over: nothing to count down;
         * - the same rest skipped from the shade: never revive it;
         * - the same rest, swiped away, same end: the app is only re-sending,
         *   so keep it hidden (the alarm stays);
         * - otherwise (a new rest, or -/+ in the app): post the countdown.
         */
        fun resolveShow(previous: RestTimerState?, requested: RestTimerState, nowMs: Long): ShowDecision? {
            if (!requested.isRunningAt(nowMs)) return null
            val sameRest = previous != null && previous.id == requested.id
            if (sameRest && previous?.status == Status.SKIPPED) return null
            if (sameRest && previous?.dismissed == true && previous.status == Status.RUNNING &&
                previous.endsAt == requested.endsAt
            ) {
                return ShowDecision(previous, postCountdown = false)
            }
            return ShowDecision(requested.copy(dismissed = false), postCountdown = true)
        }
    }
}
