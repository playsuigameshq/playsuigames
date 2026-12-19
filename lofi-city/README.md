# Lofi City — 3D open-world game for Lofi the Yeti

A 3D game you play right in the browser, on PC or phone. Built with Three.js. All audio is generated procedurally with Web Audio, so there are no sound files.

**Play:** `/lofi-city/` (e.g. `playsuigames.com/lofi-city/` once merged to `main`)

## Features

### World
- A 700 × 700 m tropical island.
- **Neon city** with a street grid, pastel art-deco buildings, neon trims, street lamps, self-driving cars and a fountain plaza.
- **Beach** with umbrellas, the "Big Chill" ferris wheel, a wooden pier, a lighthouse with a rotating beam, and floating boats.
- **Forest hills, a snowy mountain** with Grandma's Cabin, and a coral islet.

### 3D ocean
- Gerstner waves in the vertex shader.
- Fresnel sky reflections, sun glitter, and shallow-to-deep water color.
- Transparent water at the shoreline with foam along the coast.

### Lighting
- Real-time shadows from the sun and moon.
- A 10-minute day/night cycle with sunsets, stars, lit windows and street-lamp light pools.

### Characters
- **Lofi** can walk, run, jump and swim.
- **Quaternius NPCs** walk the sidewalks and the beach, and you can talk to them.
- Dialogue lines and cassette hints are based on `game-design/lofi-open-world/NASKAH.md`.

### Mission
Collect 12 lofi cassettes. Their locations are marked on the minimap.

### Audio (procedural)
- **Lofi music:** Rhodes, bass, swing drums, vinyl crackle, and a melody that grows fuller as you collect cassettes.
- **Nature:** waves, wind (stronger at altitude), birds, seagulls and night crickets.
- **City:** city hum, car horns and engines.
- **NPC voices:** "Animal Crossing"-style mumbles.
- **Footsteps:** different sounds for sand, grass, wood, asphalt, snow and water.

### Light on phones
- `low` mode turns on automatically on touch devices: less vegetation, fewer NPCs, and a 1024 shadow map.
- Resolution adapts to the frame rate automatically.
- The Lofi model is reduced to 14k triangles with a 1K texture.

## Controls

| | PC | Phone |
|---|---|---|
| Move | WASD / arrows | Joystick (touch the left side) |
| Run | Shift | 🏃 button or push the joystick all the way |
| Jump | Space | ⤒ button |
| Talk | E | 💬 button (appears near NPCs) |
| Camera | Drag mouse, scroll to zoom | Drag the right side |
| Sound | M | 🔊 button |

Force a quality level with the URL: `?q=low` or `?q=high`.

## Structure

| Path | Contents |
|---|---|
| `index.html` | UI, HUD, touch controls |
| `game.js` | Bundled build (do not edit directly) |
| `src/main.js` | Player, camera, NPCs, cars, input, HUD, loop |
| `src/world.js` | Terrain, ocean, sky, city, landmarks, vegetation, cassettes, day/night |
| `src/audio.js` | Music and all procedural sound |
| `src/dialogue.js` | NPC names and dialogue |
| `assets/lofi.glb` | Game-ready Lofi with Idle/Walk/Run/Jump/Swim animations |

NPCs load from `../game-assets/npc-quaternius/glb/` (CC0 license).

## Build

```bash
cd lofi-city
npm install
npm run build   # -> game.js
```
