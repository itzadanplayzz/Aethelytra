// Console-only: sending a channel embed here (on top of playerSkip and
// error) is what turned every failed track into several spam messages.
// playerSkip sends the single first-failure notice / breaker summary.
module.exports = (queue, error) => {
    console.error(`[music] playerError: ${error && error.message ? error.message : error}`);
}
