import { useState } from 'react';
import { STATUSES, historyOf } from '../lib/retro.js';
import { N, dayName, workdays, ymd } from '../lib/schedule.js';
import Dialog from './Dialog.jsx';

const BLANK = { title: '', story: null, sprint: null, assignee: null, start: null, estimate: 1, reviewer: null, status: 'To do' };
const text = (v) => (v == null ? '' : String(v));

function Select({ label, value, options, onChange, ...props }) {
  return (
    <label>{label}
      <select value={text(value)} onChange={(e) => onChange(e.target.value || null)} {...props}>
        {options.map(([v, name, disabled]) => <option key={v} value={v} disabled={disabled}>{name}</option>)}
      </select>
    </label>
  );
}

/** Creates a ticket, or edits `ticket`. `preset` fills in a new one. */
export default function TicketForm({ state, sprint, cal, retro, ticket, preset, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => {
    const from = { ...BLANK, ...(ticket ?? { sprint: sprint.id, ...preset }) };
    return { ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, from[k]])), estimate: String(from.estimate) };
  });
  const [log, setLog] = useState(() => (ticket ? historyOf(state, sprint.id, ticket) : []));
  const set = (fields) => setForm((f) => ({ ...f, ...fields }));

  const target = state.sprints.find((s) => s.id === form.sprint);
  const days = target ? workdays(target) : [];
  const people = (blocked) => [['', 'None'], ...state.team.map((m) => [m.id, m.name, m.id === blocked])];
  const showLog = sprint.state !== 'future' && (retro || form.sprint === sprint.id);

  /** Day for a new change: today, or a guess from the plan once the sprint is over. */
  function dayFor(status, changes) {
    const today = ymd(new Date());
    const last = changes.at(-1)?.day;
    if (today <= cal.dates[N - 1]) return Math.max(last ?? 0, cal.dates.filter((d) => d <= today).length - 1, 0);
    const planned = Math.floor(form.start ?? 0);
    if (last == null && status !== 'Done') return planned;
    if (status !== 'Done') return Math.min(N - 1, last + 1);
    const end = Math.ceil(cal.end(form.assignee, changes[0]?.day ?? planned, Number(form.estimate) || 1)) - 1;
    return Math.max(last ?? 0, Math.min(N - 1, end));
  }

  function updateLog(changes) {
    const sorted = [...changes].sort((a, b) => a.day - b.day);
    setLog(sorted);
    set({ status: sorted.at(-1)?.status ?? 'To do' });
  }

  function pickStatus(status) {
    set({ status });
    if (!showLog) return;
    const kept = log.filter((c) => !c.pending); // replace a choice made a moment ago in this form
    if ((kept.at(-1)?.status ?? 'To do') !== status) {
      if (status === 'Done' && !kept.length) kept.push({ day: Math.floor(form.start ?? 0), status: 'In progress', pending: true });
      kept.push({ day: dayFor(status, kept), status, pending: true });
    }
    setLog(kept);
  }

  function addChange() {
    const changes = log.map(({ day, status }) => ({ day, status }));
    const status = changes.at(-1)?.status === 'In progress' ? 'Blocked' : 'In progress';
    updateLog([...changes, { day: dayFor(status, changes), status }]);
  }

  const editChange = (i, fields) => updateLog(log.map((c, n) => (n === i ? { day: c.day, status: c.status, ...fields } : c)));

  function submit(e) {
    e.preventDefault();
    const history = showLog ? { sprint: sprint.id, changes: log.map(({ day, status }) => ({ day, status })) } : undefined;
    onSave({ ...form, title: form.title.trim(), estimate: Number(form.estimate), history });
  }

  const startOptions = [['', 'No day yet'], ...days.map((d, i) => [i, dayName(d)])];
  if (form.start != null && form.start % 1) startOptions.push([form.start, `${dayName(days[Math.floor(form.start)])}, midday`]);

  return (
    <Dialog id="ed" onClose={onClose} aria-labelledby="form-title">
      <form onSubmit={submit}>
        <div className="dh"><h2 id="form-title">{ticket ? ticket.key ?? 'Edit new ticket' : 'New ticket'}</h2></div>
        <div className="ff">
          <label className="w">Title
            <input value={form.title} onChange={(e) => set({ title: e.target.value })} required pattern=".*\S.*" maxLength={200} autoComplete="off" autoFocus={!ticket} />
          </label>
          <Select label="Story" value={form.story} onChange={(story) => set({ story })} options={[['', 'No story'], ...state.stories.map((s) => [s.key, `${s.key} · ${s.title}`])]} />
          <Select
            label="Sprint" value={form.sprint} onChange={(id) => set({ sprint: id, start: null, ...(!id && { assignee: null }) })}
            options={[['', 'Backlog'], ...state.sprints.map((s) => [s.id, `${s.name} (${s.state === 'active' ? 'active' : 'upcoming'})`])]}
          />
          <Select
            label="Assignee" value={form.assignee} disabled={!form.sprint} options={people()}
            onChange={(assignee) => set({ assignee, ...(!assignee && { start: null }), ...(assignee === form.reviewer && { reviewer: null }) })}
          />
          <Select label="Start day" value={form.start} disabled={!form.sprint || !form.assignee} options={startOptions} onChange={(v) => set({ start: v == null ? null : Number(v) })} />
          <label>Estimate in days
            <input type="number" min="0.5" max="30" step={ticket?.estimate % 0.5 ? 'any' : 0.5} required value={form.estimate} onChange={(e) => set({ estimate: e.target.value })} />
          </label>
          <Select label="CR" value={form.reviewer} options={people(form.assignee)} onChange={(reviewer) => set({ reviewer })} />
          <Select label="Status" value={form.status} options={STATUSES.map((s) => [s, s])} onChange={pickStatus} />
          {showLog && (
            <div className="w" role="group" aria-labelledby="log-title">
              <span id="log-title" className="hint">What happened, by day. One line for each status change.</span>
              <div id="e_h">
                {log.map((change, i) => (
                  <div key={i}>
                    <select aria-label={`Day of change ${i + 1}`} value={change.day} onChange={(e) => editChange(i, { day: Number(e.target.value) })}>
                      {cal.days.map((d, n) => <option key={n} value={n}>{dayName(d)}</option>)}
                    </select>
                    <select aria-label={`Status of change ${i + 1}`} value={change.status} onChange={(e) => editChange(i, { status: e.target.value })}>
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    <button type="button" aria-label={`Remove change ${i + 1}`} onClick={() => updateLog(log.filter((_, n) => n !== i))}>×</button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={addChange}>Add a change</button>
            </div>
          )}
        </div>
        <div className="df">
          {ticket && !ticket.key && <button type="button" onClick={onDelete}>Delete</button>}
          <span className="spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary">{ticket ? 'Save' : 'Add ticket'}</button>
        </div>
      </form>
    </Dialog>
  );
}
