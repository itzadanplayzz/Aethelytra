module.exports = {
    app: {
        token: process.env.DISCORD_TOKEN || 'xxx',
        playing: '🎧 /playlist',
        global: true,
        guild: process.env.GUILD_ID || 'xxx',
        extraMessages: false,
        loopMessage: false,
        lang: 'en',
        enableEmojis: false,
    },

    emojis:{
        'back': '⏪',
        'skip': '⏩',
        'ResumePause': '⏯️',
        'savetrack': '💾',
        'volumeUp': '🔊',
        'volumeDown': '🔉',
        'loop': '🔁',
    },

    opt: {
        DJ: {
            enabled: false,
            roleName: '',
            commands: []
        },
        Translate_Timeout: 10000,
        maxVol: 100,
        spotifyBridge: true,
        volume: 75,
        leaveOnEmpty: false,
        leaveOnEmptyCooldown: 30000,
        leaveOnEnd: false,
        leaveOnEndCooldown: 30000,
        discordPlayer: {
            // v7 options (ytdlOptions was v6 legacy and is ignored).
            // Never skip ffmpeg: demuxed opus straight from YouTube can
            // reach clients as silence; always transcode via ffmpeg.
            skipFFmpeg: false,
            connectionTimeout: 30000,
            bufferingTimeout: 3000
        }
    }
};
