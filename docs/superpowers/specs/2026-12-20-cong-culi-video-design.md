# Cong Culi — Horror Short Video (design)

## Intent
A vertical horror-story short (TikTok/Shorts) retelling the Demangan, Jogja urban legend of
"Cong Culi" (pocong njaluk diuculi). Source story: hipwee.com/travel/pocong-culi. The approved
script is `video/cong-culi/script.md` (8 scenes, ~100–115 s).

## Goals
- 3D low-poly night environment: kampung alley, Bethesda cemetery, wooden-door house, angkringan cart.
- Pocong is genuinely scary: 3D shroud, dark face, faint glowing eyes, head tie emphasised, hopping;
  mostly seen far away / in glimpses, fog, flickering street lamps.
- Humans are the existing 2D stick style as paper cut-outs (billboards) inside the 3D world:
  Pak Kumis = angkringan seller, Bu Daster = warga, plus new petugas makam and 2–3 warga extras.
- Indonesian narrator voice + pocong voice + SFX (wind, crickets, knocks, door slams, hops, drone).
- Output: MP4 1080x1920 30 fps with audio.

## Non-goals / anti-goals
- Not full 3D character animation; no lip-sync beyond simple mouth/expression swaps.
- Must not turn comedic: cartoon humans are fine, but the pocong and lighting carry dread;
  no jokes, no bright colors at night.
- Do not alter the legend's facts.

## Approaches considered
1. **2D cut-out characters in a Three.js 3D world (chosen).** Reuses the existing character
   generators, fast, gives cartoon-vs-horror contrast.
2. All-3D characters: consistent but needs remodelling Pak Kumis/Bu Daster; code-built low-poly
   humans look stiff. Rejected.
3. Blender via MCP: highest quality but needs the user's live Blender, which is not attached. Rejected.

## How it gets made (builder's calls)
- `video/cong-culi/`: Three.js scene page driven by a deterministic `renderFrame(t)`; Playwright
  steps time frame-by-frame and screenshots each frame; ffmpeg assembles video + audio mix.
- Timeline is a JSON of scenes; scene lengths follow the measured voice-line durations.
- Voices/SFX from ElevenLabs if the files can be downloaded; otherwise SFX synthesised in code
  (numpy) and narration from the best available TTS, flagged to the user.
- New characters drawn with the same Pillow kit as Bu Daster.

## Left to the builder
Exact camera moves, set dressing, colors, SFX choices, music drone.
