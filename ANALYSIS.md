# Slow Roads — full technical analysis (played + inspected, Nov 2026)

Source: `https://slowroads.io/` v2.4.2. I loaded the page, clicked **begin**, pressed **GENERATE**,
drove with W, cycled cameras with C, and inspected all loaded JS chunks, WebGL context and
every network request. Findings below are from the actual running site, not guesswork.

## 1. What it is

- **SvelteKit** app (`/_app/immutable/...`), custom game engine bundled inside
  `SettingsManager.a31845d6.js` (~858 KB) and `conifers.26f84295.js` (~574 KB), game logic in
  `nodes/3.da2ad8c8.js` (~380 KB).
- Rendering is **Three.js/WebGL2** (`WebGL 2.0 (OpenGL ES 3.0 Chromium)`, 32 extensions, ANGLE
  on the test machine), with:
  - `antialias: true`, `stencil: false`, `logarithmicDepthBuffer: false`
  - `renderer.toneMapping = ACESFilmicToneMapping`
  - `renderer.shadowMap.enabled = true`
  - user settings for **render scale**, **native render scale**, **view distance**, **detail**,
    **max framerate**, plus graphics presets.
- License: **CC BY-NC-ND 4.0** by topograph.io. Do not copy code, models, textures or branding.

## 2. Why it looks photorealistic (the actual reasons)

### a) Textures everywhere — no flat colours

Network capture (145 requests) shows **50 WebP textures** loaded during play:

| Category | Textures seen |
|---|---|
| Ground | `grass`, `forest_01`, `summer_heather_05`, `gravel`, `sand`, `summer_rock`, `rock_bump`, `ground_detail_near`, `ground_detail_far`, `grass_variation`, `summer_grasses`, `summer_bushes` |
| Road | `road_base`, `road_paint_dashed`, `road_paint_solid`, `road_paint_solid_left/right`, `road_paint_merge_left/right` |
| Trees | `summer_trees_0`, `summer_trees_0_n` (normal), `summer_trees_1_m`, `summer_trees_1_a`, `summer_imposters_0_d/1_d` + `_0_n/1_n` (billboard imposters with normals) |
| Structures | `wall_barrier`, `wall_concrete`, `wall_barrier_wood`, `wall_drystone`, `bridge`, `noentry`, `signs` |
| Atmosphere | `clouds_01`, `moon_earthrise`, `snow_spray`, `sea_waves`, `noise_fine`, `noise_finer` |
| Vehicle | `coupe_map`, `coupe_interior_map`, `coupe_window`, `coach_dash_map`, `dash_icon_lights`, `moon_earthrise` |

Custom ground shaders sample a **near detail texture** and a **far detail texture** and blend
them by distance, so the grass keeps fine detail close up without aliasing in the distance.
`noise_fine` / `noise_finer` break up repeating patterns. Road markings are real textures
blended into the asphalt shader, not flat quads like in our prototype.

### b) Custom atmospheric fog / haze

The engine patches Three.js fog chunks with extra uniforms: `fogColorA/B/C`, `hazeHeight`,
`hazeIntensity`, `vFogBlend`, `vHaze`, `horizonOpacity`, `horizonOffset`, `horizonScale`,
`vStarHeight`, and an exponential `FOG_EXP2` variant. Fog colour changes by view direction and
height; haze hugs the ground and the sky blends into it. There is even a star layer for night.
This is the single biggest "real photo" cue and our prototype entirely lacks it.

### c) Trees with custom shaders, alpha + normal maps + LOD dissolve

Tree material uses `map`, `mapB`, `normalMap`, `alphaMap`, `alphaTest`, `noiseMap`, plus custom
uniforms `radiance`, `discolouration`, `dissolveNear/Far/Interval`, `hasSnow`. Shader code:

- two leaf/branch texture sets blended by a `vType` varying
- emissive leaf radiance so foliage glows subtly in sun
- snow whitening blended by surface normal (`dotUp`) for winter style
- distance dissolve driven by a noise texture, so trees fade in instead of popping
- instanced rendering with shadows

