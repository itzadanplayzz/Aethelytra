const { EmbedBuilder } = require("discord.js");
const { Translate } = require("../../process_tools");
const guard = require("../../playbackGuard");

// playerFinish fires for a normal track end AND for a silent extraction
// failure (extractor returns an empty/blocked stream, ffmpeg exits
// cleanly, dispatcher emits finish with no playerStart/playerError).
// The old handler crashed here when queue.metadata was undefined, which
// killed the whole bot. Metadata is now guaranteed by ensureMetadata,
// and a finish without a start is logged + counted as a failure.
module.exports = (queue, track) => {
    const metadata = guard.ensureMetadata(queue) || {};
    if (metadata.lyricsThread) {
        const thread = metadata.lyricsThread;
        guard.ensureMetadata(queue);
        try {
            queue.setMetadata({ channel: metadata.channel });
        } catch (e) { /* ignore */ }
        Promise.resolve(thread.delete()).catch(() => {});
    }

    const check = guard.checkSilentFinish(queue, track);
    if (!check.silent) {
        console.log(`[music] playerFinish: ${track ? track.title : "unknown track"}${check.elapsedMs !== null ? ` (played ${Math.round(check.elapsedMs / 1000)}s)` : ""}`);
        return;
    }

    const source = track && track.source ? track.source : "unknown";
    const extractor = track && track.extractor && track.extractor.identifier
        ? track.extractor.identifier
        : "unknown";
    console.error(
        `[music] silent finish (${check.reason}): "${track ? track.title : "unknown track"}" ` +
        `source=${source} extractor=${extractor} duration=${track && track.duration ? track.duration : "?"} ` +
        `url=${track && track.url ? track.url : "?"} - stream extraction likely returned an empty/blocked stream`
    );

    const { count, action } = guard.noteFailure(queue, track);
    console.warn(`[music] track failed (${count} consecutive): ${track ? track.title : "unknown track"}`);
    if (action === "silent") return;

    const channel = queue && queue.metadata ? queue.metadata.channel : null;
    (async () => {
        if (action === "trip") {
            guard.destroyQueue(queue);
            if (!channel) return;
            const embed = new EmbedBuilder()
                .setAuthor({ name: await Translate(`Stopped after <${count}> songs failed in a row, queue cleared. Stream extraction keeps failing, run /playlist again to retry. <❌>`) })
                .setColor("#EE4B2B");
            await channel.send({ embeds: [embed] }).catch(() => {});
            return;
        }
        if (!channel) return;
        const embed = new EmbedBuilder()
            .setAuthor({ name: await Translate(`Skipping <**${track ? track.title : "a song"}**> due to an issue! Further errors will be summarised, not spammed. <❌>`) })
            .setColor("#EE4B2B");
        await channel.send({ embeds: [embed] }).catch(() => {});
    })().catch((e) => console.error("[music] playerFinish handler error:", e));
};
