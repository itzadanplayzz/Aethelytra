const { Translate } = require('../../process_tools');
const { useMainPlayer } = require('discord-player');
const guard = require('../../playbackGuard');

// AFK home: auto-join Nobar/Ngobrol on startup, like the old AFK-Bot.
const AFK_GUILD_ID = '1382229810335453206';
const AFK_VOICE_CHANNEL_ID = '1565014170389446717';
const AFK_TEXT_CHANNEL_ID = '1393457121999192126';

module.exports = async (client) => {
    console.log(await Translate(`Logged to the client <${client.user.username}>.`));
    console.log(await Translate("Let's play some music !"));

    client.user.setActivity(client.config.app.playing);

    try {
        const guild = client.guilds.cache.get(AFK_GUILD_ID) || await client.guilds.fetch(AFK_GUILD_ID);
        const voiceChannel = guild.channels.cache.get(AFK_VOICE_CHANNEL_ID) || await guild.channels.fetch(AFK_VOICE_CHANNEL_ID);
        const textChannel = guild.channels.cache.get(AFK_TEXT_CHANNEL_ID) || await guild.channels.fetch(AFK_TEXT_CHANNEL_ID);

        const player = useMainPlayer();
        const queue = player.nodes.create(guild, {
            metadata: {
                channel: textChannel
            },
            volume: client.config.opt.volume,
            leaveOnEmpty: client.config.opt.leaveOnEmpty,
            leaveOnEmptyCooldown: client.config.opt.leaveOnEmptyCooldown,
            leaveOnEnd: client.config.opt.leaveOnEnd,
            leaveOnEndCooldown: client.config.opt.leaveOnEndCooldown,
        });

        guard.ensureMetadata(queue, textChannel);
        if (!queue.connection) {
            await queue.connect(voiceChannel);
        }
        console.log(`Auto-joined AFK voice channel <${voiceChannel.name}>.`);
    } catch (error) {
        console.log(`Auto-join AFK voice channel failed: ${error}`);
    }
}
