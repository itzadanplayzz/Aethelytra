const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = (queue) => {
    const metadata = guard.ensureMetadata(queue) || {};
    if (!client.config.app.extraMessages) return;
    const channel = metadata.channel;
    if (!channel) return;

    (async () => {
        const embed = new EmbedBuilder()
        .setAuthor({ name: await Translate(`All the songs in playlist added into the queue <✅>`)})
        .setColor('#2f3136');

        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error('[music] audioTracksAdd handler error:', e));
}
