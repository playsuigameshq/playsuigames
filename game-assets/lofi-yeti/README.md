# Lofi the Yeti: 3D assets (`game-assets/lofi-yeti`)

A rigged 3D model of Lofi the Yeti, built in Blender 5.3 from three reference drawings (front, side, back).

| Path | Contents |
|---|---|
| `blend/lofi_yeti_rigged.blend` | Rigged model in T-pose. Rigify control rig `RIG_Yeti`, metarig `META_Yeti` (hidden, kept so the rig can be regenerated), studio lights and camera. The texture is packed in. |
| `export/lofi_yeti_rigged.glb` | glTF binary for game engines and the web: 1 skinned mesh, 35 deform bones, embedded 4K base-color texture. |
| `textures/yeti_basecolor.png` | 4096×4096 base-color texture. |
| `renders/turnaround/` | Orthographic front, side and back views of the T-pose. |
| `renders/poses/` | Rig test poses (arms raised, walking in place, squat), front and 3/4 views. |
| `reference/` | The source drawings. |
| `scripts/` | The modeling and rigging pipeline. |

## Model

- 1.80 m tall, 1.79 m arm span, 140k triangles, feet at Z = 0, facing −Y.
- Shape generated from the three views with Hunyuan3D-2mv (shape only), then cleaned in Blender.
- Color is projected from the drawings and baked to a 4K UV texture.

## Rig

- Rigify `basic_human`: spine, neck, head, clavicles, arms, legs, feet and toes.
  - Arms and legs have IK/FK switching.
  - Fingers are not rigged: each hand moves as one piece.
- Skinned with Blender automatic (bone-heat) weights.
  - At most 4 influences per vertex, all weights normalized.
  - Symmetric; `rig_check` passes.

## Pipeline (`scripts/`)

Run the scripts in this order from one working folder:

1. `gen3d.py`: square `view_front/back/side.png` → `out_0.glb`, using Hunyuan3D-2mv `/shape_generation`.
2. `prep_proj.py`: cuts the background out of `ref_*.png` and strips the outline at the silhouette → `proj_*.png` + `proj_meta.json`.
3. `blender -b --python build_yeti.py`: import, clean up, scale, project, bake the texture, set up the studio → `yeti_model.blend`.
4. `blender -b yeti_model.blend --python render_views.py -- render/yeti`: turnaround renders.
5. `measure.py`: prints cross-sections used to place the joints.
   - Then run the blender-skills `rigify_build --add basic_human`, `fit_yeti.py`, `rigify_build --generate`, `bind_mesh` and `rig_check`.
6. `blender -b skinned.blend --python pose_yeti.py -- <arms_up|walk|squat> <outdir>`: pose tests.
7. `finalize.py`: packs the texture, resets the pose and saves the delivery `.blend`.
   - Then export the `.glb` with deform bones only.
