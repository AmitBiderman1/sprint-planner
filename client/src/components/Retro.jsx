import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { RESULTS, layoutRetro, retroRows } from '../lib/retro.js';
import { N, duration, shortDate, weekday } from '../lib/schedule.js';
import Avatar from './Avatar.jsx';
import { OffDays, span } from './PlanGrid.jsx';

const LANE = 62;
const total = (rows, pick) => rows.reduce((sum, r) => sum + (pick(r) ?? 0), 0);

/** The dashed plan, and below it one unbroken bar for what happened. */
function Bars({ row, top, onOpen }) {
  const { label, color } = RESULTS[row.result];
  const title = `${row.key} ${row.title}: ${label}${row.freed ? ` by ${duration(row.freed)}` : ''}`;
  const lead = row.parts?.find((p) => p.status !== 'Blocked' && p.to > p.from);
  const length = row.to - row.from;
  return (
    <>
      {row.planFrom != null && (
        <button className={row.result === 'idle' ? 'rb pl miss' : 'rb pl'} title={title} style={{ ...span(row.planFrom, Math.min(row.planTo, N), 2), top }} onClick={onOpen}>
          {row.key}{row.result === 'idle' && ' not started'}
        </button>
      )}
      {row.parts && (
        <button className="rb ac" title={title} aria-label={`${title}. ${row.parts.map((p) => `${p.status} ${duration(p.to - p.from)}`).join(', ')}`} style={{ ...span(row.from, row.to, 2), top: top + 22, '--q': `var(${color})` }} onClick={onOpen}>
          {row.parts.filter((p) => p.to > p.from).map((p) => (
            <span key={`${p.from}-${p.status}`} className={{ Blocked: 'b', 'In CR': 'c' }[p.status]} style={{ left: `${((p.from - row.from) / length) * 100}%`, width: `${((p.to - p.from) / length) * 100}%` }}>
              {p === lead ? `${row.key} ${row.title}` : p.status === 'In progress' ? row.key : p.status}
            </span>
          ))}
        </button>
      )}
    </>
  );
}

function Notes({ sprintId, saved, onKeep, onError }) {
  const [notes, setNotes] = useState({ good: '', bad: '', actions: '', ...saved });
  const unsaved = useRef(null);
  const timer = useRef(0);
  const save = () => {
    clearTimeout(timer.current);
    if (!unsaved.current) return;
    const body = unsaved.current;
    unsaved.current = null;
    onKeep(sprintId, body);
    api.notes(sprintId, body).catch((e) => { unsaved.current ??= body; onError(e.message); });
  };
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);

  const field = (id, label) => (
    <label>{label}
      <textarea
        value={notes[id]} onBlur={save}
        onChange={(e) => {
          const next = { ...notes, [id]: e.target.value };
          setNotes(next);
          unsaved.current = next;
          clearTimeout(timer.current);
          timer.current = setTimeout(save, 500);
        }}
      />
    </label>
  );
  return <div className="notes">{field('good', 'What went well')}{field('bad', 'What to improve')}{field('actions', 'Action items')}</div>;
}

export default function Retro({ planner, sprint, cal, onOpen, onError }) {
  const { state } = planner;
  const rows = retroRows(state, sprint, cal);
  const name = (id) => state.team.find((m) => m.id === id)?.name ?? 'none';
  const difference = (r) => {
    if (!r.plan || r.worked == null) return '—';
    const d = r.worked - r.plan.estimate;
    return d === 0 ? 'Same' : `${d > 0 ? '+' : '-'}${duration(Math.abs(d))}`;
  };

  return (
    <section id="retro">
      <div className="scroll">
        <div className="grid">
          <div className="hrow">
            <div />
            <div className="days">{cal.days.map((d, i) => <div key={i} className={i === 5 ? 'wk' : ''}><b>{weekday(d)}</b>{shortDate(d)}</div>)}</div>
          </div>
          {state.team.map((member) => {
            const mine = rows.filter((r) => r.who === member.id);
            const { placed, count } = layoutRetro(mine);
            const blocked = total(mine, (r) => r.blocked);
            return (
              <div className="row" key={member.id}>
                <div className="who">
                  <Avatar member={member} />
                  <div>
                    <div>{member.name}</div>
                    <div className="cap">Plan {duration(total(mine, (r) => r.plan?.estimate))}, worked {duration(total(mine, (r) => r.worked))}{blocked > 0 && `, blocked ${duration(blocked)}`}</div>
                  </div>
                </div>
                <div className="track wk5" style={{ height: Math.max(64, count * LANE + 4) }}>
                  {placed.map(({ row, lane }) => <Bars key={row.id} row={row} top={8 + lane * LANE} onOpen={() => row.ticket && onOpen(row.ticket)} />)}
                  <OffDays cal={cal} member={member.id} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <h2>Ticket by ticket</h2>
      <table className="stack">
        <thead><tr><th>Ticket</th><th>Who</th><th>Planned</th><th>Worked</th><th>Difference</th><th>Blocked</th><th>In CR</th><th>Result</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td data-l="Ticket"><b>{r.key}</b> {r.title}</td>
              <td data-l="Who">{name(r.who)}</td>
              <td data-l="Planned">{r.plan ? duration(r.plan.estimate) : '—'}</td>
              <td data-l="Worked">{r.worked == null ? '—' : `${duration(r.worked)}${r.done ? '' : ' so far'}`}</td>
              <td data-l="Difference">{difference(r)}</td>
              <td data-l="Blocked">{r.blocks ? `${duration(r.blocked)}, ${r.blocks} time${r.blocks > 1 ? 's' : ''}` : '—'}</td>
              <td data-l="In CR">{r.review ? duration(r.review) : '—'}</td>
              <td data-l="Result" className="res" style={{ '--q': `var(${RESULTS[r.result].color})` }}>
                {RESULTS[r.result].label}{r.freed && ` by ${duration(r.freed)}`}{r.result === 'added' && (r.done ? ', done' : ', not finished')}
              </td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8}>No plan was pushed for this sprint.</td></tr>}
        </tbody>
      </table>

      <h2>Retro notes</h2>
      <Notes key={sprint.id} sprintId={sprint.id} saved={state.notes[sprint.id]} onKeep={planner.keepNotes} onError={onError} />
    </section>
  );
}
