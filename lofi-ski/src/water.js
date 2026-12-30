// Frozen alpine tarn: planar (mirror) reflection on polished ice, frost, cracks, fresnel and sun glints.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const WaterShader = {
  name: 'TarnWater',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
    uDeep: { value: new THREE.Color(0x1e5672) }, uShallow: { value: new THREE.Color(0x8cc3d8) },
    uCenter: { value: new THREE.Vector2() }, uRadius: { value: 24 },
    uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.002 }, uCamPos: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUvR; varying vec3 vWP;
    void main(){
      vUvR = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec3 color;
    uniform float uTime, uRadius, uFogDensity; uniform vec3 uSunDir, uSunColor, uDeep, uShallow, uFogColor, uCamPos; uniform vec2 uCenter;
    varying vec4 vUvR; varying vec3 vWP;
    // cheap gradient noise for ripples
    vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
    float gn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(dot(h22(i), f), dot(h22(i+vec2(1,0)), f-vec2(1,0)), u.x), mix(dot(h22(i+vec2(0,1)), f-vec2(0,1)), dot(h22(i+vec2(1,1)), f-vec2(1,1)), u.x), u.y); }
    float waves(vec2 p){
      return gn(p * 0.35) * 0.08 + gn(p * 2.1) * 0.02;          // ice is still: only a faint unevenness
    }
    void main(){
      vec2 p = vWP.xz;
      float e = 0.08;
      vec2 g = vec2(waves(p + vec2(e, 0.0)) - waves(p - vec2(e, 0.0)), waves(p + vec2(0.0, e)) - waves(p - vec2(0.0, e))) / (2.0 * e);
      vec3 n = normalize(vec3(-g.x * 0.35, 1.0, -g.y * 0.35));
      vec3 V = normalize(uCamPos - vWP);
      float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
      // planar reflection, offset by the ripple normal
      vec4 uv = vUvR; uv.xy += n.xz * 0.9 * uv.w * 0.06;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      // depth tint towards the shore
      float r = length(p - uCenter) / uRadius;
      vec3 body = mix(uDeep, uShallow, smoothstep(0.55, 1.0, r));
      vec3 col = mix(body, refl, clamp(fres * 1.15 + 0.22, 0.0, 1.0));
      // sun glints (HDR so they bloom)
      vec3 H = normalize(uSunDir + V);
      float spec = pow(max(dot(n, H), 0.0), 420.0) * 22.0 + pow(max(dot(n, H), 0.0), 60.0) * 0.6;
      col += uSunColor * spec;
      // cracks in the ice and drifts of frost / snow towards the shore
      float ck = 1.0 - smoothstep(0.0, 0.018, abs(gn(p * 0.45 + 3.0) + 0.5 * gn(p * 1.7)));
      col = mix(col, vec3(0.88, 0.95, 1.0), ck * 0.55);
      float frost = smoothstep(0.55, 1.0, r) * (0.55 + 0.45 * gn(p * 0.9)) + smoothstep(0.25, 0.75, gn(p * 0.21 + 7.0)) * 0.6;
      col = mix(col, vec3(0.9, 0.94, 0.98), clamp(frost, 0.0, 0.85));
      float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dot(uCamPos - vWP, uCamPos - vWP));
      gl_FragColor = vec4(mix(col, uFogColor, clamp(fogF, 0.0, 1.0)), 1.0);
    }`,
};

let lakeOff = false;
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
export function setLakeOff(v) { lakeOff = v; }
export function createLake(scene, track, camera, quality) {
  const L = track.lake;
  const hi = quality === 'high';
  const size = L.r * 2.9;
  const geo = new THREE.CircleGeometry(size / 2, 48);
  const res = hi ? 1024 : 256;
  const water = new Reflector(geo, { shader: WaterShader, textureWidth: res, textureHeight: res, clipBias: 0.002, multisample: hi ? 4 : 0, color: 0xffffff });
  water.rotation.x = -Math.PI / 2;
  water.position.set(L.x, L.level, L.z);
  water.name = 'lake';
  scene.add(water);
  // the reflection only sees the big shapes (layer 0): grass, scatter and particles live on layer 1
  water.getReflectionCamera(camera).layers.set(0);
  const u = water.material.uniforms;
  u.uCenter.value.set(L.x, L.z); u.uRadius.value = L.r;
  return {
    mesh: water,
    update(dt, t, sun, fog) {
      // skip the extra render pass when the lake is far away
      const d = Math.hypot(camera.position.x - L.x, camera.position.z - L.z);
      water.visible = d < (hi ? 650 : 260) && !lakeOff;
      // the reflection re-renders the whole scene: only when the lake is actually on screen
      if (water.visible) {
        camera.updateMatrixWorld();
        _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
        _sp.center.set(L.x, L.level, L.z); _sp.radius = L.r * 1.5;
        water.visible = _fr.intersectsSphere(_sp);
      }
      if (!water.visible) return;
      const rc = water.getReflectionCamera(camera); rc.layers.set(0);
      u.uTime.value = t; u.uSunDir.value.copy(sun.dir); u.uSunColor.value.copy(sun.color);
      u.uFogColor.value.copy(fog.color); u.uFogDensity.value = fog.density; u.uCamPos.value.copy(camera.position);
    },
  };
}
