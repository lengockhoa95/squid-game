import { useEffect, useState, type CSSProperties, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CASTLE_ELEMENTS, ELEMENT_MAX_LEVEL, ELEMENT_ROLE_COLORS, ELEMENT_ROLE_NAMES, ELEMENTS, isElementId } from '@sp/shared';

/** Thủ Thành: which classes ask for element level 3. */
const LEVEL3_CLASSES = 'Kiếm Sĩ Nguyên Tố · Pháp Sư Hủy Diệt · Thánh Kỵ Sĩ · Phong Ấn Sư';

/**
 * The Thủ Thành element card: name, role, how it is aimed, what it does, its levels and how bosses
 * take it. `level` = the player's current level (marks it); `next` = only show what the next level adds.
 */
export function ElementTip({ id, level, next = false }: { id: string; level?: number; next?: boolean }) {
  if (!isElementId(id)) return null;
  const info = CASTLE_ELEMENTS[id];
  const shown = next && level !== undefined
    ? (level < ELEMENT_MAX_LEVEL ? [level + 1] : [])
    : [1, 3, 5];
  return (
    <div className="el-tip" style={{ '--el': info.color, '--role': ELEMENT_ROLE_COLORS[info.role] } as CSSProperties}>
      <div className="el-tip-head">
        <span className="element-glyph">{ELEMENTS[id].glyph}</span>
        <strong>{info.name}</strong>
        <span className="el-tip-role">{ELEMENT_ROLE_NAMES[info.role]}</span>
      </div>
      <small className="el-tip-aim">{info.aim} · hồi chiêu {info.cooldown}s{level !== undefined ? ` · đang bậc ${level}` : ''}</small>
      <p>{info.blurb}</p>
      {next && level !== undefined && level >= ELEMENT_MAX_LEVEL && <p className="el-tip-max">Đã đạt bậc tối đa.</p>}
      <ul>
        {shown.map((lv) => (
          <li key={lv} className={lv === 5 ? 'is-ult' : level !== undefined && lv <= level ? 'is-have' : ''}>
            <b>{next ? `Bậc ${level} → ${lv}` : `Bậc ${lv}`}</b>
            <span>{lv === 5 ? `★ ${info.tiers[4]}` : info.tiers[lv - 1]}</span>
            {lv === 3 && <em>Mở lớp: {LEVEL3_CLASSES}</em>}
          </li>
        ))}
      </ul>
      <small className="el-tip-boss">Boss: {info.boss}</small>
      <small className="el-tip-note">Ngọc là thuộc tính vũ khí (từng đòn đánh) · Nguyên tố là chiêu riêng của bạn</small>
    </div>
  );
}

/**
 * A tooltip drawn over everything (portal), above the hovered control — panels with scrolling do not
 * clip it. `bind(content)` goes on the control.
 */
export function useFloatingTip() {
  const [tip, setTip] = useState<{ node: ReactNode; rect: DOMRect; el: HTMLElement } | null>(null);
  const open = (node: ReactNode) => (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => setTip({ node, rect: e.currentTarget.getBoundingClientRect(), el: e.currentTarget });
  const close = () => setTip(null);
  // The control can vanish under the mouse (card picked with a key, break over, panel closed): no
  // mouseleave comes then, so close the tip as soon as its control is gone or hidden.
  useEffect(() => {
    if (!tip) return;
    let raf = 0;
    const check = () => {
      if (!tip.el.isConnected || tip.el.offsetParent === null || document.pointerLockElement) {
        setTip(null);
        return;
      }
      raf = requestAnimationFrame(check);
    };
    raf = requestAnimationFrame(check);
    return () => cancelAnimationFrame(raf);
  }, [tip]);
  const bind = (node: ReactNode) => ({ onMouseEnter: open(node), onFocus: open(node), onMouseLeave: close, onBlur: close });
  let view: ReactNode = null;
  if (tip) {
    const w = Math.min(330, window.innerWidth - 24);
    const left = Math.max(12 + w / 2, Math.min(window.innerWidth - 12 - w / 2, tip.rect.left + tip.rect.width / 2));
    const below = tip.rect.top < 300;
    const style: CSSProperties = below
      ? { left, top: tip.rect.bottom + 8, width: w, transform: 'translateX(-50%)' }
      : { left, top: tip.rect.top - 8, width: w, transform: 'translate(-50%, -100%)' };
    view = createPortal(<div className="float-tip" style={style}>{tip.node}</div>, document.body);
  }
  return { bind, view, show: (node: ReactNode, el: HTMLElement) => setTip({ node, rect: el.getBoundingClientRect(), el }), hide: close, open: tip !== null };
}
