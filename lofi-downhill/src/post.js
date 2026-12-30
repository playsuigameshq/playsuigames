// Post-processing: volumetric light shafts (god rays), emissive bloom, tone mapping and colour grading.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// ---------- volumetric light: occlusion mask from the depth buffer + radial blur towards the sun ----------
class GodRaysPass extends Pass {
  constructor(camera, sunDir, { samples = 48, scale = 0.25 } = {}) {
    super();
    this.camera = camera; this.sunDir = sunDir; this.scale = scale;
    this.intensity = 0.42; this.sunColor = new THREE.Color(1.0, 0.82, 0.58);
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.sunUv = new THREE.Vector2(0.5, 0.5);
    this.maskMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uSun: { value: this.sunUv }, uAspect: { value: 1 } },
      vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tColor, tDepth; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
        void main(){
          float d = texture2D(tDepth, vUv).x;
          float sky = step(0.99995, d);
          vec3 c = texture2D(tColor, vUv).rgb;
          vec2 dv = (vUv - uSun) * vec2(uAspect, 1.0);
          float glow = exp(-dot(dv, dv) * 9.0);
          gl_FragColor = vec4(min(c, vec3(4.0)) * sky * (0.06 + glow * 1.5), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      defines: { SAMPLES: samples },
      uniforms: { tMask: { value: null }, uSun: { value: this.sunUv }, uDensity: { value: 0.92 }, uDecay: { value: 0.965 } },
      vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tMask; uniform vec2 uSun; uniform float uDensity, uDecay; varying vec2 vUv;
        void main(){
          vec2 step = (vUv - uSun) * uDensity / float(SAMPLES);
          vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0); float tot = 0.0;
          for (int i = 0; i < SAMPLES; i++){ acc += texture2D(tMask, uv).rgb * w; tot += w; w *= uDecay; uv -= step; }
          gl_FragColor = vec4(acc / tot, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tRays: { value: null }, uIntensity: { value: 0 }, uTint: { value: this.sunColor } },
      vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tColor, tRays; uniform float uIntensity; uniform vec3 uTint; varying vec2 vUv;
        void main(){ vec4 c = texture2D(tColor, vUv); gl_FragColor = vec4(c.rgb + texture2D(tRays, vUv).rgb * uTint * uIntensity, c.a); }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
    this._v = new THREE.Vector3();
  }
  setSize(w, h) {
    const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    this.rtA.setSize(sw, sh); this.rtB.setSize(sw, sh);
    this.maskMat.uniforms.uAspect.value = w / h;
  }
  render(renderer, writeBuffer, readBuffer) {
    // sun position on screen; fade out when it is behind the camera or far off screen
    const v = this._v.copy(this.camera.position).addScaledVector(this.sunDir, 1000).project(this.camera);
    this.sunUv.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    const behind = v.z > 1 ? 0 : 1;
    const off = Math.max(Math.abs(v.x), Math.abs(v.y));
    const k = behind * (1 - THREE.MathUtils.smoothstep(off, 1.1, 2.2));
    if (k > 0.001) {
      this.maskMat.uniforms.tColor.value = readBuffer.texture; this.maskMat.uniforms.tDepth.value = readBuffer.depthTexture;
      this.quad.material = this.maskMat; renderer.setRenderTarget(this.rtA); this.quad.render(renderer);
      this.blurMat.uniforms.tMask.value = this.rtA.texture;
      this.quad.material = this.blurMat; renderer.setRenderTarget(this.rtB); this.quad.render(renderer);
    }
    this.compMat.uniforms.tColor.value = readBuffer.texture; this.compMat.uniforms.tRays.value = this.rtB.texture;
    this.compMat.uniforms.uIntensity.value = this.intensity * k;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.quad.dispose(); }
}

// ---------- colour grading (display-referred): lift/gamma/gain, split toning, contrast, saturation, vignette, grain ----------
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 },
    uLift: { value: new THREE.Vector3(0.012, 0.018, 0.035) },     // cool shadows
    uGamma: { value: new THREE.Vector3(1.0, 1.0, 1.02) },
    uGain: { value: new THREE.Vector3(1.05, 1.0, 0.94) },         // warm highlights
    uContrast: { value: 1.08 }, uSaturation: { value: 1.12 }, uVignette: { value: 0.28 }, uGrain: { value: 0.025 },
  },
  vertexShader: QUAD_VS,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uContrast, uSaturation, uVignette, uGrain; uniform vec3 uLift, uGamma, uGain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = c * uGain + uLift * (1.0 - c);
      c = pow(max(c, 0.0), 1.0 / uGamma);
      c = (c - 0.5) * uContrast + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);
      vec2 q = vUv - 0.5; c *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
      c += (h(vUv * 1000.0 + uTime) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
class GradePass extends Pass {
  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms), vertexShader: GradeShader.vertexShader, fragmentShader: GradeShader.fragmentShader, depthTest: false, depthWrite: false });
    this.uniforms = this.material.uniforms;
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.quad.dispose(); this.material.dispose(); }
}

export function createPost(renderer, scene, camera, sunDir, quality) {
  const hi = quality === 'high';
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: hi ? 4 : 2 });
  rt.depthTexture = new THREE.DepthTexture(size.x * pr, size.y * pr); rt.depthTexture.type = THREE.FloatType;
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr); composer.setSize(size.x, size.y);
  composer.addPass(new RenderPass(scene, camera));
  const rays = new GodRaysPass(camera, sunDir, { samples: hi ? 56 : 28, scale: hi ? 0.35 : 0.25 });
  if (!hi) rays.intensity = 0.28;
  composer.addPass(rays);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * (hi ? 0.5 : 0.35), size.y * (hi ? 0.5 : 0.35)), 0.55, 0.55, 1.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());          // ACES tone mapping + sRGB
  const grade = new GradePass();
  if (!hi) grade.uniforms.uGrain.value = 0;
  composer.addPass(grade);
  return {
    composer, rays, bloom, grade,
    render(t) { grade.uniforms.uTime.value = t % 100; composer.render(); },
    setSize(w, h) { composer.setSize(w, h); },
    setPixelRatio(p) { composer.setPixelRatio(p); },
  };
}
