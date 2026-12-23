# Quiet Roads

An original, lightweight **open-world driving** browser game inspired by the *feel* of Slow Roads:
procedural winding road, rolling hills, pine trees, fog, cinematic cameras, fifteen detailed vehicles,
AI traffic, checkpoint races, a full open-world survival loop with on-foot exploration, signed
landmarks, repeatable objectives, crafting, persistent camps and base upgrades, a live road map and
a local profile with daily goals, streaks and achievements. Geometry,
worlds and vehicles are generated in code by the scripts in `tools/`; surface PBR maps and HDRI
lighting are CC0 assets from Poly Haven. Post-processing grade tuning was inspired by
[mrdoob/slop-newyork](https://github.com/mrdoob/slop-newyork) (MIT). Nothing is copied from
Slow Roads or any other game.

## Run locally

```bash
cd quiet-roads
python -m http.server 8080
# open http://localhost:8080
```

A local server is required because the game uses ES modules and an import map.

To regenerate the original procedural textures after changing a generator:

```bash
python tools/generate_textures.py
python tools/generate_trees.py
python tools/generate_sky.py
```

To re-download the CC0 PBR textures and HDRIs (requires Pillow):

```bash
python tools/fetch_cc0_assets.py
```

Sources and licence details are in `assets/cc0/SOURCES.md`.

Controls: **W/S or ↑/↓** accelerate/brake (hold S past a stop to reverse), **A/D or ←/→** steer,
**Shift** toggles a reverse speed preset, **C** cycles four views (CHASE / HOOD / CABIN / DRONE),
**V** cycles fifteen vehicles, **Z/X** location, **I** next environment preset, **B/N** road style,
**E/Q** season, **U** toggles sun/moon sky, **F/G** autodrive OFF/CRUISE/SPORT outside survival,
**P** open-world survival mode, **H** road map, **L** traffic on/off, **J** next mission,
**K** checkpoint race, **T** settings, **M** mute, **R** restart, **Esc** pause.
In survival mode press **F** to exit/enter the parked vehicle, **WASD** to walk and drag the view,
**E/Enter** to use/search/rest, **Tab** for the pack, **G** for the guide, **4/5/6** eat/drink/heal,
**7** build a camp and **8/9/0** craft fuel cans, repair kits and bandages. On-foot searches find
better loot. Fuel cans, repair kits, gear tiers/upgrades and base upgrades are on pack buttons and
touch controls (RIDE, USE/LOOT, GUIDE, CAMP, PACK).
Add `?combat=1` for the wider experimental shooter sandbox: **1/2/3** select PISTOL / SMG / RIFLE,
**left mouse** or **Space** fires, **right mouse** aims more tightly, **R** reloads, **Y** toggles
auto-fire (locks onto the nearest visible hostile or target), **Backspace** restarts.
The combat HUD also has FIRE and RELOAD buttons for touch screens. Roadside raiders patrol,
chase, take cover and shoot back, and timed waves escalate ahead of you; watch the WAVE/HOSTILES
readout and damage-direction flashes. A separate combat mission panel tracks rotating objectives.
`?combat=1` also opens a much wider country: you can roam up to 900 m either side of the road,
use the always-on map to find raiders, loot and the roam boundary, and explore seeded ruins.
Normal survival mode uses the standard 420 m terrain and 260 m roam limit, but turns the same
weapons, raiders and waves on at runtime whenever **P** is active. Going down opens a respawn screen: **R**/**Enter** or RESPAWN NOW skips the countdown,
RESTART RUN or **Backspace** resets the run.
The settings dialog has WORLD / STYLE / VEHICLE / SURVIVAL / DEVICE / PROFILE tabs with traffic
density, race controls, a shareable world code, touch/compact-HUD overrides, graphics quality,
speed-step size, lifetime stats and achievements. A DAILY RUN panel shows the rotating goal and
current streak while driving.
A standard gamepad also works: triggers drive, left stick steers, face/shoulder/d-pad buttons
change settings, Back toggles survival, L3 toggles the map and R3 starts a race. In survival mode,
left stick walks, X rides/exits, A uses, Y loots, B opens the pack, LB shows the guide, RB builds a
camp, and D-pad up/down/right eats/drinks/heals. The top-right panel has buttons for every
option. Touch devices get big pointer-captured steering/pedal buttons
plus a signed speed slider (negative = reverse), REV, SKY and ENV shortcuts. Touch controls are now
detected automatically; `?mobile=1` forces and `?mobile=0` disables them in a desktop browser.
Landscape phones and `?compact=1` use the compact HUD, while portrait touch devices get a rotate
prompt that can be dismissed. `?quality=low|balanced|high` presets pixel ratio, shadows and bloom.

## How it works

| Piece | Approach |
|---|---|
| Rendering | Three.js r160 from a CDN (`importmap`), one WebGL canvas, CC0 HDRI PMREM reflections (procedural fallback) that follow the season, ACES tone mapping, 2048 px soft shadows, optional CDN bloom and SMAA edge smoothing |
| Road | Deterministic sine-based centreline; ribbon mesh rebuilt in 250 m chunks |
| Terrain | CC0 PBR grass/sand + normal and roughness maps, original distance-blended detail, vertex tint, height-aware haze |
| Road | CC0 PBR asphalt with normal and roughness maps, CC0 gravel shoulder strips, worn paint texture and real UVs along the ribbon |
| Scenery | Alpha-cutout pine/broadleaf imposters with normal maps and dithered LOD, clustered into layered forest stands whose density follows the graphics preset, grass/bush cards, CC0 PBR rocks, posts, mountain guardrails; night-only studs and lamp posts |
| Sky | Procedural cloud layer, sun glow, star field, moon sprite, height-aware haze |
| Vehicles | Fifteen original procedural vehicles: sedan, coupe, tourer, sportbike, city bus, Hero/Bajaj/Royal Enfield/TVS/KTM-style bikes and Maruti/Mahindra/Suzuki-style cars. Metallic clearcoat paint, reflective glass, treaded tyres, multi-spoke rims, wheel-arch liners, projector headlights, side/reflector lamps, detailed interiors, driver, belts, wipers, vents, discs, forks and exhausts; bikes have riders and the bus has glazed sides and seats |
| Camera | Four vehicle-aware modes: smoothed chase, bonnet/fairing, locked rider/driver seat and a high DRONE view; distances, height and FOV adapt to vehicle and speed |
| On-foot exploration | Survival-only procedural walker with animated limbs, third-person camera and view drag. `F` parks/enters the car; `E` uses nearby landmarks, camps or the vehicle. World position is projected back to sub-metre road coordinates so walking actually advances the endless road, chunks, map and objective tracking |
| Driving | Signed speed: hold brake past zero to reverse, or use the slider/Shift preset. Per-vehicle acceleration, top speed and reverse limit; curvature-compensated steering; OFF/CRUISE/SPORT autodrive that yields instantly to player input |
| Traffic | Original cars, bikes, vans, trucks and autos with four densities (OFF / LIGHT / BUSY / RUSH), lane following, wheel spin and collision damage feedback |
| Racing | Checkpoint gates, a rival car, timed gate runs, chase missions, clean-driving goals and XP rewards |
| Survival | Toggleable fuel and vehicle-condition drain, off-road wear, traffic impacts, roadside fuel/repair/supply pickups, repeating missions, XP and levelling with a full-service bonus |
| Open-world survival | Hunger, thirst, warmth and a slower day/night clock; twelve seeded landmark types placed 2-4 per 250 m chunk, with roadside signs, tiered loot and respawn. Search on foot for deeper loot and tech cores, chain repeatable SCAVENGE / SUPPLIES / CRAFT / BASE / DEFEND / EXPLORE / UPGRADE objectives, eat/drink/heal, craft, build persistent camps with water/garden/workshop upgrades, raise gear tier and install tank/tyres/armour/weapon upgrades. Needs, inventory, quests, camp build, gear, looted sites, parked car and walker pose are sanitised and stored per seed in `localStorage` under `quietroads.openworld.v1`, with a visible save indicator and recovery from corrupt data |
| Combat shooting | `?combat=1` adds three firing weapons, ammo/reserve counters, reload timers, spread/recoil, tracers, muzzle flashes, sparks, shell casings, procedural gunshots and auto-fire target lock; survival mode enables the same systems at runtime without widening the world |
| Practice targets | Seeded roadside dummies with head/body/leg hitboxes, damage numbers, hit markers, critical hits, knockdown animation and ammo/health/armour/XP loot drops |
| Hostile raiders | Two seeded enemies per chunk with patrol/chase/cover states, line-of-sight checks, two-round bursts, distance/speed-based accuracy, return fire, directional player damage, red tracers, knockdowns, XP and loot; auto-fire prefers hostiles |
| Waves and loot | Timed waves spawn ahead of the car with more, tougher and more accurate raiders; a wave clears only after every raider is downed, with replacements spawned if you outrun them. Clearing a wave grants bonus XP and a supply crate. Drops are need-biased toward health, armour or ammo and scale in tier with wave/level, with a short pickup delay |
| Combat missions | Rotating flag-gated objectives: PURGE raiders, land HEADSHOTs, clear WAVES, SCAVENGE drops or complete a PATROL distance. Progress appears in its own HUD panel, rewards scale with level, and a new mission chains in automatically |
| Death and levels | Zero health freezes the drive and opens a downed screen with kills, best wave and deaths; auto-respawn after five seconds or skip manually. Respawning clears nearby threats, grants two seconds of immunity and costs 25% of level XP plus 35% of reserve ammo. Level-ups grant health, armour and ammo with a banner, and the combat HUD tracks kills, best wave, deaths and XP progress |
| Road map | 2D canvas map showing the centreline, traffic, race gates, fuel/repair/supply pickups, mission waypoint and player marker; toggled with H or the MAP button. Survival mode adds signed, colour-coded landmark diamonds with type icons and the built camp square, follows the walker, and can be dragged to look around; combat mode zooms out, stays visible and marks raiders, loot, practice targets and the roam boundary |
| World | Four location presets (hills / mountains / woodland / desert) and four road styles (normal / winding / straight / alpine); terrain extends 420 m either side for free-roaming, or 1200 m with a 900 m roam limit in `?combat=1` plus distant trees, rocks and instanced ruins. Survival mode keeps the normal widths and still spawns landmarks and threats |
| Season | Seven presets (sunny / autumn / winter / desert / moon / sunset / mist) with matching fog, sky, foliage and lighting; ENV button tours hills, mountains, desert, moonlit hills, woodland sunset and snowy peaks |
| Share codes | URL hash and settings dialog store location, road, season, vehicle, seed, survival mode and traffic density (`-T0` to `-T3`); old codes without the suffix still load; `GENERATE` makes a fresh landscape |
| Controls | Keyboard, standard gamepad, and large pointer-captured touch buttons; coarse-pointer devices enable touch UI automatically, with `?mobile=1/0` overrides, safe-area spacing, a dismissible portrait rotate prompt and a Moto G34-class landscape layout (`?compact=1` to test) |
| Device settings | New DEVICE tab toggles touch controls, cycles HIGH/BALANCED/LOW graphics, changes speed-slider step (5/10/15 km/h) and forces AUTO/ON/OFF compact HUD; graphics can also be preset with `?quality=` |
| Daily goals | One UTC-day challenge rotates between distance, off-road, mission, race, target and wave goals; the compact HUD panel tracks progress and grants a one-time XP reward when cleared |
| Profile | Local-only storage records distance, drive time, top speed, lifetime XP, best level, missions, races, kills, waves, deaths, day streak and eight unlockable achievements; no account, server or analytics |
| Audio | Procedural WebAudio engine, wind and tyre noise, pitched per vehicle — no sound files |
| Grade | CSS vignette + film grain, quality-scaled bloom, cinematic color grade (contrast/saturation/warm-cool split/vignette), night-damped car reflections, impact flash and camera shake |
| Assets | 14 CC0 Poly Haven PBR WebP maps + 3 CC0 1k HDRIs (~8.1 MB), 21 original procedural WebP textures (~207 KB), Three.js and optional post-processing addons from CDN |

Chunks behind the car are disposed and chunks ahead are generated, so the world is endless
without ever growing memory usage.

## Deploy to Render (free, no VPS needed)

1. Push this folder to a GitHub/GitLab repo.
2. Render Dashboard → **New → Blueprint**, pick that repo. It reads `render.yaml`.
3. Create the **Static Site**. It deploys to a global CDN with free TLS.

Or create it manually: **New → Static Site**, root directory = repo root,
Build Command = `echo skip` (or leave blank), Publish Directory = `.`.

### Why Static Site and not a free Web Service?

| | Static Site (recommended) | Free Web Service |
|---|---|---|
| Cost | $0 | $0 |
| Cold starts | none (always served from CDN) | spins down after 15 min idle, ~1 min wake-up |
| RAM / CPU | browser only | 512 MB shared |
| Filesystem | CDN | ephemeral, lost on restart |
| Good for | 100% client-side games | APIs, multiplayer servers |

A free Render web service is *not* a VPS: 0.1 CPU / 512 MB, 750 free instance-hours/month,
and it sleeps when idle. Render Postgres on the free plan expires after 30 days. Keep the game
client-side and you avoid all of those limits.

If you later add multiplayer or leaderboards, put a small Node/WebSocket service behind it;
upgrade that service to a paid plan when you need it always-on.

## Final verification (Step 13)

The rebuild was checked in the browser after the final code changes:

- `Get-Content js/main.js -Raw | node --input-type=module --check` passes
- normal driving, `P` survival, `?combat=1` sandbox and `?compact=1` mobile layouts load cleanly
- normal mode still hides survival HUD/guide/hints; `?combat=1` keeps its wide roam and combat HUD
- survival starts with a six-step guide, an objective with progress, and a visible save indicator
- `F` exits/enters the parked car; keyboard and simulated-gamepad walking advanced the road by metres,
  updated the map distance, and restored the walker pose after reload
- signed landmarks are dense enough for quick roadside searches; on-foot deep search found a SHOP,
  granted loot/XP and advanced the tutorial and objective
- consumables, camp building and crafting changed the persisted inventory/stats, and save/reload
  restored needs, inventory, quest, camp, parked car and walker position
- a deliberately corrupt versioned save was repaired to a fresh valid record without console errors
- compact/touch layout shows walk-only controls and hides driving-only buttons while on foot
- no temporary browser test hooks remain in the source; the final single-tab run had no console errors

## Honest scope

This is an original prototype, not a clone of Slow Roads. It now has CC0 PBR surfaces, HDRI
reflections, atmospheric haze, LOD imposter trees, grass/rocks, clouds, fifteen detailed vehicles
with interiors and headlights, four locations, four road styles, shareable seeded codes, autodrive
modes, survival resources, AI traffic, checkpoint races, a live road map with traffic, gamepad/touch
controls, procedural audio, night lighting, a local profile with daily goals and achievements, a
cinematic grade with optional bloom, and a persistent open-world survival loop with on-foot
exploration, signed landmarks, chained objectives, crafting, camps, base/gear upgrades and raider
ambushes. The combat layer can fire PISTOL / SMG / RIFLE
rounds at the world, traffic, roadside practice dummies and hostile raiders that chase, take cover and
shoot back with hit zones, damage numbers, knockdowns and tiered loot, while a wider `?combat=1`
country with ruins, escalating waves, combat missions, death/respawn penalties and level-up supply
drops raise the pressure.
A fully polished commercial driving game would still need:

- sculpted vehicle bodies and formally licensed vehicle designs
- deeper physics, destructible damage and smarter traffic behaviour
- more biomes, authored structures and higher-detail tree/rock models
- stronger post-processing such as SSAO, motion blur and tuned HDR grading
- render scale / view distance / detail / FPS cap / key-remap settings

Slow Roads is licensed **CC BY-NC-ND 4.0**: don't copy its code, models, textures, or branding.
This project is written from scratch and should stay that way.
