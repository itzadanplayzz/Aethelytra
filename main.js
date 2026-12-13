require('dotenv').config();

const { Player } = require('discord-player');
const { Client, GatewayIntentBits } = require('discord.js');
// discord-player-youtubei 3.1.4 exports YoutubeiExtractor; newer 3.x
// releases renamed it to YoutubeExtractor. Accept either name so a fresh
// install/redeploy on the panel does not crash on an undefined extractor.
const youtubei = require('discord-player-youtubei');
const YoutubeExtractor = youtubei.YoutubeExtractor || youtubei.YoutubeiExtractor;
if (!YoutubeExtractor) {
    throw new Error('discord-player-youtubei: YoutubeExtractor/YoutubeiExtractor export not found');
}
const { DefaultExtractors, SoundCloudExtractor } = require('@discord-player/extractor');

global.client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
    ],
    disableMentions: 'everyone',
});

client.config = require('./config');

let ffmpegPath = null;
try { ffmpegPath = require('ffmpeg-static'); } catch (e) { /* fall back to system ffmpeg */ }
// require('ffmpeg-static') only returns a path string; on the panel
// the binary may be missing/non-executable after a reinstall, and
// passing a dead path breaks every stream silently. Verify it is
// executable, otherwise fall back to a system ffmpeg.
if (ffmpegPath) {
    try {
        require('fs').accessSync(ffmpegPath, require('fs').constants.X_OK);
    } catch (e) {
        console.warn(`[music] ffmpeg-static tidak executable (${ffmpegPath}), pakai ffmpeg sistem`);
        ffmpegPath = null;
    }
}
const player = new Player(client, {
    ...client.config.opt.discordPlayer,
    ...(ffmpegPath ? { ffmpegPath } : {}),
});
console.log(`[music] ffmpegPath: ${ffmpegPath || '(sistem)'}, skipFFmpeg: ${client.config.opt.discordPlayer.skipFFmpeg}`);
try {
    const { DependencyReportGenerator } = require('discord-player');
    const report = DependencyReportGenerator.generate();
    console.log('[music] dependency report:', JSON.stringify(report));
} catch (e) {
    console.error('[music] dependency report gagal:', e && e.message ? e.message : e);
}

// YouTube cookie sources, in order:
// 1. YOUTUBE_COOKIE env (raw cookie string or Netscape format)
// 2. cookies.txt file (Netscape format, e.g. exported from a logged-in
//    browser; path overridable via YOUTUBE_COOKIE_FILE, default ./cookies.txt)
function parseNetscapeCookies(text) {
    const cookieMap = new Map(); // name -> { value, domain }

    for (const rawLine of (text || '').split(/\r?\n/)) {
        let line = rawLine.trim();
        if (line.startsWith('#HttpOnly_')) {
            line = line.slice('#HttpOnly_'.length).trim();
        }
        if (!line || line.startsWith('#')) continue;

        const parts = line.split('\t');
        if (parts.length >= 7) {
            // Netscape: domain, flag, path, secure, expiry, name, value
            const rawDomain = parts[0].trim();
            const cleanDomain = rawDomain.replace(/^\./, '').toLowerCase();
            const isYoutubeDomain = cleanDomain === 'youtube.com' || cleanDomain.endsWith('.youtube.com');
            const isGoogleDomain = cleanDomain === 'google.com' || cleanDomain.endsWith('.google.com');
            if (!isYoutubeDomain && !isGoogleDomain) {
                continue;
            }

            const expiry = Number(parts[4]);
            if (expiry > 0 && expiry * 1000 < Date.now()) {
                continue;
            }

            const name = parts[5].trim();
            const value = parts.slice(6).join('\t').trim();
            if (!name) continue;

            const isYt = isYoutubeDomain;
            const existing = cookieMap.get(name);
            if (!existing || (!existing.isYt && isYt)) {
                cookieMap.set(name, { value, isYt });
            }
        } else if (line.includes('=')) {
            const clean = line.replace(/;$/, '').trim();
            const eqIdx = clean.indexOf('=');
            if (eqIdx > 0) {
                const name = clean.slice(0, eqIdx).trim();
                const value = clean.slice(eqIdx + 1).trim();
                if (name && !cookieMap.has(name)) {
                    cookieMap.set(name, { value, isYt: false });
                }
            }
        }
    }

    const pairs = [];
    for (const [name, entry] of cookieMap.entries()) {
        pairs.push(`${name}=${entry.value}`);
    }
    return pairs.join('; ');
}