Our prototype uses solid-green cones with flat vertex colours — hence "animated/cartoon".

### d) Real vehicle models and interiors

GLB assets loaded: `coupe_main`, `coupe_interior`, `coupe_dash`, `coupe_wheel`, `coach_steer`.
There are texture maps for the body, cabin, dashboard and windows, plus functional dashboard
elements. Camera modes include chase, hood, interior/dashboard and a free **cinecam** (keys 1/3,
CapsLock, Tab). The first prototype had a bare box car; the current build now has procedural
dashboards, drivers, mirrors, wipers and instrument details, but still not sculpted GLB fidelity.

### e) Audio built into the world

25 MP3s: `motor_02`, `auto_on/off`, `ambiance_summer_low_01`, `wind_01`, surface-specific
`roll_tarmac_01`, `roll_gravel`, `roll_ice`, `skid_tarmac`, `skid_wet`, `suspension`, `brake`,
multiple `hit_01..03` and `scrape_metal`, most with `_int` interior variants. Volume/pitch track
speed, surface, throttle, interior view and collisions. Silence makes any game feel fake.

### f) World system

- Worlds: **HILLS**, **OFF-WORLD**, **DRIFTMAS** (hidden via localStorage flag).
- Road styles: **STRAIGHT**, **CASUAL**, **NORMAL**, **WINDING**, **DEV**.
- Style tab (seasons) and vehicle tab in the config panel; seeded worlds encoded in the URL hash, e.g. `#A2-b87837d7@0` = Hills + Normal + seed.
- Procedural generators: `HillsHeightmap`, `DevMidlineGenerator`, `DriftmasMidlineGenerator`, `IsStaticRoute`; static route/world hashes are shareable.
- Controls: W/S/A/D, Shift boost, R reset, C camera, E/Q next/prev scene or style, F autodrive
  (G cycles STEER/FULL modes), Space handbrake, B toggle handbrake, H headlights, V sticky steer,
  M mute, P pause, U hide UI, J/K/I/L cruise control, T cinecam, F4 debug, numpad camera.
  Keys are rebindable via a settings UI (`mapping` object with `KeyW`, `KeyC`, etc.).

## 3. Gap analysis: our prototype vs the original

| Feature | Original | Current build | Status |
|---|---|---|---|
| Road/ground | PBR textures + detail blending | CC0 PBR asphalt/grass/sand/gravel/rock with normal + roughness maps, original near/far detail blend | done |
| Atmosphere | height/direction fog + haze + sky + stars | Height-aware haze, clouds, sun glow, stars, moon, night road studs/lamps and lighting | done |
| Trees | alpha/normal-mapped imposters, instanced, LOD dissolve, snow | Instanced alpha/normal imposters with dithered LOD + grass/bush cards | done |
| Vehicles | GLB with interior, dash, multiple vehicles | Fifteen original procedural vehicles, including Indian-market-inspired Hero/Bajaj/Royal Enfield/TVS/KTM bikes and Maruti/Mahindra/Suzuki cars, with interiors, driver detail, rims, lights and PBR reflections | done |
| Cameras | chase, hood, interior, free cinecam | CHASE / HOOD / CABIN / DRONE with adaptive distance, height and FOV | done |
| Traffic | not in the original | Original cars, bikes, vans, trucks and autos with 4 densities, lane following and collisions | added |
| Racing | not in the original | Checkpoint gates, rival car, timed gate runs, chases and XP rewards | added |
| Audio | 25 context-aware sounds | Procedural engine/wind/roll audio pitched per vehicle | partial |
| Shadows | real shadow maps, tuned per quality | 2048 PCF soft shadow map + contact shadows | partial |
| World variety | 3 worlds, 5 road styles, seasons, shareable seed | Four locations (hills / mountains / woodland / desert), four road styles, seven skies/seasons (sunny / autumn / winter / desert / moon / sunset / mist), one-tap ENV tour, seeded URL codes, 420 m open terrain | partial |
| Survival/progression | not in the original | Fuel, condition, pickups, XP levels, repeating missions, traffic, races, a live road map, and a persistent open-world loop with needs, landmarks, loot, crafting, camps, gear and raider ambushes | added |
| Settings | render scale, view distance, detail, FPS cap, key remap | Config dialog with world/style/vehicle/survival tabs, traffic, racing, keyboard, gamepad, touch, Moto G34 landscape layout and forced mobile preview | partial |
| Rendering | ACES tone mapping, sRGB, WebGL2 | ACES + sRGB + WebGL2 + CC0 HDRI PMREM reflections (procedural fallback) + SMAA/bloom | done |

