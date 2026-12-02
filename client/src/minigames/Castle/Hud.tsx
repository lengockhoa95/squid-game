import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  BOSS_NAMES, BOSS_PHASES, PHASE_NAMES, CLASSES, COMBO, isClassId, ELEMENT_MAX_LEVEL, ELEMENT_TIERS, ENGINE, PERKS, enginePoint, SIDES, SIDE_NAMES, PERK_MAX, PLAYER_HP, RARITIES, WEAPONS, isBoss, isBossWave, isPerkId, isWeaponId, parsePerks, ultimatesFor, vi,
  type MonsterKind, type PerkId, type WeaponId, type GemId, GEMS, classPaths, parseShop, parseDraft, lootInfo, GUARDS, type LootDraft,
  maxHpFor, parseKit, CASTLE_ELEMENTS, isElementId, SKIP_CLASS, PERK_LINES_MAX, perkLines,
} from '@sp/shared';
import { ElementTip, useFloatingTip } from '../../elements/ElementTip.tsx';
import { ElementPicker } from '../../elements/ElementHud.tsx';
import { CastleMinimap, CastleShop } from './ShopAndMap.tsx';
import type { MatchNetAdapter } from '../../network/types.ts';
import { useAnimationFrame } from '../../ui/match/useAnimationFrame.ts';
import { SandboxPanel } from './SandboxPanel.tsx';
import { sessionStore } from '../../network/sessionStore.ts';
import { useStore } from '../../store/UIStore.ts';

interface Slow {
  wave: string;
  weapon: WeaponId;
  tier: number;
  perks: string;
  /** Bag (for the gems Thức Tỉnh classes ask for). */
  bag: string;
  offer: PerkId[];
  breakLeft: number;
  /** Gọi sớm: who wants the next wave now, how many are needed. */
  callers: string;
  callNeed: number;
  /** Đồ boss being shared out (the card pick waits). */
  looting: boolean;
  /** Gọi sớm only between waves (not before the first). */
  canCall: boolean;
  boss: string;
  bossPhase: number;
  downed: boolean;
  downLeft: number;
  /** Where this wave comes from ("Bắc + Đông"). */
  warn: string;
  element: string;
  elemLevel: number;
  /** Thức Tỉnh: class card on offer, awakened class. */
  classOffer: string;
  heroClass: string;
  /** Holds a Đá Chuyển Hóa (may pick the element again). */
  repick: boolean;
  /** Break over, the wave waits for someone's card pick. */
  waitPicks: boolean;
}

const EMPTY: Slow = { bossPhase: 1, wave: '', weapon: 'FIST', tier: 0, perks: '', bag: '', offer: [], breakLeft: 0, callers: '', callNeed: 0, looting: false, canCall: false, boss: '', downed: false, downLeft: 0, warn: '', element: '', elemLevel: 1, classOffer: '', heroClass: '', repick: false, waitPicks: false };

/**
 * Thủ Thành HUD: wave / boss bar, gate HP, weapon (rarity colour), weapon skill levels, rage meter
 * and — between waves — the weapon card pick (keys 1/2/3 or tap).
 */
