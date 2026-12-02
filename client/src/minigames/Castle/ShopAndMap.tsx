import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  GOLD, SHOP_EXTRAS, SHOP_EXTRA_IDS, MAP, MOAT, MOUNTS, MOUNT_IDS, MOUNT_MAX_LEVEL, MOUNT_SELL_FRAC, MOUNT_SKILLS, MOUNT_SLOTS,
  GEMS, GEM_IDS, GEM_PRICE, MAX_TIER, upgradePrice,
  ARMOR, GUARDS, parseKit, kitAccs, shopOffers, hasAvatar, ACCESSORIES, isAccessoryId, isHonBinh,
  isMountId, swimming, mountCooldown, mountHpMax, mountLevelOf, mountName, mountUpgradePrice, mountValue, ownedMounts, RARITIES, SLOT_LOOKS, WEAPONS, isBoss, parsePending, parseShop, sidePoint, vi, weaponPrice,
  type WeaponId, type MountId, type ShopExtra, ELEMENT_MAX_LEVEL, isDivine, cardPrice,
} from '@sp/shared';
import { ElementTip, useFloatingTip } from '../../elements/ElementTip.tsx';
import type { MatchNetAdapter } from '../../network/types.ts';
import { useAnimationFrame } from '../../ui/match/useAnimationFrame.ts';
import { autoFight } from './autoFight.ts';

interface BagView {
  gold: number;
  bag: string;
  shop: string;
  weapon: string;
  tier: number;
  open: boolean;
  offer: boolean;
  mounts: string;
  mount: string;
  mountHp: number;
  pending: string;
  element: string;
  elemLevel: number;
  repick: boolean;
  wave: number;
  /** Thẻ Kỹ Năng bought so far (the price climbs). */
  cards: number;
}

