const { useMainPlayer } = require('discord-player');
const { Translate } = require('../process_tools');
const guard = require('../playbackGuard');

// Same flow as /syncedlyrics, as a panel button so it does not need typing.
module.exports = async ({ inter, queue }) => {
    const player = useMainPlayer();
    if (!queue?.isPlaying()) return inter.editReply({ content: await Translate(`No music currently playing <${inter.member}>... try again ? <❌>`) });

    const metadata = guard.ensureMetadata(queue, inter.channel) || {};
    const metadataThread = metadata.lyricsThread;
    if (metadataThread && !metadataThread.archived) return inter.editReply({ content: await Translate(`Lyrics thread already created <${inter.member}> ! <${metadataThread}>`) });

    const results = await player.lyrics
        .search({
            q: queue.currentTrack.title
        })
        .catch(async (e) => {
            console.log(e);
            return inter.editReply({ content: await Translate(`Error! Please contact Developers! | <❌>`) });
        });

    const lyrics = results?.[0];
    if (!lyrics?.plainLyrics) return inter.editReply({ content: await Translate(`No lyrics found for <${queue.currentTrack.title}>... try again ? <❌>`) });

    const thread = await (metadata.channel || inter.channel).threads.create({
        name: `Lyrics of ${queue.currentTrack.title}`
    });

    queue.setMetadata({
        channel: metadata.channel || inter.channel,
        lyricsThread: thread
    });

    const syncedLyrics = queue?.syncedLyrics(lyrics);
    syncedLyrics.onChange(async (lyrics) => {
        await thread.send({
            content: lyrics
        }).catch(() => {});
    });

    syncedLyrics?.subscribe();

    return inter.editReply({ content: await Translate(`Successfully syncronized lyrics in <${thread}> ! <${inter.member}> <✅>`) });
}