**Conclusion:** the build is now genuine textured 3D with CC0 PBR surfaces, HDRI lighting, atmosphere,
detailed vehicles, four cameras, traffic, racing, controls and sound. The remaining gap to a
commercial-looking game is sculpted vehicle meshes, stronger post-processing and deeper settings,
not basic technique.

## 4. Upgrade plan (keeps Render free Static Site viable)

Everything stays 100% client-side, so a free Render Static Site still works. The current asset
budget is only ~200 KB of original WebP textures; higher-fidelity work could grow it to tens of MB.

**Phase 1 — surface realism (done)**
1. Generated seamless road, grass, gravel, rock, paint and noise WebP textures + normal maps.
2. Tiled road material with worn paint marks and real UVs along the ribbon.
3. Terrain shader blends near/far detail textures by view distance over a seasonal vertex tint.
4. Height-aware ground haze, sky gradient, sun glow and ACES exposure.

**Phase 2 — vegetation and props (done)**
5. Instanced alpha/normal-mapped tree imposters with screen-space noise dissolve LOD.
6. Grass/bush cards, textured rocks, roadside posts.
7. Procedural cloud layer, stars, moon sprite and a night style with headlights.

**Phase 3 — vehicles and controls (done)**
8. Fifteen original procedural vehicles: cars, a sportbike, a city bus and Indian-market-inspired
   commuter/cruiser/naked/scooter/hatch/SUV designs, all built from primitives with no copied logos.
9. Size-aware chase / bonnet / locked-seat cameras, signed-speed driving with reverse (keyboard hold, Shift preset or mobile slider) and OFF/CRUISE/SPORT autodrive.
10. PMREM environment reflections, clearcoat paint, 2048 px soft shadows and soft contact shadows.
11. WebAudio engine, wind and tyre noise, started on first gesture and pitched per vehicle.
12. Keyboard, standard gamepad, touch controls, and a dedicated Moto G34-class landscape layout with signed speed slider, REV, SKY and ENV shortcuts (`?mobile=1` preview).

**Phase 4 — world and sharing (done)**
13. Four deterministic location presets and four road-style presets; seed phases drive all terrain and scenery.
14. Terrain widened to 420 m per side with ground-following off-road driving.
15. WORLD/STYLE/VEHICLE settings dialog, copyable codes and URL hash save/restore.

**Phase 5 — survival and progression (done)**
16. Fuel and condition drain, off-road wear, roadside fuel/repair/supply pickups and stall behaviour.
17. Repeating REACH / RACE / COLLECT / FUEL RUN / CHASE / ENDURANCE / CLEAN DRIVE / LONG HAUL missions with XP and levelling.
18. Live 2D road map with centreline, traffic, gates, pickups, beacon and player marker; SURVIVAL settings tab.

