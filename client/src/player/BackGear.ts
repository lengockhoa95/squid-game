import * as THREE from 'three';
import { HON_BINH, RARITIES, WEAPONS, type MonsterKind, type WeaponId } from '@sp/shared';
import { fxTexture } from '../fx/Particles.ts';
import { GATE_COLOR } from '../fx/MysticFx.ts';

type Gear = 'SEAL' | 'SHURIKEN' | 'BATMON' | 'KATANA' | 'LONGSWORD' | 'HON';

/** Hồn Binh sigil colour per boss. */
const HON_COLOR: Partial<Record<MonsterKind, number>> = {
  COLOSSUS: 0xc9a27e, MINOTAUR: 0xff3b3b, DRAGON: 0xff7a2f, SPIDER_QUEEN: 0xe8eef8, WOLF_KING: 0x6f9bff, DARK_LORD: 0xb07dff, THIEN_KIEP: 0xc49bff,
};

/**
 * Thần khí / Hồn Binh: what floats behind (or above) the character for the weapon in hand —
 * Phiên Thiên Ấn's seal over the head, Phi Tiêu Phân Ảnh's red ninja scarf, Bát Môn's eight
 * gates (lit as they open), Nguyệt Ảnh Đao's crescent, Trảm Thiên Cự Kiếm's phantom sword (brighter
 * with each cut), a Hồn Binh's boss sigil (blazing when the boss ghost is ready).
 */
export class BackGear {
  private readonly torso: THREE.Object3D;
  private root: THREE.Group | null = null;
  private kind: Gear | null = null;
  private readonly owned: Array<{ dispose(): void }> = [];
  private t = 0;
  // Per gear state.
  private seal: THREE.Group | null = null;
  private sealRing: THREE.Mesh | null = null;
  private sealAway = 0;
  /** Phi Tiêu Phân Ảnh: the two tails of the scarf (vertices moved every frame) and the throw kick. */
  private scarf: Array<{ geo: THREE.BufferGeometry; side: number; len: number }> = [];
  private scarfKick = 0;
  private gates: THREE.Sprite[] = [];
  private gateRing: THREE.Group | null = null;
  private gateOpen = 0;
  private crescentMat: THREE.MeshBasicMaterial | null = null;
  private crescent: THREE.Mesh | null = null;
  private petals: THREE.Sprite[] = [];
  private flare = 0;
  private phantomMats: THREE.MeshBasicMaterial[] = [];
  private phantom: THREE.Object3D | null = null;
  private cuts = 0;
  private everyCut = false;
  private launched = 0;
  private sigilMats: THREE.Material[] = [];
  private wisps: THREE.Sprite[] = [];
  private honReady = true;

  constructor(torso: THREE.Object3D) {
    this.torso = torso;
  }

  /** Rebuild for the weapon in hand (its id; '' = none). */
  build(weapon: string, tier: number, makeWeapon: (model: string) => THREE.Object3D | null): void {
    this.clear();
    const id = weapon in WEAPONS ? (weapon as WeaponId) : null;
    const kind: Gear | null = !id ? null
      : id === 'SEAL' ? 'SEAL'
        : id === 'SHURIKEN' ? 'SHURIKEN'
          : id === 'BATMON' ? 'BATMON'
            : id === 'KATANA' ? 'KATANA'
              : id === 'LONGSWORD' ? 'LONGSWORD'
                : HON_BINH[id] ? 'HON' : null;
    if (!kind || !id) return;
    this.kind = kind;
    const root = new THREE.Group();
    root.name = 'backgear';
    this.root = root;
    this.cuts = 0;
    this.everyCut = tier >= 3;
    switch (kind) {
      case 'SEAL': this.buildSeal(root, tier); break;
      case 'SHURIKEN': this.buildScarf(root, tier); break;
      case 'BATMON': this.buildGates(root); break;
      case 'KATANA': this.buildCrescent(root, tier); break;
      case 'LONGSWORD': this.buildPhantom(root, makeWeapon); break;
      case 'HON': this.buildSigil(root, HON_BINH[id]!); break;
    }
    this.torso.add(root);
  }

