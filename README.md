<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=220&color=0:0f0c29,50:302b63,100:24243e&text=Music-bot&fontSize=72&fontColor=ffffff&fontAlignY=38&desc=Discord%20music%20bot%20%C2%B7%20YouTube%20%2F%20YouTube%20Music%20%2F%20SoundCloud%20%2F%20Spotify&descAlignY=58&descSize=17" width="100%" alt="Music-bot banner" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=19&pause=900&color=8B9DFF&center=true&vCenter=true&width=640&lines=Putar+lagu+dari+YouTube+%26+YouTube+Music;Playlist+link%3F+Langsung+antre+semua;Tombol+volume+satu+pesan%2C+tanpa+spam;Anti-diam%2C+anti-kresek%2C+anti-nyangkut" alt="Typing SVG" />

<br/>

[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.js.org/)
[![discord-player](https://img.shields.io/badge/discord--player-v7-FF4E45?style=for-the-badge&logo=youtube&logoColor=white)](https://discord-player.js.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

[![Stars](https://img.shields.io/github/stars/itzadanplayzz/Music-bot?style=flat-square&color=FFD700)](https://github.com/itzadanplayzz/Music-bot/stargazers)
[![Forks](https://img.shields.io/github/forks/itzadanplayzz/Music-bot?style=flat-square&color=8B9DFF)](https://github.com/itzadanplayzz/Music-bot/network/members)
[![Last commit](https://img.shields.io/github/last-commit/itzadanplayzz/Music-bot?style=flat-square&color=00C853)](https://github.com/itzadanplayzz/Music-bot/commits/master)
[![Repo size](https://img.shields.io/github/repo-size/itzadanplayzz/Music-bot?style=flat-square&color=FF6EC7)](https://github.com/itzadanplayzz/Music-bot)

**Bot musik Discord yang tinggal parkir di voice channel dan siap muter lagu kapan aja.**
Slash command lengkap, panel tombol interaktif, dan parser playlist yang terus dirawat ngikutin perubahan YouTube.

</div>

---

## ✨ Fitur

| | |
|---|---|
| 🎵 **Multi-sumber** | YouTube, YouTube Music, SoundCloud, Spotify, Apple Music, Vimeo, dan attachment audio |
| 📃 **Playlist link** | Tempel link playlist YouTube / YT Music, semua lagunya langsung masuk antrean (sampai 500 lagu) |
| 🎛️ **Panel tombol** | Back · Loop · Pause/Resume · Skip · Lyrics · Volume Down/Up, semua dari satu pesan |
| 🔊 **Volume satu pesan** | Pencet tombol volume berkali-kali, angka volumenya berubah di pesan yang sama — tanpa spam pesan baru |
| 🎧 **Audio jernih** | Bitrate opus maksimum channel + FEC, volume dibatasi 100 biar tidak clipping / kresek |
| 🛡️ **Anti-nyangkut** | Circuit breaker setelah 5 lagu gagal beruntun, deteksi lagu senyap, timeout di semua fetch |
| 🏠 **Parkir di VC** | Auto-join voice channel saat nyala, tidak keluar sendiri saat antrean habis |
| 📜 **Lirik** | `/lyrics` dan `/syncedlyrics` buat lirik biasa dan lirik sinkron |

## 🎮 Commands

<details open>
<summary><b>▶️ Playback</b></summary>

| Command | Fungsi |
|---|---|
| `/play` | Putar lagu dari judul, link video, atau link playlist |
| `/playlist` | Putar playlist bawaan (203 lagu), bisa di-shuffle |
| `/playnext` | Sisipkan lagu jadi antrean berikutnya |
| `/search` | Cari lagu dan pilih dari hasil pencarian |
| `/pause` · `/resume` | Jeda / lanjutkan |
| `/skip` · `/skipto` | Lewati lagu / lompat ke antrean tertentu |
| `/back` | Kembali ke lagu sebelumnya |
| `/stop` | Berhenti dan bersihkan antrean |
| `/seek` | Lompat ke detik tertentu |
| `/volume` | Atur volume 0–100 |
| `/loop` | Ulangi lagu / antrean |
| `/shuffle` | Acak antrean |

</details>

<details>
<summary><b>📋 Antrean & info</b></summary>

| Command | Fungsi |
|---|---|
| `/queue` | Lihat antrean |
| `/nowplaying` | Lagu yang sedang diputar |
| `/controller` | Panel kontrol tombol |
| `/history` | Riwayat lagu |
| `/clear` | Kosongkan antrean |
| `/jump` | Lompat ke posisi antrean |
| `/remove` | Hapus lagu dari antrean |
| `/save` | Simpan lagu ke DM |
| `/lyrics` · `/syncedlyrics` | Lirik lagu |
| `/filter` | Efek audio |
| `/join` · `/dc` | Masuk / keluar voice channel |
| `/ping` · `/help` | Cek latensi / daftar command |

</details>

## 🚀 Quick Start

```bash
git clone https://github.com/itzadanplayzz/Music-bot.git
cd Music-bot
npm install
```

Buat file `.env` di folder utama:

```env
TOKEN=token-bot-discord-kamu
GUILD_ID=id-server-discord-kamu

# Opsional, buat mengurangi error 403/429 dari YouTube:
# YOUTUBE_COOKIE=cookie-youtube-kamu
# atau taruh file cookies.txt (format Netscape) di folder utama
```

Lalu jalankan:

```bash
npm start
```

> **Catatan:** aktifkan intent **Server Members** dan **Message Content** di Discord Developer Portal, dan beri bot izin **Connect** + **Speak** di voice channel.

## 🧰 Tech Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=nodejs,js,discord,github,vscode&theme=dark" alt="Tech stack" />

<br/><br/>

`discord.js v14` · `discord-player v7` · `discord-player-youtubei` · `@discord-player/extractor` · `ffmpeg-static` · `@snazzah/davey` (DAVE voice protocol)

</div>

## 📁 Struktur

```
Music-bot/
├── commands/
│   ├── core/          # help, ping
│   └── music/         # play, playlist, queue, lyrics, ...
├── buttons/           # handler tombol panel
├── events/
│   ├── Discord/       # ready, interactionCreate
│   └── Player/        # playerStart, error, ...
├── playbackGuard.js   # anti-spam, parser playlist, guard playback
├── playlist.txt       # daftar lagu /playlist
├── config.js
└── main.js
```

## 🙏 Credits

- Dikembangkan dan dirawat oleh **[itzadanplayzz](https://github.com/itzadanplayzz)**
- Berbasis [ZerioDev/Music-bot](https://github.com/ZerioDev/Music-bot) — terima kasih buat fondasinya

## 📄 License

Dirilis di bawah lisensi [GPL-3.0](LICENSE). Bebas dipakai, diubah, dan disebarkan sesuai ketentuan lisensinya.

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=110&color=0:24243e,50:302b63,100:0f0c29&section=footer" width="100%" alt="footer" />

**⭐ Kalau bot ini kepakai, kasih star ya!**

</div>
