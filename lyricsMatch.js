// Pick the lyrics result that actually matches the playing track.
// Searching by title alone grabs a different song when the title is common
// (e.g. "Salah"), so score results by title + artist + duration and
// refuse weak matches instead of showing the wrong lyrics.
function norm(s) {
    return String(s || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
        .replace(/\b(feat|ft|featuring|official|video|audio|lyrics?|mv|hd|remaster(ed)?)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function tokens(s) {
    return new Set(norm(s).split(' ').filter(Boolean));
}

function overlap(a, b) {
    const ta = tokens(a), tb = tokens(b);
    if (!ta.size || !tb.size) return 0;
    let hit = 0;
    for (const t of ta) if (tb.has(t)) hit++;
    return hit / Math.max(ta.size, tb.size);
}

function score(track, result) {
    let s = 0;
    const titleSim = overlap(track.title, result.trackName || result.name);
    if (norm(track.title) === norm(result.trackName || result.name)) s += 50;
    else s += titleSim * 40;

    const author = track.author || '';
    if (author && result.artistName) {
        if (norm(author) === norm(result.artistName)) s += 35;
        else s += overlap(author, result.artistName) * 30;
        // YouTube titles often embed "Artist - Title"; check that too.
        if (norm(track.title).includes(norm(result.artistName))) s += 15;
    }

    const trackSec = track.durationMS ? track.durationMS / 1000 : null;
    const resSec = Number(result.duration) || null;
    if (trackSec && resSec) {
        const diff = Math.abs(trackSec - resSec);
        if (diff <= 3) s += 25;
        else if (diff <= 8) s += 15;
        else if (diff <= 15) s += 5;
        else if (diff > 30) s -= 25;
    }
    if (result.syncedLyrics) s += 3;
    return s;
}

async function searchLyrics(player, track) {
    const author = track.author && !/unknown/i.test(track.author) ? track.author : '';
    const queries = [
        author ? `${track.title} ${author}` : track.title,
        track.title,
    ];
    const seen = new Set();
    const all = [];
    for (const q of queries) {
        const results = await player.lyrics.search({ q }).catch(() => []);
        for (const r of results || []) {
            const key = `${r.trackName}|${r.artistName}|${r.duration}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (r.plainLyrics || r.syncedLyrics) all.push(r);
        }
        if (all.length && q !== queries[queries.length - 1]) {
            const best = Math.max(...all.map((r) => score(track, r)));
            if (best >= 70) break;
        }
    }
    if (!all.length) return null;
    all.sort((a, b) => score(track, b) - score(track, a));
    const best = all[0];
    // Weak match = probably a different song with the same title.
    if (score(track, best) < 45) return null;
    return best;
}

module.exports = { searchLyrics, score, norm };
