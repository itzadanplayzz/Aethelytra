const { EmbedBuilder, InteractionType } = require('discord.js');
const { useQueue } = require('discord-player');
const { Translate } = require('../../process_tools');

// Skip replies are public (like the "Started playing" message) so
// everyone in the channel can see a track was skipped and by whom.
// Every other command/button reply stays ephemeral. Visibility is
// decided by deferReply, so it must be chosen here, before execute().
const PUBLIC_REPLY_COMMANDS = new Set(['skip']);
const PUBLIC_REPLY_BUTTONS = new Set(['skip']);

module.exports = async (client, inter) => {
    const publicReply =
        (inter.type === InteractionType.ApplicationCommand && PUBLIC_REPLY_COMMANDS.has(inter.commandName)) ||
        (inter.type === InteractionType.MessageComponent && PUBLIC_REPLY_BUTTONS.has(inter.customId));
    // Volume buttons update the panel message itself (see buttons/volumeup.js
    // and buttons/volumedown.js): deferUpdate, not deferReply, so pressing
    // them repeatedly edits that one message instead of creating new replies.
    if (inter.type === InteractionType.MessageComponent && (inter.customId === 'volumeup' || inter.customId === 'volumedown')) {
        await inter.deferUpdate();
    } else {
        await inter.deferReply({ ephemeral: !publicReply });
    }
    if (inter.type === InteractionType.ApplicationCommand) {
        const DJ = client.config.opt.DJ;
        const command = client.commands.get(inter.commandName);

        const errorEmbed = new EmbedBuilder().setColor('#ff0000');

        if (!command) {
            errorEmbed.setDescription(await Translate('<❌> | Error! Please contact Developers!'));
            inter.editReply({ embeds: [errorEmbed], ephemeral: true });
            return client.slash.delete(inter.commandName);
        }

        if (command.permissions && !inter.member.permissions.has(command.permissions)) {
            errorEmbed.setDescription(await Translate(`<❌> | You need do not have the proper permissions to exacute this command`));
            return inter.editReply({ embeds: [errorEmbed], ephemeral: true });
        }

        if (DJ.enabled && DJ.commands.includes(command) && !inter.member._roles.includes(inter.guild.roles.cache.find(x => x.name === DJ.roleName).id)) {
            errorEmbed.setDescription(await Translate(`<❌> | This command is reserved For members with <\`${DJ.roleName}\`> `));
            return inter.editReply({ embeds: [errorEmbed], ephemeral: true });
        }

        if (command.voiceChannel) {
            if (!inter.member.voice.channel) {
                errorEmbed.setDescription(await Translate(`<❌> | You are not in a Voice Channel`));
                return inter.editReply({ embeds: [errorEmbed], ephemeral: true });
            }

            if (inter.guild.members.me.voice.channel && inter.member.voice.channel.id !== inter.guild.members.me.voice.channel.id) {
                errorEmbed.setDescription(await Translate(`<❌> | You are not in the same Voice Channel`));
                return inter.editReply({ embeds: [errorEmbed], ephemeral: true });
            }
        }

        console.log(`[music] command /${inter.commandName} diterima dari ${inter.user ? inter.user.tag : '?'}`);
        try {
            await command.execute({ inter, client });
        } catch (error) {
            console.log(`[music] command /${inter.commandName} error: ${error && error.stack ? error.stack : error}`);
            try { await inter.editReply({ content: '❌ Error, coba lagi ya.' }); } catch (e) { /* reply sudah lewat/kedaluwarsa */ }
        }
    } else if (inter.type === InteractionType.MessageComponent) {
        const customId = inter.customId;
        if (!customId) return;

        const queue = useQueue(inter.guild);
        const path = `../../buttons/${customId}.js`;

        delete require.cache[require.resolve(path)];
        const button = require(path);
        if (button) return button({ client, inter, customId, queue });
    }
}
