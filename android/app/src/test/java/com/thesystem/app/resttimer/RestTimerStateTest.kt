package com.thesystem.app.resttimer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun afterRebootARestThatEndedMeanwhileIsOver() {
        assertEquals(RestTimerState.Status.RUNNING, running.afterReboot(running.endsAt - 1).status)
        assertEquals(RestTimerState.Status.OVER, running.afterReboot(running.endsAt).status)
        assertEquals(RestTimerState.Status.SKIPPED, running.skipped().afterReboot(running.endsAt + 1).status)
    }
}
