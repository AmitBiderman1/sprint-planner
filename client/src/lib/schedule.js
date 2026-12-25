// Days of a sprint and how tickets lie on them. A position is a day index: 2.5 is the middle of the third day.

export const N = 10; // working days in a sprint
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EPS = 1e-6;

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const weekday = (d) => WEEKDAYS[d.getDay()];
export const shortDate = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
export const dayName = (d) => `${weekday(d)} ${shortDate(d)}`;
export const snap = (v) => Math.round(v * 2) / 2;
export const pct = (v) => (v / N) * 100;

/** 2.5 → "2d 4h", with 8 hours in a day. */
export function duration(days) {
  const whole = Math.floor(days + EPS);
  const hours = Math.round((days - whole) * 8);
  return [whole && `${whole}d`, hours && `${hours}h`].filter(Boolean).join(' ') || '0d';
}

/** The sprint's working days, Sunday to Thursday. */
export function workdays(sprint) {
  const day = new Date(`${sprint.start}T00:00:00`);
  const out = [];
  while (out.length < N) {
    if (day.getDay() < 5) out.push(new Date(day));
    day.setDate(day.getDate() + 1);
  }
  return out;
}

export function sprintRange(sprint) {
  const days = workdays(sprint);
  return `${shortDate(days[0])} to ${shortDate(days[N - 1])}`;
}

/** Availability in one sprint. `off` maps "member|date" to "off" or "shift". Tickets stretch over those days. */
export function makeCalendar(sprint, off) {
  const days = workdays(sprint);
  const dates = days.map(ymd);
  const offAt = (member, i) => (i >= 0 && i < N ? off[`${member}|${dates[i]}`] : undefined);
  return {
    days,
    dates,
    offAt,
    /** The first available position from `start` on. */
    first(member, start) {
      let p = start;
      while (p < N && offAt(member, Math.floor(p))) p = Math.floor(p) + 1;
      return p < N ? p : start;
    },
    /** Where `work` days of work that begin at `start` end. */
    end(member, start, work) {
      let p = start;
      let left = work;
      while (left > EPS) {
        const day = Math.floor(p);
        if (offAt(member, day)) {
          p = day + 1;
          continue;
        }
        const step = Math.min(left, day + 1 - p);
        p += step;
        left -= step;
      }
      return p;
    },
    /** Available days between two positions. */
    work(member, from, to) {
      let total = 0;
      let p = from;
      while (p < to - EPS) {
        const day = Math.floor(p);
        const step = Math.min(to, day + 1) - p;
        if (!offAt(member, day)) total += step;
        p += step;
      }
      return total;
    },
  };
}

/** Puts each item in the first lane that is free at its start. Items need `from` and `to`. */
function lanes(items) {
  const ends = [];
  const placed = [...items].sort((a, b) => a.from - b.from).map((item) => {
    let lane = ends.findIndex((end) => end <= item.from + EPS);
    if (lane < 0) lane = ends.length;
    ends[lane] = item.to;
    return { ...item, lane };
  });
  return { placed, count: ends.length };
}
export { lanes };

export const CARD = 44;
const HEAD = 18;

/** One person's row: tickets grouped into story bars, bars stacked where they overlap. */
export function layoutRow(member, tickets, cal) {
  const byStory = new Map();
  for (const ticket of tickets) {
    const from = cal.first(member, ticket.start);
    const item = { ticket, from, to: cal.end(member, from, ticket.estimate) };
    byStory.set(ticket.story, [...(byStory.get(ticket.story) ?? []), item]);
  }
  const bars = [...byStory].map(([story, items]) => {
    const { placed, count } = lanes(items);
    return {
      story,
      items: placed,
      from: Math.min(...items.map((i) => i.from)),
      to: Math.max(...items.map((i) => i.to)),
      height: HEAD + count * CARD + (count - 1) * 4 + 6,
    };
  }).sort((a, b) => a.from - b.from);

  const done = [];
  for (const bar of bars) {
    const free = (y) => !done.some((o) => o.from < bar.to && bar.from < o.to && o.top < y + bar.height && y < o.top + o.height);
    bar.top = [0, ...done.map((o) => o.top + o.height + 6)].sort((a, b) => a - b).find(free);
    bar.items = bar.items.map((i) => ({ ...i, top: bar.top + HEAD + i.lane * (CARD + 4) }));
    done.push(bar);
  }
  const items = bars.flatMap((b) => b.items);
  const clashes = Array.from({ length: N }, (_, day) => !cal.offAt(member, day) && items.some((a, x) => items.some((b, y) =>
    y > x && Math.min(a.to, b.to, day + 1) - Math.max(a.from, b.from, day) > EPS)));
  return { bars, clashes, height: Math.max(64, ...bars.map((b) => b.top + b.height + 8)) };
}