function loadYoutubeCookie() {
    const fs = require('fs');
    const path = require('path');
    const fromEnv = (process.env.YOUTUBE_COOKIE || '').trim();

    let cookie = '';
    let source = '';
    let cookieFile = '';

    const defaultFile = process.env.YOUTUBE_COOKIE_FILE || path.join(__dirname, 'cookies.txt');
    const fileExists = fs.existsSync(defaultFile);
    if (fileExists) {
        cookieFile = defaultFile;
    }

    if (fromEnv) {
        if (fromEnv.includes('\t') || fromEnv.includes('\n')) {
            cookie = parseNetscapeCookies(fromEnv);
            source = 'env YOUTUBE_COOKIE (Netscape format)';
        } else {
            cookie = fromEnv;
            source = 'env YOUTUBE_COOKIE';
        }
    } else if (fileExists) {
        try {
            const content = fs.readFileSync(defaultFile, 'utf8');
            cookie = parseNetscapeCookies(content);
            source = `file ${path.basename(defaultFile)}`;
        } catch (err) {
            console.error('[music] gagal baca cookies.txt:', err && err.stack ? err.stack : err);
        }
    }

    // Check key auth cookies presence
    const keyAuthNames = ['SAPISID', '__Secure-3PAPISID', 'SID', 'LOGIN_INFO', '__Secure-1PSID'];
    const presentKeys = [];
    const absentKeys = [];

    const parsedNames = new Set(
        cookie ? cookie.split(';').map(p => p.trim().split('=')[0]).filter(Boolean) : []
    );

    for (const name of keyAuthNames) {
        if (parsedNames.has(name)) {
            presentKeys.push(name);
        } else {
            absentKeys.push(name);
        }
    }

    console.log(`[music] cookie parsing: count=${parsedNames.size} present=[${presentKeys.join(', ')}] absent=[${absentKeys.join(', ')}]`);
    if (cookie && !parsedNames.has('SAPISID') && !parsedNames.has('__Secure-3PAPISID')) {
        console.warn('[music] login cookies missing (export may be logged-out/expired).');
    }

    return { cookie, source, cookieFile };
}

const { cookie: youtubeCookie, source: cookieSource, cookieFile } = loadYoutubeCookie();
if (youtubeCookie) {
    console.log(`[music] cookie YouTube terdeteksi dari ${cookieSource}, extractor jalan dengan cookie login.`);
} else {
    console.warn('[music] cookie YouTube tidak ada (env YOUTUBE_COOKIE / cookies.txt kosong), extractor jalan tanpa cookie (rawan 403/429), fallback SoundCloud aktif.');
}

const youtubeOptions = {
    downloads: {
        trialOrder: ['adaptive', 'sabr', 'yt-dlp'],
        ...(cookieFile ? { ytdlp: { cookiePath: cookieFile } } : {})
    }
};
if (youtubeCookie) youtubeOptions.cookie = youtubeCookie;
// Registration is async (YouTube extractor creates its Innertube client
// in activate()). It MUST be awaited before login/search, otherwise
// early searches can hit a half-registered extractor and return empty.
// YouTube is registered FIRST so AUTO_SEARCH text queries hit it before
// SoundCloud/Spotify/etc. (its validate() only accepts AUTO/AUTO_SEARCH
// for text, not YOUTUBE_SEARCH).
const extractorsReady = (async () => {
    await player.extractors.register(YoutubeExtractor, youtubeOptions);
    console.log('[music] extractor YouTube terdaftar.');
})();

