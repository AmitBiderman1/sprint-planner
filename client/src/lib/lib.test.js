import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retroRows, segments } from './retro.js';
import { duration, layoutRow, makeCalendar, ymd } from './schedule.js';

const sprint = { id: 's1', start: '2026-12-13' };
const cal = (off = {}) => makeCalendar(sprint, off);
const after = new Date('2026-12-25T12:00:00');

test('a sprint has ten days, Sunday to Thursday', () => {
  assert.deepEqual([ymd(cal().days[4]), ymd(cal().days[5]), ymd(cal().days[9])], ['2026-12-17', '2026-12-20', '2026-12-24']);
});

test('durations', () => assert.deepEqual([0, 0.5, 1, 2.5].map(duration), ['0d', '4h', '1d', '2d 4h']));

test('tickets stretch over days off without growing', () => {
  const c = cal({ 'a|2026-12-14': 'off' });
  assert.equal(c.end('a', 0, 3), 4);
  assert.equal(c.work('a', 0, 4), 3);
  assert.equal(c.first('a', 1), 2);
  assert.equal(c.end('b', 0, 3), 3);
});

test('overlapping tickets mark the day', () => {
  const t = (id, start, estimate, story) => ({ id, start, estimate, story });
  const { clashes, bars } = layoutRow('a', [t(1, 0, 2, 'x'), t(2, 1, 1, 'y'), t(3, 3, 0.5, 'x'), t(4, 3.5, 0.5, 'y')], cal());
  assert.deepEqual(clashes.map(Number), [0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.notEqual(bars[0].top, bars[1].top);
});

test('blocked and released more than once', () => {
  const h = [[1, 'In progress'], [3, 'Blocked'], [5, 'In progress'], [6, 'Done']].map(([day, status]) => ({ day, status }));
  assert.deepEqual(segments(h, 10).map((s) => [s.status, s.from, s.to]), [['In progress', 1, 3], ['Blocked', 3, 5], ['In progress', 5, 7]]);
});

function result(plan, history, status, sprintId = 's1') {
  const ticket = { id: 't', key: 'K-1', title: 'T', sprint: sprintId, assignee: 'a', start: 0, estimate: 2, status };
  const state = { tickets: [ticket], baselines: { s1: plan ? { t: { ...ticket, ...plan } } : {} }, history: { s1: { t: history.map(([day, s]) => ({ day, status: s })) } } };
  return retroRows(state, sprint, cal(), after)[0];
}

test('results', () => {
  const run = (end) => [[0, 'In progress'], [end, 'Done']];
  assert.equal(result({}, run(1), 'Done').result, 'ok');
  assert.equal(result({}, run(2), 'Done').result, 'late');
  assert.deepEqual([result({}, run(0), 'Done').result, result({}, run(0), 'Done').freed], ['early', 1]);
  assert.equal(result({ estimate: 1.5 }, run(1), 'Done').result, 'ok');
  assert.equal(result({}, [[0, 'In progress']], 'In progress').result, 'unfinished');
  assert.equal(result({}, [], 'To do').result, 'idle');
  assert.equal(result(null, run(1), 'Done').result, 'added');
});

test('a ticket finished in a later sprint is still unfinished in this one', () => {
  assert.equal(result({}, [[0, 'In progress']], 'Done', 's2').result, 'unfinished');
});

test('blocked days are not work', () => {
  const r = result({}, [[0, 'In progress'], [2, 'Blocked'], [4, 'In progress'], [4, 'Done']], 'Done');
  assert.deepEqual([r.worked, r.blocked, r.blocks], [3, 2, 1]);
});
