// Shared playback guard: stops error spam when many tracks fail in a row.
const { QueryType, Track, Playlist, SearchResult } = require('discord-player');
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

// Keputusan Raden 2026-12-13 14:40 WIB: sumber fokus YouTube /
// YouTube Music saja. SoundCloud-first dimatikan, tidak ada fallback
// Spotify/Apple Music lagi. Pencarian teks selalu AUTO_SEARCH (validate youtubei menolak YOUTUBE_SEARCH)
// (extractor youtubei di main.js jalan dengan cookie login, dan juga
// menangani link music.youtube.com). Link YouTube/YT Music diteruskan
// apa adanya; link sumber lain hanya dibaca metadata-nya (author +
// title) lalu dicari di YouTube, supaya yang benar-benar diputar tetap
// dari YouTube. Kalau metadata tidak ketemu, hasilnya kosong — track
// non-YouTube tidak pernah di-queue.
function isYoutubeUrl(query) {
    try {
        const host = new URL((query || '').trim()).hostname.toLowerCase();
        return host === 'youtu.be' || host.endsWith('.youtu.be')
            || host === 'youtube.com' || host.endsWith('.youtube.com')
            || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com');
    } catch (e) {
        return false;
    }
}

async function searchYoutube(player, query, requestedBy) {
    // PENTING: extractor discord-player-youtubei validate()-nya untuk
    // query teks hanya menerima AUTO / AUTO_SEARCH / ARBITRARY, BUKAN
    // YOUTUBE_SEARCH. Pakai YOUTUBE_SEARCH = tidak ada extractor yang
    // cocok = hasil selalu 0 track tanpa error (kejadian 13 Des 15:35).
    // Extractor YouTube didaftarkan pertama di main.js, jadi AUTO_SEARCH
    // kena dia duluan; hasil non-YouTube tetap dibuang di bawah.
    let res = null;
    try {
        res = await player.search(query, { requestedBy, searchEngine: QueryType.AUTO_SEARCH });
    } catch (e) {
        console.log(`[music] search YouTube "${query}" gagal: ${e && e.message ? e.message : e}`);
        return null;
    }
    if (res?.tracks?.length) {
        const ytOnly = res.tracks.filter((track) => !track.source || track.source === 'youtube');
        if (ytOnly.length < res.tracks.length) {
            console.log(`[music] search "${query}": ${res.tracks.length - ytOnly.length} track non-YouTube dibuang, sisa ${ytOnly.length}`);
            applyTracks(res, ytOnly);
        }
    }
    dropPreviews(res, query, QueryType.AUTO_SEARCH);
    console.log(`[music] search YouTube "${query}" -> tracks=${res?.tracks?.length || 0} source=${res?.tracks?.[0]?.source || '?'} extractor=${res?.tracks?.[0]?.extractor?.identifier || '?'}`);
    return res;
}

// --- YouTube / YouTube Music playlist URLs --------------------------
// discord-player-youtubei only claims single-video URLs and text
// searches; a playlist URL (youtube.com/playlist?list=PL... or
// music.youtube.com/playlist?list=PL...) matched NO extractor, so
// /play answered "No results" with tracks=0 (tes Raden 13 Des 22:21).
// Resolve playlists ourselves through the Innertube browse endpoint
// (browseId "VL<playlistId>"), following continuation tokens, and
// hand /play a real discord-player Playlist of Track objects whose
// url is the plain watch URL. Streaming then goes through the normal
// generic path: the youtubei extractor validate()s the watch URL
// (queryType YOUTUBE_VIDEO) and stream()s it, exactly like a track
// that came from a single-video search. No per-video search needed,
// so a 100+ song playlist queues in one browse call per page.
const MAX_PLAYLIST_TRACKS = 500;
let youtubeCookieForPlaylist = '';

function setYoutubeCookie(cookie) {
    youtubeCookieForPlaylist = (cookie || '').trim();
}

