import { useEffect, useState } from 'react';
import {
  ACCESSORIES, ARMOR, BOSS_NAMES, CASTLE_ELEMENTS, CLASSES, CLASS_IDS, ELEMENT_IDS, ELEMENT_MAX_LEVEL, GUARDS, MONSTERS, MONSTER_NAMES,
  MOUNTS, MOUNT_IDS, MOUNT_MAX_LEVEL, PERKS, PERK_IDS, PERK_MAX, RARITIES, WEAPONS, isHonBinh, parsePerks, vi,
  type MonsterKind, type PerkId,
} from '@sp/shared';
import type { MatchNetAdapter } from '../../network/types.ts';
import { useAnimationFrame } from '../../ui/match/useAnimationFrame.ts';

const WEAPON_IDS = Object.keys(WEAPONS).filter((w) => w !== 'FIST');
const MONSTER_KINDS = Object.keys(MONSTERS) as MonsterKind[];
const monsterName = (k: MonsterKind): string => BOSS_NAMES[k] ?? MONSTER_NAMES[k] ?? k;

/**
 * Sân thử Thủ Thành (P): try anything at once — any weapon at any tier, card levels, element and
 * its level, a class, armour / shield / phụ kiện, a mount at any level; call any monster or boss in
 * front of you, clear them, start any wave; bất tử, gold.
 */
