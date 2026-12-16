<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=220&color=0:0f0c29,50:302b63,100:24243e&text=Aetherwave&fontSize=72&fontColor=ffffff&fontAlignY=38&desc=Discord%20music%20bot%20%C2%B7%20YouTube%20%2F%20YouTube%20Music%20%2F%20SoundCloud%20%2F%20Spotify&descAlignY=58&descSize=17" width="100%" alt="Aetherwave banner" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=19&pause=900&color=8B9DFF&center=true&vCenter=true&width=640&lines=Stream+from+YouTube+%26+YouTube+Music;Drop+a+playlist+link%2C+queue+everything;One-message+volume+control%2C+zero+spam;No+silence.+No+crackle.+No+hangs." alt="Typing SVG" />

<br/>

[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.js.org/)
[![discord-player](https://img.shields.io/badge/discord--player-v7-FF4E45?style=for-the-badge&logo=youtube&logoColor=white)](https://discord-player.js.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

[![Stars](https://img.shields.io/github/stars/itzadanplayzz/Aetherwave?style=flat-square&color=FFD700)](https://github.com/itzadanplayzz/Aetherwave/stargazers)
[![Forks](https://img.shields.io/github/forks/itzadanplayzz/Aetherwave?style=flat-square&color=8B9DFF)](https://github.com/itzadanplayzz/Aetherwave/network/members)
[![Last commit](https://img.shields.io/github/last-commit/itzadanplayzz/Aetherwave?style=flat-square&color=00C853)](https://github.com/itzadanplayzz/Aetherwave/commits/master)
[![Repo size](https://img.shields.io/github/repo-size/itzadanplayzz/Aetherwave?style=flat-square&color=FF6EC7)](https://github.com/itzadanplayzz/Aetherwave)

**A Discord music bot that lives in your voice channel and is always ready to play.**
Full slash-command suite, an interactive button panel, and a playlist parser actively maintained against YouTube's ever-changing formats.

</div>

---

## ✨ Features

| | |
|---|---|
| 🎵 **Multi-source** | YouTube, YouTube Music, SoundCloud, Spotify, Apple Music, Vimeo, and audio attachments |
| 📃 **Playlist links** | Paste a YouTube / YouTube Music playlist URL and the whole thing queues up (up to 500 tracks) |
| 🎛️ **Button panel** | Back · Loop · Pause/Resume · Skip · Lyrics · Volume Down/Up — all from a single message |
| 🔊 **One-message volume** | Hammer the volume buttons all you want; the number updates in place, no message spam |
| 🎧 **Clean audio** | Channel-max Opus bitrate + FEC, volume capped at 100 to prevent clipping and crackle |
| 🛡️ **Self-healing** | Circuit breaker after 5 consecutive failures, silent-track detection, timeouts on every fetch |
| 🏠 **Always home** | Auto-joins its voice channel on boot and stays put when the queue runs dry |
| 📜 **Lyrics** | `/lyrics` and `/syncedlyrics` for plain and time-synced lyrics |

## 🎮 Commands

<details open>
<summary><b>▶️ Playback</b></summary>

| Command | Description |
|---|---|
| `/play` | Play by title, video URL, or playlist URL |
| `/playlist` | Play the built-in 203-track playlist, optionally shuffled |
| `/playnext` | Queue a track right after the current one |
| `/search` | Search and pick from the results |
| `/pause` · `/resume` | Pause / resume playback |
| `/skip` · `/skipto` | Skip a track / jump to a queue position |
| `/back` | Go back to the previous track |
| `/stop` | Stop playback and clear the queue |
| `/seek` | Jump to a specific timestamp |
| `/volume` | Set volume (0–100) |
| `/loop` | Loop the track or the whole queue |
| `/shuffle` | Shuffle the queue |

</details>

<details>
<summary><b>📋 Queue & info</b></summary>

| Command | Description |
|---|---|
| `/queue` | View the current queue |
| `/nowplaying` | Show what's playing right now |
| `/controller` | Open the button control panel |
| `/history` | Recently played tracks |
| `/clear` | Empty the queue |
| `/jump` | Jump to a queue position |
| `/remove` | Remove a track from the queue |
| `/save` | Save the current track to your DMs |
| `/lyrics` · `/syncedlyrics` | Fetch lyrics |
| `/filter` | Audio effects |
| `/join` · `/dc` | Join / leave the voice channel |
| `/ping` · `/help` | Latency check / command list |

</details>

## 🚀 Quick Start

```bash
git clone https://github.com/itzadanplayzz/Aetherwave.git
cd Aetherwave
npm install
```

Create a `.env` file in the project root:

```env
TOKEN=your-discord-bot-token
GUILD_ID=your-discord-server-id

# Optional — reduces YouTube 403/429 errors:
# YOUTUBE_COOKIE=your-youtube-cookie
# ...or drop a Netscape-format cookies.txt in the project root
```

Then run it:

```bash
npm start
```

> **Note:** enable the **Server Members** and **Message Content** intents in the Discord Developer Portal, and grant the bot **Connect** + **Speak** permissions in your voice channel.

## 🧰 Tech Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=nodejs,js,discord,github,vscode&theme=dark" alt="Tech stack" />

<br/><br/>

`discord.js v14` · `discord-player v7` · `discord-player-youtubei` · `@discord-player/extractor` · `ffmpeg-static` · `@snazzah/davey` (DAVE voice protocol)

</div>

## 📁 Project Structure

```
Aetherwave/
├── commands/
│   ├── core/          # help, ping
│   └── music/         # play, playlist, queue, lyrics, ...
├── buttons/           # button panel handlers
├── events/
│   ├── Discord/       # ready, interactionCreate
│   └── Player/        # playerStart, error, ...
├── playbackGuard.js   # anti-spam, playlist parser, playback guards
├── playlist.txt       # the /playlist track list
├── config.js
└── main.js
```

## 🙏 Credits

- Developed and maintained by **[itzadanplayzz](https://github.com/itzadanplayzz)**
- Built on [ZerioDev/Music-bot](https://github.com/ZerioDev/Music-bot) — thanks for the foundation

## 📄 License

Released under the [GPL-3.0](LICENSE) license. Use it, modify it, and share it under the terms of the license.

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=110&color=0:24243e,50:302b63,100:0f0c29&section=footer" width="100%" alt="footer" />

**⭐ If this bot earned its place in your server, drop a star!**

</div>
