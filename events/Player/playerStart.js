const { ActionRowBuilder, ButtonBuilder, EmbedBuilder } = require("discord.js");
const { Translate } = require("../../process_tools");
const guard = require("../../playbackGuard");

module.exports = (queue, track) => {
  guard.ensureMetadata(queue);
  // Remember the start so playerFinish can tell a real end from a
  // silent extraction failure. Do NOT reset the consecutive-failure
  // counter here: a silent SoundCloud preview also "starts", and
  // resetting on start kept the counter stuck at 1 so the breaker
  // never tripped. The counter resets in checkSilentFinish() only
  // after a track genuinely played.
  guard.noteTrackStarted(queue, track);
  // Explicitly (re)apply volume + bitrate on every track start: a queue
  // created early (auto-join in ready.js) ignores nodeOptions from
  // /play, and a stuck-at-0 volume transformer sends silent packets
  // while everything else looks healthy (13 Des 16:03 test).
  try {
    if (queue.node && typeof queue.node.setVolume === 'function') {
      queue.node.setVolume(client.config.opt.volume);
    }
    if (queue.node && typeof queue.node.setBitrate === 'function') {
      queue.node.setBitrate('auto');
    }
  } catch (e) {
    console.error('[music] setVolume/setBitrate gagal:', e && e.message ? e.message : e);
  }
  console.log(`[music] playerStart: ${track ? track.title : 'unknown track'} volume=${queue.node ? queue.node.volume : '?'} paused=${queue.node ? queue.node.paused : '?'}`);
  if (!client.config.app.loopMessage && queue.repeatMode !== 0) return;

  let EmojiState = client.config.app.enableEmojis;

  const emojis = client.config.emojis;

  emojis ? EmojiState = EmojiState : EmojiState = false;


  (async () => {
    const embed = new EmbedBuilder()
      .setAuthor({
        name: await Translate(
          `Started playing <${track.title}> in <${queue.channel ? queue.channel.name : 'voice'}> <🎧>`
        ),
        iconURL: track.thumbnail,
      })
      .setColor("#2f3136");

    const back = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.back : ('Back'))
      .setCustomId('back')
      .setStyle('Primary');

    const skip = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.skip : ('Skip'))
      .setCustomId('skip')
      .setStyle('Primary');

    const resumepause = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.ResumePause : ('Resume & Pause'))
      .setCustomId('resume&pause')
      .setStyle('Danger');

    const loop = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.loop : ('Loop'))
      .setCustomId('loop')
      .setStyle('Danger');

    const lyrics = new ButtonBuilder()
      .setLabel(await Translate("Lyrics"))
      .setCustomId("lyrics")
      .setStyle("Secondary");

    const row1 = new ActionRowBuilder().addComponents(
      back,
      loop,
      resumepause,
      skip,
      lyrics
    );
    const channel = queue.metadata ? queue.metadata.channel : null;
    if (channel) await channel.send({ embeds: [embed], components: [row1] }).catch(() => {});
  })().catch((e) => console.error('[music] playerStart handler error:', e));
};
