// Shared playback guard: stops error spam when many tracks fail in a row.
const { QueryType } = require('discord-player');
//
// - /stop and the circuit breaker bump a per-guild "generation" so an
//   in-progress /playlist queuing loop aborts instead of re-adding tracks
//   or recreating the queue after a stop.
// - Consecutive track failures are counted once per track (playerError /
//   playerSkip / error can all fire for the same failure). Only the first
//   failure and the circuit-breaker summary are sent to the channel;
//   everything in between is console-only.
// - Queue metadata is guaranteed to exist (see ensureMetadata): a queue
//   created without metadata used to crash playerFinish on
//   queue.metadata.lyricsThread. discord-player's nodes.create() returns
//   an existing queue and silently ignores new options (metadata
//   included), so passing metadata to player.play()/nodes.create() is
//   NOT enough when the queue already exists.
// - A track that "finishes" without ever starting (or ends a few seconds
//   in) is a silent stream-extraction failure: the extractor handed
//   ffmpeg an empty/blocked stream, ffmpeg exited cleanly, and the
//   dispatcher emitted finish with no playerStart/playerError at all.
//   checkSilentFinish() detects that so it is logged and counted like
//   any other failure instead of looking like a normal track end.

const MAX_CONSECUTIVE_FAILURES = 5;
const DEDUPE_WINDOW_MS = 10000;
// A started track that ends faster than this (while being much longer)
// never really played: the stream was empty/blocked, or it was a
// SoundCloud Go+ preview snippet (30s of silence/preview, then finish).
// 35s covers the 30s preview; genuine songs are far longer.
const SILENT_FINISH_MAX_ELAPSED_MS = 35000;
// Tracks genuinely shorter than this may legitimately finish fast.
const SILENT_FINISH_MIN_DURATION_MS = 15000;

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
            startedTrackKey: null,
            startedAt: 0,
            intentionalSkipKey: null,
            intentionalSkipAt: 0,
        };
        states.set(key, state);
    }
    return state;
}

function trackKey(track) {
    if (!track) return 'unknown-track';
    return String(track.id || track.url || track.title || 'unknown-track');
}

function guildIdOf(queue) {
    return queue && queue.guild ? queue.guild.id : null;
}

