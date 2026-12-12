const { EmbedBuilder } = require('discord.js');
const { Translate } = require("../../process_tools");
const guard = require("../../playbackGuard");

// Single counting/notification point for failed tracks. playerError and
// error only log to console, so one failed track can no longer produce
// several channel messages, and a run of failures trips the circuit
// breaker instead of spamming one embed per song.
module.exports = (queue, track, reason) => {
    guard.ensureMetadata(queue);
    // Manual skip/jump/seek is not a failure and must not trip the
    // breaker; only ERR_NO_STREAM (extraction failed) counts. The
    // dispatcher finish that follows a manual skip is also marked
    // intentional so playerFinish does not count it as silent failure.
    if (reason && reason !== 'ERR_NO_STREAM') {
        guard.noteIntentionalSkip(queue, track);
        console.log(`[music] playerSkip (${reason}): ${track ? track.title : 'unknown track'}`);
        return;
    }
    const { count, action } = guard.noteFailure(queue, track);
    console.warn(`[music] track failed (${count} consecutive): ${track ? track.title : 'unknown track'}`);

    if (action === 'silent') return;

    const channel = queue && queue.metadata ? queue.metadata.channel : null;

    (async () => {
        if (action === 'trip') {
            // Stop everything first, then send exactly one summary.
            guard.destroyQueue(queue);
            if (!channel) return;
            const embed = new EmbedBuilder()
                .setAuthor({ name: await Translate(`Stopped after <${count}> songs failed in a row, queue cleared. Stream extraction keeps failing (check the YouTube cookie), run /playlist again to retry. <❌>`) })
                .setColor('#EE4B2B');
            await channel.send({ embeds: [embed] }).catch(() => {});
            return;
        }

        // action === 'notify-first': one brief notice, the rest is summarised.
        if (!channel) return;
        const embed = new EmbedBuilder()
            .setAuthor({ name: await Translate(`Skipping <**${track ? track.title : 'a song'}**> due to an issue! Further errors will be summarised, not spammed. <❌>`) })
            .setColor('#EE4B2B');
        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error('[music] playerSkip handler error:', e));
}
