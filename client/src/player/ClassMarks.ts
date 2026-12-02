import * as THREE from 'three';
import { fxTexture } from '../fx/Particles.ts';

type Tex = Parameters<typeof fxTexture>[0];

/** What the class marks know about their player each frame. */
export interface ClassMarkState {
  /** R skill running. */
  active: boolean;
  /** R skill ready. */
  ready: boolean;
  /** Health 0–1 (Huyết Ma: the lower, the thicker the blood mist). */
  hp: number;
  /** Element colour (Kiếm Sĩ Nguyên Tố). */
  elementColor: number;
}

/** A sprite that moves in body space (rising, orbiting, trailing) — never re-created. */
interface Mote {
  s: THREE.Sprite;
  hand: 0 | 1;
  kind: 'orbit' | 'rise' | 'fall' | 'trail' | 'glow' | 'flicker';
  phase: number;
  speed: number;
  radius: number;
  size: number;
  height: number;
  base: number;
}

/** Lightning between points (redrawn a few times a second). */
interface Bolt {
  line: THREE.Line;
  pos: THREE.BufferAttribute;
  hand: 0 | 1 | 2; // 2 = from one hand to the other
  next: number;
  reach: number;
}

const ELEMENT_DEFAULT = 0x7be0ff;

/**
 * Thức Tỉnh: each class's mark around the hands — wrist rings, orbiting runes / talismans / leaves,
 * flames, frost, blood mist, sparks, lightning, afterimages. Cheap: a fixed set of sprites per player,
 * moved every frame, nothing spawned. Brighter while the R skill runs, a soft pulse when it is ready.
 */
export class ClassMarks {
  private readonly root: THREE.Object3D;
  private readonly hands: [THREE.Object3D, THREE.Object3D];
  /** Lives in body space (not under the arms), so rising things go up and orbits stay level. */
  private readonly layer = new THREE.Group();
  private readonly wrist: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private readonly owned: Array<{ dispose(): void }> = [];
  private motes: Mote[] = [];
  private bolts: Bolt[] = [];
  private rings: THREE.Object3D[] = [];
  private tinted: THREE.Material[] = [];
  private cls = '';
  private t = 0;
  private attackFlash = 0;
  private beam = 0;
  private beamLine: { line: THREE.Line; pos: THREE.BufferAttribute; mat: THREE.LineBasicMaterial } | null = null;
  private readonly hist: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
  private readonly hp: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly tmp = new THREE.Vector3();

  /** `root`: the body group; `armR` / `armL`: the arm bones (the fist ~0.25 out along −x / +x). */
  constructor(root: THREE.Object3D, armR: THREE.Object3D, armL: THREE.Object3D) {
    this.root = root;
    const handR = new THREE.Object3D();
    handR.position.set(-0.27, 0, 0);
    armR.add(handR);
    const handL = new THREE.Object3D();
    handL.position.set(0.27, 0, 0);
    armL.add(handL);
    this.hands = [handR, handL];
    handR.add(this.wrist[0]);
    handL.add(this.wrist[1]);
    this.wrist[0].position.x = 0.08; // a little up the forearm from the fist
    this.wrist[1].position.x = -0.08;
    root.add(this.layer);
  }

  set(cls: string): void {
    if (cls === this.cls) return;
    this.clear();
    this.cls = cls;
    if (cls) this.build(cls);
  }

  clear(): void {
    for (const m of this.motes) m.s.removeFromParent();
    for (const b of this.bolts) b.line.removeFromParent();
    for (const r of this.rings) r.removeFromParent();
    this.beamLine?.line.removeFromParent();
    this.beamLine = null;
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.motes = [];
    this.bolts = [];
    this.rings = [];
    this.tinted = [];
    this.hist[0].length = 0;
    this.hist[1].length = 0;
    this.cls = '';
  }

  dispose(): void {
    this.clear();
    this.layer.removeFromParent();
    for (const h of this.hands) h.removeFromParent();
  }

