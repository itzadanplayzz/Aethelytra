const path = require("path");
const { readdirSync } = require("fs");
const { Collection } = require("discord.js");
const { useMainPlayer } = require("discord-player");
const { Translate, GetTranslationModule } = require("./process_tools");

// Panel structure (Altare): events/Discord + events/Player (not
// player-events), and main.js calls require('./loader')(client).
// Paths are resolved from __dirname so the loader works regardless of
// the working directory the panel starts the bot from.
let loaded = false;

module.exports = function load(clientArg) {
  if (loaded) return;
  loaded = true;

  const client = clientArg || global.client;
  if (!client) throw new Error("loader: client is required");
  global.client = client;

  client.commands = new Collection();
  const commandsArray = [];
  const player = useMainPlayer();

  const discordEventsDir = path.join(__dirname, "events", "Discord");
  const playerEventsDir = path.join(__dirname, "events", "Player");
  const commandsDir = path.join(__dirname, "commands");

  const discordEvents = readdirSync(discordEventsDir).filter((file) =>
    file.endsWith(".js")
  );
  const playerEvents = readdirSync(playerEventsDir).filter((file) =>
    file.endsWith(".js")
  );

  GetTranslationModule().then(() => {
    console.log("| Translation Module Loaded |");

    for (const file of discordEvents) {
      const DiscordEvent = require(path.join(discordEventsDir, file));
      const txtEvent = `< -> > [Loaded Discord Event] <${file.split(".")[0]}>`;
      parseLog(txtEvent);
      client.on(file.split(".")[0], DiscordEvent.bind(null, client));
      delete require.cache[require.resolve(path.join(discordEventsDir, file))];
    }

    for (const file of playerEvents) {
      const PlayerEvent = require(path.join(playerEventsDir, file));
      const txtEvent = `< -> > [Loaded Player Event] <${file.split(".")[0]}>`;
      parseLog(txtEvent);
      player.events.on(file.split(".")[0], PlayerEvent.bind(null));
      delete require.cache[require.resolve(path.join(playerEventsDir, file))];
    }

    readdirSync(commandsDir).forEach((dirs) => {
      const commands = readdirSync(path.join(commandsDir, dirs)).filter(
        (files) => files.endsWith(".js")
      );

      for (const file of commands) {
        const command = require(path.join(commandsDir, dirs, file));
        if (command.name && command.description) {
          // Only plain slash-command data goes to Discord. The full
          // command object carries execute/voiceChannel and, for
          // /controller, a BigInt permissions flag, which crashes
          // JSON serialisation when registering commands.
          const slashData = {
            name: command.name.toLowerCase(),
            description: command.description,
          };
          if (command.options) slashData.options = command.options;
          commandsArray.push(slashData);
          const txtEvent = `< -> > [Loaded Command] <${command.name.toLowerCase()}>`;
          parseLog(txtEvent);
          client.commands.set(command.name.toLowerCase(), command);
          delete require.cache[
            require.resolve(path.join(commandsDir, dirs, file))
          ];
        } else {
          const txtEvent = `< -> > [Failed Command] <${file}>`;
          parseLog(txtEvent);
        }
      }
    });

    const registerCommands = async (readyClient) => {
      try {
        if (readyClient.config.app.global) {
          await readyClient.application.commands.set(commandsArray);
        } else {
          const guild = readyClient.guilds.cache.get(
            readyClient.config.app.guild
          );
          if (guild) await guild.commands.set(commandsArray);
        }
      } catch (err) {
        console.error(
          "[music] gagal daftar slash command:",
          err && err.stack ? err.stack : err
        );
      }
    };
    if (client.isReady && client.isReady()) registerCommands(client);
    else client.on("ready", registerCommands);

    async function parseLog(txtEvent) {
      console.log(await Translate(txtEvent, null));
    }
  });
};