// Guarantee queue.metadata is an object (with a text channel when one is
// known). Safe to call on every event/command; never throws.
function ensureMetadata(queue, channel) {
    if (!queue) return null;
    try {
        const current = queue.metadata;
        if (!current || typeof current !== 'object') {
            const next = channel ? { channel } : {};
            if (typeof queue.setMetadata === 'function') queue.setMetadata(next);
            else queue.metadata = next;
        } else if (channel && !current.channel) {
            const next = { ...current, channel };
            if (typeof queue.setMetadata === 'function') queue.setMetadata(next);
            else queue.metadata = next;
        }
        return queue.metadata;
    } catch (e) {
        console.error('[music] ensureMetadata gagal:', e && e.message ? e.message : e);
        return null;
    }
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
    state.startedTrackKey = null;
    state.startedAt = 0;
    state.intentionalSkipKey = null;
    state.intentionalSkipAt = 0;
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

// playerStart fired: remember which track actually started, and when.
function noteTrackStarted(queue, track) {
    const state = getState(guildIdOf(queue));
    state.startedTrackKey = trackKey(track || (queue ? queue.currentTrack : null));
    state.startedAt = Date.now();
}

// A manual skip/jump/seek-over-threshold also ends the dispatcher and
// fires playerFinish; that finish must not be counted as a failure.
function noteIntentionalSkip(queue, track) {
    const state = getState(guildIdOf(queue));
    state.intentionalSkipKey = trackKey(track || (queue ? queue.currentTrack : null));
    state.intentionalSkipAt = Date.now();
}

// Decide whether a playerFinish was a silent extraction failure.
// Returns { silent, reason, elapsedMs } where reason is
// 'no-playerStart' | 'ended-too-fast' | null.
function checkSilentFinish(queue, track) {
    const none = { silent: false, reason: null, elapsedMs: null };
    if (!queue || !track) return none;
    const state = getState(guildIdOf(queue));
    const key = trackKey(track);
    const now = Date.now();

    const started = state.startedTrackKey === key;
    const elapsedMs = started ? now - state.startedAt : null;
    if (started) {
        state.startedTrackKey = null;
        state.startedAt = 0;
    }

    if (state.stopped || state.tripped) return { ...none, elapsedMs };

    if (state.intentionalSkipKey === key && now - state.intentionalSkipAt < DEDUPE_WINDOW_MS) {
        state.intentionalSkipKey = null;
        state.intentionalSkipAt = 0;
        return { ...none, elapsedMs };
    }

    // Already counted via playerSkip (ERR_NO_STREAM path also emits a
    // dispatcher finish): do not count or log it twice.
    if (state.lastFailureKey === key && now - state.lastFailureAt < DEDUPE_WINDOW_MS) {
        return { ...none, elapsedMs };
    }

    const durationMs = Number(track.durationMS) || 0;
    const preview = isSoundCloudPreview(track);
    if (!preview && durationMs > 0 && durationMs < SILENT_FINISH_MIN_DURATION_MS) {
        return { ...none, elapsedMs };
    }

    if (!started) return { silent: true, reason: 'no-playerStart', elapsedMs: null };
    if (preview) {
        return { silent: true, reason: 'soundcloud-preview', elapsedMs };
    }
    // Ended well before the track's own duration: silent/blocked stream.
    // A track that played to (near) its end is a real success and only
    // then resets the consecutive-failure counter. Resetting on
    // playerStart (the old behaviour) made the counter stick at 1:
    // every silent 30s preview "started", reset the count, finished,
    // and the breaker never tripped.
    const playedToEnd = durationMs > 0 && elapsedMs !== null && elapsedMs >= durationMs - 10000;
    if (elapsedMs !== null && elapsedMs < SILENT_FINISH_MAX_ELAPSED_MS && !playedToEnd) {
        return { silent: true, reason: 'ended-too-fast', elapsedMs };
    }
    if (playedToEnd || (elapsedMs !== null && elapsedMs >= SILENT_FINISH_MAX_ELAPSED_MS)) {
        noteSuccess(guildIdOf(queue));
    }
    return { ...none, elapsedMs };
}

// Count one failed track. Returns { count, action } where action is:
// - 'notify-first': first failure, one brief channel notice is OK
// - 'silent':       log only, no channel message
// - 'trip':         circuit breaker just tripped (returned exactly once);
//                   caller must clear/delete the queue and send one summary
function noteFailure(queue, track) {
    const state = getState(guildIdOf(queue));

    if (state.stopped || state.tripped) {
        return { count: state.consecutiveFailures, action: 'silent' };
    }

    const failedTrack = track || (queue ? queue.currentTrack : null);
    const key = trackKey(failedTrack);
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

function isUrlQuery(query) {
    return /^https?:\/\//i.test((query || '').trim());
}

// SoundCloud Go+ / rights-restricted tracks only stream a 30s preview
// (often silent in a bot). Their metadata says so: policy is not ALLOW,
// or duration is exactly 30s while full_duration is longer. Such tracks
// must never be queued; fall back to another source instead.
function isSoundCloudPreview(track) {
    if (!track) return false;
    const meta = track.metadata || track.raw || {};
    if (typeof meta.policy === 'string' && meta.policy.toUpperCase() !== 'ALLOW') return true;
    const duration = Number(meta.duration) || Number(track.durationMS) || 0;
    const fullDuration = Number(meta.full_duration) || 0;
    return duration === 30000 && fullDuration > 30000;
}

// discord-player v7 SearchResult.tracks is a GETTER-ONLY property:
// `res.tracks = playable` silently does nothing (non-strict mode), so
// the preview filter was lost, the fallback check below saw the
// original 10 tracks, never fell back, and the preview track got
// queued. Always apply a filtered list through setTracks().
function applyTracks(res, tracks) {
    if (!res) return res;
    if (typeof res.setTracks === 'function') res.setTracks(tracks);
    else res.tracks = tracks;
    // A playlist result is queued as res.playlist by /play, so its
    // tracks must be filtered too (Playlist.tracks is a plain field).
    if (res.playlist && Array.isArray(res.playlist.tracks)) {
        res.playlist.tracks = res.playlist.tracks.filter((track) => !isSoundCloudPreview(track));
    }
    return res;
}

// Drop preview-only tracks from a result in place (via setTracks).
// Returns how many were dropped.
function dropPreviews(res, query, engineLabel) {
    if (!res?.tracks?.length) return 0;
    const playable = res.tracks.filter((track) => !isSoundCloudPreview(track));
    const dropped = res.tracks.length - playable.length;
    if (dropped > 0) {
        console.log(`[music] search "${query}" (${engineLabel}): ${dropped} track SoundCloud preview-only dibuang, sisa ${playable.length}`);
    }
    applyTracks(res, playable);
    return dropped;
}

// Explicit fallback chain when SoundCloud has nothing playable (e.g.
// every result is a Go+ preview). QueryType.AUTO is NOT used here: it
// can resolve straight back to the same source. YouTube runs with the
// login cookie registered in main.js; Spotify/Apple Music bridge to a
// playable source. Returns the first result with playable tracks, or
// null when every source is empty/failing.
const FALLBACK_ENGINES = [
    QueryType.YOUTUBE_SEARCH,
    QueryType.SPOTIFY_SEARCH,
    QueryType.APPLE_MUSIC_SEARCH,
];

async function searchFallback(player, query, requestedBy) {
    for (const engine of FALLBACK_ENGINES) {
        let res = null;
        try {
            res = await player.search(query, { requestedBy, searchEngine: engine });
        } catch (e) {
            console.log(`[music] fallback ${engine} "${query}" gagal: ${e && e.message ? e.message : e}`);
            continue;
        }
        dropPreviews(res, query, engine);
        const count = res?.tracks?.length || 0;
        console.log(`[music] fallback ${engine} "${query}" -> tracks=${count} source=${res?.tracks?.[0]?.source || '?'}`);
        if (count > 0) return res;
    }
    return null;
}

async function searchTrack(player, query, requestedBy) {
    let res = null;
    if (isUrlQuery(query)) {
        res = await player.search(query, { requestedBy, searchEngine: QueryType.AUTO }).catch(() => null);
        const firstDropped = res?.tracks?.find((track) => isSoundCloudPreview(track));
        dropPreviews(res, query, QueryType.AUTO);
        if (!res?.tracks?.length && firstDropped) {
            // Direct link to a preview-only track: search the same song
            // on another source instead of queueing 30s of silence.
            const fallbackQuery = [firstDropped.author, firstDropped.title].filter(Boolean).join(' ').trim();
            if (fallbackQuery) {
                console.log(`[music] link preview-only, fallback cari "${fallbackQuery}" di sumber lain`);
                res = (await searchFallback(player, fallbackQuery, requestedBy)) || res;
            }
        }
    } else {
        res = await player.search(query, { requestedBy, searchEngine: QueryType.SOUNDCLOUD_SEARCH }).catch(() => null);
        dropPreviews(res, query, QueryType.SOUNDCLOUD_SEARCH);
        if (!res?.tracks?.length) {
            // SoundCloud empty or ALL results preview-only: really move
            // to another source (YouTube with cookie, then Spotify,
            // then Apple Music).
            const fallback = await searchFallback(player, query, requestedBy);
            if (fallback) res = fallback;
            else if (res) applyTracks(res, []); // never hand back previews
        }
    }

    const firstTrack = res?.tracks?.[0];
    console.log(`[music] search "${query}" -> source=${firstTrack?.source || '?'} extractor=${firstTrack?.extractor?.identifier || '?'} tracks=${res?.tracks?.length || 0}`);
    return res;
}

module.exports = {
    MAX_CONSECUTIVE_FAILURES,
    ensureMetadata,
    trackKey,
    beginPlayback,
    markStopped,
    isCurrent,
    isStopped,
    noteSuccess,
    noteFailure,
    noteTrackStarted,
    noteIntentionalSkip,
    checkSilentFinish,
    destroyQueue,
    searchTrack,
    isUrlQuery,
    isSoundCloudPreview,
};
