# 🏁 TURBO PALS — Kart Party

An original 3D kart-racing party game for the browser. The **computer runs the game**; up to
**four smartphones** become motion controllers by scanning a QR code — no app install.

Everything (characters, karts, tracks, items, music and sound) is original and generated in
code: 3D models are built from primitives with Three.js, music and sound effects are synthesized
live with the Web Audio API.

---

## Play online (no install)

**https://jorganho712.github.io/hacker-simulator/turbo-pals/**

The web version runs entirely in the browser — nothing to install, works on any computer (school,
library, a friend's laptop). It has everything: Grand Prix, Quick Race, Time Trial and Battle, the
garage, settings **and Local Multiplayer with up to 4 phones as controllers**.

- **Single player:** keyboard, gamepad, or the on-screen touch buttons on phones and tablets (hold the device sideways).
- **Phones as controllers:** choose *Local Multiplayer* and scan the QR code. The phones only need
  internet (any Wi-Fi or mobile data — they don't have to be on the same network as the computer).
  The page connects each phone straight to the game with WebRTC (peer-to-peer); the free public
  [PeerJS](https://peerjs.com) service only introduces them, and relays the small control messages
  when a network blocks direct connections. Some very strict networks block WebRTC completely —
  then use the local server below.

| Touch button | Action |
| --- | --- |
| ◀ ▶ | Steer |
| **GAS** / **BRAKE** | Accelerate / brake and reverse |
| **DRIFT** | Hold while turning to drift, release for a mini-turbo |
| **ITEM** | Use your item |
| 🎥 · ❚❚ | Change camera · pause |

---

## Quick start (local server — works without internet)

Requirements: **Node.js 18 or newer** (tested with Node 26) and a modern desktop browser (Chrome, Edge or Firefox).

```powershell
cd turbo-pals
npm install
npm start
```

Then open **http://localhost:3000** on the computer.

`npm start` launches a single server that provides everything:

| URL | What it is |
| --- | --- |
| `http://localhost:3000` | The game (open on the computer / TV) |
| `https://<computer-LAN-IP>:3443/play?room=XXXX` | Phone controller (encoded in the QR code) |
| `http://<computer-LAN-IP>:3000/play?room=XXXX` | Plain-HTTP controller fallback |

The terminal prints the exact addresses when the server starts.

Optional environment variables: `PORT` (default 3000), `HTTPS_PORT` (default 3443) and
`HOST_IP` (force the IP used in the QR code if the wrong network adapter is picked).

---

## Playing with phones (Local Multiplayer)

1. Connect the phones to the **same Wi-Fi network** as the computer.
2. On the computer choose **Local Multiplayer**. A QR code and a 4-letter room code appear.
3. Scan the QR code with each phone's camera (up to 4 phones).
4. **Certificate warning:** phone browsers only allow motion sensors on secure (HTTPS) pages, so the
   server uses a self-signed certificate. The first time, the phone shows a warning —
   tap **Advanced → Proceed / Visit this website** (Chrome) or **Show Details → visit this website** (Safari).
   This is your own computer on your own network.
5. On the phone: enter a name, pick your racer, kart, wheels, paint, trail and extras, then tap **READY**.
6. When everyone is ready, press **Continue** on the computer and pick a mode and track
   (the computer's mouse/keyboard or any phone's on-screen D-pad can drive the menus).

If the QR code shows the wrong network address (e.g. a VPN adapter), pick the right IP in the
drop-down under the QR code. If you cannot get past the certificate warning, press the **HTTPS**
button to switch the QR code to plain HTTP — the virtual joystick works everywhere, tilt
steering may not.

### Phone controller

Hold the phone sideways (landscape) like a steering wheel.

| Control | Action |
| --- | --- |
| Tilt the phone | Steer (default). Tap **Center** to recalibrate the neutral position. |
| **GAS** (big, right) | Hold to accelerate (or enable *Auto-gas* in ⚙) |
| **BRAKE** | Brake / reverse |
| **DRIFT** | Hold while turning to drift; release for a mini-turbo. Press in the air after a ramp for a trick. |
| **ITEM** | Use your item |
| 📯 Horn · 🎥 Cam · ❚❚ Pause | Horn, cycle camera, pause the game |
| ⚙ Settings | Tilt ↔ joystick steering, tilt & joystick sensitivity, auto-gas, invert steering, vibration, calibration |

On iPhone, tap **Enable motion** when asked (iOS requires a permission tap). The phone vibrates on hits,
items, boosts and laps. If a phone disconnects (screen lock, Wi-Fi drop), its kart switches to
auto-pilot and the phone gets the same slot back when it rejoins — just reopen the page.

### Keyboard / gamepad (single player on the computer)

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / arrows | Drive |
| `Space` / `Shift` | Drift (hop) |
| `E` / `Q` / `X` | Use item |
| `C` | Change camera |
| `H` | Horn |
| `Esc` / `P` | Pause |

Standard-mapping gamepads are supported as well (left stick / D-pad steer, A or RT gas, B or LT brake, RB or X drift, Y or LB item, Start pause).
In multiplayer, the keyboard also controls Player 1 — handy for testing.

---

## Game content

**Modes**
- **Grand Prix** — Sunrise Cup, Inferno Cup or the 6-race Grand Tour. Points 15-12-10-8-6-4-3-2-1, final podium.
- **Quick Race** — any track, 1–4 humans plus AI to fill the grid (4–12 karts).
- **Time Trial** — solo, three turbos, beat your record; your best run is saved as a ghost you race against.
- **Battle** — arena with ramps and boost pads; everyone has 3 hearts, last kart driving (or most hearts when time runs out) wins.
- **Local Multiplayer** — up to 4 phones in split screen, in any of the modes above.

**Tracks** (each with elevation, ramps, boost pads, a shortcut, obstacles, item rows, its own music and atmosphere)
1. **Sunset City** — neon boulevards, a skyway that crosses over the start straight, sliding barrier, oil slick, *Construction Alley* dirt shortcut
2. **Jungle Rush** — river jump, mud pits, swinging log, ancient ruins, *Hollow Log Trail* shortcut
3. **Candy Kingdom** — chocolate-river jump, chocolate puddles, gumdrops, swinging lollipop, donut arches, *Gumdrop Bridge* shortcut
4. **Volcano Run** — two lava jumps, rolling boulder, lava pool, smoking volcano, *Magma Bridge* shortcut over lava
5. **Snow Peak** — ice patches, snowman and rolling snowball, big downhill jump, *Frozen Lake* ice shortcut
6. **Cyber Circuit** — holographic city, skyway overpass, sliding pylons, *Data Stream* boost-lane shortcut

**Items** — Turbo Cell (×1–3), Bubble Shield (blocks one hit), Goo Trap (dropped behind), Shock Wave (spins
nearby karts), Zap Orb (homes in on the kart ahead), Mega Magnet (pulls you towards the kart ahead and
steals bolts) and Ghost Mode (pass through everything). Better items are more likely when you are further behind.
Bolts ⚡ on the track add a little top speed (max 10) and are lost when you are hit.

**Racers** — 12 original characters, each with personality, colours and stats (speed, acceleration,
handling, weight): Blaze, Pipsqueak, Rumbo, Nova, Gumdrop, Yuki, Volta, Captain Kelp, Zuzu, Bramble, Torque and Duchess.

**Garage** — 12 kart bodies, 6 wheel types, 12 paints, 7 boost trails, 7 accessories and underglow.
Kart and wheels modify the character's stats. The 3D preview can be rotated by dragging.

**Driving** — arcade physics with drift charge levels (blue/orange/pink mini-turbos), ramp jumps and
tricks, rocket starts (hold gas as "1" appears), off-road slowdown, ice, lava, oil, boost pads, kart-to-kart
bumping by weight, wrong-way warning, auto-respawn when falling off and gentle catch-up for AI.

---

## Settings

Volumes, number of racers (4–12), AI difficulty, laps (1–5), speed class (Chill / Standard / Turbo),
camera, graphics quality (lower it on slow computers), FPS counter, phone link HTTPS/HTTP and clearing
time-trial records. Settings and the garage loadout are stored in the browser.

---

## Project structure

```
turbo-pals/
├─ server/
│  ├─ index.js        Express + Socket.IO server (HTTP :3000, HTTPS :3443), QR code API, relay
│  ├─ rooms.js        Rooms, slots, reconnect tokens, lobby state
│  └─ certs.js        Self-signed certificate (cached in .certs/)
├─ public/
│  ├─ index.html      Host game page          css/game.css
│  ├─ controller.html Phone controller page   css/controller.css
│  └─ js/
│     ├─ main.js            App: screens, menus, lobby, garage, settings, Grand Prix flow
│     ├─ core/              input.js (keyboard, gamepad, phones) · settings.js
│     ├─ net/hostNet.js     Host side of the multiplayer link (Socket.IO or peer-to-peer)
│     ├─ net/p2p.js         Peer-to-peer phone link + lobby for the web version (PeerJS / WebRTC)
│     ├─ controller/        Phone controller (tilt, joystick, buttons, setup)
│     ├─ engine/            Renderer (split screen), particles, procedural textures
│     ├─ models/            Characters and karts built from primitives
│     ├─ track/             Spline track builder, terrain, scenery, battle arena
│     ├─ game/              Race rules, kart physics, AI, items, cameras, podium, showroom
│     ├─ audio/audio.js     Synthesized sound effects, engines and per-track music
│     ├─ ui/hud.js          In-race HUD (position, laps, item, speed, minimap, timer)
│     └─ data/              Characters, karts, items, tracks
└─ tools/
   ├─ sim-phones.js   Simulates 1–4 phone controllers (join, customise, ready, drive, reconnect)
   ├─ check-tracks.js Validates track geometry
   └─ build-static.js Builds the single-player web version (GitHub Pages)
```

**How multiplayer works:** the computer runs the entire simulation. Phones only send compact input
packets (`[steer, throttle, brake, drift]`, on change and as a 10 Hz keep-alive) over a WebSocket;
the server relays them to the host. The host sends each phone its position, lap, item and
one-off events (vibration). Lobby state (slots, profiles, ready flags) lives on the server so both
phones and the host page can reload or reconnect without losing their place.

---

## Developer tools

```powershell
# simulate 4 phones joining room ABCD for 60 seconds (needs: npm install, server running)
npm run test:phones -- ABCD 4 60
```

```powershell
# validate track geometry (overlaps, slopes, nothing placed on the starting grid)
npm run check:tracks
```

```powershell
# build the static web version (single player) into a folder, e.g. for GitHub Pages
npm run build:web -- dist-static
```

The repository's GitHub Actions workflow runs this on every push to `main` and publishes the
result at `/turbo-pals/` on GitHub Pages. In that build there is no Socket.IO, so the game page and
`controller.html` switch to the peer-to-peer link in `public/js/net/p2p.js`.

In the browser console of the game page, `__game` exposes debug hooks used for automated testing:
`__game.debugAutopilot = true` (AI drives the human karts) and `__game.timeScale = 4` (fast-forward).

---

## Troubleshooting

- **Phone can't open the page** — check both devices are on the same Wi-Fi (guest networks often block
  device-to-device traffic), pick the right IP under the QR code, and allow Node.js through the
  Windows firewall when prompted (private networks).
- **Tilt doesn't work** — make sure the page was opened over HTTPS (lock icon in the lobby), tap
  *Enable motion* on iPhone, or switch to joystick steering in the phone's ⚙ settings.
- **Low frame rate** — the game lowers its render resolution automatically when the frame rate drops
  below ~50 fps. On slow computers also try Settings → Graphics quality → Medium or Low, and fewer racers.
- **Web version: phones can't connect** — the phones and the computer need internet access; some
  school or company networks block WebRTC. Try the phones on mobile data, or run the local server.
- **Port already in use** — start with another port: `$env:PORT=3100; npm start`.
