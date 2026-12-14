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
        // Never boost past 100: >100 is digital gain on already-mastered
        // tracks and clips (kresek). 100 = original level, no clipping.
        maxVol: 100,
        spotifyBridge: true,
        volume: 75,
        audio: {
            // Opus encoder bitrate: 'channel' = the voice channel's own
            // bitrate (the maximum that channel allows; raise it in the
            // Discord channel settings if the log shows 64000). The
            // @discord-player/opus encoder itself clamps to 128000 max.
            bitrate: 'channel',
            // In-band FEC + 1% expected packet loss: repairs lost
            // packets instead of crackling on a lossy connection.
            fec: true,
            plp: 0.01
        },
        leaveOnEmpty: false,
        leaveOnEmptyCooldown: 30000,
        leaveOnEnd: false,
        leaveOnEndCooldown: 30000,
        discordPlayer: {
            // v7 options (ytdlOptions was v6 legacy and is ignored).
            // skipFFmpeg MUST stay true on Altare: forcing an ffmpeg
            // transcode (851840f, 13 Des) regressed playback to
            // AbortError before playerStart with 0 bytes sent, while
            // demuxed opus reached playerStart and sent packets.
            // The silent-audio fix that never got to run is the
            // explicit setVolume/setBitrate in playerStart.js.
            skipFFmpeg: true,
            // Voice handshake on the free tier can be slow; the old
            // 30s entersState(Ready) wait is what threw AbortError.
            // ensureVoiceReady() in playbackGuard.js additionally
            // destroys + rejoins a connection stuck non-Ready.
            connectionTimeout: 120000,
            probeTimeout: 30000
        }
    }
};
