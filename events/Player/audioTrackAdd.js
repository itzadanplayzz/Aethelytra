const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = (queue, track) => {
    const metadata = guard.ensureMetadata(queue) || {};
    if (!client.config.app.extraMessages) return;
    const channel = metadata.channel;
    if (!channel) return;

    (async () => {
        const embed = new EmbedBuilder()
        .setAuthor({ name: await Translate(`Track <${track.title}> added in the queue <✅>`), iconURL: track.thumbnail })
        .setColor('#2f3136');

        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error('[music] audioTrackAdd handler error:', e));
}
