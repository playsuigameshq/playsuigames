# Cong Culi Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render `video/cong-culi/out/cong-culi.mp4` (1080x1920, 30 fps, with audio) from the approved script.

**Architecture:** Audio first: voice lines + SFX are produced and measured, which fixes the timeline
(`timeline.json`). A Three.js page (`scene/index.html`) exposes `window.renderFrame(t)` that draws the
whole film deterministically at time t; Playwright captures each frame; ffmpeg muxes frames + mixed audio.

**Tech Stack:** Python 3 + Pillow + numpy (characters, SFX synthesis, audio mix), Three.js 0.187 (vendored),
Playwright + Chromium (frame capture), ffmpeg, ElevenLabs (voices).

**Spec:** `docs/superpowers/specs/2026-12-20-cong-culi-video-design.md`, script `video/cong-culi/script.md`

## Global Constraints
- Output 1080x1920, 30 fps, H.264 + AAC, ~100–115 s.
- Humans are 2D cut-out billboards from the existing Pillow kit; pocong is 3D.
- Night scenes: no bright saturated colors; fog + flickering lamps.
- Legend facts unchanged from script.

## Review Focus
- Voice line longer than its scene slot → scene must stretch (timeline derives from measured durations).
- Headless WebGL (SwiftShader) slow or missing features → keep geometry low-poly, no post-processing that needs float targets.
- Frame determinism: no `Math.random()`/`performance.now()` in scene code; seeded RNG and t only.
- Audio clipping when narration + SFX overlap → mix normalised with headroom.
- Billboard PNGs with transparency must not show dark fringes in fog → alphaTest + premultiplied handling.

---

### Task 1: Audio — voices, SFX, timeline
**Files:** Create `video/cong-culi/audio/` (lines/*.mp3|wav, sfx/*.wav), `video/cong-culi/build_timeline.py`, `video/cong-culi/timeline.json`
- [ ] Generate each script line as its own clip (narrator voice, pocong voice, Pak Kumis whisper).
- [ ] SFX: wind/crickets bed, hops, knocks, door slam, drone — ElevenLabs if downloadable, else numpy synth.
- [ ] `build_timeline.py` → `timeline.json`: `{fps, duration, scenes:[{id,start,end}], cues:[{t,file,gain}]}`; scene end = last cue end + scene tail pad.
- [ ] Verify: `python3 build_timeline.py` prints total duration 95–125 s; commit.

### Task 2: Characters — new cut-outs
**Files:** Create `video/cong-culi/characters/make_cast.py`, outputs `characters/*.png`
- [ ] Petugas makam + 2 warga extras with the Bu Daster kit; export needed expressions of Pak Kumis/Bu Daster (netral, takut, kaget).
- [ ] Verify visually via contact sheet; commit.

### Task 3: 3D scene page
**Files:** Create `video/cong-culi/scene/index.html`, `scene/main.js`, `scene/three.module.js` (vendored)
**Interfaces:** Produces `window.renderFrame(t: number): Promise<void>` and `window.ready: Promise<void>`; reads `timeline.json`.
- [ ] Sets: alley (houses, doors, street lamps), cemetery (nisan, kamboja), angkringan, rooftops; fog, moon light.
- [ ] Pocong model (shroud lathe + head tie + dark face + eye glow), hop animation.
- [ ] Per-scene cameras/actions per script; overlay text via canvas sprites; fades to black.
- [ ] Verify: screenshot one frame per scene at 540x960 and inspect; commit.

### Task 4: Render + mux
**Files:** Create `video/cong-culi/render.mjs`, `video/cong-culi/mix_audio.py`
- [ ] `render.mjs` steps t = i/fps, calls renderFrame, screenshots canvas to `out/frames/%05d.png` (supports `--from --to --scale`).
- [ ] `mix_audio.py` places cues → `out/mix.wav` (peak ≤ -1 dBFS).
- [ ] ffmpeg → `out/cong-culi.mp4`; verify with ffprobe (1080x1920, 30 fps, audio stream); commit script files (not frames).