// Returns the playlist id when the query is a YouTube/YT Music
// playlist link, else null. A watch link that merely carries a list
// (watch?v=...&list=PL...) stays a single video; /playlist links and
// list-only links are playlists.
function youtubePlaylistId(query) {
    if (!isUrlQuery(query) || !isYoutubeUrl(query)) return null;
    try {
        const url = new URL((query || '').trim());
        const list = url.searchParams.get('list');
        if (!list || !/^[A-Za-z0-9_-]+$/.test(list)) return null;
        const isPlaylistPath = /\/playlist\/?$/.test(url.pathname);
        const hasVideo = !!url.searchParams.get('v');
        if (!isPlaylistPath && hasVideo) return null;
        return list;
    } catch (e) {
        return null;
    }
}

function runsText(node) {
    if (!node) return '';
    if (typeof node.simpleText === 'string') return node.simpleText;
    if (Array.isArray(node.runs)) return node.runs.map((run) => run.text || '').join('');
    return '';
}

function parsePlaylistVideo(renderer) {
    if (!renderer || !renderer.videoId) return null;
    const title = runsText(renderer.title).trim();
    // Deleted/private entries stay in public playlists as placeholders.
    if (!title || title === '[Deleted video]' || title === '[Private video]') return null;
    const thumbs = renderer.thumbnail && Array.isArray(renderer.thumbnail.thumbnails)
        ? renderer.thumbnail.thumbnails : [];
    return {
        videoId: renderer.videoId,
        title,
        author: runsText(renderer.shortBylineText || renderer.longBylineText).trim(),
        duration: runsText(renderer.lengthText).trim(),
        thumbnail: thumbs.length ? thumbs[thumbs.length - 1].url : '',
    };
}

// Format Innertube baru (Des 2026): entri playlist datang sebagai
// lockupViewModel, bukan playlistVideoRenderer lagi. Tanpa parser ini
// playlist terbaca 0 lagu (laporan raden 16 Des 16:25, playlist publik
// 27 video halaman pertama tapi terkumpul 0).
function parseLockupVideo(lockup) {
    if (!lockup || !lockup.contentId) return null;
    if (lockup.contentType && lockup.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;
    const meta = lockup.metadata && lockup.metadata.lockupMetadataViewModel;
    const title = ((meta && meta.title && meta.title.content) || '').trim();
    if (!title || title === '[Deleted video]' || title === '[Private video]') return null;
    let author = '';
    const rows = meta && meta.metadata && meta.metadata.contentMetadataViewModel
        && meta.metadata.contentMetadataViewModel.metadataRows;
    if (Array.isArray(rows) && rows[0] && Array.isArray(rows[0].metadataParts)
        && rows[0].metadataParts[0] && rows[0].metadataParts[0].text) {
        author = (rows[0].metadataParts[0].text.content || '').trim();
    }
    const thumbVm = lockup.contentImage && lockup.contentImage.thumbnailViewModel;
    const sources = thumbVm && thumbVm.image && Array.isArray(thumbVm.image.sources)
        ? thumbVm.image.sources : [];
    let duration = '';
    for (const overlay of (thumbVm && thumbVm.overlays) || []) {
        const badges = overlay.thumbnailBottomOverlayViewModel
            && overlay.thumbnailBottomOverlayViewModel.badges;
        for (const badge of badges || []) {
            const text = badge.thumbnailBadgeViewModel && badge.thumbnailBadgeViewModel.text;
            if (text && /^\d+:\d{2}(:\d{2})?$/.test(text.trim())) duration = text.trim();
        }
    }
    return {
        videoId: lockup.contentId,
        title,
        author,
        duration,
        thumbnail: sources.length ? sources[sources.length - 1].url : '',
    };
}

// Walk a browse response collecting playlist entries in order plus
// the next continuation token. Only the playlist containers are read
// (playlistVideoListRenderer lama, itemSectionRenderer format baru,
// appendContinuationItemsAction buat halaman lanjutan), so sidebar /
// header copies of the same videos are not double-counted.
function collectPlaylistPage(data) {
    const videos = [];
    let continuation = null;
    const readItems = (items) => {
        for (const item of items || []) {
            if (item.playlistVideoRenderer) {
                const video = parsePlaylistVideo(item.playlistVideoRenderer);
                if (video) videos.push(video);
            } else if (item.lockupViewModel) {
                const video = parseLockupVideo(item.lockupViewModel);
                if (video) videos.push(video);
            } else if (item.continuationItemRenderer) {
                const token = item.continuationItemRenderer.continuationEndpoint
                    && item.continuationItemRenderer.continuationEndpoint.continuationCommand
                    && item.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
                if (token) continuation = token;
            } else if (item.continuationItemViewModel) {
                const cmd = item.continuationItemViewModel.continuationCommand
                    && item.continuationItemViewModel.continuationCommand.innertubeCommand
                    && item.continuationItemViewModel.continuationCommand.innertubeCommand.continuationCommand;
                if (cmd && cmd.token) continuation = cmd.token;
            }
        }
    };
    const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (node.playlistVideoListRenderer) {
            readItems(node.playlistVideoListRenderer.contents);
            return;
        }
        if (node.appendContinuationItemsAction) {
            readItems(node.appendContinuationItemsAction.continuationItems);
            return;
        }
        if (node.itemSectionRenderer) {
            // Format baru: lockup langsung di contents. Format lama:
            // playlistVideoListRenderer bersarang di dalam itemSection,
            // jadi anak-anaknya tetap harus dijelajahi.
            readItems(node.itemSectionRenderer.contents);
            for (const item of node.itemSectionRenderer.contents || []) walk(item);
            return;
        }
        if (node.continuationItemRenderer || node.continuationItemViewModel) {
            // Token halaman lanjutan bisa duduk langsung di sectionList,
            // di luar itemSection (format baru).
            readItems([node]);
            return;
        }
        for (const key of Object.keys(node)) walk(node[key]);
    };
    walk(data);
    return { videos, continuation };
}