/** Gold, the weapon bag (1–4) and — between waves — the shop. */
export function CastleShop({ net }: { net: MatchNetAdapter }) {
  const [v, setV] = useState<BagView>({ gold: 0, bag: '', shop: '', weapon: '', tier: 0, open: false, offer: false, mounts: '', mount: '', mountHp: 0, pending: '', element: '', elemLevel: 1, repick: false, wave: 0, cards: 0 });
  const sig = useRef('');
  useAnimationFrame(() => {
    const state = net.getState();
    const me = state?.players.get(net.localId);
    const castle = state?.castle;
    if (!me || !castle) return;
    const open = castle.breakUntil > 0;
    const next = `${me.gold}|${me.bag}|${me.kit}|${me.weapon}|${me.weaponTier}|${open}|${me.perkOffer !== '' || me.classOffer !== ''}|${me.mounts}|${me.mount}|${me.mountHp}|${me.pendingWeapon}|${me.element}|${me.elementLevel}|${me.elementRepick}|${castle.wave}`;
    if (next === sig.current) return;
    sig.current = next;
    setV({ gold: me.gold, bag: me.bag, shop: me.kit, weapon: me.weapon, tier: me.weaponTier, open, offer: me.perkOffer !== '' || me.classOffer !== '', mounts: me.mounts, mount: me.mount, mountHp: me.mountHp, pending: me.pendingWeapon, element: me.element, elemLevel: me.elementLevel || 1, repick: me.elementRepick, wave: castle.wave, cards: parseKit(me.kit).cards });
  });
  // Open / closed: B or the button (it glows during a break); closes when the next wave starts.
  // Full screen, so it does not open by itself over the break's cards / element pick.
  const [shopOpen, setShopOpen] = useState(false);
  const tip = useFloatingTip();
  const wasBreak = useRef(false);
  useEffect(() => {
    if (!v.open && wasBreak.current) setShopOpen(false);
    wasBreak.current = v.open;
  }, [v.open]);
  const toggleShop = (): void => {
    setShopOpen((o) => {
      // Opening mid-fight frees the mouse so the items can be clicked.
      if (!o && document.pointerLockElement) document.exitPointerLock();
      return !o;
    });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setShopOpen(false);
        return;
      }
      if (e.code !== 'KeyB' || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      toggleShop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const bag = parseShop(v.bag);
  const pending = parsePending(v.pending);
  // 1–4 switch weapons (while a weapon card is on offer, 1–3 pick the card instead).
  // Bag full with a new weapon waiting: 1–4 drop that slot for it, 0 keeps the bag as it is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (pending) {
        if (e.code === 'Digit0' || e.code === 'Numpad0') net.castleBuy('DX');
        else if ((e.code === 'Digit9' || e.code === 'Numpad9') && pending.from === 'P') net.castleBuy('DS');
        else if (i >= 0 && bag[i]) net.castleBuy(`D${i}`);
        else return;
        e.stopPropagation();
        return;
      }
      if (i < 0 || v.offer || !bag[i]) return;
      net.castleSwap(i);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [v.offer, v.bag, v.pending, net]);
  const shop = shopOffers();
  const kit = parseKit(v.shop);
  const held = v.weapon in WEAPONS ? (v.weapon as WeaponId) : null;
  const heldGem = bag.find((b) => b?.weapon === v.weapon)?.gem ?? '';
  // Bán nhanh: everything in the bag but the weapon in hand.
  const rest = bag.filter((b): b is NonNullable<typeof b> => !!b && b.weapon !== v.weapon);
  const restGold = rest.reduce((n, b) => n + Math.floor(weaponPrice(b.weapon, b.tier) * GOLD.sellFrac), 0);
  return (
    <>
      <div className="castle-gold">◉ {v.gold}</div>
      <button type="button" className={`castle-shop-toggle ${shopOpen ? 'is-open' : ''} ${v.open && !shopOpen ? 'is-break' : ''}`} onClick={toggleShop}>
        {shopOpen ? vi.castleShopClose : vi.castleShop} <kbd>B</kbd>
      </button>
      <AutoFightToggle />
      <SwimBadge net={net} />
      {/* Right side, stacked: mounts, then the weapon bag (never on top of each other). */}
      <div className="castle-side">
      <MountBar net={net} mount={v.mount} mounts={v.mounts} hp={v.mountHp} />
      {bag.length > 0 && (
        <div className="castle-bag">
          {bag.map((b, i) =>
            b ? (
              <button key={i} type="button" className={`bag-slot ${b.weapon === v.weapon ? 'is-held' : ''} ${isHonBinh(b.weapon) ? 'is-hon' : ''}`} style={{ '--rarity': RARITIES[b.tier]!.color } as CSSProperties} title={isHonBinh(b.weapon) ? vi.castleHonBinh : undefined} onClick={() => net.castleSwap(i)}>
                <span className="bag-key">{i + 1}</span>
                {isHonBinh(b.weapon) && <em className="hon-tag">Hồn</em>}
                {WEAPONS[b.weapon].name}
                {b.gem && <i className="bag-gem" style={{ background: GEMS[b.gem].color }} title={GEMS[b.gem].name} />}
              </button>
            ) : null,
          )}
        </div>
      )}
      </div>
      {pending && (
        <div className="castle-bag-full" role="dialog">
          <h3>{vi.castleBagFull}</h3>
          <div className="bag-full-new" style={{ '--rarity': RARITIES[pending.tier]!.color } as CSSProperties}>
            <strong>{WEAPONS[pending.weapon].name}</strong>
            <small>{RARITIES[pending.tier]!.name}</small>
            {pending.from === 'S' && <span>◉ {weaponPrice(pending.weapon, pending.tier)}</span>}
          </div>
          <div className="bag-full-slots">
            {bag.map((b, i) =>
              b ? (
                <button key={i} type="button" className="bag-full-slot" style={{ '--rarity': RARITIES[b.tier]!.color } as CSSProperties} onClick={() => net.castleBuy(`D${i}`)}>
                  <span className="bag-key">{i + 1}</span>
                  <strong>{WEAPONS[b.weapon].name}</strong>
                  <small>{RARITIES[b.tier]!.name}</small>
                  <span className="bag-full-sell">+◉ {Math.floor(weaponPrice(b.weapon, b.tier) * GOLD.sellFrac)}</span>
                  <em>✕</em>
                </button>
              ) : null,
            )}
          </div>
          <div className="bag-full-actions">
            <button type="button" className="bag-full-keep" onClick={() => net.castleBuy('DX')}>0 · {vi.castleBagKeep}</button>
            {pending.from === 'P' && (
              <button type="button" className="bag-full-keep bag-full-sellnew" onClick={() => net.castleBuy('DS')}>
                9 · {vi.castleBagSellNew} +◉ {Math.floor(weaponPrice(pending.weapon, pending.tier) * GOLD.sellFrac)}
              </button>
            )}
          </div>
          <p>{vi.castleBagHint}</p>
        </div>
      )}
      {shopOpen && (
        <div className="castle-shop-backdrop" onClick={toggleShop}>
        <div className="castle-shop" onClick={(e) => e.stopPropagation()}>
          <h3>
            {vi.castleShop} · ◉ {v.gold}
            <button type="button" className="shop-close" aria-label={vi.castleShopClose} onClick={toggleShop}>✕</button>
          </h3>
          <p className={`shop-hint ${hasAvatar(v.tier, kit.armor, kit.lost) ? 'is-on' : ''}`}>✦ {hasAvatar(v.tier, kit.armor, kit.lost) ? vi.castleAvatarOn : vi.castleAvatarHint}</p>
          <div className="shop-body">
          <section className="shop-col">
          <h4>{vi.castleShopHeld}</h4>
          <div className="shop-extras shop-held-row">
            <button type="button" disabled={v.gold < GOLD.potion} onClick={() => net.castleBuy('POTION')}>{vi.castlePotion} ◉ {GOLD.potion}</button>
            <button type="button" disabled={v.gold < GOLD.repair} onClick={() => net.castleBuy('REPAIR')}>{vi.castleRepair} ◉ {GOLD.repair}</button>
            {/* Upgrade / sell act on the weapon in hand: named, in its rarity colour, so nothing gets upgraded by mistake. */}
            <button type="button" className="shop-held" style={{ '--rarity': RARITIES[v.tier]!.color } as CSSProperties} disabled={v.gold < upgradePrice(v.tier) || !held || held === 'FIST' || v.tier >= MAX_TIER} onClick={() => net.castleBuy('UPGRADE')}>
              {!held || held === 'FIST' ? `${vi.castleUpgrade}: ${vi.castleNoWeapon}` : v.tier >= MAX_TIER ? <>{vi.castleUpgrade} <b>{WEAPONS[held].name}</b> · {vi.castleMountMax}</> : <>{vi.castleUpgrade} <b>{WEAPONS[held].name}</b> {RARITIES[v.tier]!.name} → {RARITIES[v.tier + 1]!.name} ◉ {upgradePrice(v.tier)}</>}
            </button>
            <button type="button" className="shop-held" style={{ '--rarity': RARITIES[v.tier]!.color } as CSSProperties} disabled={!held || held === 'FIST'} onClick={() => net.castleBuy('SELL')}>
              {vi.castleSell}{held && held !== 'FIST' ? <> <b>{WEAPONS[held].name}</b> +◉ {Math.floor(weaponPrice(held, v.tier) * GOLD.sellFrac)}</> : ''}
            </button>
            <button type="button" title={rest.map((b) => WEAPONS[b.weapon].name).join(', ')} disabled={rest.length === 0} onClick={() => net.castleBuy('SELL_REST')}>
              {vi.castleSellRest}{rest.length > 0 ? ` (${rest.length}) +◉ ${restGold}` : ''}
            </button>
          </div>
          {([false, true] as const).map((divine) => (
          <div key={divine ? 'divine' : 'plain'} className={`shop-group ${divine ? 'is-divine' : ''}`}>
          <h4>{divine ? vi.castleShopDivine : vi.castleShopWeapons}</h4>
          {divine && <p className="shop-hint">{vi.castleShopDivineHint}</p>}
          <div className={`shop-items ${divine ? 'shop-divine' : ''}`}>
            {shop.map((o, i) => {
              if (!o || isDivine(o.weapon) !== divine) return null;
              const owned = bag.some((b) => b?.weapon === o.weapon);
              return (
                <button key={i} type="button" className={`shop-item ${owned ? 'is-owned' : ''}`} style={{ '--rarity': RARITIES[o.tier]!.color } as CSSProperties} disabled={owned || v.gold < weaponPrice(o.weapon, o.tier)} onClick={() => net.castleBuy(`W${i}`)}>
                  <strong>{WEAPONS[o.weapon].name}</strong>
                  <small>{owned ? vi.castleOwned : RARITIES[o.tier]!.name}</small>
                  <span>◉ {weaponPrice(o.weapon, o.tier)}</span>
                </button>
              );
            })}
          </div>
          </div>
          ))}
          </section>
          <section className="shop-col">
          <h4>{vi.castleGear}</h4>
          <div className="shop-extras shop-goods shop-gear">
            {kit.armor < ARMOR.length ? (
              <button type="button" title={`+${ARMOR[kit.armor]!.hp} máu tối đa${ARMOR[kit.armor]!.reduce ? `, giảm ${ARMOR[kit.armor]!.reduce * 100}% sát thương` : ''}`} style={{ '--gem': ARMOR[kit.armor]!.color } as CSSProperties} disabled={v.gold < ARMOR[kit.armor]!.price} onClick={() => net.castleBuy('ARMOR')}>
                <strong>{ARMOR[kit.armor]!.name}</strong> ◉ {ARMOR[kit.armor]!.price}
              </button>
            ) : (
              <button type="button" disabled className="is-set" style={{ '--gem': ARMOR[ARMOR.length - 1]!.color } as CSSProperties}><strong>{ARMOR[ARMOR.length - 1]!.name}</strong> · {vi.castleMountMax}</button>
            )}
            {(['R', 'T'] as const).map((g) => (
              <button key={g} type="button" title={GUARDS[g].desc} className={kit.guard === g ? 'is-set' : ''} style={{ '--gem': '#9fb3d6' } as CSSProperties} disabled={kit.guard === g || v.gold < GUARDS[g].price} onClick={() => net.castleBuy(`GUARD_${g}`)}>
                <strong>{GUARDS[g].name}</strong> {kit.guard === g ? `· ${vi.castleOwned}` : `◉ ${GUARDS[g].price}`}
              </button>
            ))}
          </div>
          {(kit.guard === 'C' || kit.guard === 'D' || kit.guard === 'K' || kitAccs(kit).some(isAccessoryId)) && (
            <div className="shop-worn">
              {(kit.guard === 'C' || kit.guard === 'D' || kit.guard === 'K') && <span title={GUARDS[kit.guard].desc}>🛡 <b>{GUARDS[kit.guard].name}</b> — {GUARDS[kit.guard].desc}</span>}
              {kitAccs(kit).filter(isAccessoryId).map((a) => (
                <span key={a} title={ACCESSORIES[a].desc} style={{ '--acc': ACCESSORIES[a].color } as CSSProperties}>✦ <b>{ACCESSORIES[a].name}</b> — {ACCESSORIES[a].desc}</span>
              ))}
            </div>
          )}
          <h4>{vi.castleGems}{held && held !== 'FIST' ? ` · ${WEAPONS[held].name}` : ''}</h4>
          <div className="shop-extras shop-goods shop-gems">
            {GEM_IDS.map((g) => (
              <button key={g} type="button" title={GEMS[g].desc} style={{ '--gem': GEMS[g].color } as CSSProperties} className={heldGem === g ? 'is-set' : ''} disabled={!held || held === 'FIST' || heldGem === g || v.gold < GEM_PRICE} onClick={() => net.castleBuy(`G_${g}`)}>
                <strong>{GEMS[g].name}</strong> {heldGem === g ? `· ${vi.castleGemSet}` : `◉ ${GEM_PRICE}`}
              </button>
            ))}
          </div>
          <h4>{vi.castleShopItems}</h4>
          <div className="shop-extras shop-goods">
            {SHOP_EXTRA_IDS.map((id) => {
              const stone = id === 'ESTONE' || id === 'ESWAP';
              const blocked = extraBlocked(id, v);
              return (
                <button
                  key={id}
                  type="button"
                  title={stone ? undefined : SHOP_EXTRAS[id].desc}
                  {...(stone ? tip.bind(<StoneTip id={id} v={v} />) : {})}
                  disabled={v.gold < extraPrice(id, v) || blocked !== ''}
                  onClick={() => {
                    net.castleBuy(id);
                    // Đá Chuyển Hóa: close the shop so the element pick (it opens right away) can be seen.
                    if (id === 'ESWAP') {
                      tip.hide();
                      setShopOpen(false);
                    }
                  }}
                >
                  <strong>{SHOP_EXTRAS[id].name}</strong> {blocked !== '' ? `· ${blocked}` : `◉ ${extraPrice(id, v)}`}
                </button>
              );
            })}
            {tip.view}
          </div>
          <h4>{vi.castleShopMounts}</h4>
          <div className="shop-mounts">
            {MOUNT_IDS.map((m) => {
              const lvl = mountLevelOf(v.mounts, m);
              const tip = `${MOUNT_SKILLS[m].name}: ${MOUNT_SKILLS[m].desc}`;
              if (lvl === 0) {
                const full = ownedMounts(v.mounts).length >= MOUNT_SLOTS;
                return (
                  <button key={m} type="button" className="shop-mount" title={full ? vi.castleMountFull : tip} disabled={full || v.gold < MOUNTS[m].price} onClick={() => net.castleBuy(`M_${m}`)}>
                    <strong>{MOUNTS[m].name}</strong> ◉ {MOUNTS[m].price}
                  </button>
                );
              }
              const up = lvl < MOUNT_MAX_LEVEL ? mountUpgradePrice(m, lvl) : 0;
              return (
                <div key={m} className={`shop-mount-owned lv${lvl}`} title={tip}>
                  <span className="mount-name">{mountName(m, lvl)} <em>{'★'.repeat(lvl)}</em></span>
                  <button type="button" disabled={v.mount === m} onClick={() => net.castleBuy(`R_${m}`)}>{v.mount === m ? vi.castleMountRiding : vi.castleMountRideBtn}</button>
                  <button type="button" disabled={up === 0 || v.gold < up} onClick={() => net.castleBuy(`U_${m}`)}>{up ? `${vi.castleMountUpgrade} ◉ ${up}` : vi.castleMountMax}</button>
                  <button type="button" className="sell" onClick={() => net.castleBuy(`X_${m}`)}>{vi.castleMountSell} +◉ {Math.floor(mountValue(m, lvl) * MOUNT_SELL_FRAC)}</button>
                </div>
              );
            })}
          </div>
          </section>
          </div>
        </div>
        </div>
      )}
    </>
  );
}

