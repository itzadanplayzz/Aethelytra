const { EmbedBuilder } = require('discord.js');

const maxVol = Math.min(100, Number(client.config.opt.maxVol) || 100);

// Volume buttons edit the panel message in place (interactionCreate
// uses deferUpdate for them), so pressing repeatedly updates the
// number in that one message instead of stacking a new reply each time.
module.exports = async ({ inter, queue }) => {
    if (!queue?.isPlaying()) return;

    const vol = Math.min(maxVol, Math.floor(queue.node.volume + 5));
    queue.node.setVolume(vol);

    const shown = Math.floor(queue.node.volume);
    const embed = inter.message?.embeds?.[0];
    if (!embed) return inter.editReply({ content: `Volume **${shown}%** 🔊` }).catch(() => {});

    const line = `Volume **${shown}%** 🔊`;
    const desc = embed.description || '';
    const next = /Volume \*\*\d+%\*\*( 🔊)?/.test(desc)
        ? desc.replace(/Volume \*\*\d+%\*\*( 🔊)?/, line)
        : (desc ? `${line}\n${desc}` : line);

    return inter.editReply({ embeds: [EmbedBuilder.from(embed).setDescription(next)] }).catch(() => {});
};