**Phase 6 — traffic, racing and presentation (done)**
19. Original cars, bikes, vans, trucks and autos; four densities; lane following, wheel spin, collision damage and impact feedback.
20. Checkpoint gates, rival car, chase missions, timed runs and XP rewards; race controls in the HUD and settings.
21. Extra procedural car/bike hardware, DRONE camera, night road studs/lamp posts and optional CDN bloom.
22. Share codes carry traffic density (`-T0` to `-T3`) while older codes still restore; DESERT/BADLANDS world letters are both accepted.
23. Curated ENV presets expose hills, mountains, desert, moonlit hills, woodland sunset and snowy peaks from one mobile button; moon/desert lighting gets separate exposure and ground-light treatment.
24. Graphics pass: sky/ground PMREM reflections rebuilt per season, SMAA edge smoothing, richer metallic paint/glass, wheel-arch liners, projector lighting, reflector details and instanced mountain guardrails.

**Phase 7 — CC0 asset fidelity (done)**
25. Replaced procedural asphalt/grass/rock with Poly Haven CC0 PBR colour, normal and roughness maps; added a sand set for desert presets and gravel shoulder ribbons beside the asphalt.
26. Loaded three CC0 1k HDRIs (day, sunset, dusk) into PMREM so vehicle paint, glass and chrome reflect a real outdoor environment, with the generated sky/ground environment kept as a fallback.
27. Added `tools/fetch_cc0_assets.py` and `assets/cc0/SOURCES.md` so every external asset is reproducible and credited.

**Phase 8 — combat MVP (in progress)**
28. Step 1: added a flag-gated (`?combat=1`) combat foundation: health/armour state, three weapon definitions, HUD with ammo/reserve/reload status, weapon slots, auto-fire toggle, damage-direction flash, reset hooks and keyboard/click controls.
29. Step 2: weapons now fire with per-weapon damage/rpm/spread/reload, camera raycast hit detection, pooled tracers/muzzle flashes/sparks/shell casings, recoil shake, procedural gunshot audio, reload loop and auto-fire target lock on nearby traffic vehicles.
30. Step 3: added seeded roadside practice dummies with separate head/body/leg hitboxes and damage multipliers, floating damage numbers, hit marker and sound, knockdown animation, XP/kill tracking and four loot-drop types collected by driving nearby.
31. Step 4: added seeded hostile raiders with patrol/chase/cover state machine, throttled line-of-sight checks, two-round burst fire, distance/speed/cover accuracy penalties, directional player damage, red tracers and enemy gunshots, hit zones, knockdowns, loot and hostile-priority auto-fire.
32. Step 5: added escalating timed waves that spawn ahead of the car with more, tougher and more accurate raiders, plus wave-clear XP/supply rewards, need-biased loot selection, tier-scaled drop amounts and a short pickup delay.
33. Step 6: added a downed state that freezes driving, shows kills/best wave/deaths, clears nearby threats and auto-respawns after five seconds or on demand. Respawn costs 25% of level XP and 35% of reserve ammo and grants two seconds of immunity. Combat level-ups now grant health, armour and ammo with a banner, and the HUD tracks kills, best wave, deaths and XP progress. Toast timing also moved into the frame loop so messages expire outside survival mode.
34. Step 7: added rotating combat missions (PURGE, HEADSHOT, WAVE, SCAVENGE, PATROL) with a dedicated progress panel, level-scaled XP/ammo/armour rewards and automatic chaining. Waves now require actual raider kills and replace enemies that are outrun. Mission-complete messages are ordered after event toasts so they remain visible.
35. Step 8: widened the flag-gated combat world to 1200 m of terrain per side with a 900 m roam clamp, longer-distance tree/rock scatter and instanced ruins as landmarks. Combat fog and tree fade now reach farther, and the map stays visible in combat with a zoomed-out view, roam boundary, raider/loot/target markers and collision-free HUD placement on desktop and compact layouts. Normal driving keeps the original 420 m terrain and 260 m roam limits.
36. Step 9: touch controls now auto-detect coarse pointers with `?mobile=1/0` overrides, safe-area spacing and a dismissible portrait rotate prompt. Added a DEVICE settings tab for touch controls, HIGH/BALANCED/LOW graphics (pixel ratio, shadows and bloom), speed-slider step and AUTO/ON/OFF compact HUD; the renderer bypasses bloom compositing on LOW and `?quality=` presets the level at load.
37. Step 10: added a local-only profile in `localStorage` with distance, drive time, top speed, lifetime XP, best level, mission/race/kill/wave/death totals, day streaks and eight achievements. A UTC-daily goal rotates across driving, off-road, mission, race, target and wave challenges; its HUD panel tracks progress and pays a one-time XP bonus that also feeds survival/combat levelling when those modes are active. A PROFILE settings tab lists the stored stats and unlocked achievements. Saves are debounced and flushed on page hide; no account or server is involved.
38. Step 11: final deployment review. Confirmed the static-only layout (48 files, ~8.6 MB), all local texture/HDRI references, the Render static blueprint with `echo skip`, all six settings tabs, seeded share-code restoration, and clean normal/mobile/combat smoke runs with no failed requests or console errors. Added an inline SVG favicon, a meta description, an accessible zoom-enabled viewport and a darker hover colour for the BEGIN button; Lighthouse now scores 1.00 for accessibility, best practices and SEO.