/** In the moat: swimming, no attacks. */
function SwimBadge({ net }: { net: MatchNetAdapter }) {
  const [on, setOn] = useState(false);
  useAnimationFrame(() => {
    const state = net.getState();
    const me = state?.players.get(net.localId);
    const castle = state?.castle;
    if (!me || !castle) return;
    const up = [0, 1, 2, 3].map((i) => (castle.bridges[i] === '1' ? 1 : 0));
    const now = !me.mount && swimming(me.x, me.y, me.z, up);
    if (now !== on) setOn(now);
  });
  return on ? <div className="castle-swim">{vi.castleSwimming}</div> : null;
}

/** Tự Đánh on / off (V). */
function AutoFightToggle() {
  const [on, setOn] = useState(autoFight.on);
  useAnimationFrame(() => {
    if (autoFight.on !== on) setOn(autoFight.on);
  });
  return (
    <button type="button" className={`castle-auto-toggle ${on ? 'is-on' : ''}`} title={vi.castleAutoHint} onClick={() => { autoFight.toggle(); setOn(autoFight.on); }}>
      {on ? vi.castleAutoOn : vi.castleAutoOff} <kbd>V</kbd>
    </button>
  );
}

/** The ridden mount: name, health, and its skill's cooldown ring (G to get on / off). */
/**
 * Thú cưỡi: every owned mount as a slot, like the weapon bag — click one to ride it (the one ridden
 * dismounts), G gets on / off, H switches to the next one. The ridden one shows its skill cooldown.
 */