export function CastleHud({ net }: { net: MatchNetAdapter }) {
  const gates = useRef<Array<HTMLDivElement | null>>([]);
  const keep = useRef<HTMLDivElement>(null);
  const boss = useRef<HTMLDivElement>(null);
  const bossText = useRef<HTMLSpanElement>(null);
  const bossBox = useRef<HTMLDivElement>(null);
  const rage = useRef<HTMLDivElement>(null);
  const score = useRef<HTMLSpanElement>(null);
  const hp = useRef<HTMLDivElement>(null);
  const hpText = useRef<HTMLSpanElement>(null);
  const revive = useRef<HTMLDivElement>(null);
  const downSince = useRef(0);
  const banner = useRef<HTMLDivElement>(null);
  const combo = useRef<HTMLDivElement>(null);
  const vignette = useRef<HTMLDivElement>(null);
  const engine = useRef<HTMLDivElement>(null);
  const skillCd = useRef<HTMLSpanElement>(null);
  const skillBox = useRef<HTMLDivElement>(null);
  const bannerText = useRef('');
  const [slow, setSlow] = useState<Slow>(EMPTY);
  const sandbox = useStore(sessionStore, (st) => st.castleSandbox);
  const sig = useRef('');
  const elemTip = useFloatingTip();
  // The weapon bag (CastleShop) stacks above the bottom-left stack: share its height through a CSS variable.
  const leftStack = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = leftStack.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--castle-left-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--castle-left-h');
    };
  }, []);

  useAnimationFrame(() => {
    const state = net.getState();
    const castle = state?.castle;
    const me = state?.players.get(net.localId);
    if (!castle || !me || !state) return;
    castle.gates.forEach((g, i) => {
      const el = gates.current[i];
      if (!el) return;
      const ratio = castle.gateMax > 0 ? g / castle.gateMax : 0;
      el.style.setProperty('--hp', String(ratio));
      el.classList.toggle('is-broken', ratio <= 0);
      el.classList.toggle('is-attacked', castle.sides.split(',').includes(String(i)));
    });
    if (keep.current) keep.current.style.transform = `scaleX(${castle.keepMax > 0 ? castle.keep / castle.keepMax : 0})`;
    // Several of the same boss (Hỏa Long comes three at a time): one bar for all of them.
    let found: { hp: number; maxHp: number; kind: string; phase: number; n: number } | null = null;
    castle.monsters.forEach((m) => {
      if (!isBoss(m.kind) || m.state === 'DIE') return;
      const f = found as { hp: number; maxHp: number; kind: string; phase: number; n: number } | null;
      if (f && f.kind === m.kind) {
        f.hp += m.hp;
        f.maxHp += m.maxHp;
        f.phase = Math.max(f.phase, m.phase);
        f.n++;
      } else found = { hp: m.hp, maxHp: m.maxHp, kind: m.kind, phase: m.phase, n: 1 };
    });
    const d = found as { hp: number; maxHp: number; kind: string; phase: number; n: number } | null;
    const ratio = Math.max(0, Math.min(1, me.hp / maxHpFor(parseKit(me.kit).armor)));
    if (hp.current) {
      hp.current.style.transform = `scaleX(${ratio})`;
      hp.current.classList.toggle('is-low', ratio < 0.35);
    }
    if (hpText.current) hpText.current.textContent = `${me.hp}/${maxHpFor(parseKit(me.kit).armor)}`;
    if (revive.current) revive.current.style.transform = `scaleX(${me.revive})`;
    if (me.downed && downSince.current === 0) downSince.current = state.gameTime;
    if (!me.downed) downSince.current = 0;
    const downLeft = me.downed ? Math.max(0, Math.ceil(PLAYER_HP.autoReviveSeconds - (state.gameTime - downSince.current))) : 0;
    if (bossBox.current) bossBox.current.style.display = d ? '' : 'none';
    if (d && boss.current) boss.current.style.transform = `scaleX(${d.hp / (d.maxHp || 1)})`;
    if (d && bossText.current) {
      const txt = `${Math.max(0, Math.ceil(d.hp)).toLocaleString('en-US')} / ${Math.ceil(d.maxHp).toLocaleString('en-US')}`;
      if (bossText.current.textContent !== txt) bossText.current.textContent = txt;
    }
    if (rage.current) rage.current.style.transform = `scaleX(${me.rage})`;
    // Class skill (R): seconds left, ring fill.
    if (skillCd.current && skillBox.current && isClassId(me.heroClass)) {
      const total = CLASSES[me.heroClass].skill.cooldown;
      const left = Math.max(0, me.skillReady - state.gameTime);
      skillCd.current.textContent = left > 0 ? `${Math.ceil(left)}s` : vi.castleSkillReady;
      skillBox.current.style.setProperty('--cd', String(left / total));
      skillBox.current.classList.toggle('is-ready', left <= 0);
      skillBox.current.classList.toggle('is-active', state.gameTime < me.skillUntil);
    }
    // Centre banner (wave start, leader, boss, gate broken, cleared, last stand).
    if (banner.current) {
      const on = state.gameTime < castle.bannerUntil && castle.banner !== '';
      if (castle.banner !== bannerText.current) {
        bannerText.current = castle.banner;
        banner.current.textContent = castle.banner;
        banner.current.classList.remove('pop');
        void banner.current.offsetWidth; // restart the pop animation
        banner.current.classList.add('pop');
      }
      banner.current.style.opacity = on ? String(Math.min(1, (castle.bannerUntil - state.gameTime) * 2)) : '0';
    }
    // Kill combo with shout-outs at milestones.
    if (combo.current) {
      const live = me.combo >= 3 && state.gameTime - me.comboAt <= COMBO.window;
      combo.current.style.opacity = live ? '1' : '0';
      if (live) {
        const shout = me.combo >= 50 ? 'HUYỀN THOẠI!' : me.combo >= 35 ? 'BẤT KHẢ CHIẾN BẠI!' : me.combo >= 20 ? 'HUỶ DIỆT!' : me.combo >= 10 ? 'QUÉT SẠCH!' : me.combo >= 5 ? 'LIÊN HOÀN!' : '';
        const html = `<b>x${me.combo}</b> COMBO${shout ? `<span>${shout}</span>` : ''}`;
        if (combo.current.innerHTML !== html) {
          combo.current.innerHTML = html;
          combo.current.classList.remove('pop');
          void combo.current.offsetWidth;
          combo.current.classList.add('pop');
        }
      }
    }
    vignette.current?.classList.toggle('is-on', castle.lastStand);
    // Hắc Dạ: the battlefield goes dark.
    let night = false;
    state.effects.forEach((e) => {
      if (e.kind === 'NIGHT') night = true;
    });
    vignette.current?.classList.toggle('is-night', night || castle.night !== 0);
    // Standing at a wall catapult: clicks fire boulders.
    if (engine.current) {
      let at = false;
      if (me.y > 2) for (let side = 0; side < 4; side++) {
        const e = enginePoint(side);
        if (Math.hypot(me.x - e.x, me.z - e.z) < ENGINE.reach) at = true;
      }
      engine.current.style.display = at ? '' : 'none';
    }
    if (score.current) score.current.textContent = `${me.score} ${vi.points}`;
    const waveText = castle.wave === 0
      ? `${vi.castleWave} 1/${castle.waves}`
      : `${isBossWave(castle.wave, castle.waves) ? `${vi.castleBoss} · ` : ''}${vi.castleWave} ${castle.wave}/${castle.waves}`;
    const breakLeft = castle.breakUntil > 0 ? Math.max(0, Math.ceil(castle.breakUntil - state.gameTime)) : 0;
    const waitPicks = castle.breakUntil > 0 && castle.wave > 0 && breakLeft === 0;
    const weapon: WeaponId = isWeaponId(me.weapon) ? me.weapon : 'FIST';
    const bossName = d ? `${BOSS_NAMES[d.kind as MonsterKind] ?? vi.castleDragon}${d.n > 1 ? ` ×${d.n}` : ''}` : '';
    const bossPhase = d ? d.phase || 1 : 1;
    const warn = castle.sides === '' ? '' : castle.sides.split(',').map((i) => SIDE_NAMES[SIDES[Number(i)] ?? 'N']).join(' + ');
    const next = `${waveText}|${weapon}|${me.weaponTier}|${me.perks}|${me.perkOffer}|${breakLeft}|${bossName}|${me.downed}|${downLeft}|${warn}|${me.element}|${me.elementLevel}|${me.classOffer}|${me.heroClass}|${bossPhase}|${me.bag}|${castle.callers}|${castle.callNeed}|${castle.loot !== ''}|${castle.wave > 0}|${me.elementRepick}|${waitPicks}`;
    if (next === sig.current) return;
    sig.current = next;
    setSlow({ wave: waveText, weapon, tier: me.weaponTier, perks: me.perks, offer: me.perkOffer.split(',').filter(isPerkId), breakLeft, boss: bossName, downed: me.downed, downLeft, warn, element: me.element, elemLevel: me.elementLevel || 1, classOffer: me.classOffer, heroClass: me.heroClass, bossPhase, bag: me.bag, callers: castle.callers, callNeed: castle.callNeed, looting: castle.loot !== '', canCall: castle.wave > 0, repick: me.elementRepick, waitPicks });
  });

  // Keys 1/2/3 pick a card (the pointer is usually locked, so clicking the HUD is not possible).
  useEffect(() => {
    if (slow.offer.length === 0 && slow.classOffer === '') return;
    const onKey = (e: KeyboardEvent) => {
      // 4, 5, 6…: the classes on offer; 0: none of them for now.
      const classes = slow.classOffer.split(',').filter(isClassId);
      const ci = ['Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(e.code);
      if (ci >= 0 && classes[ci]) {
        net.pickPerk(classes[ci]);
        return;
      }
      if ((e.code === 'Digit0' || e.code === 'Numpad0') && classes.length > 0) {
        net.pickPerk(SKIP_CLASS);
        return;
      }
      const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      const perk = slow.offer[i];
      if (perk) net.pickPerk(perk);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slow.offer, slow.classOffer, net]);

  const perks = parsePerks(slow.perks);
  const gems = parseShop(slow.bag).map((e) => e?.gem ?? '').filter(Boolean);
  const ults = ultimatesFor(perks, slow.weapon, slow.tier);
  const w = WEAPONS[slow.weapon];
  return (
    <>
      <div ref={vignette} className="laststand-vignette" />
      <CastleMinimap net={net} />
      <CastleShop net={net} />
      {sandbox && <SandboxPanel net={net} />}
      <div ref={engine} className="hud-chip castle-engine" style={{ display: 'none' }}>{vi.castleEngine}</div>
      <div ref={combo} className="castle-combo" />
      {/* Everything in the middle of the screen, stacked: nothing can cover anything else. */}
      <div className="castle-center">
        <div className="castle-top">
          <div className="hud-chip">{slow.wave} · <span ref={score} /></div>

          {slow.breakLeft > 0 && <div className="hud-chip castle-break">{vi.castleNextWave} {slow.breakLeft}s</div>}
          {slow.waitPicks && <div className="hud-chip castle-break">{vi.castleWaitPicks}</div>}
          {slow.breakLeft > 1 && slow.canCall && <CallEarly net={net} callers={slow.callers} need={slow.callNeed} />}
          {slow.warn !== '' && <div className="hud-chip castle-warn">⚠ {vi.castleFrom} {slow.warn}!</div>}
        </div>
        <div ref={bossBox} className={`boss-bar-big phase-${slow.bossPhase}`} style={{ display: 'none' }}>
          <div className="boss-title"><b>{slow.boss}</b>{slow.bossPhase > 1 && <em>{PHASE_NAMES[slow.bossPhase - 1]}</em>}</div>
          <div className="boss-meter">
            <div ref={boss} className="boss-fill" />
            <span ref={bossText} className="boss-hp-text" />
            {BOSS_PHASES.map((f) => <i key={f} className="boss-mark" style={{ left: `${f * 100}%` }} />)}
          </div>
        </div>
        <div ref={banner} className="castle-banner" />
        {slow.downed && (
          <div className="castle-down" role="status">
            <strong>{vi.castleDowned}</strong>
            <span>{vi.castleDownedHint} ({slow.downLeft}s)</span>
            <div className="meter"><div ref={revive} className="meter-fill revive-fill" /></div>
            <small>{vi.castleDownedShop}</small>
          </div>
        )}
        <LootPanel net={net} />
        {(slow.offer.length > 0 || slow.classOffer !== '') && !slow.looting && (
          <div className="perk-pick" role="dialog" aria-label={vi.castlePickPerk}>
            <h3>{vi.castlePickPerk}</h3>
            <small className="perk-lines">{vi.castlePerkLines} {perkLines(perks)}/{PERK_LINES_MAX}{perkLines(perks) >= PERK_LINES_MAX ? ` · ${vi.castlePerkLinesFull}` : ''}</small>
            <div className="perk-cards">
              {slow.offer.map((id, i) => {
                const info = PERKS[id];
                const lv = perks[id] ?? 0;
                const forge = id === 'FORGE';
                const nextTier = RARITIES[Math.min(slow.tier + 1, RARITIES.length - 1)]!;
                return (
                  <button key={id} type="button" className="perk-card" style={{ '--perk': info.color } as CSSProperties} onClick={() => net.pickPerk(id)} {...(id === 'ELEM' ? elemTip.bind(<ElementTip id={slow.element} level={slow.elemLevel} next />) : {})}>
                    <span className="perk-key">{i + 1}</span>
                    <strong>{id === 'ELEM' && isElementId(slow.element) ? `${info.name} · ${CASTLE_ELEMENTS[slow.element].name}` : info.name}</strong>
                    <span className="perk-level">
                      {forge ? `${w.name} → ${nextTier.name}` : id === 'ELEM' ? `${vi.castleElemLevel} ${slow.elemLevel} → ${slow.elemLevel + 1}/${ELEMENT_MAX_LEVEL}` : `Cấp ${lv} → ${lv + 1}/${PERK_MAX}`}
                    </span>
                    <span className="perk-desc">{id === 'ELEM' ? ELEMENT_TIERS[slow.element]?.[slow.elemLevel] ?? info.desc : info.desc}</span>
                    {info.ult && <span className={`perk-ult ${lv + 1 >= PERK_MAX ? 'is-next' : ''}`}>Cấp {PERK_MAX}: {info.ult.name} — {info.ult.desc}</span>}
                    {!isClassId(slow.heroClass) && <ClassPaths pick={id} perks={perks} elemLevel={slow.elemLevel} gems={gems} />}
                  </button>
                );
              })}
            </div>
            {slow.classOffer.split(',').filter(isClassId).length > 0 && (
              <div className="awaken-cards">
                {slow.classOffer.split(',').filter(isClassId).map((cls, ci) => (
                  <button key={cls} type="button" className="perk-card awaken-card" style={{ '--perk': CLASSES[cls].color } as CSSProperties} onClick={() => net.pickPerk(cls)}>
                    <span className="perk-key">{ci + 4}</span>
                    <em>★ {vi.castleAwaken} ★</em>
                    <strong>{CLASSES[cls].name}</strong>
                    <span className="perk-level">{CLASSES[cls].needs.map((n) => (n.startsWith('GEM_') ? GEMS[n.slice(4) as GemId].name : PERKS[n as PerkId].name)).join(' + ')}</span>
                    <span className="perk-desc">{vi.castlePassive}: {CLASSES[cls].passive}</span>
                    <span className="perk-ult is-next">R · {CLASSES[cls].skill.name} ({CLASSES[cls].skill.cooldown}s): {CLASSES[cls].skill.desc}</span>
                    <small>{vi.castleAwakenHint}</small>
                  </button>
                ))}
                <button type="button" className="awaken-skip" onClick={() => net.pickPerk(SKIP_CLASS)}>
                  <span className="perk-key">0</span> {vi.castleAwakenSkip}
                </button>
              </div>
            )}
          </div>
        )}
        {(slow.repick || (slow.breakLeft > 0 && slow.wave !== '' && !slow.canCall && slow.offer.length === 0 && slow.classOffer === '' && !slow.looting)) && (
          <div className="castle-element-pick">
            <ElementPicker net={net} note={slow.repick ? vi.castleElemRepickNote : vi.castleElemFirstNote} />
          </div>
        )}
      </div>
      {/* Bottom-left: class, element level, skill chips stacked (the bag sits above the stack). */}
      <div ref={leftStack} className="castle-left-stack">
        {isClassId(slow.heroClass) && (
          <div ref={skillBox} className="castle-class" style={{ '--cls': CLASSES[slow.heroClass].color } as CSSProperties} title={CLASSES[slow.heroClass].passive}>
            <div className="class-skill">
              <b>R</b>
              <span ref={skillCd} />
            </div>
            <div className="class-text">
              <strong>{CLASSES[slow.heroClass].name}</strong>
              <span>{CLASSES[slow.heroClass].skill.name}</span>
            </div>
          </div>
        )}
        {slow.element !== '' && (
          <div className="castle-elem-level" {...elemTip.bind(<ElementTip id={slow.element} level={slow.elemLevel} />)}>
            {isElementId(slow.element) ? `${CASTLE_ELEMENTS[slow.element].name} · ` : ''}{vi.castleElemLevel} {slow.elemLevel}/{ELEMENT_MAX_LEVEL}
          </div>
        )}
        {slow.perks !== '' && (
          <div className="perk-chips castle-perk-chips">
            {(Object.keys(perks) as PerkId[]).map((id) => (
              <span key={id} className={`perk-chip ${(perks[id] ?? 0) >= PERK_MAX ? 'is-max' : ''}`} style={{ '--perk': PERKS[id].color } as CSSProperties}>
                {PERKS[id].name} {perks[id]}/{PERK_MAX}
              </span>
            ))}
          </div>
        )}
      </div>
      {elemTip.view}
      <div className="game-hud castle-hud">
        <div className="castle-hp">
          <span>{vi.castleHp} <span ref={hpText} /></span>
          <div className="meter"><div ref={hp} className="meter-fill hp-fill" /></div>
        </div>
        <div className="castle-defense">
          <div className="castle-keep">
            <span>{vi.castleKeep}</span>
            <div className="meter"><div ref={keep} className="meter-fill keep-fill" /></div>
          </div>
        </div>
        <div className={`castle-rage ${ults.length === 0 ? 'is-locked' : ''}`} title={ults.length === 0 ? vi.castleUltLocked : undefined}>
          <span>{vi.castleRage}{ults.length > 0 ? `: ${ults.map((u) => PERKS[u].ult?.name).join(' + ')}` : ''}</span>
          <div className="meter"><div ref={rage} className="meter-fill rage-fill" /></div>
        </div>
        <p className="hud-tip">{vi.castleHint}</p>
      </div>
    </>
  );
}

/** Under a card: the classes it leads toward and how close each would be after taking it. */
export function ClassPaths({ pick, perks, elemLevel, gems }: { pick: PerkId; perks: Partial<Record<PerkId, number>>; elemLevel: number; gems: readonly string[] }) {
  const paths = classPaths(pick, perks, elemLevel, PERK_MAX, gems).slice(0, 2);
  if (paths.length === 0) return null;
  const label = (n: string): string => (n.startsWith('GEM_') ? GEMS[n.slice(4) as GemId].name : n === 'ELEM' ? vi.castleElemLevel : PERKS[n as PerkId].name);
  return (
    <span className="perk-paths">
      {paths.map((c, i) => (
        <span key={c.id} className={`perk-path ${c.left === 0 ? 'is-ready' : ''}`} style={{ '--cls': CLASSES[c.id].color } as CSSProperties} title={`${CLASSES[c.id].name}\n${CLASSES[c.id].passive}\nR · ${CLASSES[c.id].skill.name}: ${CLASSES[c.id].skill.desc}`}>
          <b>→ {CLASSES[c.id].name}</b>
          {c.left === 0 ? <em> · THỨC TỈNH ĐƯỢC!</em> : null}
          <small>{c.needs.map((n) => `${label(n.need)} ${n.need.startsWith('GEM_') ? (n.done ? '✓' : '✗') : `${n.have}/${n.max}`}`).join(' · ')}</small>
          {/* What the closest class gives (the other one on hover): its passive and its R skill. */}
          {i === 0 && <span className="perk-path-desc">{CLASSES[c.id].passive}</span>}
          {i === 0 && <span className="perk-path-desc"><b>R · {CLASSES[c.id].skill.name}:</b> {CLASSES[c.id].skill.desc}</span>}
        </span>
      ))}
    </span>
  );
}

/** Gọi sớm: vote to start the next wave now (N); gold for everyone for the seconds skipped. */
function CallEarly({ net, callers, need }: { net: MatchNetAdapter; callers: string; need: number }) {
  const ids = callers ? callers.split(',') : [];
  const mine = ids.includes(net.localId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      net.castleBuy('CALL');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [net]);
  return (
    <button type="button" className={`hud-chip castle-call ${mine ? 'is-on' : ''}`} title={vi.castleCallTip} onClick={() => net.castleBuy('CALL')}>
      ⏩ {vi.castleCall} <kbd>N</kbd> {need > 0 ? `${ids.length}/${need}` : ''}
    </button>
  );
}

/** Đồ boss: the draft — items left, cống hiến of each player, whose turn it is (click to pick on yours). */
function LootPanel({ net }: { net: MatchNetAdapter }) {
  const [view, setView] = useState<{ key: string; draft: LootDraft | null; shares: Array<{ id: string; name: string; pct: number }> }>({ key: '', draft: null, shares: [] });
  useAnimationFrame(() => {
    const state = net.getState();
    const castle = state?.castle;
    const draft = castle ? parseDraft(castle.loot) : null;
    const key = `${castle?.loot ?? ''}|${castle?.lootShare ?? ''}`;
    if (key === view.key) return;
    const shares = (castle?.lootShare ?? '').split(',').filter(Boolean).map((s) => {
      const [id = '', pct] = s.split(':');
      return { id, name: state?.players.get(id)?.nickname ?? id, pct: Number(pct) || 0 };
    });
    setView({ key, draft, shares });
  });
  const d = view.draft;
  if (!d) return null;
  const turnId = d.order[d.turn] ?? '';
  const mine = turnId === net.localId;
  const turnName = view.shares.find((s) => s.id === turnId)?.name ?? turnId;
  return (
    <div className="loot-panel" role="dialog" aria-label={vi.castleLoot}>
      <h3>🎁 {vi.castleLoot}</h3>
      <p className={`loot-turn ${mine ? 'is-mine' : ''}`}>{mine ? vi.castleLootYourTurn : `${vi.castleLootTurn} ${turnName}`}</p>
      <div className="loot-items">
        {d.items.map((id, i) => {
          const info = lootInfo(id, WEAPONS, GUARDS);
          return (
            <button key={id} type="button" className="loot-item" style={{ '--loot': info.color } as CSSProperties} disabled={!mine} onClick={() => net.castleBuy(`L${i}` as 'L0')}>
              <small>{info.kind}</small>
              <strong>{info.name}</strong>
              <span>{info.desc}</span>
            </button>
          );
        })}
      </div>
      <div className="loot-shares">
        {view.shares.map((s, i) => (
          <div key={s.id} className={`loot-share ${s.id === turnId ? 'is-turn' : ''} ${i < d.turn ? 'is-done' : ''}`}>
            <span>{i + 1}. {s.name}{s.id === net.localId ? ` ${vi.castleYou}` : ''}</span>
            <i style={{ width: `${Math.max(3, s.pct)}%` }} />
            <b>{s.pct}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}
