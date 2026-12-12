// Shared playback guard: stops error spam when many tracks fail in a row.
//
// - /stop and the circuit breaker bump a per-guild "generation" so an
//   in-progress /playlist queuing loop aborts instead of re-adding tracks
//   or recreating the queue after a stop.
// - Consecutive track failures are counted once per track (playerError /
//   playerSkip / error can all fire for the same failure). Only the first
//   failure and the circuit-breaker summary are sent to the channel;
//   everything in between is console-only.

const MAX_CONSECUTIVE_FAILURES = 5;
const DEDUPE_WINDOW_MS = 10000;

const states = new Map();

function getState(guildId) {
    const key = guildId || 'unknown';
    let state = states.get(key);
    if (!state) {
        state = {
            generation: 0,
            stopped: false,
            tripped: false,
            consecutiveFailures: 0,
            lastFailureKey: null,
            lastFailureAt: 0,
        };
        states.set(key, state);
    }
    return state;
}

// Called when the user explicitly starts playback (/play, /playlist).
// Clears any previous stop/trip and invalidates older queuing loops.
function beginPlayback(guildId) {
    const state = getState(guildId);
    state.generation += 1;
    state.stopped = false;
    state.tripped = false;
    state.consecutiveFailures = 0;
    state.lastFailureKey = null;
    state.lastFailureAt = 0;
    return state.generation;
}

// Called by /stop. Works even when nothing is currently playing, so it
// also cancels an in-progress /playlist queuing loop.
function markStopped(guildId) {
    const state = getState(guildId);
    state.generation += 1;
    state.stopped = true;
    return state.generation;
}

function isCurrent(guildId, generation) {
    const state = getState(guildId);
    return state.generation === generation && !state.stopped && !state.tripped;
}

function isStopped(guildId) {
    const state = getState(guildId);
    return state.stopped || state.tripped;
}

function noteSuccess(guildId) {
    const state = getState(guildId);
    state.consecutiveFailures = 0;
    state.lastFailureKey = null;
    state.lastFailureAt = 0;
}

// Count one failed track. Returns { count, action } where action is:
// - 'notify-first': first failure, one brief channel notice is OK
// - 'silent':       log only, no channel message
// - 'trip':         circuit breaker just tripped (returned exactly once);
//                   caller must clear/delete the queue and send one summary
function noteFailure(queue, track) {
    const guildId = queue && queue.guild ? queue.guild.id : null;
    const state = getState(guildId);

    if (state.stopped || state.tripped) {
        return { count: state.consecutiveFailures, action: 'silent' };
    }

    const failedTrack = track || (queue ? queue.currentTrack : null);
    const key = failedTrack
        ? String(failedTrack.id || failedTrack.url || failedTrack.title || 'unknown-track')
        : 'unknown-track';
    const now = Date.now();
    if (key === state.lastFailureKey && now - state.lastFailureAt < DEDUPE_WINDOW_MS) {
        return { count: state.consecutiveFailures, action: 'silent' };
    }
    state.lastFailureKey = key;
    state.lastFailureAt = now;
    state.consecutiveFailures += 1;

    if (state.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        state.tripped = true;
        state.stopped = true;
        state.generation += 1; // abort any in-progress /playlist loop
        return { count: state.consecutiveFailures, action: 'trip' };
    }
    if (state.consecutiveFailures === 1) {
        return { count: state.consecutiveFailures, action: 'notify-first' };
    }
    return { count: state.consecutiveFailures, action: 'silent' };
}

// Clear upcoming tracks and tear the queue down, best-effort at each step
// so one failing call cannot leave the queue alive and spamming.
function destroyQueue(queue) {
    if (!queue) return;
    try { if (queue.tracks) queue.tracks.clear(); } catch (e) { /* ignore */ }
    try { if (queue.node) queue.node.stop(true); } catch (e) { /* ignore */ }
    try { queue.delete(); } catch (e) { /* ignore */ }
}

module.exports = {
    MAX_CONSECUTIVE_FAILURES,
    beginPlayback,
    markStopped,
    isCurrent,
    isStopped,
    noteSuccess,
    noteFailure,
    destroyQueue,
};
