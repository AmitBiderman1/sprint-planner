import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A small menu beside `anchor`, a rectangle on the screen. Opens upwards when there is no room below. */
export default function Popover({ anchor, title, items, onClose }) {
  const box = useRef(null);
  const [style, setStyle] = useState({ visibility: 'hidden' });

  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = box.current;
    const below = anchor.bottom + 6 + h <= innerHeight - 8;
    setStyle({
      left: Math.max(8, Math.min(anchor.right - w, innerWidth - w - 8)),
      top: below ? anchor.bottom + 6 : Math.max(8, anchor.top - h - 6),
      transformOrigin: below ? 'top right' : 'bottom right',
    });
  }, [anchor]);

  useEffect(() => {
    if (style.visibility !== 'hidden') box.current.querySelector('button')?.focus({ preventScroll: true });
  }, [style]);

  useEffect(() => {
    const outside = (e) => { if (!box.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    addEventListener('pointerdown', outside);
    addEventListener('keydown', key);
    addEventListener('scroll', onClose);
    return () => {
      removeEventListener('pointerdown', outside);
      removeEventListener('keydown', key);
      removeEventListener('scroll', onClose);
    };
  }, [onClose]);

  return (
    <div className="pop" role="menu" ref={box} style={style}>
      <p>{title}</p>
      {items.map(({ key, content, onPick }) => (
        <button key={key} role="menuitem" onClick={() => { onClose(); onPick(); }}>{content}</button>
      ))}
    </div>
  );
}
