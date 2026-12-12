const fs = require('fs');
const path = require('path');
const { QueryType, useMainPlayer, useQueue } = require('discord-player');
const { ApplicationCommandOptionType, EmbedBuilder } = require('discord.js');
const { Translate } = require('../../process_tools');
const guard = require('../../playbackGuard');

module.exports = {
    name: 'playlist',
    description: 'Queue the whole saved playlist (203 songs)',
    voiceChannel: true,
    options: [
        {
            name: 'shuffle',
            description: 'Shuffle the playlist order',
            type: ApplicationCommandOptionType.Boolean,
            required: false,
        }
    ],

    async execute({ inter, client }) {
        const player = useMainPlayer();
        const shuffle = inter.options.getBoolean('shuffle') || false;

        const playlistPath = path.join(__dirname, '../../playlist.txt');
        let lines = [];
        try {
            const rawData = fs.readFileSync(playlistPath, 'utf-8');
            lines = rawData.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0);
        } catch (err) {
            console.error('Failed to read playlist.txt:', err);
            const errorEmbed = new EmbedBuilder()
                .setColor('#ff0000')
                .setAuthor({ name: await Translate('Failed to load playlist file... <❌>') });
            return inter.editReply({ embeds: [errorEmbed] });
        }

        if (!lines.length) {
            const emptyEmbed = new EmbedBuilder()
                .setColor('#ff0000')
                .setAuthor({ name: await Translate('Playlist is empty... <❌>') });
            return inter.editReply({ embeds: [emptyEmbed] });
        }

        if (shuffle) {
            for (let i = lines.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [lines[i], lines[j]] = [lines[j], lines[i]];
            }
        }

        const totalSongs = lines.length;
        let successCount = 0;
        let failedCount = 0;

        const defaultEmbed = new EmbedBuilder().setColor('#2f3136');
        defaultEmbed.setAuthor({
            name: await Translate(`Starting to queue playlist (${totalSongs} songs)${shuffle ? ' [shuffled]' : ''}... <⏳>`)
        });
        await inter.editReply({ embeds: [defaultEmbed] });

        const nodeOptions = {
            metadata: {
                channel: inter.channel
            },
            volume: client.config.opt.volume,
            leaveOnEmpty: client.config.opt.leaveOnEmpty,
            leaveOnEmptyCooldown: client.config.opt.leaveOnEmptyCooldown,
            leaveOnEnd: client.config.opt.leaveOnEnd,
            leaveOnEndCooldown: client.config.opt.leaveOnEndCooldown,
        };

        const voiceChannel = inter.member.voice.channel;

        // Generation token: /stop or the circuit breaker bumps it, and this
        // loop then aborts instead of re-adding tracks / recreating the
        // queue (which is why error spam continued after /stop).
        // Pre-create / fix up the queue so it always has metadata,
        // even if it already existed without any.
        guard.ensureMetadata(player.nodes.create(inter.guild, nodeOptions), inter.channel);
        const generation = guard.beginPlayback(inter.guild.id);
        let aborted = false;

        for (let i = 0; i < totalSongs; i++) {
            if (!guard.isCurrent(inter.guild.id, generation)) {
                aborted = true;
                break;
            }
            const title = lines[i];

            try {
                // SoundCloud first (YouTube stream extraction is unreliable
                // without a cookie), fall back to AUTO (YouTube etc.).
                let res = await player.search(title, {
                    requestedBy: inter.member,
                    searchEngine: QueryType.SOUNDCLOUD_SEARCH
                }).catch(() => null);
                if (!res?.tracks?.length) {
                    res = await player.search(title, {
                        requestedBy: inter.member,
                        searchEngine: QueryType.AUTO
                    });
                }

                const track = res?.tracks?.[0];
                if (!track) {
                    failedCount++;
                } else {
                    const queue = useQueue(inter.guild);
                    if (queue) guard.ensureMetadata(queue, inter.channel);
                    if (!queue || !queue.isPlaying()) {
                        await player.play(voiceChannel, track, {
                            nodeOptions
                        });
                    } else {
                        queue.addTrack(track);
                    }
                    successCount++;
                }
            } catch (err) {
                console.error(`Error processing song "${title}":`, err);
                failedCount++;
            }

            // /stop or the breaker may have fired while we were awaiting
            // search/play above; if a queue got (re)created in the
            // meantime, tear it down again and stop queuing.
            if (!guard.isCurrent(inter.guild.id, generation)) {
                aborted = true;
                const queue = useQueue(inter.guild);
                if (queue) guard.destroyQueue(queue);
                break;
            }

            const processed = i + 1;
            if (processed % 25 === 0 && processed < totalSongs) {
                try {
                    const progressEmbed = new EmbedBuilder()
                        .setColor('#2f3136')
                        .setAuthor({
                            name: await Translate(`Queuing playlist: ${processed}/${totalSongs} processed (${successCount} queued, ${failedCount} failed)... <⏳>`)
                        });
                    await inter.editReply({ embeds: [progressEmbed] });
                } catch (editErr) {
                    console.error('Failed to update progress embed:', editErr);
                }
            }
        }

        const finalEmbed = new EmbedBuilder()
            .setColor('#2f3136')
            .setAuthor({
                name: aborted
                    ? await Translate(`Playlist stopped. ${successCount} queued, ${failedCount} failed, ${totalSongs - successCount - failedCount} not processed (${totalSongs} total). <❌>`)
                    : await Translate(`Playlist finished! ${successCount} queued, ${failedCount} failed (${totalSongs} total). <✅>`)
            });
        await inter.editReply({ embeds: [finalEmbed] });
    }
};