async function innertubeBrowse(body) {
    const headers = {
        'content-type': 'application/json',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    };
    // Cookie (set from main.js) lets private/liked playlists resolve;
    // public playlists work without it.
    if (youtubeCookieForPlaylist) headers.cookie = youtubeCookieForPlaylist;
    const res = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
        method: 'POST',
        headers,
        // Tanpa timeout, fetch yang menggantung bikin /play playlist
        // diam selamanya tanpa log error (laporan raden 16 Des 10:50).
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'US' } },
            ...body,
        }),
    });
    if (!res.ok) throw new Error(`innertube browse HTTP ${res.status}`);
    return res.json();
}

function findYoutubeExtractor(player) {
    try {
        for (const ext of player.extractors.store.values()) {
            const id = String(ext.identifier || '').toLowerCase();
            if (id.includes('youtube')) return ext;
        }
    } catch (e) { /* logging only */ }
    return null;
}

async function searchYoutubePlaylist(player, query, playlistId, requestedBy) {
    const videos = [];
    let title = 'YouTube Playlist';
    let thumbnail = '';
    let continuation = null;
    let page = 0;
    do {
        const data = await innertubeBrowse(
            page === 0 ? { browseId: `VL${playlistId}` } : { continuation }
        );
        if (page === 0) {
            title = (data.metadata && data.metadata.playlistMetadataRenderer
                && data.metadata.playlistMetadataRenderer.title)
                || (data.microformat && data.microformat.microformatDataRenderer
                    && data.microformat.microformatDataRenderer.title)
                || title;
            const thumbs = data.microformat && data.microformat.microformatDataRenderer
                && data.microformat.microformatDataRenderer.thumbnail
                && data.microformat.microformatDataRenderer.thumbnail.thumbnails;
            if (Array.isArray(thumbs) && thumbs.length) thumbnail = thumbs[thumbs.length - 1].url;
            if (data.error) {
                console.log(`[music] playlist ${playlistId} error: ${JSON.stringify(data.error).slice(0, 300)}`);
                return null;
            }
        }
        const collected = collectPlaylistPage(data);
        videos.push(...collected.videos);
        continuation = collected.continuation;
        page += 1;
        console.log(`[music] playlist ${playlistId} halaman ${page}: +${collected.videos.length} video, total ${videos.length}, continuation=${continuation ? 'ada' : 'habis'}`);
    } while (continuation && videos.length < MAX_PLAYLIST_TRACKS && page < 10);

    if (!videos.length) return null;
    const capped = videos.slice(0, MAX_PLAYLIST_TRACKS);
    const extractor = findYoutubeExtractor(player);
    const requestedByUser = requestedBy && requestedBy.user ? requestedBy.user : requestedBy;
    const tracks = capped.map((video) => {
        const track = new Track(player, {
            title: video.title,
            author: video.author || 'Unknown',
            url: `https://www.youtube.com/watch?v=${video.videoId}`,
            thumbnail: video.thumbnail || thumbnail,
            duration: video.duration || '0:00',
            views: 0,
            requestedBy: requestedByUser || null,
            source: 'youtube',
            queryType: QueryType.YOUTUBE_VIDEO,
            raw: { source: 'youtube', videoId: video.videoId, playlistId },
        });
        if (extractor) track.extractor = extractor;
        return track;
    });
    const playlist = new Playlist(player, {
        title,
        description: '',
        thumbnail,
        type: 'playlist',
        source: 'youtube',
        author: { name: tracks[0] ? tracks[0].author : '', url: '' },
        id: playlistId,
        url: `https://www.youtube.com/playlist?list=${playlistId}`,
        tracks,
    });
    for (const track of tracks) track.playlist = playlist;
    console.log(`[music] playlist "${title}" (${playlistId}): ${tracks.length} track siap di-queue, extractor=${extractor ? extractor.identifier : '?'}`);
    return new SearchResult(player, {
        query,
        queryType: QueryType.YOUTUBE_PLAYLIST,
        extractor,
        playlist,
        tracks,
        requestedBy: requestedByUser || null,
    });
}

