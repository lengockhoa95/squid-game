import { EnergyFist } from './EnergyFist.ts';
import * as THREE from 'three';
import { RARITIES } from '@sp/shared';
import type { Particles } from './Particles.ts';
import { shake } from '../core/CameraManager.ts';
import { tierAccent, tierRank } from './tierLook.ts';

type V3 = THREE.Vector3Like;

/** Per-kind "blood" colour for hit debris. */
const DEBRIS: Record<string, number> = {
  SLIME: 0x6fe05a, SLIME_KING: 0x6fe05a, SKELETON: 0xf2ead8, ARCHER: 0xf2ead8, SHIELD: 0xb8bcc8,
  BAT: 0x9a5ad6, COLOSSUS: 0x8a7a6a, BOMBER: 0xff9a3f, DRAGON: 0xff6a2f, MINOTAUR: 0xc0392b, WASP: 0xffd23f, SKULL: 0xd8d0b0, GHOST: 0xbfe0ff, SPIDER: 0x5a3a6a, SPIDERLING: 0x7a4ad6, THROWER: 0x8a6a48, SHAMAN: 0xb03a3a, MOLE: 0xc0503a, YETI: 0x3a8aa0, WOLF: 0x8a8a96, WOLF_ALPHA: 0x3a3a44, TITAN_S: 0xd98a6a, TITAN_L: 0xd98a6a,
};

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _cam = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Rows across a ribbon: [offset −0.5..0.5, alpha, white core?]. */
const RIBBON_COLS: ReadonlyArray<[number, number, boolean]> = [[-0.5, 0, false], [-0.22, 0.75, false], [0, 1, true], [0.22, 0.75, false], [0.5, 0, false]];

/**
 * Weapon effects for Thủ Thành: anime-style crescent slashes (tapered, white edge, sweeping),
 * glowing tracers that face the camera, arrows that fly and stick, ice shards that shatter, shell
 * casings, muzzle flashes and meaty hit impacts (ring, slash mark, coloured debris).
 */
/** Ribbon strips per colour + shape, built once and shared (no per-effect allocation / upload). */
const ribbonGeos = new Map<string, THREE.BufferGeometry>();
function ribbonGeometry(color: THREE.ColorRepresentation, shape: 'tail' | 'spike' | 'beam'): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const key = `${c.getHexString()}|${shape}`;
  const hit = ribbonGeos.get(key);
  if (hit) return hit;
  const pos = new Float32Array(RIBBON_COLS.length * 2 * 3);
  const col = new Float32Array(RIBBON_COLS.length * 2 * 4);
  RIBBON_COLS.forEach(([off, alpha, core], i) => {
    for (let row = 0; row < 2; row++) {
      const k = i * 2 + row;
      // row 0 = start (a), row 1 = end (b).
      const w = shape === 'spike' ? (row === 0 ? 1 : 0.05) : shape === 'beam' ? 1 : row === 0 ? 0.3 : 1;
      pos.set([off * w, 0, row], k * 3);
      const a0 = shape === 'tail' ? (row === 0 ? 0 : alpha) : alpha;
      col.set(core ? [1, 1, 1, a0] : [c.r, c.g, c.b, a0], k * 4);
    }
  });
  const idx: number[] = [];
  for (let i = 0; i < RIBBON_COLS.length - 1; i++) {
    const p = i * 2;
    idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setIndex(idx);
  ribbonGeos.set(key, geo); // a few dozen colours at most
  return geo;
}

