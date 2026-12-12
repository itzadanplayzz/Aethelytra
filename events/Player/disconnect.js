const { EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = (queue) => {
    const metadata = guard.ensureMetadata(queue) || {};
    if (metadata.lyricsThread) {
        const thread = metadata.lyricsThread;
        try { queue.setMetadata({ channel: metadata.channel }); } catch (e) { /* ignore */ }
        Promise.resolve(thread.delete()).catch(() => {});
    }

    const channel = metadata.channel;
    if (!channel) return;
    (async () => {
        const embed = new EmbedBuilder()
        .setAuthor({ name: await Translate(`Disconnected from the voice channel, clearing the queue! <❌>`)})
        .setColor('#2f3136');

        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error('[music] disconnect.js handler error:', e));
}
