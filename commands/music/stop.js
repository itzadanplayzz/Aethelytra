const { EmbedBuilder } = require('discord.js');
const { useQueue } = require('discord-player');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = {
    name: 'stop',
    description:('Stop the track'),
    voiceChannel: true,

    async execute({ inter }) {
        // Mark stopped FIRST and unconditionally: this also cancels an
        // in-progress /playlist queuing loop, and it must work while the
        // queue is between failing tracks (isPlaying() === false), which
        // is exactly when the old /stop silently did nothing and the
        // error spam kept going.
        guard.markStopped(inter.guild.id);

        const queue = useQueue(inter.guild);
        if (queue) guard.destroyQueue(queue);

        const embed = new EmbedBuilder()
            .setColor('#2f3136')
            .setAuthor({ name: await Translate(`Music stopped, queue cleared, see you next time <✅>`) });

        return inter.editReply({ embeds: [embed] });
    }
}
