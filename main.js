require('dotenv').config();

const { Player } = require('discord-player');
const { Client, GatewayIntentBits } = require('discord.js');
const { YoutubeExtractor } = require('discord-player-youtubei');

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
// Register the Youtubei extractor. Set YOUTUBE_COOKIE in the environment
// (a logged-in YouTube cookie string) to reduce 403/429 stream failures.
const youtubeCookie = (process.env.YOUTUBE_COOKIE || '').trim();
if (youtubeCookie) {
    console.log('[music] YOUTUBE_COOKIE terdeteksi, extractor YouTube jalan dengan cookie login.');
} else {
    console.warn('[music] YOUTUBE_COOKIE kosong, extractor YouTube jalan tanpa cookie (rawan 403/429).');
}
player.extractors.register(YoutubeExtractor, youtubeCookie ? { cookie: youtubeCookie } : {});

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
require('./loader');

client.login(client.config.app.token).catch(async (e) => {
    if (e.message === 'An invalid token was provided.') {
        require('./process_tools').throwConfigError('app', 'token', '\n\t   ❌ Invalid Token Provided! ❌ \n\tChange the token in the config file\n');
    } else {
        console.error('❌ An error occurred while trying to login to the bot! ❌ \n', e);
    }
});
