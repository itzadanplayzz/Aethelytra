const { useMainPlayer, useQueue } = require('discord-player');
const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = {
    name: 'join',
    description: ("Join your voice channel"),
    voiceChannel: true,

    async execute({ inter, client }) {
        const player = useMainPlayer();
        const embed = new EmbedBuilder().setColor('#2f3136');

        try {
            let queue = useQueue(inter.guild);
            if (!queue) {
                queue = player.nodes.create(inter.guild, {
                    metadata: {
                        channel: inter.channel
                    },
                    volume: client.config.opt.volume,
                    leaveOnEmpty: client.config.opt.leaveOnEmpty,
                    leaveOnEmptyCooldown: client.config.opt.leaveOnEmptyCooldown,
                    leaveOnEnd: client.config.opt.leaveOnEnd,
                    leaveOnEndCooldown: client.config.opt.leaveOnEndCooldown,
                });
            }

            guard.ensureMetadata(queue, inter.channel);
            if (!queue.connection) {
                await queue.connect(inter.member.voice.channel);
            }

            embed.setAuthor({ name: await Translate(`Joined <${inter.member.voice.channel.name}> <✅>`) });
            return inter.editReply({ embeds: [embed] });
        } catch (error) {
            console.log(`Join error: ${error}`);
            embed.setAuthor({ name: await Translate(`I can't join the voice channel... try again ? <❌>`) });
            return inter.editReply({ embeds: [embed] });
        }
    }
}