export class WeaponFx {
  private readonly fx: Particles;
  private fistFx: EnergyFist | null = null;
  /** Bát Môn's fists of khí (made on first use). */
  get fist(): EnergyFist {
    return (this.fistFx ??= new EnergyFist(this.fx, this));
  }
  private readonly shaftGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.85, 5).rotateX(Math.PI / 2);
  private readonly tipGeo = new THREE.ConeGeometry(0.06, 0.18, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  private readonly fletchGeo = new THREE.PlaneGeometry(0.14, 0.2).rotateY(Math.PI / 2).translate(0, 0, -0.35);
  private readonly shardGeo = new THREE.OctahedronGeometry(0.3, 0).scale(0.6, 0.6, 2);
  private readonly chipGeo = new THREE.TetrahedronGeometry(0.09, 0);
  private readonly shellGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6).rotateZ(Math.PI / 2);
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.16, 0);
  private readonly mats = {
    shaft: new THREE.MeshLambertMaterial({ color: 0x8a5a32 }),
    tip: new THREE.MeshLambertMaterial({ color: 0xd9dde6 }),
    fletch: new THREE.MeshBasicMaterial({ color: 0xff5a5a, side: THREE.DoubleSide }),
    ice: new THREE.MeshLambertMaterial({ color: 0xbff4ff, emissive: 0x2a8fb0, transparent: true, opacity: 0.9 }),
    shell: new THREE.MeshLambertMaterial({ color: 0xe0b040, emissive: 0x402800 }),
    rock: new THREE.MeshLambertMaterial({ color: 0x8a7a68, flatShading: true }),
  };
  private readonly chipMats = new Map<number, THREE.MeshLambertMaterial>();
  /** Per-owner swing / shot counters (alternate slash directions, minigun tracer rhythm). */
  private readonly counts = new Map<string, { n: number; at: number }>();

  constructor(fx: Particles) {
    this.fx = fx;
  }

  dispose(): void {
    this.fistFx?.dispose();
    for (const g of [this.shaftGeo, this.tipGeo, this.fletchGeo, this.shardGeo, this.chipGeo, this.shellGeo, this.rockGeo]) g.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    for (const m of this.chipMats.values()) m.dispose();
  }

  private count(owner: string, comboWindow: number): number {
    const now = performance.now() / 1000;
    const c = this.counts.get(owner);
    const n = c && now - c.at < comboWindow ? c.n + 1 : 0;
    this.counts.set(owner, { n, at: now });
    if (this.counts.size > 64) this.counts.clear();
    return n;
  }

  // --- melee ------------------------------------------------------------------------------------

  /** A melee swing by `owner` with `weapon` (tier = rarity) from (x, y, z) toward (x2, z2). */
  melee(owner: string, weapon: string, tier: number, x: number, y: number, z: number, x2: number, z2: number, local: boolean): void {
    const yaw = Math.atan2(x2 - x, z2 - z);
    const reach = Math.max(1.4, Math.hypot(x2 - x, z2 - z));
    const rarity = new THREE.Color(RARITIES[Math.max(0, Math.min(RARITIES.length - 1, tier))]!.color);
    const legend = tier >= 3;
    const n = this.count(owner, 1.1);
    const at = { x, y: y + 0.9, z };
    const rank = tierRank(tier);
    const accent = new THREE.Color(tierAccent(tier));
    // Each tier above Truyền thuyết swings a thicker blade of light; from Thần Thoại a second,
    // wider arc in the tier colour trails just behind it (two layers: white edge, coloured body).
    const slash = (a: V3, yw: number, radius: number, width: number, half: number, tilt: number, color: THREE.Color, sweep: number, life: number, reverse: boolean, delay = 0): void => {
      this.crescent(a, yw, radius, width * (1 + rank * 0.18), half, tilt, color, sweep, life, reverse, delay);
      if (tier >= 4) this.crescent(a, yw, radius * 1.18, width * 0.85, half * 1.08, tilt, accent, sweep * 1.15, life * 1.4, reverse, delay + 0.04);
    };
    switch (weapon) {
      case 'SPEAR':
        this.thrust(at, yaw, reach, rarity);
        break;
      case 'DAGGERS':
        // Two quick crossing cuts.
        slash(at, yaw, reach * 0.85, reach * 0.3, 1.0, 0.55, rarity, 0.09, 0.2, false);
        slash(at, yaw, reach * 0.8, reach * 0.3, 1.0, -0.55, rarity, 0.09, 0.2, true, 0.05);
        break;
      case 'AXE': {
        // Heavy chop: big crescent, overhead on every third swing, ground crack + debris.
        const over = n % 3 === 2;
        slash(at, yaw, reach * 1.05, reach * 0.5, 1.3, over ? 1.35 : n % 2 ? 0.4 : -0.4, rarity, 0.12, 0.32, n % 2 === 1);
        this.groundHit({ x: x + Math.sin(yaw) * reach * 0.8, y: y + 0.05, z: z + Math.cos(yaw) * reach * 0.8 }, over ? 1.4 : 0.9);
        if (local) shake(over ? 0.16 : 0.08);
        break;
      }
      case 'CLAW':
        this.clawMarks(at, yaw, reach, n, rarity, accent, tier);
        if (local) shake(0.04);
        break;
      case 'FIST':
      case '':
        slash(at, yaw, reach * 0.7, reach * 0.25, 0.7, n % 2 ? 0.3 : -0.3, rarity, 0.07, 0.16, n % 2 === 1);
        this.fx.decal('circle_01', 0xffffff, { x: x + Math.sin(yaw) * reach * 0.7, y: y + 0.9, z: z + Math.cos(yaw) * reach * 0.7 }, yaw, Math.PI / 2, 0.3, 1.4, 0.16);
        break;
      default: {
        // Sword (and the rest): alternating diagonal cuts, an overhead finisher on the third.
        const tilt = [-0.45, 0.45, 1.3][n % 3]!;
        slash(at, yaw, reach, reach * 0.42, 1.2, tilt, rarity, 0.1, 0.28, n % 3 === 1);
        if (n % 3 === 2) this.groundHit({ x: x + Math.sin(yaw) * reach * 0.8, y: y + 0.05, z: z + Math.cos(yaw) * reach * 0.8 }, 0.7);
      }
    }
    if (legend) {
      // Truyền thuyết and up: glitter along the edge in the tier colour, more of it each tier.
      const stars = [7, 10, 14][rank - 1] ?? 7;
      for (let k = 0; k < stars; k++) {
        const a = yaw + (k / (stars - 1) - 0.5) * 2;
        this.fx.sprite({
          tex: 'star_01', color: k % 4 === 3 ? 0xffffff : accent.getHex(), pos: { x: x + Math.sin(a) * reach, y: y + 0.9 + (Math.random() - 0.5) * 0.6, z: z + Math.cos(a) * reach },
          vel: { x: Math.sin(a) * 1.5, y: 1.2, z: Math.cos(a) * 1.5 }, life: 0.45 + rank * 0.08, size: 0.45 + rank * 0.08, size1: 0.05, spin: 4,
        });
      }
    }
    if (tier >= 5) this.lightCrack(at, yaw, reach);
  }

  /**
   * Vuốt Lang Vương: a rake of three (Truyền thuyết+: four) parallel claw marks torn diagonally across
   * the air in front, one after another, each pointed at both ends; left and right in turn, every
   * third a big downward rake. Shreds fly off where they cross.
   */
  private clawMarks(at: V3, yaw: number, reach: number, n: number, color: THREE.Color, accent: THREE.Color, tier: number): void {
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3(0, 1, 0);
    const big = n % 3 === 2;
    // Angle of the rake in the plane facing you: steep diagonal, mirrored every other swipe.
    const th = big ? Math.PI / 2 - 0.15 : (n % 2 ? 1 : -1) * 0.95;
    const dir = right.clone().multiplyScalar(Math.cos(th)).addScaledVector(up, Math.sin(th));
    const across = right.clone().multiplyScalar(-Math.sin(th)).addScaledVector(up, Math.cos(th));
    const len = reach * (big ? 1.25 : 1);
    const gap = reach * 0.16;
    const centre = new THREE.Vector3(at.x, at.y + 0.15, at.z).addScaledVector(fwd, reach * 0.7);
    const marks = tier >= 3 ? 4 : 3;
    const width = 0.22 + tierRank(tier) * 0.04 + (big ? 0.06 : 0);
    for (let k = 0; k < marks; k++) {
      const off = (k - (marks - 1) / 2) * gap;
      const c = centre.clone().addScaledVector(across, off).addScaledVector(fwd, Math.abs(off) * -0.3);
      // The middle mark reaches furthest, like a paw.
      const l = len * (1 - Math.abs(off) / (gap * marks) * 0.5);
      const head = c.clone().addScaledVector(dir, l * 0.4);
      const tail = c.clone().addScaledVector(dir, -l * 0.6);
      const mid = c.clone().addScaledVector(dir, l * 0.15);
      const draw = () => {
        // Tapered both ends: two spikes from the widest point.
        this.ribbon(mid, head, color, width, 0.3, 0.03, 'spike');
        this.ribbon(mid, tail, color, width, 0.3, 0.03, 'spike');
        this.ribbon(mid, head, 0xffffff, width * 0.35, 0.24, 0.03, 'spike');
        this.ribbon(mid, tail, 0xffffff, width * 0.35, 0.24, 0.03, 'spike');
        if (tier >= 4) this.ribbon(mid.clone().addScaledVector(fwd, -0.15), tail.clone().addScaledVector(dir, -0.3), accent, width * 1.6, 0.4, 0.05, 'spike');
        this.fx.sparks({ x: mid.x, y: mid.y, z: mid.z }, color.getHex(), 3, 4);
      };
      if (k === 0) draw();
      else setTimeout(draw, k * 30);
    }
    if (big) this.fx.sprite({ tex: 'light_01', color: color.getHex(), pos: { x: centre.x, y: centre.y, z: centre.z }, life: 0.2, size: reach * 0.8, size1: reach * 1.4, opacity: 0.5 });
  }

  /**
   * Tapered crescent blade of light: thick in the middle, pointed ends, a white cutting edge fading
   * to the rarity colour inside. It sweeps across (`sweep` s) then fades (`life` s).
   * `tilt` rolls the slash plane around the forward axis (0 flat, ±0.5 diagonal, 1.3 overhead).
   */
  /**
   * Pháp Tướng: the cut leaves a jagged crack of golden light hanging in the air for ~0.3 s,
   * with a few seal glyphs flaring along it.
   */
  private lightCrack(at: V3, yaw: number, reach: number): void {
    const N = 6;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const a = yaw + (i / N - 0.5) * 1.7;
      const r = reach * (0.85 + (Math.random() - 0.5) * 0.18);
      pts.push(new THREE.Vector3(at.x + Math.sin(a) * r, at.y + (Math.random() - 0.5) * 0.35 + (i / N - 0.5) * 0.3, at.z + Math.cos(a) * r));
    }
    for (let i = 0; i < N; i++) {
      this.ribbon(pts[i]!, pts[i + 1]!, i % 2 ? 0xffffff : 0xffe14d, 0.16, 0.32, 0.03, 'beam');
      // A short side fork now and then.
      if (i % 2 === 0) {
        const p = pts[i]!;
        const fork = new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.25 + Math.random() * 0.3, p.z + (Math.random() - 0.5) * 0.6);
        this.ribbon(p, fork, 0xffe14d, 0.09, 0.26, 0.03, 'beam');
      }
    }
    for (let i = 1; i < N; i += 2) {
      this.fx.sprite({ tex: 'magic_01', color: 0xffe14d, pos: pts[i]!, life: 0.35, size: 0.2, size1: 0.9, spin: 3, opacity: 0.8 });
    }
  }

  crescent(at: V3, yaw: number, radius: number, width: number, half: number, tilt: number, color: THREE.Color, sweep: number, life: number, reverse: boolean, delay = 0): THREE.Group {
    const SEG = 24;
    const COLS = 4; // edge (white) → body → body → inside (clear)
    const pos = new Float32Array((SEG + 1) * COLS * 3);
    const col = new Float32Array((SEG + 1) * COLS * 4);
    const base: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const a = (u - 0.5) * 2 * half;
      const w = width * Math.pow(Math.sin(Math.PI * u), 0.8);
      for (let c = 0; c < COLS; c++) {
        const r = radius - w * (c / (COLS - 1));
        const k = (i * COLS + c) * 3;
        pos[k] = Math.sin(a) * r;
        pos[k + 1] = 0;
        pos[k + 2] = Math.cos(a) * r;
        base.push([1, 0.9, 0.55, 0][c]!);
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < SEG; i++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = i * COLS + c;
        const b = a + COLS;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const colAttr = new THREE.BufferAttribute(col, 4);
    geo.setAttribute('color', colAttr);
    geo.setIndex(idx);
    const white = new THREE.Color(0xffffff);
    const tmp = new THREE.Color();
    for (let i = 0; i <= SEG; i++) {
      for (let c = 0; c < COLS; c++) {
        tmp.copy(color).lerp(white, c === 0 ? 0.9 : c === 1 ? 0.15 : 0);
        col.set([tmp.r, tmp.g, tmp.b, 0], (i * COLS + c) * 4);
      }
    }
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    const g = new THREE.Group();
    g.position.set(at.x, at.y, at.z);
    g.rotation.set(0, yaw, 0, 'YXZ');
    // Lift the far edge toward the (behind-and-above) camera so the blade reads as a wide arc.
    g.rotateX(-0.55);
    g.rotateZ(tilt);
    g.add(mesh);
    // A soft additive glow copy underneath (reads in shade, adds bloom over dark ground).
    const glowMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(geo, glowMat);
    glow.scale.set(1.04, 1, 1.04);
    glow.frustumCulled = false;
    g.add(glow);
    const total = delay + sweep + life;
    this.fx.custom(g, total, (_f, _dt, age) => {
      const t = age - delay;
      if (t < 0) return;
      const head = Math.min(1, t / sweep);
      const fade = t > sweep ? 1 - (t - sweep) / life : 1;
      for (let i = 0; i <= SEG; i++) {
        const u0 = i / SEG;
        const u = reverse ? 1 - u0 : u0;
        // Visible behind the sweeping head, brightest at it.
        const behind = head - u;
        const trail = behind < 0 ? 0 : Math.max(0, 1 - behind * 0.9);
        for (let c = 0; c < COLS; c++) col[(i * COLS + c) * 4 + 3] = base[i * COLS + c]! * trail * fade;
      }
      colAttr.needsUpdate = true;
      glowMat.opacity = 0.5 * fade * head;
      const grow = 1 + 0.12 * Math.min(1, t / (sweep + life));
      mesh.scale.set(grow, 1, grow);
    }, () => {
      geo.dispose();
      mat.dispose();
      glowMat.dispose();
    });
    return g;
  }

  /** Spear: a long pointed spike of light plus a ring at the tip. */
  private thrust(at: V3, yaw: number, reach: number, color: THREE.Color): void {
    const from = new THREE.Vector3(at.x, at.y, at.z);
    const to = new THREE.Vector3(at.x + Math.sin(yaw) * reach * 1.1, at.y, at.z + Math.cos(yaw) * reach * 1.1);
    this.ribbon(from, to, color, 0.5, 0.22, 0.05, 'spike');
    this.fx.decal('circle_01', color, to, yaw, Math.PI / 2, 0.3, 1.6, 0.2);
    this.fx.sprite({ tex: 'light_01', color, pos: to, life: 0.15, size: 1.2, size1: 0.3 });
  }

  /** Cracked ground, dust and a few flying stones. */
  groundHit(p: V3, power: number): void {
    this.fx.decal('scorch_01', 0x3a2a1a, p, Math.random() * 6, 0, 1.2 * power, 1.6 * power, 1.4, false, 0.6);
    this.fx.decal('circle_01', 0xffe0a0, { x: p.x, y: p.y + 0.05, z: p.z }, 0, 0, 0.4, 2.6 * power, 0.3);
    this.fx.smoke({ x: p.x, y: p.y + 0.2, z: p.z }, 0.9 * power, 3);
    this.debris(p, this.rockGeo, this.mats.rock, Math.round(3 + power * 2), 3.5 * power, 0.9);
  }

  // --- ranged -----------------------------------------------------------------------------------

  /** A shot by `owner` with `weapon` from `from` to `to`. */
  shot(owner: string, weapon: string, tier: number, from: THREE.Vector3, to: THREE.Vector3, local: boolean): void {
    const dir = _z.subVectors(to, from).normalize().clone();
    const groundHit = to.y < 0.35;
    switch (weapon) {
      case 'BOW':
        this.arrow(from, to, groundHit);
        return;
      case 'FROSTER':
        this.muzzle(from, dir, 0x9ff0ff, 0.8);
        this.iceShard(from, to);
        return;
      case 'LASER':
        this.muzzle(from, dir, 0xff5ad6, 1);
        this.laser(from, to, groundHit);
        if (local) shake(0.05);
        return;
      case 'CROSSBOW':
        // Súng Tỉa: a crack of light that lingers, a muzzle ring.
        this.muzzle(from, dir, 0x6ff7ff, 1.5);
        this.ribbon(from, to, 0x6ff7ff, 0.22, 0.6, 1, 'beam');
        this.tracer(from, to, 0x6ff7ff, 160, 6, 0.32, () => this.bulletHit(to, 0x6ff7ff, groundHit, 1.5));
        this.fx.decal('circle_01', 0x6ff7ff, from, Math.atan2(dir.x, dir.z), Math.PI / 2, 0.3, 1.8, 0.25);
        this.shell(from, dir);
        if (local) shake(0.12);
        return;
      case 'SHOTGUN': {
        // One flash and one shell per blast (the pellets arrive in the same instant).
        const first = this.count(`${owner}:sg`, 0.05) === 0;
        if (first) {
          this.muzzle(from, dir, 0xff9a3f, 1.4);
          this.shell(from, dir);
          if (local) shake(0.08);
        }
        this.tracer(from, to, 0xffb050, 70, 1.6, 0.12, () => this.bulletHit(to, 0xffb050, groundHit, 0.6));
        return;
      }
      case 'MINIGUN': {
        const n = this.count(owner, 0.3);
        if (n % 2 === 0) this.muzzle(from, dir, 0xffd23f, 0.7);
        if (n % 2 === 0) this.shell(from, dir);
        const bright = n % 3 === 0;
        this.tracer(from, to, bright ? 0xffe680 : 0xffb040, bright ? 90 : 75, bright ? 3 : 1.4, bright ? 0.16 : 0.08, () => this.bulletHit(to, 0xffd23f, groundHit, 0.5));
        return;
      }
      default: {
        const color = tierAccent(tier);
        this.muzzle(from, dir, 0xffd23f, 1);
        this.shell(from, dir);
        this.tracer(from, to, color, 80, 3.2, 0.2, () => this.bulletHit(to, color, groundHit, 1));
      }
    }
  }

  /** Muzzle: a star flash, a forward flame tongue and a short light. */
  muzzle(at: THREE.Vector3, dir: THREE.Vector3, color: number, power: number): void {
    this.fx.sprite({ tex: 'muzzle_01', color, pos: at, life: 0.06, size: 0.8 * power, size1: 0.4 });
    this.fx.sprite({ tex: 'light_01', color, pos: at, life: 0.08, size: 0.9 * power, size1: 0.3, opacity: 0.55 });
    const tip = at.clone().addScaledVector(dir, 0.7 * power);
    this.fx.beam(at, tip, 0xfff2c0, 0.45 * power, 0.06, 'muzzle_01');
  }

  /** A brass shell ejected to the right, bouncing once. */
  shell(at: THREE.Vector3, dir: THREE.Vector3): void {
    if (this.fx.busy > 300) return;
    const m = new THREE.Mesh(this.shellGeo, this.mats.shell);
    m.position.copy(at);
    const vel = new THREE.Vector3(dir.z * 2.5 + (Math.random() - 0.5), 2.5 + Math.random(), -dir.x * 2.5 + (Math.random() - 0.5));
    const floor = Math.max(0, at.y - 1.3);
    this.fx.custom(m, 0.9, (f, dt) => {
      vel.y -= 14 * dt;
      m.position.addScaledVector(vel, dt);
      if (m.position.y < floor) {
        m.position.y = floor;
        vel.y = Math.abs(vel.y) * 0.35;
        vel.x *= 0.5;
        vel.z *= 0.5;
      }
      m.rotation.x += dt * 18;
      m.rotation.y += dt * 9;
      m.scale.setScalar(f > 0.8 ? (1 - f) * 5 : 1);
    });
  }

  /**
   * A glowing bullet: a tapered ribbon (white core, coloured rim) that always faces the camera and
   * flies at `speed`, with a bright head; `onArrive` runs at the end.
   */
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number, speed: number, length: number, width: number, onArrive?: () => void): void {
    const dist = from.distanceTo(to);
    const life = Math.max(0.04, dist / speed);
    const r = this.ribbon(from, from.clone(), color, width, life + 0.08, 1, 'tail');
    const head = new THREE.Vector3();
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: null, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.material.map = r.dot;
    glow.scale.setScalar(width * 4);
    let arrived = false;
    this.fx.custom(glow, life + 0.08, (_f, _dt, age) => {
      const f = Math.min(1, age / life);
      head.lerpVectors(from, to, f);
      glow.position.copy(head);
      const tail = Math.max(0, f * dist - length) / dist;
      r.set(_y.lerpVectors(from, to, tail), head);
      if (f >= 1) {
        glow.visible = false;
        if (!arrived) {
          arrived = true;
          onArrive?.();
        }
      }
    }, () => glow.material.dispose());
  }

  /**
   * A camera-facing strip from `a` to `b` (5 columns: clear → colour → white core → colour → clear).
   * `shape` 'tail' fades toward `a`; 'spike' is thick at `a` and pointed at `b`.
   * Returns a setter to move it, plus the round dot texture (for heads).
   */
  ribbon(a: THREE.Vector3, b: THREE.Vector3, color: THREE.ColorRepresentation, width: number, life: number, fadeIn: number, shape: 'tail' | 'spike' | 'beam'): { set: (a: THREE.Vector3, b: THREE.Vector3) => void; dot: THREE.Texture } {
    const geo = ribbonGeometry(color, shape);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    const A = a.clone();
    const B = b.clone();
    mesh.onBeforeRender = (_r, _s, camera) => {
      _z.subVectors(B, A);
      const len = Math.max(0.001, _z.length());
      _z.divideScalar(len);
      _cam.setFromMatrixPosition(camera.matrixWorld).sub(A);
      _x.crossVectors(_z, _cam).normalize();
      _y.crossVectors(_x, _z);
      _m.makeBasis(_x.multiplyScalar(width), _y, _z.multiplyScalar(len)).setPosition(A);
      if (mesh.parent) mesh.matrixWorld.multiplyMatrices(mesh.parent.matrixWorld, _m);
      else mesh.matrixWorld.copy(_m);
    };
    this.fx.custom(mesh, life, (f) => {
      mat.opacity = shape === 'tail' ? (f > 0.85 ? (1 - f) / 0.15 : 1) : 1 - f * f;
      if (fadeIn < 1) mat.opacity *= Math.min(1, f / fadeIn);
    }, () => mat.dispose()); // the geometry is shared (cached per colour + shape)
    return {
      set: (na, nb) => {
        A.copy(na);
        B.copy(nb);
      },
      dot: dotTexture(),
    };
  }

  /** Bullet impact: sparks, a quick ring and a puff (scorch on the ground). */
  private bulletHit(p: THREE.Vector3, color: number, ground: boolean, power: number): void {
    this.fx.sparks(p, color, Math.round(4 + power * 3), 3 + power);
    this.fx.sprite({ tex: 'circle_01', color, pos: p, life: 0.14, size: 0.2, size1: 1.2 * power });
    if (ground) {
      this.fx.decal('scorch_01', 0x2a2015, { x: p.x, y: 0.04, z: p.z }, Math.random() * 6, 0, 0.5 * power, 0.6 * power, 1.2, false, 0.6);
      this.fx.smoke(p, 0.5 * power, 2);
    }
  }

  /** Cung: a real arrow on a slight arc; sticks in the ground, else bursts in splinters. */
  private arrow(from: THREE.Vector3, to: THREE.Vector3, ground: boolean): void {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(this.shaftGeo, this.mats.shaft);
    const tip = new THREE.Mesh(this.tipGeo, this.mats.tip);
    const f1 = new THREE.Mesh(this.fletchGeo, this.mats.fletch);
    const f2 = new THREE.Mesh(this.fletchGeo, this.mats.fletch);
    f2.rotation.z = Math.PI / 2;
    g.add(shaft, tip, f1, f2);
    const dist = from.distanceTo(to);
    const fly = Math.max(0.06, dist / 32);
    this.tracer(from, to, 0xf4fff4, 32, 1.6, 0.1);
    const arc = Math.min(0.5, dist * 0.02);
    const prev = from.clone();
    const cur = new THREE.Vector3();
    g.position.copy(from);
    g.lookAt(to);
    let landed = false;
    this.fx.custom(g, fly + (ground ? 2 : 0), (_f, _dt, age) => {
      if (age < fly) {
        const f = age / fly;
        cur.lerpVectors(from, to, f);
        cur.y += Math.sin(f * Math.PI) * arc;
        g.position.copy(cur);
        if (cur.distanceToSquared(prev) > 1e-6) g.lookAt(_x.copy(cur).add(_y.subVectors(cur, prev)));
        prev.copy(cur);
        if (Math.random() < 0.5) this.fx.sprite({ tex: 'light_01', color: 0xe8fff0, pos: cur, life: 0.15, size: 0.25, size1: 0.05, opacity: 0.7, additive: false });
        return;
      }
      if (!landed) {
        landed = true;
        g.position.copy(to);
        this.fx.sparks(to, 0xe8fff0, 5, 2.5);
        if (!ground) {
          this.debris(to, this.chipGeo, this.mats.shaft, 3, 2.5, 0.5);
          return false;
        }
        this.fx.smoke(to, 0.4, 1);
      }
      // Stuck in the ground: quiver once, then sink away.
      const s = age - fly;
      g.rotation.z = Math.sin(s * 40) * Math.max(0, 0.15 - s * 0.3);
      if (s > 1.6) g.scale.setScalar(Math.max(0.01, 1 - (s - 1.6) / 0.4));
    });
  }

  /** Súng Băng: a spinning ice spike that shatters into shards and frost. */
  private iceShard(from: THREE.Vector3, to: THREE.Vector3): void {
    const m = new THREE.Mesh(this.shardGeo, this.mats.ice);
    m.position.copy(from);
    m.lookAt(to);
    const fly = Math.max(0.06, from.distanceTo(to) / 40);
    // A frosty trail behind the spike.
    this.tracer(from, to, 0x9ff0ff, 40, 2.5, 0.25);
    let done = false;
    this.fx.custom(m, fly, (f) => {
      m.position.lerpVectors(from, to, f);
      m.rotateZ(0.5);
      if (Math.random() < 0.6) this.fx.sprite({ tex: 'star_01', color: 0xbff4ff, pos: m.position, life: 0.25, size: 0.3, size1: 0.05, vel: { x: 0, y: -0.5, z: 0 } });
      if (f >= 1 && !done) {
        done = true;
        this.fx.sparks(to, 0x9ff0ff, 6, 3);
        this.fx.sprite({ tex: 'magic_01', color: 0x9ff0ff, pos: to, life: 0.3, size: 0.4, size1: 2 });
        this.debris(to, this.shardGeo, this.mats.ice, 6, 3, 0.6, 0.4);
        if (to.y < 0.35) this.fx.decal('circle_01', 0xbff4ff, { x: to.x, y: 0.05, z: to.z }, 0, 0, 0.6, 1.8, 0.8, false, 0.7);
      }
    });
  }

  /** Laser: a pulsing beam with a white core, a burn at the end. */
  private laser(from: THREE.Vector3, to: THREE.Vector3, ground: boolean): void {
    this.ribbon(from, to, 0xff4fd0, 0.5, 0.32, 1, 'beam');
    this.ribbon(from, to, 0xb040ff, 1.1, 0.18, 1, 'beam');
    this.fx.sprite({ tex: 'light_01', color: 0xff5ad6, pos: to, life: 0.3, size: 2.2, size1: 0.6 });
    this.fx.sparks(to, 0xff9be0, 7, 4);
    // Little rings travel down the beam.
    const dir = _z.subVectors(to, from).normalize().clone();
    const yaw = Math.atan2(dir.x, dir.z);
    for (let k = 1; k <= 3; k++) {
      const p = from.clone().lerp(to, k / 4);
      this.fx.decal('circle_01', 0xff9be0, p, yaw, Math.PI / 2, 0.2, 0.8, 0.18);
    }
    if (ground) this.fx.decal('scorch_01', 0x401030, { x: to.x, y: 0.04, z: to.z }, Math.random() * 6, 0, 0.6, 0.9, 1.5, false, 0.7);
  }

  // --- hits on monsters -------------------------------------------------------------------------

  /** A monster got hit: flash ring, sparks / debris in its colour, a slash mark for melee. */
  impact(p: V3, kind: string, crit: boolean, melee: boolean, tier = 0): void {
    const color = DEBRIS[kind] ?? 0xff6a4f;
    if (tier >= 4) this.tierBurst(p, tier);
    this.fx.sprite({ tex: 'circle_01', color: crit ? 0xffd23f : 0xffffff, pos: p, life: 0.14, size: 0.3, size1: crit ? 2.6 : 1.6, opacity: 0.9 });
    this.fx.sprite({ tex: 'light_01', color: crit ? 0xffd23f : 0xffffff, pos: p, life: 0.08, size: crit ? 2.4 : 1.4, size1: 0.4 });
    if (melee) this.fx.sprite({ tex: Math.random() < 0.5 ? 'slash_01' : 'slash_02', color: crit ? 0xffe680 : 0xffffff, pos: p, life: 0.16, size: crit ? 2 : 1.4, size1: crit ? 2.4 : 1.7 });
    this.fx.sparks(p, crit ? 0xffd23f : color, crit ? 8 : 4, 3);
    this.debris(p, this.chipGeo, this.chipMat(color), crit ? 6 : 3, 3.2, 0.55);
  }

  /**
   * Your own hit with a high-tier weapon: Thần Thoại bursts red rays and embers; Pháp Tướng a
   * golden flare with a shockwave ring on the ground.
   */
  private tierBurst(p: V3, tier: number): void {
    const accent = tierAccent(tier);
    const rays = tier >= 5 ? 7 : 5;
    for (let k = 0; k < rays; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * 1.2;
      const from = new THREE.Vector3(p.x, p.y, p.z);
      const len = 0.9 + Math.random() * 0.7 + (tier >= 5 ? 0.5 : 0);
      const to = new THREE.Vector3(p.x + Math.cos(a) * Math.cos(e) * len, p.y + Math.sin(e) * len, p.z + Math.sin(a) * Math.cos(e) * len);
      this.ribbon(from, to, k % 2 ? 0xffffff : accent, 0.12, 0.16, 0.02, 'spike');
    }
    this.fx.sparks(p, accent, tier >= 5 ? 10 : 7, 4);
    this.fx.sprite({ tex: 'light_01', color: accent, pos: p, life: 0.18, size: tier >= 5 ? 3 : 2.2, size1: 0.5 });
    if (tier >= 5) {
      this.fx.sprite({ tex: 'star_01', color: 0xffffff, pos: p, life: 0.22, size: 0.4, size1: 2.4, spin: 5 });
      this.fx.decal('circle_01', accent, { x: p.x, y: 0.08, z: p.z }, 0, 0, 0.4, 3.4, 0.35);
    }
  }

  chipMat(color: number): THREE.MeshLambertMaterial {
    let m = this.chipMats.get(color);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color, emissive: new THREE.Color(color).multiplyScalar(0.25) });
      this.chipMats.set(color, m);
    }
    return m;
  }

  /** Small solid bits flying out with gravity, shrinking away. */
  debris(p: V3, geo: THREE.BufferGeometry, mat: THREE.Material, count: number, speed: number, life: number, scale = 1): void {
    if (this.fx.busy > 280) count = Math.min(count, 1);
    const floor = Math.max(0, p.y - 1.5);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(p.x, p.y, p.z);
      m.scale.setScalar(scale * (0.7 + Math.random() * 0.6));
      const s0 = m.scale.x;
      const a = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(Math.cos(a) * speed * (0.4 + Math.random() * 0.6), speed * (0.5 + Math.random() * 0.7), Math.sin(a) * speed * (0.4 + Math.random() * 0.6));
      const spin = new THREE.Vector3(Math.random() * 12, Math.random() * 12, 0);
      this.fx.custom(m, life + Math.random() * 0.3, (f, dt) => {
        vel.y -= 16 * dt;
        m.position.addScaledVector(vel, dt);
        if (m.position.y < floor) {
          m.position.y = floor;
          vel.multiplyScalar(0.3);
        }
        m.rotation.x += spin.x * dt;
        m.rotation.y += spin.y * dt;
        if (f > 0.6) m.scale.setScalar(s0 * (1 - (f - 0.6) / 0.4));
      });
    }
  }
}

let dot: THREE.Texture | null = null;
/** A soft round glow (canvas), white at the centre. */
export function dotTexture(): THREE.Texture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  dot = new THREE.CanvasTexture(c);
  dot.colorSpace = THREE.SRGBColorSpace;
  return dot;
}