  /** A swing / shot: Đại Thợ Rèn throws sparks, Pháo Binh puffs. */
  onAttack(): void {
    this.attackFlash = 0.35;
  }

  // --- building blocks ---------------------------------------------------------------------------

  private mat(color: number, tex: Tex, opacity = 1, additive = true): THREE.SpriteMaterial {
    const m = new THREE.SpriteMaterial({ map: fxTexture(tex), color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.owned.push(m);
    return m;
  }

  private mote(hand: 0 | 1, kind: Mote['kind'], tex: Tex, color: number, size: number, o: Partial<Pick<Mote, 'phase' | 'speed' | 'radius' | 'height'>> = {}, additive = true, opacity = 1): Mote {
    const s = new THREE.Sprite(this.mat(color, tex, opacity, additive));
    s.scale.setScalar(size);
    this.layer.add(s);
    const m: Mote = { s, hand, kind, phase: o.phase ?? Math.random(), speed: o.speed ?? 1, radius: o.radius ?? 0.12, size, height: o.height ?? 0.4, base: opacity };
    this.motes.push(m);
    return m;
  }

  /** `n` motes per hand (both hands unless `only`). */
  private motes2(n: number, kind: Mote['kind'], tex: Tex, color: number, size: number, o: Partial<Pick<Mote, 'speed' | 'radius' | 'height'>> = {}, only?: 0 | 1, additive = true, opacity = 1): void {
    for (const hand of [0, 1] as const) {
      if (only !== undefined && hand !== only) continue;
      for (let i = 0; i < n; i++) this.mote(hand, kind, tex, color, size, { ...o, phase: i / n }, additive, opacity);
    }
  }

  /** A glowing ring around the wrist (turns about the forearm). */
  private ring(color: number, radius: number, tube = 0.012, only?: 0 | 1, opacity = 0.85): void {
    const geo = new THREE.TorusGeometry(radius, tube, 4, 24).rotateY(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    this.owned.push(geo, mat);
    this.tinted.push(mat);
    for (const hand of [0, 1] as const) {
      if (only !== undefined && hand !== only) continue;
      const r = new THREE.Mesh(geo, mat);
      this.wrist[hand].add(r);
      this.rings.push(r);
    }
  }

  /** Small shapes fixed around the wrist (ice spikes, spear tips, talismans). */
  private studs(geo: THREE.BufferGeometry, color: number, n: number, radius: number, only?: 0 | 1, outward = true): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    this.owned.push(geo, mat);
    this.tinted.push(mat);
    for (const hand of [0, 1] as const) {
      if (only !== undefined && hand !== only) continue;
      const holder = new THREE.Group();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const m = new THREE.Mesh(geo, mat);
        m.position.set(0, Math.cos(a) * radius, Math.sin(a) * radius);
        if (outward) m.rotation.x = a; // points away from the arm
        holder.add(m);
      }
      this.wrist[hand].add(holder);
      this.rings.push(holder);
    }
  }

  private bolt(hand: Bolt['hand'], color: number, reach: number): void {
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(6 * 3), 3);
    geo.setAttribute('position', pos);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    this.owned.push(geo, mat);
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.layer.add(line);
    this.bolts.push({ line, pos, hand, next: 0, reach });
  }

