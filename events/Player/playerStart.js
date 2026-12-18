const { ActionRowBuilder, ButtonBuilder, EmbedBuilder } = require("discord.js");
const { Translate } = require("../../process_tools");
const guard = require("../../playbackGuard");
const { position } = require("../../queuePosition");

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
  // Separate try/catch per call and log the FULL error: the old
  // combined handler logged only e.message, which showed up as
  // "setVolume/setBitrate gagal: undefined" and hid which call (and
  // what value) actually failed. setVolume returning false is NOT an
  // error: with skipFFmpeg there is no volume DSP, so it cannot
  // apply and the raw opus passes through at full volume.
// Volume: keep the listener's current setting across tracks (the old
  // code reset it to config volume on every track start), but clamp it
  // to maxVol (<=100) so nothing ever boosts past the original level
  // and clips. Only a stuck-at-0/invalid volume falls back to config.
  const maxVol = Math.min(100, Number(client.config.opt.maxVol) || 100);
  const configVolume = Number(client.config.opt.volume);
  const fallbackVolume = Math.min(maxVol, Math.max(1, Number.isFinite(configVolume) ? configVolume : 75));
  try {
    if (queue.node && typeof queue.node.setVolume === 'function') {
      const current = Number(queue.node.volume);
      const target = Number.isFinite(current) && current > 0
        ? Math.min(maxVol, current)
        : fallbackVolume;
      const applied = queue.node.setVolume(target);
      if (!applied) {
        console.log('[music] setVolume tidak ter-apply (tidak ada volume DSP, skipFFmpeg) — audio lewat apa adanya');
      }
    }
  } catch (e) {
    console.error('[music] setVolume gagal:', e && e.stack ? e.stack : String(e));
  }
  // Bitrate: encode at the voice channel's maximum bitrate (its own
  // bitrate setting). 'auto' in discord-player does exactly this, but
  // spelling the number out lets the log prove what was applied -- if
  // channelBitrate=64000 the channel setting itself is the ceiling and
  // must be raised in Discord, no bot setting can exceed it cleanly.
  // The opus encoder clamps to 128000, so boosted 256k/384k channels
  // still encode at 128k (transparent for stereo music).
  const channelBitrate = queue.channel ? Number(queue.channel.bitrate) : NaN;
  const audioCfg = client.config.opt.audio || {};
  const targetBitrate = Number.isFinite(channelBitrate) && channelBitrate > 0
    ? channelBitrate
    : 128000;
  let encoderPresent = false;
  try {
    const encoder = queue.dispatcher && queue.dispatcher.audioResource
      ? queue.dispatcher.audioResource.encoder : null;
    encoderPresent = !!encoder;
    if (queue.node && typeof queue.node.setBitrate === 'function' && encoder) {
      queue.node.setBitrate(targetBitrate);
      if (audioCfg.fec !== false && typeof encoder.setFEC === 'function') {
        encoder.setFEC(true);
      }
      const plp = Number(audioCfg.plp);
      if (Number.isFinite(plp) && plp > 0 && typeof encoder.setPLP === 'function') {
        encoder.setPLP(Math.min(1, plp));
      }
    } else {
      console.log('[music] setBitrate dilewati: encoder belum ada (opus sumber lewat apa adanya)');
    }
  } catch (e) {
    console.error('[music] setBitrate gagal:', e && e.stack ? e.stack : String(e));
  }
  console.log(`[music] playerStart: ${track ? track.title : 'unknown track'} volume=${queue.node ? queue.node.volume : '?'} paused=${queue.node ? queue.node.paused : '?'} channelBitrate=${Number.isFinite(channelBitrate) ? channelBitrate : '?'} targetBitrate=${targetBitrate} encoder=${encoderPresent ? 'ada' : 'tidak ada'} fec=${audioCfg.fec !== false}`);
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
      .setDescription(`Song ${position(queue).current} of ${position(queue).total} • ${track.duration || ''}`)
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

    const syncedlyrics = new ButtonBuilder()
      .setLabel(await Translate("Sync Lyrics"))
      .setCustomId('syncedlyrics')
      .setStyle('Secondary');

    const volumedown = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.volumeDown : ('Volume Down'))
      .setCustomId('volumedown')
      .setStyle('Primary');

    const volumeup = new ButtonBuilder()
      .setLabel(EmojiState ? emojis.volumeUp : ('Volume Up'))
      .setCustomId('volumeup')
      .setStyle('Primary');

    const row1 = new ActionRowBuilder().addComponents(
      back,
      loop,
      resumepause,
      skip,
      lyrics
    );
    const row2 = new ActionRowBuilder().addComponents(
      volumedown,
      volumeup,
      syncedlyrics
    );
    const channel = queue.metadata ? queue.metadata.channel : null;
    if (channel) await channel.send({ embeds: [embed], components: [row1, row2] }).catch(() => {});
  })().catch((e) => console.error('[music] playerStart handler error:', e));
};
