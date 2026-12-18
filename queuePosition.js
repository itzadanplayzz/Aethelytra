// Queue position + playback progress helpers.
// Position is derived from play history: songs already finished +
// the current one, out of history + current + upcoming.
function position(queue) {
    const history = queue?.history?.tracks?.size ?? queue?.history?.size ?? 0;
    const upcoming = queue?.tracks?.size ?? 0;
    const current = history + 1;
    const total = history + 1 + upcoming;
    return { current, total, upcoming };
}

function fmt(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '0:00';
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function progress(queue) {
    try {
        const ts = queue?.node?.getTimestamp?.();
        if (ts?.current && ts?.total) {
            return { elapsed: fmt(ts.current.value), total: fmt(ts.total.value) };
        }
    } catch {}
    const track = queue?.currentTrack;
    return { elapsed: '0:00', total: track?.duration || fmt(track?.durationMS) };
}

module.exports = { position, progress, fmt };
