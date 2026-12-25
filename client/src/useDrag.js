import { useCallback, useRef, useState } from 'react';
import { N, snap } from './lib/schedule.js';

const EDGE = 70; // px from the window's edge where the page starts to scroll
const under = (x, y, selector) => document.elementFromPoint(x, y)?.closest(selector);

/**
 * Dragging a ticket and stretching its right edge.
 * `handlers`: { cal, sprintId, onOpen, onPlace, onBacklog, onSprint, onResize }.
 */
export function useDrag(handlers) {
  const [drag, setDrag] = useState(null);
  const live = useRef(handlers);
  live.current = handlers;

  const begin = useCallback((start, move, drop) => {
    let current = start;
    const update = (next) => { current = next; setDrag(next); };
    const onMove = (e) => { if (e.pointerId === start.pointerId) update(move(current, e.clientX, e.clientY)); };
    const finish = () => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', cancel);
      removeEventListener('keydown', onKey);
      current = null;
      setDrag(null);
    };
    const onUp = (e) => { if (e.pointerId === start.pointerId) { const last = current; finish(); drop(last); } };
    const cancel = () => finish();
    const onKey = (e) => { if (e.key === 'Escape') finish(); };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', onKey);
    setDrag(start);

    const scroll = () => {
      if (!current) return;
      const by = !current.moved ? 0 : current.y > innerHeight - EDGE ? 12 : current.y < EDGE ? -12 : 0;
      const before = scrollY;
      if (by) scrollBy(0, by);
      if (scrollY !== before) update(move(current, current.x, current.y));
      requestAnimationFrame(scroll);
    };
    if (start.mode === 'move') requestAnimationFrame(scroll);
  }, []);

  const startMove = useCallback((e, ticket) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const track = e.currentTarget.closest('[data-member]');
    const grab = track ? snap(Math.max(0, (e.clientX - box.left) / (track.clientWidth / N) - 0.25)) : 0;
    const start = {
      mode: 'move', pointerId: e.pointerId, ticket, moved: false, x: e.clientX, y: e.clientY, target: null,
      dx: Math.min(e.clientX - box.left, 140), dy: e.clientY - box.top, width: Math.max(150, Math.min(box.width, 260)),
    };
    const x0 = e.clientX;
    const y0 = e.clientY;

    begin(start, (d, x, y) => {
      if (!d.moved && Math.hypot(x - x0, y - y0) < 4) return d;
      const { cal } = live.current;
      const row = under(x, y, '[data-member]');
      const tab = under(x, y, '[data-sprint]');
      let target = null;
      if (row) {
        const r = row.getBoundingClientRect();
        const at = snap((x - r.left) / (r.width / N) - grab);
        const member = row.dataset.member;
        target = { member, start: cal.first(member, Math.max(0, Math.min(N - 0.5, at))) };
      } else if (tab) {
        if (tab.dataset.sprint !== ticket.sprint) target = { sprint: tab.dataset.sprint };
      } else if (under(x, y, '#backlog')) target = { backlog: true };
      return { ...d, moved: true, x, y, target };
    }, ({ moved, target }) => {
      const h = live.current;
      if (!moved) h.onOpen(ticket);
      else if (target?.member) h.onPlace(ticket, target.member, target.start);
      else if (target?.sprint) h.onSprint(ticket, target.sprint);
      else if (target?.backlog) h.onBacklog(ticket);
    });
  }, [begin]);

  const startResize = useCallback((e, { ticket, from, to }) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const column = e.currentTarget.closest('[data-member]').clientWidth / N;
    const x0 = e.clientX;
    begin({ mode: 'resize', pointerId: e.pointerId, ticket, estimate: ticket.estimate }, (d, x) => {
      const end = snap(to + (x - x0) / column);
      return { ...d, estimate: Math.max(0.5, snap(live.current.cal.work(ticket.assignee, from, end))) };
    }, (d) => {
      if (d.estimate !== ticket.estimate) live.current.onResize(ticket, d.estimate);
    });
  }, [begin]);

  return { drag, startMove, startResize };
}