  private build(cls: string): void {
    switch (cls) {
      case 'ELEM_BLADE':
        this.ring(ELEMENT_DEFAULT, 0.09, 0.016);
        this.motes2(4, 'trail', 'light_01', ELEMENT_DEFAULT, 0.16);
        this.motes2(1, 'glow', 'light_01', ELEMENT_DEFAULT, 0.22);
        break;
      case 'ARCHMAGE':
        this.motes2(1, 'glow', 'light_01', 0xb07dff, 0.32);
        this.motes2(1, 'glow', 'light_01', 0xffffff, 0.12);
        this.motes2(3, 'orbit', 'magic_01', 0xd2a8ff, 0.12, { radius: 0.16, speed: 2.2 });
        break;
      case 'PALADIN':
        this.motes2(1, 'glow', 'light_01', 0xffe9a0, 0.34, {}, undefined, true, 0.8);
        this.motes2(3, 'rise', 'star_01', 0xfff2c0, 0.07, { height: 0.5, speed: 0.6, radius: 0.1 });
        this.ring(0xffd23f, 0.085);
        break;
      case 'SEALER':
        this.studs(new THREE.PlaneGeometry(0.05, 0.09), 0xf3e2b0, 5, 0.12, undefined, true);
        this.ring(0xb07dff, 0.12, 0.006);
        this.motes2(2, 'orbit', 'magic_01', 0xb07dff, 0.09, { radius: 0.15, speed: 1.2 });
        break;
      case 'WINDBLADE':
        this.motes2(3, 'orbit', 'twirl_01', 0x7bffb0, 0.2, { radius: 0.13, speed: 5 }, undefined, false, 0.6);
        this.motes2(3, 'orbit', 'spark_01', 0x5fd36a, 0.06, { radius: 0.22, speed: 3 });
        break;
      case 'SPEAR_GOD':
        this.ring(0xff7bd5, 0.08);
        this.ring(0xff7bd5, 0.11, 0.008);
        this.studs(new THREE.ConeGeometry(0.018, 0.07, 4), 0xffb0e6, 4, 0.11);
        break;
      case 'BLOOD_FIEND':
        this.motes2(4, 'rise', 'smoke_01', 0x8a0a1a, 0.16, { height: 0.45, speed: 0.5, radius: 0.08 }, undefined, false, 0.6);
        this.motes2(2, 'fall', 'circle_01', 0xff2a4a, 0.035, { height: 0.35, speed: 0.9, radius: 0.04 });
        this.motes2(1, 'glow', 'light_01', 0xff2a4a, 0.22, {}, undefined, true, 0.5);
        break;
      case 'SHADOW_BLADE':
        this.motes2(5, 'trail', 'light_01', 0x8a7bff, 0.2, {}, undefined, true, 0.55);
        this.motes2(1, 'glow', 'light_01', 0x8a7bff, 0.18, {}, undefined, true, 0.6);
        break;
      case 'VOLT_GUNNER':
        this.bolt(0, 0xffe14a, 0.14);
        this.bolt(1, 0xffe14a, 0.14);
        this.motes2(1, 'flicker', 'light_01', 0xfff27a, 0.22);
        break;
      case 'THUNDER_GOD':
        this.ring(0xfff6c0, 0.09, 0.016);
        this.bolt(0, 0xfff27a, 0.18);
        this.bolt(1, 0xfff27a, 0.18);
        this.bolt(2, 0xffffff, 0);
        this.motes2(1, 'flicker', 'light_01', 0xfff27a, 0.3);
        break;
      case 'FROST_ASSASSIN':
        this.studs(new THREE.ConeGeometry(0.02, 0.09, 4), 0xbff4ff, 6, 0.09);
        this.motes2(3, 'rise', 'smoke_01', 0xe8fbff, 0.12, { height: 0.3, speed: 0.4, radius: 0.08 }, undefined, false, 0.45);
        break;
      case 'INFERNO':
        this.motes2(4, 'rise', 'flame_01', 0xff7a2f, 0.16, { height: 0.35, speed: 1.4, radius: 0.05 });
        this.motes2(2, 'rise', 'spark_01', 0xffc23f, 0.05, { height: 0.6, speed: 0.9, radius: 0.1 });
        this.motes2(1, 'glow', 'light_01', 0xff7a2f, 0.26, {}, undefined, true, 0.7);
        break;
      case 'FROSTFIRE':
        // Right hand ice, left hand fire.
        this.studs(new THREE.ConeGeometry(0.02, 0.09, 4), 0xbff4ff, 6, 0.09, 0);
        this.motes2(2, 'rise', 'smoke_01', 0xe8fbff, 0.12, { height: 0.3, speed: 0.4, radius: 0.08 }, 0, false, 0.45);
        this.motes2(4, 'rise', 'flame_01', 0xff7a2f, 0.16, { height: 0.35, speed: 1.4, radius: 0.05 }, 1);
        this.motes2(1, 'glow', 'light_01', 0x9ff0ff, 0.22, {}, 0, true, 0.6);
        this.motes2(1, 'glow', 'light_01', 0xff7a2f, 0.24, {}, 1, true, 0.7);
        break;
      case 'ARTILLERY':
        this.motes2(3, 'rise', 'smoke_01', 0x8a8478, 0.14, { height: 0.4, speed: 0.5, radius: 0.07 }, undefined, false, 0.55);
        this.motes2(3, 'flicker', 'spark_01', 0xffb040, 0.07, { radius: 0.09 });
        break;
      case 'DEADEYE': {
        this.ring(0x6ff7ff, 0.1, 0.008, 0);
        this.studs(new THREE.BoxGeometry(0.005, 0.03, 0.005), 0x6ff7ff, 4, 0.1, 0, true);
        this.motes2(1, 'glow', 'light_01', 0x6ff7ff, 0.16, {}, 0, true, 0.6);
        const geo = new THREE.BufferGeometry();
        const pos = new THREE.BufferAttribute(new Float32Array(6), 3);
        geo.setAttribute('position', pos);
        const mat = new THREE.LineBasicMaterial({ color: 0x6ff7ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        this.owned.push(geo, mat);
        const line = new THREE.Line(geo, mat);
        line.frustumCulled = false;
        this.layer.add(line);
        this.beamLine = { line, pos, mat };
        break;
      }
      case 'BLACKSMITH':
        this.motes2(1, 'glow', 'light_01', 0xff5a1f, 0.3, {}, undefined, true, 0.75);
        this.ring(0xff8a2f, 0.085, 0.014);
        this.motes2(4, 'flicker', 'spark_01', 0xffc23f, 0.06, { radius: 0.12 });
        break;
      default:
        break;
    }
  }

  // --- per frame ---------------------------------------------------------------------------------

  update(dt: number, st: ClassMarkState): void {
    if (!this.cls) return;
    this.t += dt;
    const t = this.t;
    this.attackFlash = Math.max(0, this.attackFlash - dt);
    // Hands in body space (one frame late is fine).
    this.root.updateWorldMatrix(true, false);
    for (const h of [0, 1] as const) {
      this.hands[h].getWorldPosition(this.tmp);
      this.hp[h].copy(this.root.worldToLocal(this.tmp));
      const hist = this.hist[h];
      hist.unshift(this.hp[h].clone());
      if (hist.length > 12) hist.pop();
    }
    const boost = st.active ? 1.35 : 1;
    const pulse = st.ready && !st.active ? 0.85 + Math.sin(t * 5) * 0.25 : 1;
    const amp = boost * pulse;
    for (const r of this.rings) r.rotation.x += dt * 1.6;
    for (const m of this.tinted) if (this.cls === 'ELEM_BLADE' && 'color' in m) (m as THREE.MeshBasicMaterial).color.setHex(st.elementColor);

    for (const m of this.motes) {
      const c = this.hp[m.hand];
      const mat = m.s.material;
      if (this.cls === 'ELEM_BLADE') mat.color.setHex(st.elementColor);
      let alpha = m.base;
      let size = m.size * amp;
      switch (m.kind) {
        case 'glow':
          m.s.position.copy(c);
          size *= 1 + Math.sin(t * 3 + m.hand) * 0.08 + this.attackFlash * 1.2;
          break;
        case 'orbit': {
          const a = m.phase * Math.PI * 2 + t * m.speed;
          m.s.position.set(c.x + Math.cos(a) * m.radius, c.y + Math.sin(a * 1.3) * m.radius * 0.5, c.z + Math.sin(a) * m.radius);
          mat.rotation += dt * 3;
          break;
        }
        case 'rise':
        case 'fall': {
          const f = (t * m.speed + m.phase) % 1;
          const dir = m.kind === 'rise' ? 1 : -1;
          const a = m.phase * 11;
          m.s.position.set(c.x + Math.cos(a) * m.radius, c.y + dir * f * m.height, c.z + Math.sin(a) * m.radius);
          alpha *= Math.sin(f * Math.PI);
          size *= m.kind === 'rise' ? 0.6 + f * 0.8 : 1;
          if (this.cls === 'BLOOD_FIEND') alpha *= 0.35 + (1 - st.hp) * 0.9; // thicker when hurt
          break;
        }
        case 'trail': {
          // An afterimage: older hand positions, fading.
          const hist = this.hist[m.hand];
          const k = Math.min(hist.length - 1, 1 + Math.round(m.phase * 10));
          m.s.position.copy(hist[Math.max(0, k)] ?? c);
          alpha *= 1 - m.phase * 0.85;
          break;
        }
        case 'flicker': {
          const on = Math.sin(t * 23 + m.phase * 40) > 0.55 || this.attackFlash > 0;
          const a = t * 7 + m.phase * 6;
          m.s.position.set(c.x + Math.cos(a) * m.radius, c.y + Math.sin(a * 1.7) * m.radius, c.z + Math.sin(a) * m.radius);
          alpha *= on ? 1 : 0.1;
          break;
        }
      }
      mat.opacity = Math.min(1, alpha * (st.active ? 1.3 : 1));
      m.s.scale.setScalar(size);
    }

    // Lightning: jagged lines redrawn ~12 times a second.
    for (const b of this.bolts) {
      if (t < b.next) continue;
      b.next = t + 0.06 + Math.random() * 0.06;
      const a = b.hand === 2 ? this.hp[0] : this.hp[b.hand];
      const z = b.hand === 2 ? this.hp[1] : null;
      const show = b.hand !== 2 || Math.random() < 0.35;
      b.line.visible = show;
      for (let i = 0; i < 6; i++) {
        const f = i / 5;
        const j = (b.hand === 2 ? 0.08 : b.reach) * (i === 0 || i === 5 ? (b.hand === 2 ? 0 : 0.4) : 1);
        const x = z ? a.x + (z.x - a.x) * f : a.x + Math.cos(i * 2.1 + t * 9) * b.reach * f;
        const y = z ? a.y + (z.y - a.y) * f : a.y + Math.sin(i * 1.7 + t * 7) * b.reach * f;
        const zz = z ? a.z + (z.z - a.z) * f : a.z + Math.sin(i * 2.9 + t * 8) * b.reach * f;
        b.pos.setXYZ(i, x + (Math.random() - 0.5) * j, y + (Math.random() - 0.5) * j, zz + (Math.random() - 0.5) * j);
      }
      b.pos.needsUpdate = true;
      (b.line.material as THREE.LineBasicMaterial).opacity = st.active ? 1 : 0.8;
    }

    // Thần Xạ: now and then a thin line of light straight ahead from the right hand.
    if (this.beamLine) {
      this.beam = Math.max(0, this.beam - dt);
      if (this.beam <= 0 && Math.random() < dt * 0.4) this.beam = 0.35;
      const c = this.hp[0];
      // Body space: the character faces +z.
      this.beamLine.pos.setXYZ(0, c.x, c.y, c.z);
      this.beamLine.pos.setXYZ(1, c.x, c.y, c.z + 2.2 * amp);
      this.beamLine.pos.needsUpdate = true;
      this.beamLine.mat.opacity = this.beam > 0 ? Math.sin((this.beam / 0.35) * Math.PI) * 0.9 : 0;
    }
  }
}
