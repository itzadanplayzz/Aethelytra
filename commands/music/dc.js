const { useQueue } = require('discord-player');
const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');

module.exports = {
    name: 'dc',
    description: ("Disconnect from the voice channel"),
    voiceChannel: true,

    async execute({ inter }) {
        const queue = useQueue(inter.guild);
        const embed = new EmbedBuilder().setColor('#2f3136');

        if (!queue) {
            embed.setAuthor({ name: await Translate(`I'm not in a voice channel... <❌>`) });
            return inter.editReply({ embeds: [embed] });
        }

        queue.delete();
        embed.setAuthor({ name: await Translate(`Disconnected <✅>`) });
        return inter.editReply({ embeds: [embed] });
    }
}