**Phase 9 — open-world survival (done)**
39. Step 12: replaced the thin survival layer with a full open-world loop. Survival mode now enables the combat systems at runtime while `?combat=1` keeps its wider sandbox. Added a separate `quietroads.openworld.v1` store keyed by world seed/location/road so hunger, thirst, warmth, health, fuel, condition, inventory, gear, looted sites, camp and position persist without changing the profile shape. Added six seeded landmark types with chunk lifecycle handling, map diamonds, nearby prompts, loot and respawn; needs drain and a day/night clock; eating, drinking, healing, fuel cans, repair kits, crafting and persistent camps with rest; bunker ambushes; and upgradeable tank, tyres, armour and weapon gear that feeds into max fuel, off-road wear, incoming damage and weapon damage. Added a survival pack panel, objective log, map legend, keyboard/Tab/gamepad/touch actions and a reset-world row. Normal driving remains unchanged, and browser checks covered save/reload, scavenging, camps, waves, mobile touch, seed changes and the combat sandbox with no console errors.

**Phase 10 — open-world survival rebuild (done)**
40. Step 13: rebuilt the rejected survival loop around the six reported problems. Added a real on-foot mode with a parked-car anchor, animated procedural walker, third-person camera, sub-metre road projection, `F` ride/exit and context-sensitive `E`/`Enter` interactions; driving, traffic collisions, fuel/condition drain, shooting, enemy targeting, loot pickup and the map all switch to the active actor. Landmarks are now 2-4 per chunk with twelve types, roadside signs/icons, tiered loot, tech cores and closer spacing. Added six-step onboarding, a persistent objective chain with progress/rewards, base water/garden/workshop upgrades, gear tiers, gentler survival-only needs/waves/damage, and a sanitised versioned save with v1 migration, corrupt-data recovery, periodic/immediate saves and a visible save indicator. Keyboard, touch, compact landscape and gamepad mappings were updated together. Browser verification covered normal mode, survival, on-foot walk/save/reload/deep search, consumables/crafting/camp, corrupt saves, mobile touch, `?combat=1`, and no console errors in the final run.

**Phase 11 — remaining polish**
41. Sculpted GLB bodies and interiors, extra PBR layers, and stronger post-processing (SSAO/motion blur/HDR grading).
42. More biomes, authored structures, deeper physics, destructible damage and smarter traffic behaviour.
43. Remaining settings: view distance, detail level, FPS cap and key remapping.

## 5. Important constraint

Do **not** download Slow Roads' WebP/GLB/MP3 files or decompile its chunks into this project.
The license is CC BY-NC-ND. Recreate the *techniques* with original or CC0 assets
(e.g. Poly Haven, ambientCG, Kenney, or your own Blender/Shader work). The technique list above
is the blueprint; the assets must be yours.
