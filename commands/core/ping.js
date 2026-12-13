// ms ^3.0.0-canary.1 resolves to a newer canary whose CommonJS export
// is an object ({ default, ms, parse, ... }), not a function, so
// require('ms')() threw "ms is not a function" on the panel.
const msModule = require('ms');
const ms = typeof msModule === 'function' ? msModule : (msModule.default || msModule.ms);
const { Translate } = require('../../process_tools');

module.exports = {
    name: 'ping',
    description:("Get the ping of the bot!"),

    async execute({ client, inter }) {
        await inter.editReply("Ping?");
        inter.editReply(await Translate(`Pong! API Latency is <${Math.round(client.ws.ping)}ms 🛰️>, last heartbeat calculated <${ms(Date.now() - client.ws.shards.first().lastPingTimestamp, { long: true })}> ago`));
    }
};