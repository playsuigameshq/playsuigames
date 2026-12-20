// Rider roster and GLB loading (Lofi + Quaternius NPCs with baked riding animations).
import * as THREE from 'three';

export const ROSTER = [
  { name: 'Lofi', url: 'assets/lofi_rider.glb', palette: 0, player: true },
  { name: 'Max', url: 'assets/npc/Casual_Male.glb', palette: 1, skin: 0xe0ac8a },
  { name: 'Rina', url: 'assets/npc/Casual2_Female.glb', palette: 2, skin: 0xc68e6a },
  { name: 'Kenji', url: 'assets/npc/Ninja_Male.glb', palette: 3, skin: 0xf1c7a5 },
  { name: 'Freya', url: 'assets/npc/Viking_Female.glb', palette: 4, skin: 0xf3cfb3 },
  { name: 'Dodi', url: 'assets/npc/Casual3_Male.glb', palette: 5, skin: 0x8d5a3b },
];

export function prepareRider(gltf, def) {
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    const fix = (m) => {
      if (m.name === 'Skin' && def.skin) { m = m.clone(); m.color.setHex(def.skin); m.roughness = 0.7; }
      return m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });
  const clips = {};
  for (const a of gltf.animations) clips[a.name] = a;
  return clips;
}
