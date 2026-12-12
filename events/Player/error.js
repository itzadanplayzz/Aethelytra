// Console-only: sending a channel embed here (on top of playerSkip and
// playerError) is what turned every failed track into several spam
// messages. playerSkip sends the single first-failure notice / summary.
module.exports = (queue, error) => {
    console.error(`[music] player error: ${error && error.message ? error.message : error}`);
}