  clear(): void {
    this.root?.removeFromParent();
    this.root = null;
    this.kind = null;
    for (const r of this.owned) r.dispose();
    this.owned.length = 0;
    this.seal = null;
    this.sealRing = null;
    this.scarf = [];
    this.gates = [];
    this.gateRing = null;
    this.crescent = null;
    this.crescentMat = null;
    this.petals = [];
    this.phantom = null;
    this.phantomMats = [];
    this.sigilMats = [];
    this.wisps = [];
  }

  private own<T extends { dispose(): void }>(r: T): T {
    this.owned.push(r);
    return r;
  }

  private glow(color: number, opacity = 1, tex: Parameters<typeof fxTexture>[0] = 'light_01'): THREE.SpriteMaterial {
    return this.own(new THREE.SpriteMaterial({ map: fxTexture(tex), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  }

  // --- builders ------------------------------------------------------------------------------------

  /** Phiên Thiên Ấn: a little golden seal over the head, a rune circle under it. */
  private buildSeal(root: THREE.Group, tier: number): void {
    const gold = this.own(new THREE.MeshLambertMaterial({ color: 0xd9b45a, emissive: 0x6a4a10, emissiveIntensity: 0.6 + tier * 0.1 }));
    const seal = new THREE.Group();
    const body = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.24, 0.16, 0.24)), gold);
    const knob = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.11, 0.1, 0.11)), gold);
    knob.position.y = 0.13;
    seal.add(body, knob);
    const halo = new THREE.Sprite(this.glow(0xffd23f, 0.5));
    halo.scale.setScalar(0.6);
    seal.add(halo);
    seal.position.set(0, 1.0, -0.05);
    const ring = new THREE.Mesh(
      this.own(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2)),
      this.own(new THREE.MeshBasicMaterial({ map: fxTexture('magic_01'), color: 0xffd23f, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })),
    );
    ring.position.set(0, 0.86, -0.05);
    root.add(seal, ring);
    this.seal = seal;
    this.sealRing = ring;
  }

  /**
   * Phi Tiêu Phân Ảnh: a red ninja scarf knotted at the back of the neck, two long tails streaming
   * out behind (longer with the tier), flapping.
   */
  private buildScarf(root: THREE.Group, tier: number): void {
    const knot = new THREE.Group();
    knot.position.set(0, 0.42, -0.2);
    const mat = this.own(new THREE.MeshLambertMaterial({ color: 0xc81e2a, emissive: 0x3a0408, side: THREE.DoubleSide }));
    const ball = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.07, 8, 6)), mat);
    ball.scale.set(1.3, 1, 0.8);
    knot.add(ball);
    for (const side of [-1, 1]) {
      const len = 0.9 + Math.min(5, tier) * 0.08 + (side > 0 ? 0.12 : 0);
      const geo = this.own(new THREE.PlaneGeometry(0.13, len, 1, 12));
      const tail = new THREE.Mesh(geo, mat);
      tail.frustumCulled = false;
      knot.add(tail);
      this.scarf.push({ geo, side, len });
    }
    root.add(knot);
  }

  /** The scarf flaps: waves running down each tail, kicked up by a throw. */
  private flapScarf(dt: number): void {
    this.scarfKick = Math.max(0, this.scarfKick - dt * 2.5);
    const t = this.t;
    for (const { geo, side, len } of this.scarf) {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const segs = 12;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const along = u * len;
        // Streams back (-z) and droops; lifted a little when the kick is on.
        const droop = 0.75 - this.scarfKick * 0.5;
        const wave = Math.sin(t * 9 + side - u * 7) * 0.07 * u;
        const sway = Math.sin(t * 6.3 + side * 2 - u * 5) * 0.06 * u;
        const x = side * (0.05 + u * 0.1) + sway;
        const y = -Math.sin(droop) * along + wave;
        const z = -Math.cos(droop) * along;
        for (const c of [0, 1]) {
          const k = i * 2 + c;
          const w = (c === 0 ? -1 : 1) * 0.065 * (1 - u * 0.35);
          pos.setXYZ(k, x + w, y, z);
        }
      }
      pos.needsUpdate = true;
    }
  }

  /** Bát Môn Độn Giáp: an octagon of eight gate runes behind the back. */
  private buildGates(root: THREE.Group): void {
    const ring = new THREE.Group();
    ring.position.set(0, 0.28, -0.46);
    const r = 0.44;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 2 - (i / 8) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08, 0));
      const s = new THREE.Sprite(this.glow(0xffffff, 0.15, 'magic_01'));
      s.scale.setScalar(0.2);
      s.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      ring.add(s);
      this.gates.push(s);
    }
    const line = new THREE.LineLoop(
      this.own(new THREE.BufferGeometry().setFromPoints(pts)),
      this.own(new THREE.LineBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.45 })),
    );
    ring.add(line);
    const core = new THREE.Sprite(this.glow(0xfff0a0, 0.25, 'magic_01'));
    core.scale.setScalar(0.35);
    ring.add(core);
    root.add(ring);
    this.gateRing = ring;
  }

  /** Nguyệt Ảnh Đao: a pale crescent moon behind the shoulders, petals drifting down. */
  private buildCrescent(root: THREE.Group, tier: number): void {
    const mat = this.own(new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const geo = this.own(new THREE.TorusGeometry(0.4 + tier * 0.02, 0.035, 6, 32, Math.PI * 1.25));
    const moon = new THREE.Mesh(geo, mat);
    moon.rotation.z = -Math.PI * 0.12;
    moon.position.set(0, 0.32, -0.42);
    const halo = new THREE.Sprite(this.glow(0xcfe8ff, 0.25));
    halo.scale.setScalar(0.9);
    halo.position.copy(moon.position);
    root.add(moon, halo);
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Sprite(this.glow(0xffd6f0, 0.7, 'star_01'));
      p.scale.setScalar(0.08);
      p.userData.phase = i / 4;
      root.add(p);
      this.petals.push(p);
    }
    this.crescent = moon;
    this.crescentMat = mat;
  }

  /** Trảm Thiên Cự Kiếm: a see-through giant sword slung across the back (to the side of a shield). */
  private buildPhantom(root: THREE.Group, makeWeapon: (model: string) => THREE.Object3D | null): void {
    const sw = makeWeapon('obj:LongSword');
    if (!sw) return;
    const mat = this.own(new THREE.MeshBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }));
    sw.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = mat;
    });
    sw.scale.setScalar(2.1);
    sw.rotation.z = 0.65;
    sw.position.set(0.22, -0.35, -0.5);
    root.add(sw);
    this.phantom = sw;
    this.phantomMats = [mat];
  }

  /** Hồn Binh: the boss's sigil behind the back, soul wisps circling it. */
  private buildSigil(root: THREE.Group, boss: MonsterKind): void {
    const color = HON_COLOR[boss] ?? 0xff3b8a;
    const g = new THREE.Group();
    g.position.set(0, 0.3, -0.5);
    const mat = this.own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.sigilMats.push(mat);
    const eyes = (y: number, gap: number, z = 0.12) => {
      for (const sx of [-gap, gap]) {
        const e = new THREE.Sprite(this.glow(0xffffff, 0.9));
        e.scale.setScalar(0.09);
        e.position.set(sx, y, z);
        g.add(e);
        this.sigilMats.push(e.material);
      }
    };
    const cone = (r: number, h: number) => this.own(new THREE.ConeGeometry(r, h, 6));
    switch (boss) {
      case 'COLOSSUS': {
        const face = new THREE.Mesh(this.own(new THREE.DodecahedronGeometry(0.22, 0)), mat);
        face.scale.set(1, 1.15, 0.6);
        g.add(face);
        eyes(0.04, 0.07);
        break;
      }
      case 'MINOTAUR': {
        for (const sx of [-1, 1]) {
          const horn = new THREE.Mesh(cone(0.06, 0.42), mat);
          horn.position.set(sx * 0.17, 0.08, 0);
          horn.rotation.z = -sx * 0.9;
          g.add(horn);
        }
        const head = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.13, 8, 6)), mat);
        g.add(head);
        eyes(0.01, 0.05);
        break;
      }
      case 'DRAGON': {
        const snout = new THREE.Mesh(cone(0.13, 0.38), mat);
        snout.rotation.x = Math.PI; // pointing down like a crest
        snout.position.y = -0.05;
        g.add(snout);
        for (const sx of [-1, 1]) {
          const horn = new THREE.Mesh(cone(0.04, 0.3), mat);
          horn.position.set(sx * 0.1, 0.2, 0);
          horn.rotation.z = -sx * 0.5;
          g.add(horn);
        }
        eyes(0.06, 0.06);
        break;
      }
      case 'SPIDER_QUEEN': {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          pts.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0));
        }
        for (const r of [0.12, 0.22, 0.32]) {
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const b = ((k + 1) / 8) * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0), new THREE.Vector3(Math.cos(b) * r, Math.sin(b) * r, 0));
          }
        }
        const lm = this.own(new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
        this.sigilMats.push(lm);
        g.add(new THREE.LineSegments(this.own(new THREE.BufferGeometry().setFromPoints(pts)), lm));
        break;
      }
      case 'WOLF_KING': {
        const moon = new THREE.Sprite(this.glow(0xdfe8ff, 0.35));
        moon.scale.setScalar(0.7);
        moon.position.z = -0.05;
        g.add(moon);
        this.sigilMats.push(moon.material);
        const snout = new THREE.Mesh(cone(0.12, 0.34), mat);
        snout.rotation.x = Math.PI;
        g.add(snout);
        for (const sx of [-1, 1]) {
          const ear = new THREE.Mesh(cone(0.06, 0.16), mat);
          ear.position.set(sx * 0.09, 0.2, 0);
          g.add(ear);
        }
        eyes(0.06, 0.05);
        break;
      }
      case 'THIEN_KIEP': {
        // Thiên Kiếp: a ring of six element orbs around a bolt-shaped core.
        const orbColors = [0xff7a2f, 0x3a9fff, 0xfff27a, 0x7bffb0, 0xc9a27e, 0x8a5aff];
        orbColors.forEach((c, i) => {
          const a = (i / orbColors.length) * Math.PI * 2;
          const o = new THREE.Sprite(this.glow(c, 0.85));
          o.scale.setScalar(0.12);
          o.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0);
          g.add(o);
          this.sigilMats.push(o.material);
        });
        const core = new THREE.Mesh(cone(0.07, 0.3), mat);
        core.rotation.z = 0.4;
        g.add(core);
        break;
      }
      case 'DARK_LORD':
      default: {
        const skull = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.16, 10, 8)), mat);
        skull.scale.set(1, 1.05, 0.8);
        const jaw = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.16, 0.08, 0.1)), mat);
        jaw.position.y = -0.17;
        g.add(skull, jaw);
        eyes(0.0, 0.06, 0.13);
        break;
      }
    }
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Sprite(this.glow(color, 0.8));
      w.scale.setScalar(0.1);
      w.userData.phase = (i / 3) * Math.PI * 2;
      g.add(w);
      this.wisps.push(w);
    }
    root.add(g);
  }

  // --- events / state ------------------------------------------------------------------------------

  /** An effect of this player's (flash kind) — the gear reacts. */
  event(kind: string): void {
    switch (this.kind) {
      case 'SEAL':
        if (kind === 'SEAL') this.sealAway = 1;
        break;
      case 'SHURIKEN':
        if (kind === 'SHURI' || kind === 'FUMA' || kind === 'SHURI_RAIN') this.scarfKick = 1;
        break;
      case 'KATANA':
        if (kind === 'ESLASH') this.flare = 1;
        break;
      case 'LONGSWORD':
        if (kind === 'SLASH') this.cuts++;
        else if (kind === 'GIANT_SWORD') {
          this.cuts = 0;
          this.launched = 0.5;
        }
        break;
      default:
        break;
    }
  }

  /** Bát Môn gates open now; Hồn Binh ghost ready. */
  setState(gates: number, honReady: boolean): void {
    this.gateOpen = gates;
    this.honReady = honReady;
  }

  update(dt: number): void {
    if (!this.root) return;
    this.t += dt;
    const t = this.t;
    switch (this.kind) {
      case 'SEAL': {
        if (!this.seal || !this.sealRing) break;
        this.sealAway = Math.max(0, this.sealAway - dt);
        const back = this.sealAway > 0 ? 0 : 1;
        const s = this.seal.scale.x + (back - this.seal.scale.x) * Math.min(1, dt * 8);
        this.seal.scale.setScalar(Math.max(0.001, s));
        this.seal.visible = s > 0.02;
        this.seal.rotation.y += dt * 0.9;
        this.seal.position.y = 1.0 + Math.sin(t * 2) * 0.04;
        this.sealRing.rotation.y -= dt * 0.6;
        break;
      }
      case 'SHURIKEN': {
        this.flapScarf(dt);
        break;
      }
      case 'BATMON': {
        if (!this.gateRing) break;
        this.gateRing.rotation.z += dt * (0.25 + this.gateOpen * 0.08);
        for (let i = 0; i < this.gates.length; i++) {
          const s = this.gates[i]!;
          const lit = i < this.gateOpen;
          const m = s.material;
          m.color.setHex(lit ? GATE_COLOR[Math.min(GATE_COLOR.length - 1, i + 1)]! : 0xffffff);
          m.opacity = lit ? 0.85 + Math.sin(t * 6 + i) * 0.15 : 0.15;
          s.scale.setScalar(lit ? 0.26 : 0.18);
        }
        break;
      }
      case 'KATANA': {
        if (!this.crescentMat || !this.crescent) break;
        this.flare = Math.max(0, this.flare - dt * 2.5);
        this.crescentMat.opacity = 0.45 + Math.sin(t * 1.5) * 0.08 + this.flare * 0.5;
        this.crescent.scale.setScalar(1 + this.flare * 0.2);
        for (const p of this.petals) {
          const f = (t * 0.25 + (p.userData.phase as number)) % 1;
          p.position.set(Math.sin(f * 9 + (p.userData.phase as number) * 6) * 0.35, 0.7 - f * 1.1, -0.42 + Math.cos(f * 7) * 0.1);
          p.material.opacity = Math.sin(f * Math.PI) * 0.8;
        }
        break;
      }
      case 'LONGSWORD': {
        if (!this.phantom) break;
        this.launched = Math.max(0, this.launched - dt);
        const charge = this.everyCut ? 0.6 : (this.cuts % 3) / 2; // 0, 0.5, 1 (the next cut calls it)
        const pulse = charge >= 1 ? Math.sin(t * 10) * 0.12 : 0;
        const target = this.launched > 0.25 ? 1 : this.launched > 0 ? 0 : 0.15 + charge * 0.5 + pulse;
        for (const m of this.phantomMats) m.opacity += (target - m.opacity) * Math.min(1, dt * 10);
        this.phantom.visible = this.launched <= 0 || this.launched > 0.25;
        break;
      }
      case 'HON': {
        const bright = this.honReady ? 1 : 0.35;
        for (const m of this.sigilMats) {
          const base = (m.userData.base as number | undefined) ?? (m.userData.base = (m as THREE.MeshBasicMaterial).opacity);
          (m as THREE.MeshBasicMaterial).opacity = base * bright * (this.honReady ? 0.85 + Math.sin(t * 5) * 0.15 : 1);
        }
        const speed = this.honReady ? 3 : 0.9;
        for (const w of this.wisps) {
          const a = (w.userData.phase as number) + t * speed;
          w.position.set(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.05);
          w.material.opacity = this.honReady ? 0.9 : 0.3;
        }
        break;
      }
      default:
        break;
    }
  }
}
