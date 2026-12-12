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
const { DefaultExtractors } = require('@discord-player/extractor');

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

const player = new Player(client, client.config.opt.discordPlayer);

// YouTube cookie sources, in order:
// 1. YOUTUBE_COOKIE env (raw cookie string)
// 2. cookies.txt file (Netscape format, e.g. exported from a logged-in
//    browser; path overridable via YOUTUBE_COOKIE_FILE, default ./cookies.txt)
function loadYoutubeCookie() {
    const fromEnv = (process.env.YOUTUBE_COOKIE || '').trim();
    if (fromEnv) return { cookie: fromEnv, source: 'env YOUTUBE_COOKIE' };
    const fs = require('fs');
    const path = require('path');
    const file = process.env.YOUTUBE_COOKIE_FILE || path.join(__dirname, 'cookies.txt');
    try {
        if (!fs.existsSync(file)) return { cookie: '', source: '' };
        const pairs = [];
        for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const parts = trimmed.split('\t');
            if (parts.length >= 7) {
                // Netscape: domain, flag, path, secure, expiry, name, value
                pairs.push(`${parts[5]}=${parts.slice(6).join('\t')}`);
            } else if (trimmed.includes('=')) {
                pairs.push(trimmed.replace(/;$/, ''));
            }
        }
        if (pairs.length) return { cookie: pairs.join('; '), source: `file ${path.basename(file)} (${pairs.length} cookie)` };
    } catch (err) {
        console.error('[music] gagal baca cookies.txt:', err && err.stack ? err.stack : err);
    }
    return { cookie: '', source: '' };
}

const { cookie: youtubeCookie, source: cookieSource } = loadYoutubeCookie();
if (youtubeCookie) {
    console.log(`[music] cookie YouTube terdeteksi dari ${cookieSource}, extractor jalan dengan cookie login.`);
} else {
    console.warn('[music] cookie YouTube tidak ada (env YOUTUBE_COOKIE / cookies.txt kosong), extractor jalan tanpa cookie (rawan 403/429), fallback SoundCloud aktif.');
}
player.extractors.register(YoutubeExtractor, youtubeCookie ? { cookie: youtubeCookie } : {});

// SoundCloud, Spotify, Apple Music, Vimeo, Reverbnation, Attachment.
// Spotify/Apple Music tracks bridge to a playable source automatically.
player.extractors.loadMulti(DefaultExtractors).then(() => {
    console.log('[music] extractor bawaan terdaftar: SoundCloud, Spotify, Apple Music, Vimeo, dll.');
}).catch((err) => {
    console.error('[music] gagal daftar extractor bawaan:', err && err.stack ? err.stack : err);
});

// Guarantee every queue has metadata from birth. nodes.create() returns
// an existing queue and ignores new options, so a queue first created
// without metadata stayed metadata-less and crashed playerFinish.
const playbackGuard = require('./playbackGuard');
player.events.on('queueCreate', (queue) => {
    playbackGuard.ensureMetadata(queue);
    console.log('[music] queueCreate guild:', queue && queue.guild ? queue.guild.id : '?', 'metadata channel:', !!(queue && queue.metadata && queue.metadata.channel));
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

client.login(client.config.app.token).catch(async (e) => {
    if (e.message === 'An invalid token was provided.') {
        require('./process_tools').throwConfigError('app', 'token', '\n\t   ❌ Invalid Token Provided! ❌ \n\tChange the token in the config file\n');
    } else {
        console.error('❌ An error occurred while trying to login to the bot! ❌ \n', e);
    }
});
