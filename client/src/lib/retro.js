import { N, lanes, ymd } from './schedule.js';

export const STATUSES = ['To do', 'Blocked', 'In progress', 'In CR', 'Done'];
const isOpen = (status) => status !== 'To do' && status !== 'Done';

export const RESULTS = {
  early: { label: 'Done early', color: '--early' },
  ok: { label: 'Done on time', color: '--ok' },
  late: { label: 'Done late', color: '--late' },
  unfinished: { label: 'Not finished', color: '--red' },
  idle: { label: 'Not started', color: '--red' },
  added: { label: 'Added mid-sprint', color: '--blue' },
};
const ORDER = Object.keys(RESULTS);

/** A ticket's status changes in a sprint. An open ticket with no record counts as open since day one. */
export function historyOf(state, sprintId, ticket) {
  const saved = state.history[sprintId]?.[ticket.id];
  if (saved?.length) return saved;
  return ticket.sprint === sprintId && isOpen(ticket.status) ? [{ day: 0, status: ticket.status }] : [];
}

/** Stretches of blocked, in progress and in CR. A status holds until the next one; Done counts to the end of its day. */
export function segments(history, now) {
  return history.map((change, i) => {
    const next = history[i + 1];
    const to = next ? next.day + (next.status === 'Done' ? 1 : 0) : Math.max(now, change.day + 1);
    return { status: change.status, from: change.day, to: Math.max(change.day, to) };
  }).filter((s) => isOpen(s.status));
}

/** One row per ticket that was planned for the sprint or worked on in it. */
export function retroRows(state, sprint, cal, today = new Date()) {
  const baseline = state.baselines[sprint.id] ?? {};
  const history = state.history[sprint.id] ?? {};
  const now = cal.dates.filter((d) => d <= ymd(today)).length;
  const tickets = new Map(state.tickets.map((t) => [t.id, t]));
  const here = state.tickets.filter((t) => t.sprint === sprint.id && t.start != null).map((t) => t.id);

  const rows = [...new Set([...Object.keys(baseline), ...Object.keys(history), ...here])].map((id) => {
    const ticket = tickets.get(id);
    const plan = baseline[id];
    const stayed = ticket?.sprint === sprint.id;
    const who = (stayed && ticket.assignee) || plan?.assignee || ticket?.assignee;
    if (!who) return null;
    const done = stayed && ticket.status === 'Done';
    const row = { id, ticket, plan, who, done, key: ticket?.key ?? plan?.key ?? 'New', title: ticket?.title ?? plan.title };

    if (plan?.start != null) {
      row.planFrom = cal.first(plan.assignee, plan.start);
      row.planTo = cal.end(plan.assignee, row.planFrom, plan.estimate);
    }
    const changes = ticket ? historyOf(state, sprint.id, ticket) : history[id] ?? [];
    const parts = segments(changes, now);
    if (parts.length) {
      const last = changes.at(-1);
      const days = (test) => parts.filter(test).reduce((sum, p) => sum + cal.work(who, p.from, p.to), 0);
      Object.assign(row, {
        parts,
        from: parts[0].from,
        to: last.status === 'Done' ? last.day + 1 : parts.at(-1).to,
        worked: days((p) => p.status !== 'Blocked'),
        blocked: days((p) => p.status === 'Blocked'),
        review: days((p) => p.status === 'In CR'),
        blocks: changes.filter((c) => c.status === 'Blocked').length,
      });
    }

    // Finish days are whole days, so half a planned day counts as that day.
    const due = row.planTo == null ? null : Math.ceil(row.planTo);
    row.result = !plan ? 'added' : !done ? (parts.length ? 'unfinished' : 'idle')
      : row.to == null || due == null || row.to === due ? 'ok' : row.to > due ? 'late' : 'early';
    if (row.result === 'early') {
      row.freed = cal.work(who, row.to, due);
      if (!row.freed) row.result = 'ok';
    }
    return row;
  });
  return rows.filter(Boolean).sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
}

/** One person's retro rows, laid out so that plan and actual of a ticket share a lane. */
export function layoutRetro(rows) {
  return lanes(rows.filter((r) => r.planFrom != null || r.from != null).map((row) => ({
    row,
    from: Math.min(row.planFrom ?? N, row.from ?? N),
    to: Math.max(row.planTo ?? 0, row.to ?? 0),
  })));
}