export function SandboxPanel({ net }: { net: MatchNetAdapter }) {
  const [open, setOpen] = useState(false);
  const [weapon, setWeapon] = useState('KATANA');
  const [tier, setTier] = useState(3);
  const [element, setElement] = useState<string>('FIRE');
  const [elemLevel, setElemLevel] = useState(5);
  const [cls, setCls] = useState<string>(CLASS_IDS[0]!);
  const [mount, setMount] = useState<string>('DRAGON');
  const [mountLevel, setMountLevel] = useState(3);
  const [kind, setKind] = useState<MonsterKind>('SKELETON');
  const [count, setCount] = useState(5);
  const [wave, setWave] = useState(3);
  const [god, setGod] = useState(true);
  const [perks, setPerks] = useState('');
  const send = (cmd: string) => net.castleSandbox(cmd);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyP' || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      setOpen((o) => {
        if (!o && document.pointerLockElement) document.exitPointerLock();
        return !o;
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // The card levels you have now (to show which level is set).
  useAnimationFrame(() => {
    if (!open) return;
    const me = net.getState()?.players.get(net.localId);
    if (me && me.perks !== perks) setPerks(me.perks);
  });
  const have = parsePerks(perks);

  return (
    <>
      <button type="button" className="sandbox-toggle" onClick={() => setOpen((o) => !o)}>🧪 {vi.castleSandbox} <kbd>P</kbd></button>
      {open && (
        <div className="sandbox-panel" role="dialog" aria-label={vi.castleSandbox}>
          <h3>
            🧪 {vi.castleSandbox}
            <button type="button" className="shop-close" onClick={() => setOpen(false)}>✕</button>
          </h3>
          <div className="sandbox-grid">
            <section>
              <h4>Vũ khí</h4>
              <div className="sandbox-row">
                <select value={weapon} onChange={(e) => setWeapon(e.target.value)}>
                  {WEAPON_IDS.map((w) => <option key={w} value={w}>{WEAPONS[w as 'SWORD'].name}{isHonBinh(w) ? ' (Hồn Binh)' : ''}</option>)}
                </select>
                <select value={tier} onChange={(e) => setTier(Number(e.target.value))}>
                  {RARITIES.map((r, i) => <option key={r.name} value={i}>{r.name}</option>)}
                </select>
                <button type="button" onClick={() => send(`weapon:${weapon}:${tier}`)}>Lấy</button>
              </div>
              <h4>Nguyên tố</h4>
              <div className="sandbox-row">
                <select value={element} onChange={(e) => setElement(e.target.value)}>
                  {ELEMENT_IDS.map((el) => <option key={el} value={el}>{CASTLE_ELEMENTS[el].name}</option>)}
                </select>
                <select value={elemLevel} onChange={(e) => setElemLevel(Number(e.target.value))}>
                  {Array.from({ length: ELEMENT_MAX_LEVEL }, (_, i) => <option key={i} value={i + 1}>Cấp {i + 1}</option>)}
                </select>
                <button type="button" onClick={() => send(`element:${element}:${elemLevel}`)}>Đặt</button>
              </div>
              <h4>Lớp (Thức Tỉnh)</h4>
              <div className="sandbox-row">
                <select value={cls} onChange={(e) => setCls(e.target.value)}>
                  {CLASS_IDS.map((c) => <option key={c} value={c}>{CLASSES[c].name}</option>)}
                </select>
                <button type="button" onClick={() => send(`class:${cls}`)}>Thức tỉnh</button>
              </div>
              <h4>Trang bị</h4>
              <div className="sandbox-row">
                {[0, ...ARMOR.map((_, i) => i + 1)].map((a) => <button key={a} type="button" onClick={() => send(`armor:${a}`)}>{a === 0 ? 'Bỏ giáp' : ARMOR[a - 1]!.name}</button>)}
              </div>
              <div className="sandbox-row">
                <button type="button" onClick={() => send('guard:')}>Bỏ khiên</button>
                {Object.entries(GUARDS).map(([g, info]) => <button key={g} type="button" onClick={() => send(`guard:${g}`)}>{info.name}</button>)}
              </div>
              <div className="sandbox-row">
                <button type="button" onClick={() => send('acc:')}>Bỏ phụ kiện</button>
                {Object.entries(ACCESSORIES).map(([a, info]) => <button key={a} type="button" title={info.desc} onClick={() => send(`acc:${a}`)}>{info.name}</button>)}
              </div>
              <h4>Thú cưỡi</h4>
              <div className="sandbox-row">
                <select value={mount} onChange={(e) => setMount(e.target.value)}>
                  {MOUNT_IDS.map((m) => <option key={m} value={m}>{MOUNTS[m].name}</option>)}
                </select>
                <select value={mountLevel} onChange={(e) => setMountLevel(Number(e.target.value))}>
                  {Array.from({ length: MOUNT_MAX_LEVEL }, (_, i) => <option key={i} value={i + 1}>Cấp {i + 1}</option>)}
                </select>
                <button type="button" onClick={() => send(`mount:${mount}:${mountLevel}`)}>Cưỡi</button>
              </div>
            </section>
            <section>
              <h4>Thẻ vũ khí</h4>
              <div className="sandbox-perks">
                {PERK_IDS.filter((id) => id !== 'FORGE' && id !== 'ELEM').map((id: PerkId) => (
                  <div key={id} className="sandbox-perk">
                    <span>{PERKS[id].name}</span>
                    {Array.from({ length: PERK_MAX + 1 }, (_, lv) => (
                      <button key={lv} type="button" className={(have[id] ?? 0) === lv ? 'is-on' : ''} onClick={() => send(`perk:${id}:${lv}`)}>{lv}</button>
                    ))}
                  </div>
                ))}
              </div>
              <h4>Quái &amp; boss</h4>
              <div className="sandbox-row">
                <select value={kind} onChange={(e) => setKind(e.target.value as MonsterKind)}>
                  {MONSTER_KINDS.map((k) => <option key={k} value={k}>{monsterName(k)}</option>)}
                </select>
                <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                  {[1, 3, 5, 10, 20].map((n) => <option key={n} value={n}>×{n}</option>)}
                </select>
                <button type="button" onClick={() => send(`spawn:${kind}:${count}`)}>Gọi ra trước mặt</button>
                <button type="button" onClick={() => send('clear')}>Dọn sạch</button>
              </div>
              <div className="sandbox-row">
                <span>Bắt đầu đợt</span>
                <select value={wave} onChange={(e) => setWave(Number(e.target.value))}>
                  {Array.from({ length: 20 }, (_, i) => <option key={i} value={i + 1}>Đợt {i + 1}{(i + 1) % 3 === 0 ? ' (boss)' : ''}</option>)}
                </select>
                <button type="button" onClick={() => send(`wave:${wave}`)}>Bắt đầu</button>
              </div>
              <h4>Khác</h4>
              <div className="sandbox-row">
                <button type="button" className={god ? 'is-on' : ''} onClick={() => { send('god'); setGod((g) => !g); }}>Bất tử: {god ? 'bật' : 'tắt'}</button>
                <button type="button" onClick={() => send('gold')}>+5000 vàng</button>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