async function searchTrack(player, query, requestedBy) {
    let res = null;
    const playlistId = youtubePlaylistId(query);
    if (playlistId) {
        // Playlist YouTube / YT Music: resolve sendiri (extractor
        // tidak claim URL playlist). Gagal/kosong -> jatuh ke jalur
        // biasa di bawah supaya log-nya tetap kelihatan.
        try {
            res = await searchYoutubePlaylist(player, query, playlistId, requestedBy);
        } catch (e) {
            console.log(`[music] playlist ${playlistId} gagal: ${e && e.stack ? e.stack : e}`);
            res = null;
        }
        if (res?.tracks?.length) {
            console.log(`[music] search "${query}" -> playlist tracks=${res.tracks.length}`);
            return res;
        }
        console.log(`[music] playlist ${playlistId} kosong/gagal, lanjut jalur search biasa`);
    }
    if (isUrlQuery(query) && isYoutubeUrl(query)) {
        // Link YouTube / YouTube Music (music.youtube.com): resolve
        // langsung lewat extractor youtubei + cookie.
        res = await player.search(query, { requestedBy, searchEngine: QueryType.AUTO }).catch(() => null);
        dropPreviews(res, query, QueryType.AUTO);
    } else if (isUrlQuery(query)) {
        // Link non-YouTube: ambil author+title saja, putar versi
        // YouTube-nya. Tanpa metadata, kosongkan hasil.
        const meta = await player.search(query, { requestedBy, searchEngine: QueryType.AUTO }).catch(() => null);
        const first = meta?.tracks?.[0];
        const ytQuery = first ? [first.author, first.title].filter(Boolean).join(' ').trim() : '';
        if (ytQuery) {
            console.log(`[music] link non-YouTube, cari di YouTube: "${ytQuery}"`);
            res = await searchYoutube(player, ytQuery, requestedBy);
        }
        if (!res?.tracks?.length) {
            res = meta;
            if (res) applyTracks(res, []); // jangan queue sumber non-YouTube
        }
    } else {
        res = await searchYoutube(player, query, requestedBy);
    }

    const firstTrack = res?.tracks?.[0];
    console.log(`[music] search "${query}" -> source=${firstTrack?.source || '?'} extractor=${firstTrack?.extractor?.identifier || '?'} tracks=${res?.tracks?.length || 0}`);
    return res;
}