// SoundCloud is registered explicitly so an optional client id / OAuth
// token can be supplied via env (SOUNDCLOUD_CLIENT_ID /
// SOUNDCLOUD_OAUTH_TOKEN) without code changes. Without them the
// extractor auto-fetches a client id. Preview-only (Go+) tracks are
// filtered out at search time in playbackGuard.searchTrack().
const soundCloudOptions = {};
if (process.env.SOUNDCLOUD_CLIENT_ID) soundCloudOptions.clientId = process.env.SOUNDCLOUD_CLIENT_ID;
if (process.env.SOUNDCLOUD_OAUTH_TOKEN) soundCloudOptions.oauthToken = process.env.SOUNDCLOUD_OAUTH_TOKEN;
const allExtractorsReady = extractorsReady.then(async () => {
    await player.extractors.register(SoundCloudExtractor, soundCloudOptions);
    console.log(`[music] extractor SoundCloud terdaftar (clientId env: ${soundCloudOptions.clientId ? 'ada' : 'tidak ada, auto'}, oauth env: ${soundCloudOptions.oauthToken ? 'ada' : 'tidak ada'}).`);
    // Spotify, Apple Music, Vimeo, Reverbnation, Attachment (SoundCloud
    // already registered above, exclude it to avoid a duplicate).
    const otherExtractors = DefaultExtractors.filter((Extractor) => Extractor !== SoundCloudExtractor);
    await player.extractors.loadMulti(otherExtractors);
    const ids = [];
    try {
        for (const ext of player.extractors.store.values()) ids.push(ext.identifier || ext.constructor.name);
    } catch (e) { /* logging only */ }
    console.log(`[music] semua extractor terdaftar (${ids.length}): ${ids.join(', ')}`);
}).catch((err) => {
    console.error('[music] gagal daftar extractor:', err && err.stack ? err.stack : err);
});

// Guarantee every queue has metadata from birth. nodes.create() returns
// an existing queue and ignores new options, so a queue first created
// without metadata stayed metadata-less and crashed playerFinish.
const playbackGuard = require('./playbackGuard');
// Playlist resolver in playbackGuard uses the same cookie so
// private/liked YouTube playlists can resolve too.
if (youtubeCookie) playbackGuard.setYoutubeCookie(youtubeCookie);
player.events.on('queueCreate', (queue) => {
    playbackGuard.ensureMetadata(queue);
    console.log('[music] queueCreate guild:', queue && queue.guild ? queue.guild.id : '?', 'metadata channel:', !!(queue && queue.metadata && queue.metadata.channel));
});

// Log every voice connection state transition. The 13 Des AbortError
// was a connection stuck non-Ready; without these logs the panel log
// cannot show where the handshake stops (signalling/connecting/ready).
player.events.on('connection', (queue) => {
    const conn = queue && queue.connection;
    console.log('[music] voice connection event, state:', playbackGuard.voiceStateOf(queue) || 'none', 'channel:', queue && queue.channel ? queue.channel.name : '?');
    if (conn && typeof conn.on === 'function' && !conn.__musicStateLogged) {
        conn.__musicStateLogged = true;
        conn.on('stateChange', (oldState, newState) => {
            console.log(`[music] voice state ${oldState && oldState.status} -> ${newState && newState.status}`);
        });
        conn.on('error', (e) => console.error('[music] voice connection error:', e && e.stack ? e.stack : e));
    }
});

// Log full error stacks so stream/extractor failures are diagnosable from host logs.
player.events.on('error', (queue, error) => {
    console.error('[music] player error:', error && error.stack ? error.stack : error);
});
player.events.on('playerError', (queue, error, track) => {
    console.error('[music] playerError track:', track && track.title, '\n', error && error.stack ? error.stack : error);
});
process.on('unhandledRejection', (reason) => {
    console.error('[music] unhandledRejection:', reason && reason.stack ? reason.stack : reason);
});

console.clear();
// loader.js exports a function (panel structure); call it with the client.
require('./loader')(client);

// Login only after every extractor finished registering/activating.
allExtractorsReady.then(() => client.login(client.config.app.token)).catch(async (e) => {
    if (e.message === 'An invalid token was provided.') {
        require('./process_tools').throwConfigError('app', 'token', '\n\t   ❌ Invalid Token Provided! ❌ \n\tChange the token in the config file\n');
    } else {
        console.error('❌ An error occurred while trying to login to the bot! ❌ \n', e);
    }
});
