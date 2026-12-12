const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = (queue) => {
    const metadata = guard.ensureMetadata(queue) || {};
    const channel = metadata.channel;
    if (!channel) return;
    (async () => {
        const embed = new EmbedBuilder()
        .setAuthor({ name: await Translate('No more songs in the queue!  <❌>')})
        .setColor('#2f3136');

        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error('[music] emptyQueue handler error:', e));
}
