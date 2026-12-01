import * as THREE from 'three';

/**
 * Camera-facing particles drawn in one call per (texture, blending): an instanced quad whose
 * per-instance position / size / rotation / colour+opacity live in typed arrays. Replaces one
 * THREE.Sprite + material per particle (hundreds of draw calls and allocations per second).
 */
const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSizeRot;
attribute vec4 iColor;
varying vec2 vUv;
varying vec4 vColor;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vColor = iColor;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iSizeRot.y);
  float s = sin(iSizeRot.y);
  vec2 corner = position.xy * iSizeRot.x;
  mvPosition.xy += vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float additive;
varying vec2 vUv;
varying vec4 vColor;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  // Glow: the texture tinted (black = nothing). Solid: flat colour, brightness as alpha.
  vec3 rgb = mix(vColor.rgb, t.rgb * vColor.rgb, additive);
  float a = mix(t.g, t.a, additive) * vColor.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class SpriteBucket {
  readonly mesh: THREE.InstancedMesh;
  private readonly pos: Float32Array;
  private readonly sizeRot: Float32Array;
  private readonly color: Float32Array;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aSizeRot: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  count = 0;
  readonly capacity: number;

  constructor(map: THREE.Texture, additive: boolean, capacity: number) {
    this.capacity = capacity;
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.pos = new Float32Array(capacity * 3);
    this.sizeRot = new Float32Array(capacity * 2);
    this.color = new Float32Array(capacity * 4);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSizeRot = new THREE.InstancedBufferAttribute(this.sizeRot, 2).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iSizeRot', this.aSizeRot);
    geo.setAttribute('iColor', this.aColor);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, additive: { value: additive ? 1 : 0 } }]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    mat.uniforms.map!.value = map;
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    // Glows over smoke, like the separate sprites drew before.
    this.mesh.renderOrder = additive ? 2 : 1;
  }

  /** A free slot, or -1 when full. */
  add(): number {
    return this.count < this.capacity ? this.count++ : -1;
  }

  set(i: number, x: number, y: number, z: number, size: number, rot: number, r: number, g: number, b: number, a: number): void {
    const p = i * 3;
    this.pos[p] = x;
    this.pos[p + 1] = y;
    this.pos[p + 2] = z;
    this.sizeRot[i * 2] = size;
    this.sizeRot[i * 2 + 1] = rot;
    const c = i * 4;
    this.color[c] = r;
    this.color[c + 1] = g;
    this.color[c + 2] = b;
    this.color[c + 3] = a;
  }

  /** Remove slot `i` by moving the last one into it; returns the old index of the moved one (or -1). */
  remove(i: number): number {
    const last = --this.count;
    if (i === last) return -1;
    this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.sizeRot.copyWithin(i * 2, last * 2, last * 2 + 2);
    this.color.copyWithin(i * 4, last * 4, last * 4 + 4);
    return last;
  }

  /** Upload this frame's data. */
  flush(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    for (const [attr, n] of [[this.aPos, 3], [this.aSizeRot, 2], [this.aColor, 4]] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * n);
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}
