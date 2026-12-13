const guard = require("../../playbackGuard");

// willPlayTrack fires after stream extraction and BEFORE the final
// stream/dispatcher is created; discord-player awaits the done()
// callback. That makes it the one central place (covers /play,
// /playlist, /search) to guarantee the voice connection is actually
// Ready before playStream() waits on it -- a connection stuck
// signalling/connecting is what threw "AbortError: operation
// aborted" before playerStart on 13 Des 16:54. ensureVoiceReady()
// destroys + rejoins a stuck connection; if it still is not ready,
// done() is called anyway so the normal error path/log takes over.
module.exports = (queue, track, config, done) => {
  (async () => {
    try {
      const ready = await guard.ensureVoiceReady(queue, queue && queue.channel);
      console.log(
        `[music] willPlayTrack: ${track ? track.title : 'unknown track'} voiceReady=${ready} state=${guard.voiceStateOf(queue) || 'none'}`
      );
    } catch (e) {
      console.error('[music] willPlayTrack ensureVoiceReady error:', e && e.stack ? e.stack : e);
    } finally {
      if (typeof done === 'function') done();
    }
  })();
};