// --- Voice connection readiness -------------------------------------
// 13 Des 16:54 test (851840f): track queued, then player error
// "AbortError: operation aborted" with NO playerStart, bot showing
// the exclamation mark in VC, 0 bytes sent. That AbortError is
// discord-voip's entersState(connection, Ready, connectionTimeout)
// timing out inside playStream(): the voice connection was stuck
// signalling/connecting (never Ready), so playback aborted before
// it could start. discord-player reuses an existing non-destroyed
// connection as-is, so a stuck connection stays stuck forever.
// Fix: before a track starts (willPlayTrack), verify Ready; if the
// connection is stuck non-Ready, destroy it and rejoin fresh, then
// wait for Ready again. All state transitions are logged so the
// next failure shows exactly where the handshake stops.
function voiceStateOf(queue) {
    const conn = queue && queue.connection;
    return (conn && conn.state && conn.state.status) || null;
}

async function waitVoiceReady(queue, timeoutMs, label) {
    const deadline = Date.now() + timeoutMs;
    let last = voiceStateOf(queue);
    console.log(`[music] voice ${label}: state=${last || 'none'}, tunggu ready maks ${timeoutMs}ms`);
    while (Date.now() < deadline) {
        const state = voiceStateOf(queue);
        if (state !== last) {
            console.log(`[music] voice ${label}: state ${last || 'none'} -> ${state || 'none'}`);
            last = state;
        }
        if (state === 'ready') return true;
        if (!state || state === 'destroyed') return false;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    console.warn(`[music] voice ${label}: timeout, state terakhir=${voiceStateOf(queue) || 'none'}`);
    return voiceStateOf(queue) === 'ready';
}

async function ensureVoiceReady(queue, channel) {
    if (!queue) return false;
    try {
        if (voiceStateOf(queue) === 'ready') return true;
        // Capture the channel BEFORE destroying anything:
        // queue.channel reads through the dispatcher, which is
        // nulled when the dispatcher is destroyed.
        const targetChannel = channel || queue.channel || null;
        if (queue.connection) {
            // Give an in-progress handshake a short chance first.
            if (await waitVoiceReady(queue, 10000, 'awal')) return true;
            console.warn(`[music] voice stuck di state=${voiceStateOf(queue) || 'none'}, destroy + rejoin fresh`);
            try {
                if (queue.dispatcher && typeof queue.dispatcher.destroy === 'function') queue.dispatcher.destroy();
                else if (queue.connection && typeof queue.connection.destroy === 'function') queue.connection.destroy();
            } catch (e) {
                console.error('[music] destroy voice connection gagal:', e && e.message ? e.message : e);
            }
            // Let the destroyed state settle before rejoining, or
            // joinVoiceChannel may hand back the dying connection.
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        if (!targetChannel) {
            console.warn('[music] voice: tidak ada channel buat rejoin, lewati ensureVoiceReady');
            return false;
        }
        await queue.connect(targetChannel);
        const ok = await waitVoiceReady(queue, 30000, 'rejoin');
        console.log(`[music] voice rejoin ${ok ? 'ready' : 'BELUM ready'} (state=${voiceStateOf(queue) || 'none'})`);
        return ok;
    } catch (e) {
        console.error('[music] ensureVoiceReady gagal:', e && e.stack ? e.stack : e);
        return voiceStateOf(queue) === 'ready';
    }
}

module.exports = {
    MAX_CONSECUTIVE_FAILURES,
    ensureMetadata,
    ensureVoiceReady,
    voiceStateOf,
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
    setYoutubeCookie,
    youtubePlaylistId,
    isUrlQuery,
    isYoutubeUrl,
    isSoundCloudPreview,
};
