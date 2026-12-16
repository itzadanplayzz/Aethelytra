const { useMainPlayer } = require('discord-player');
const { ApplicationCommandOptionType, EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = {
    name: 'play',
    description:("Play a song!"),
    voiceChannel: true,
    options: [
        {
            name: 'song',
            description:('The song you want to play'),
            type: ApplicationCommandOptionType.String,
            required: true,
        }
    ],

    async execute({ inter, client }) {
        const player = useMainPlayer();

        const song = inter.options.getString('song');
        console.log(`[music] /play diterima: "${song}" dari ${inter.user ? inter.user.tag : '?'}`);
        let defaultEmbed = new EmbedBuilder().setColor('#2f3136');
        let res = null;
        try {
            res = await guard.searchTrack(player, song, inter.member);
        } catch (error) {
            console.log(`[music] /play search error: ${error && error.stack ? error.stack : error}`);
            defaultEmbed.setAuthor({ name: await Translate(`Search failed... try again ? <❌>`) });
            return inter.editReply({ embeds: [defaultEmbed] });
        }
        console.log(`[music] /play search selesai: tracks=${res?.tracks?.length || 0} playlist=${res?.playlist ? res.playlist.title : '-'}`);

        if (!res?.tracks.length) {
            defaultEmbed.setAuthor({ name: await Translate(`No results found... try again ? <❌>`) });
            return inter.editReply({ embeds: [defaultEmbed] });
        }

        try {
            // Explicit new playback: clear any previous /stop or breaker trip.
            guard.beginPlayback(inter.guild.id);
            const playTarget = res.playlist || res.tracks[0];
            const { track, queue } = await player.play(inter.member.voice.channel, playTarget, {
                nodeOptions: {
                    metadata: {
                        channel: inter.channel
                    },
                    volume: client.config.opt.volume,
                    leaveOnEmpty: client.config.opt.leaveOnEmpty,
                    leaveOnEmptyCooldown: client.config.opt.leaveOnEmptyCooldown,
                    leaveOnEnd: client.config.opt.leaveOnEnd,
                    leaveOnEndCooldown: client.config.opt.leaveOnEndCooldown,
                }
            });

            // Existing queue: nodeOptions.metadata was ignored by
            // nodes.create(), so set it explicitly.
            guard.ensureMetadata(queue, inter.channel);
            console.log(`[music] /play queued: ${track.title} source=${track.source || '?'} extractor=${track.extractor && track.extractor.identifier ? track.extractor.identifier : '?'} url=${track.url || '?'}${res.playlist ? ` playlist="${res.playlist.title}" tracks=${res.tracks.length}` : ''}`);
            if (res.playlist) {
                defaultEmbed.setAuthor({ name: await Translate(`Loading playlist <${res.playlist.title}> (${res.tracks.length} songs) to the queue... <✅>`) });
            } else {
                defaultEmbed.setAuthor({ name: await Translate(`Loading <${track.title}> to the queue... <✅>`) });
            }
            await inter.editReply({ embeds: [defaultEmbed] });
        } catch (error) {
            console.log(`Play error: ${error}`);
            defaultEmbed.setAuthor({ name: await Translate(`I can't join the voice channel... try again ? <❌>`) });
            return inter.editReply({ embeds: [defaultEmbed] });
        }
    }
}
