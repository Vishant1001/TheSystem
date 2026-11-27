package com.thesystem.app.resttimer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RestTimerStateTest {
    private val texts = RestTimerState.Texts("Rest", "+15 s", "Skip", "[REST OVER]", "Next set.", "Rest timer", "Rest over")
    private val start = 1_000_000L
    private val running = RestTimerState(
        id = start,
        endsAt = start + 90_000,
        maxEndsAt = start + 600_000,
        stepSeconds = 15,
        status = RestTimerState.Status.RUNNING,
        texts = texts,
    )

    @Test
    fun extendAddsOneStep() {
        assertEquals(start + 105_000, running.extended().endsAt)
    }

    @Test
    fun extendNeverPassesTheMaximum() {
        val nearMax = running.copy(endsAt = start + 595_000)
        assertEquals(start + 600_000, nearMax.extended().endsAt)
        assertEquals(start + 600_000, nearMax.extended().extended().endsAt)
    }

    @Test
    fun skipAndOverChangeOnlyTheStatus() {
        assertEquals(RestTimerState.Status.SKIPPED, running.skipped().status)
        assertEquals(RestTimerState.Status.OVER, running.over().status)
        assertEquals(running.endsAt, running.over().endsAt)
    }

    @Test
    fun runningOnlyBeforeTheEnd() {
        assertTrue(running.isRunningAt(running.endsAt - 1))
        assertFalse(running.isRunningAt(running.endsAt))
        assertFalse(running.skipped().isRunningAt(start))
    }

    @Test
    fun swipingTheCountdownAwayIsRecordedOnlyWhileTheRestRuns() {
        assertEquals(true, running.dismissedAt(start + 1_000)?.dismissed)
        assertNull(running.dismissedAt(running.endsAt))
        assertNull(running.over().dismissedAt(start))
    }

    @Test
    fun aDismissedCountdownStaysHiddenWhenTheAppOnlyResends() {
        val dismissed = running.copy(dismissed = true)
        val decision = RestTimerState.resolveShow(dismissed, running, start + 1_000)
        val shown = requireNotNull(decision)
        assertFalse(shown.postCountdown)
        assertTrue(shown.state.dismissed)
    }

    @Test
    fun aDismissedCountdownComesBackOnAnAppChange() {
        val dismissed = running.copy(dismissed = true)
        // In-app +15 s: same rest, new end.
        val plus = RestTimerState.resolveShow(dismissed, running.copy(endsAt = running.endsAt + 15_000), start + 1_000)
        assertTrue(requireNotNull(plus).postCountdown)
        assertFalse(plus.state.dismissed)
        assertEquals(running.endsAt + 15_000, plus.state.endsAt)
        // A new rest.
        val next = RestTimerState.resolveShow(dismissed, running.copy(id = start + 5_000, endsAt = start + 95_000), start + 5_000)
        assertTrue(requireNotNull(next).postCountdown)
    }

    @Test
    fun showIgnoresEndedRestsAndSkippedOnes() {
        assertNull(RestTimerState.resolveShow(null, running, running.endsAt))
        assertNull(RestTimerState.resolveShow(running.skipped(), running, start + 1_000))
        // A rest that ended may be extended past now from the app.
        assertTrue(requireNotNull(RestTimerState.resolveShow(running.over(), running, start + 1_000)).postCountdown)
    }

    @Test
    fun afterRebootARestThatEndedMeanwhileIsOver() {
        assertEquals(RestTimerState.Status.RUNNING, running.afterReboot(running.endsAt - 1).status)
        assertEquals(RestTimerState.Status.OVER, running.afterReboot(running.endsAt).status)
        assertEquals(RestTimerState.Status.SKIPPED, running.skipped().afterReboot(running.endsAt + 1).status)
    }
}