function MountBar({ net, mount, mounts, hp }: { net: MatchNetAdapter; mount: string; mounts: string; hp: number }) {
  const ring = useRef<HTMLDivElement>(null);
  const owned = ownedMounts(mounts);
  useAnimationFrame(() => {
    const state = net.getState();
    const me = state?.players.get(net.localId);
    const el = ring.current;
    if (!state || !me || !el || !isMountId(me.mount)) return;
    const cd = mountCooldown(me.mount, mountLevelOf(me.mounts, me.mount));
    const left = Math.max(0, me.mountReady - state.gameTime);
    el.style.setProperty('--cd', String(Math.min(1, left / cd)));
    el.classList.toggle('is-ready', left <= 0);
    const label = el.querySelector('span');
    if (label) label.textContent = left > 0 ? left.toFixed(0) : '';
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyH' || e.repeat || owned.length === 0) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const i = owned.indexOf(mount as MountId);
      net.castleBuy(`R_${owned[(i + 1) % owned.length]!}` as 'R_WOLF');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [net, mount, mounts]);
  if (owned.length === 0) return null;
  return (
    <div className="mount-bar">
      <small className="mount-keys">G: {isMountId(mount) ? vi.castleDismount : vi.castleRide} · H: {vi.castleMountNext}</small>
      {owned.map((m) => {
        const lvl = Math.max(1, mountLevelOf(mounts, m));
        const on = m === mount;
        return (
          <button key={m} type="button" className={`mount-slot ${on ? 'is-on' : ''}`} title={`${MOUNT_SKILLS[m].name}: ${MOUNT_SKILLS[m].desc}`} onClick={() => (on ? net.castleMount() : net.castleBuy(`R_${m}` as 'R_WOLF'))}>
            {on && <div className="mount-skill" ref={ring}><b>{'★'.repeat(lvl)}</b><span /></div>}
            <span className="mount-name">{mountName(m, lvl)}{!on && <em> {'★'.repeat(lvl)}</em>}</span>
            {on && <small>♥ {hp}/{mountHpMax(m, lvl)} · {MOUNT_SKILLS[m].name}</small>}
          </button>
        );
      })}
    </div>
  );
}

const MAP_PX = 170;

/** Minimap (north up): moat, walls, gates (by health), monsters, coins and players. */
export function CastleMinimap({ net }: { net: MatchNetAdapter }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimationFrame(() => {
    const c = canvas.current;
    const state = net.getState();
    const castle = state?.castle;
    if (!c || !castle || !state) return;
    const g = c.getContext('2d');
    if (!g) return;
    const k = MAP_PX / (MAP.half * 2);
    const px = (x: number) => (x + MAP.half) * k;
    g.clearRect(0, 0, MAP_PX, MAP_PX);
    g.fillStyle = 'rgba(40, 70, 36, 0.85)';
    g.fillRect(0, 0, MAP_PX, MAP_PX);
    // Moat ring.
    g.strokeStyle = 'rgba(70, 150, 220, 0.9)';
    g.lineWidth = (MOAT.rOut - MOAT.rIn) * k;
    const mr = ((MOAT.rIn + MOAT.rOut) / 2) * k;
    g.strokeRect(MAP_PX / 2 - mr, MAP_PX / 2 - mr, mr * 2, mr * 2);
    // Walls and keep.
    g.strokeStyle = '#d8b88a';
    g.lineWidth = 3;
    const wr = ((MAP.wallIn + MAP.wallOut) / 2) * k;
    g.strokeRect(MAP_PX / 2 - wr, MAP_PX / 2 - wr, wr * 2, wr * 2);
    g.fillStyle = '#c9a27e';
    g.fillRect(MAP_PX / 2 - 5 * k, MAP_PX / 2 - 5 * k, 10 * k, 10 * k);
    // Gates: green → red with health, black when broken.
    castle.gates.forEach((hp, i) => {
      const p = sidePoint(i, (MAP.wallIn + MAP.wallOut) / 2, 0);
      const r = castle.gateMax > 0 ? hp / castle.gateMax : 0;
      g.fillStyle = r <= 0 ? '#ff2a2a' : `hsl(${Math.round(r * 110)}, 90%, 55%)`;
      g.fillRect(px(p.x) - 4, px(p.z) - 4, 8, 8);
    });
    castle.coins.forEach((co) => {
      g.fillStyle = '#ffd23f';
      g.fillRect(px(co.x) - 1, px(co.z) - 1, 2, 2);
    });
    castle.monsters.forEach((m) => {
      if (m.state === 'DIE') return;
      const boss = isBoss(m.kind);
      g.fillStyle = boss ? '#ff7a1a' : m.elite ? '#d27dff' : '#ff3b3b';
      g.beginPath();
      g.arc(px(m.x), px(m.z), boss ? 5 : m.elite ? 3 : 2, 0, Math.PI * 2);
      g.fill();
    });
    state.players.forEach((p) => {
      if (!p.alive || p.roundState !== 'ACTIVE') return;
      const me = p.id === net.localId;
      g.fillStyle = me ? '#ffffff' : `#${(SLOT_LOOKS[p.slot]?.color ?? 0x7bffb0).toString(16).padStart(6, '0')}`;
      g.beginPath();
      g.arc(px(p.x), px(p.z), me ? 4 : 3, 0, Math.PI * 2);
      g.fill();
      if (me) {
        g.strokeStyle = '#000';
        g.lineWidth = 1.5;
        g.stroke();
      }
    });
    g.fillStyle = '#fff';
    g.font = '700 10px system-ui';
    g.fillText('B', MAP_PX / 2 - 3, 10);
  });
  return <canvas ref={canvas} className="castle-minimap" width={MAP_PX} height={MAP_PX} />;
}

/** Price of an extra item now (Thẻ Kỹ Năng climbs with each one bought). */
function extraPrice(id: ShopExtra, v: BagView): number {
  return id === 'CARD' ? cardPrice(v.cards) : SHOP_EXTRAS[id].price;
}

/** Why an extra item cannot be bought right now ('' = it can). */
function extraBlocked(id: ShopExtra, v: BagView): string {
  if (id === 'ESTONE') return v.element === '' ? 'chưa có nguyên tố' : v.elemLevel >= ELEMENT_MAX_LEVEL ? 'đã tối đa' : '';
  if (id === 'ESWAP') return v.element === '' ? 'chưa có nguyên tố' : v.wave === 0 ? 'đang đổi miễn phí' : v.repick ? 'đã có' : '';
  return '';
}

/** Đá Nguyên Tố / Đá Chuyển Hóa: what they do, with the element card (next level / the swap rule). */
function StoneTip({ id, v }: { id: 'ESTONE' | 'ESWAP'; v: BagView }) {
  return (
    <div className="stone-tip">
      <strong>{SHOP_EXTRAS[id].name}</strong>
      <p>{SHOP_EXTRAS[id].desc}</p>
      {id === 'ESWAP' && <p className="stone-tip-hint">Mua xong là chọn lại được ngay (kể cả giữa đợt); bảng chọn ở lại tới khi bạn chọn.</p>}
      {v.element !== '' && <ElementTip id={v.element} level={v.elemLevel} next={id === 'ESTONE'} />}
    </div>
  );
}
