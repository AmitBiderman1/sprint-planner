import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import Avatar from './components/Avatar.jsx';
import Backlog from './components/Backlog.jsx';
import PlanGrid from './components/PlanGrid.jsx';
import Popover from './components/Popover.jsx';
import PushDialog from './components/PushDialog.jsx';
import Retro from './components/Retro.jsx';
import TicketCard from './components/TicketCard.jsx';
import TicketForm from './components/TicketForm.jsx';
import { N, dayName, makeCalendar, sprintRange } from './lib/schedule.js';
import { usePlanner } from './usePlanner.js';
import { useDrag } from './useDrag.js';

export default function App() {
  const planner = usePlanner();
  const { state, error, clearError } = planner;
  return (
    <>
      {state ? <Planner planner={planner} /> : <p className="loading">{error ? '' : 'Loading the plan…'}</p>}
      {error && <div className="error" role="alert">{error}<button onClick={state ? clearError : () => location.reload()}>{state ? 'OK' : 'Try again'}</button></div>}
    </>
  );
}

function Planner({ planner }) {
  const { state, run, patch } = planner;
  const [picked, setPicked] = useState(null);
  const [wantRetro, setRetro] = useState(false);
  const [form, setForm] = useState(null); // {ticket} or {preset}
  const [menu, setMenu] = useState(null); // {anchor, title, items}
  const [pushing, setPushing] = useState(false);
  const [failed, setFailed] = useState(null);

  // Planning is mostly about the sprint that comes next.
  const sprint = state.sprints.find((s) => s.id === picked) ?? state.sprints.find((s) => s.state === 'future') ?? state.sprints[0];
  const active = sprint.state === 'active';
  const retro = wantRetro && sprint.state !== 'future';
  const cal = useMemo(() => makeCalendar(sprint, state.off), [sprint, state.off]);
  const closeMenu = useCallback(() => setMenu(null), []);

  const { drag, startMove, startResize } = useDrag({
    cal,
    onOpen: (ticket) => setForm({ ticket }),
    onPlace: (ticket, assignee, start) => patch(ticket.id, { sprint: sprint.id, assignee, start, ...(ticket.reviewer === assignee && { reviewer: null }) }),
    onSprint: (ticket, id) => patch(ticket.id, { sprint: id, start: null }),
    onBacklog: (ticket) => patch(ticket.id, { sprint: null, assignee: null, start: null }),
    onResize: (ticket, estimate) => patch(ticket.id, { estimate }),
  });

  // A ticket moved to another row by keyboard is a new element there, so give it the focus back.
  const refocus = useRef(null);
  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector(`[data-ticket="${CSS.escape(refocus.current)}"]`)?.focus();
    refocus.current = null;
  }, [state]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target.closest?.('input, textarea, select, dialog');
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && state.canUndo) {
        e.preventDefault();
        run(api.undo);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [run, state.canUndo]);

  const actions = {
    startMove,
    startResize,
    story(key) {
      const story = state.stories.find((s) => s.key === key);
      return story ? { color: story.color, label: `${story.key} · ${story.title}` } : { color: 'gray', label: 'No story' };
    },
    openReviewer(ticket, anchor) {
      const pick = (id, content) => ({ key: id ?? 'none', content, onPick: () => patch(ticket.id, { reviewer: id }) });
      setMenu({
        anchor,
        title: `Code reviewer for ${ticket.key ?? 'new ticket'}`,
        items: [
          ...state.team.filter((m) => m.id !== ticket.assignee).map((m) => pick(m.id, <><Avatar member={m} />{m.name}{m.id === ticket.reviewer && ' ✓'}</>)),
          ...(ticket.reviewer ? [pick(null, 'No reviewer')] : []),
        ],
      });
    },
    openDay(member, day, e) {
      const box = e.currentTarget.getBoundingClientRect();
      const anchor = e.detail ? { left: box.left, right: box.right, top: e.clientY, bottom: e.clientY } : box; // detail 0: keyboard
      const now = cal.offAt(member.id, day);
      const mark = (kind, content) => ({ key: content, content, onPick: () => run(() => api.dayOff(member.id, cal.dates[day], kind)) });
      setMenu({
        anchor,
        title: `${member.name}, ${dayName(cal.days[day])}`,
        items: [
          !now && { key: 'new', content: 'New ticket here', onPick: () => setForm({ preset: { assignee: member.id, start: day } }) },
          now !== 'off' && mark('off', 'Day off'),
          now !== 'shift' && mark('shift', 'Shift'),
          now && mark(null, 'Available'),
        ].filter(Boolean),
      });
    },
    toggleHoliday(date) {
      const everyone = state.team.every((m) => state.off[`${m.id}|${date}`]);
      run(() => api.holiday(date, !everyone));
    },
    cardKey(e, ticket) {
      if (e.key === 'Enter') { e.preventDefault(); setForm({ ticket }); return; }
      if (ticket.start == null) return;
      const change = (fields) => { e.preventDefault(); refocus.current = ticket.id; patch(ticket.id, fields); };
      const side = { ArrowRight: 0.5, ArrowLeft: -0.5 }[e.key];
      const row = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (side && e.shiftKey) change({ estimate: Math.max(0.5, ticket.estimate + side) });
      else if (side) change({ start: Math.max(0, Math.min(N - 0.5, ticket.start + side)) });
      else if (row) {
        const next = state.team[state.team.findIndex((m) => m.id === ticket.assignee) + row];
        if (next) change({ assignee: next.id, ...(ticket.reviewer === next.id && { reviewer: null }) });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        patch(ticket.id, { sprint: null, assignee: null, start: null });
      }
    },
  };

  function save(fields) {
    const { ticket } = form;
    setForm(null);
    run(() => (ticket ? api.patchTicket(ticket.id, fields) : api.createTicket(fields)));
  }

  async function push(version, fields) {
    setPushing(false);
    const next = await run(() => api.push(version, fields));
    if (next?.failed.length) setFailed(next.failed);
  }

  const unfinished = state.tickets.some((t) => t.sprint === sprint.id && t.status !== 'Done');
  const count = state.changes.length;
  const shared = { planner, sprint, cal, drag, actions };

  return (
    <>
      <header>
        <h1>Sprint planner</h1>
        <div className="acts">
          <button onClick={() => setForm({ preset: {} })}>New ticket</button>
          <button disabled={!state.canUndo} title="Undo (Ctrl+Z)" onClick={() => run(api.undo)}>Undo</button>
          {active
            ? <button disabled={!unfinished || !state.sprints.some((s) => s.state === 'future')} onClick={() => run(() => api.carry(sprint.id))}>Move unfinished to next sprint</button>
            : <button title="Put all tickets back in the backlog" onClick={() => run(() => api.clear(sprint.id))}>Clear grid</button>}
          <button className="primary" disabled={!count} onClick={() => setPushing(true)}>{count ? `Push ${count} to Jira…` : 'In sync with Jira'}</button>
        </div>
      </header>

      <nav id="tabs" aria-label="Jira sprints">
        {state.sprints.map((s) => (
          <button key={s.id} data-sprint={s.id} aria-pressed={s.id === sprint.id} className={drag?.target?.sprint === s.id ? 'over' : ''} onClick={() => setPicked(s.id)}>
            {s.name}<small>{s.state === 'active' ? 'Active' : 'Upcoming'}, {sprintRange(s)}</small>
          </button>
        ))}
        <span className="spacer" />
        <button aria-pressed={!retro} onClick={() => setRetro(false)}>Plan<small>Table and backlog</small></button>
        <button aria-pressed={retro} disabled={sprint.state === 'future'} title={sprint.state === 'future' ? 'Opens when the sprint starts' : undefined} onClick={() => setRetro(true)}>Retro<small>Plan and result</small></button>
      </nav>

      {retro
        ? <Retro {...shared} onOpen={(ticket) => setForm({ ticket })} onError={planner.report} />
        : <main><PlanGrid {...shared} /><Backlog {...shared} /></main>}

      {drag?.moved && (
        <TicketCard ghost ticket={drag.ticket} team={state.team} color={actions.story(drag.ticket.story).color} style={{ width: drag.width, transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)` }} />
      )}
      {menu && <Popover key={menu.title} {...menu} onClose={closeMenu} />}
      {form && (
        <TicketForm
          state={state} sprint={sprint} cal={cal} retro={retro} ticket={form.ticket} preset={form.preset} onSave={save} onClose={() => setForm(null)}
          onDelete={() => { setForm(null); run(() => api.deleteTicket(form.ticket.id)); }}
        />
      )}
      {pushing && <PushDialog state={state} onPush={push} onClose={() => setPushing(false)} />}
      {failed && (
        <div className="error" role="alert">
          Jira refused {failed.length} ticket{failed.length > 1 && 's'}: {failed[0].error}
          <button onClick={() => setFailed(null)}>OK</button>
        </div>
      )}
    </>
  );
}
