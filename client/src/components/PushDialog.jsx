import { useState } from 'react';
import { duration } from '../lib/schedule.js';
import Dialog from './Dialog.jsx';

const GROUPS = [
  ['new', 'New tickets'], ['sprint', 'Sprint'], ['assignee', 'Assignee'], ['estimate', 'Original estimate'],
  ['reviewer', 'Reviewer field'], ['details', 'Title, story, status'],
];
const groupOf = (field) => (['title', 'story', 'status'].includes(field) ? 'details' : field);

export default function PushDialog({ state, onPush, onClose }) {
  const [version] = useState(state.version); // the server refuses the push if the plan changed since
  const [picked, setPicked] = useState(() => new Set(GROUPS.map(([id]) => id)));
  const toggle = (id) => setPicked((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; });

  const person = (id) => state.team.find((m) => m.id === id)?.name ?? 'none';
  const sprintName = (id) => state.sprints.find((s) => s.id === id)?.name ?? 'Backlog';
  const describe = (field, [before, after]) => ({
    title: () => 'New title',
    story: () => `Story: ${before ?? 'none'} → ${after ?? 'none'}`,
    status: () => `Status: ${before} → ${after}`,
    sprint: () => `Sprint: ${sprintName(before)} → ${sprintName(after)}`,
    assignee: () => `Assignee: ${person(before)} → ${person(after)}`,
    estimate: () => `Estimate: ${duration(before)} → ${duration(after)}`,
    reviewer: () => `CR: ${person(before)} → ${person(after)}`,
  })[field]();

  const rows = state.changes.map((change) => {
    const ticket = state.tickets.find((t) => t.id === change.ticket);
    const fields = Object.entries(change.fields).filter(([f]) => picked.has(groupOf(f)));
    const lines = change.new ? (picked.has('new') ? [`Create ticket in ${sprintName(ticket.sprint)}`] : []) : fields.map(([f, v]) => describe(f, v));
    const rebases = fields.some(([f]) => f === 'estimate') && state.sprints.find((s) => s.id === ticket.sprint)?.state === 'active';
    return { ticket, lines, rebases };
  }).filter((r) => r.lines.length);

  return (
    <Dialog onClose={onClose} aria-labelledby="push-title">
      <div className="dh"><h2 id="push-title">Push plan to demo Jira</h2></div>
      <div className="opts">
        {GROUPS.map(([id, label]) => <label key={id}><input type="checkbox" checked={picked.has(id)} onChange={() => toggle(id)} /> {label}</label>)}
      </div>
      <div className="db">
        <table className="stack">
          <thead><tr><th>Ticket</th><th>Assignee</th><th>Estimate</th><th>CR</th><th>Change in Jira</th></tr></thead>
          <tbody>
            {rows.map(({ ticket, lines }) => (
              <tr key={ticket.id}>
                <td data-l="Ticket"><b>{ticket.key ?? 'New'}</b> {ticket.title}</td>
                <td data-l="Assignee">{person(ticket.assignee)}</td>
                <td data-l="Estimate">{duration(ticket.estimate)}</td>
                <td data-l="CR">{person(ticket.reviewer)}</td>
                <td data-l="Change in Jira">{lines.map((line) => <div key={line}>{line}</div>)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5}>Nothing to push.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="df">
        <p className="warn">
          {rows.length} ticket{rows.length !== 1 && 's'} will change in the demo Jira.
          {rows.some((r) => r.rebases) && ' Careful: an original estimate in the active sprint changes, which rewrites its baseline.'}
        </p>
        <button onClick={onClose}>Close</button>
        <button className="primary" disabled={!rows.length} onClick={() => onPush(version, [...picked])}>Push</button>
      </div>
    </Dialog>
  );
}
