import { CARD, N, dayName, duration, layoutRow, pct, shortDate, weekday, ymd } from '../lib/schedule.js';
import Avatar from './Avatar.jsx';
import TicketCard from './TicketCard.jsx';

const OFF_LABEL = { off: 'Off', shift: 'Shift' };
export const span = (from, to, gap = 3) => ({ left: `calc(${pct(from)}% + ${gap}px)`, width: `calc(${pct(to - from)}% - ${gap * 2}px)` });

export function OffDays({ cal, member }) {
  return cal.days.map((_, i) => cal.offAt(member, i) && (
    <div key={i} className="offv" style={{ left: `${pct(i)}%` }}><span>{OFF_LABEL[cal.offAt(member, i)]}</span></div>
  ));
}

function Row({ member, planner, cal, sprint, drag, actions }) {
  const { state } = planner;
  const tickets = state.tickets.filter((t) => t.sprint === sprint.id && t.assignee === member.id && t.start != null);
  const { bars, clashes, height } = layoutRow(member.id, tickets, cal);
  const used = tickets.reduce((sum, t) => sum + t.estimate, 0);
  const capacity = cal.work(member.id, 0, N);
  const reviews = state.tickets.filter((t) => t.sprint === sprint.id && t.reviewer === member.id).length;
  const target = drag?.target?.member === member.id ? drag.target : null;

  return (
    <div className="row">
      <div className={used > capacity ? 'who full' : 'who'}>
        <Avatar member={member} />
        <div className="spacer">
          <div>{member.name}</div>
          <div className="cap">{duration(used)} of {capacity}d{reviews > 0 && `, ${reviews} CR`}</div>
          <div className="bar"><i style={{ width: `${Math.min(100, capacity ? (used / capacity) * 100 : used ? 100 : 0)}%` }} /></div>
        </div>
      </div>
      <div className="track wk5" data-member={member.id} style={{ height }}>
        {cal.days.map((day, i) => {
          const off = OFF_LABEL[cal.offAt(member.id, i)];
          return (
            <button
              key={i} className={clashes[i] ? 'cell clash' : 'cell'} style={{ left: `${pct(i)}%` }}
              title={clashes[i] ? 'Two tickets at the same time' : off ?? 'Add a ticket or mark a day off'}
              aria-label={`${member.name}, ${dayName(day)}: ${off ?? (clashes[i] ? 'overlapping tickets' : 'available')}`}
              onClick={(e) => actions.openDay(member, i, e)}
            />
          );
        })}
        {bars.map((bar) => {
          const story = actions.story(bar.story);
          return (
            <div key={bar.story ?? 'none'} className={`story ${story.color}`} style={{ left: `${pct(bar.from)}%`, width: `${pct(Math.min(bar.to, N) - bar.from)}%`, top: bar.top, height: bar.height }}>
              <span>{story.label}</span>
            </div>
          );
        })}
        {bars.flatMap((bar) => bar.items).map((item) => {
          const { ticket, from, top } = item;
          const resizing = drag?.mode === 'resize' && drag.ticket.id === ticket.id;
          const to = resizing ? cal.end(member.id, from, drag.estimate) : item.to;
          return (
            <TicketCard
              key={ticket.id} ticket={ticket} team={state.team} color={actions.story(ticket.story).color} over={to > N}
              estimate={resizing ? drag.estimate : ticket.estimate} dragging={drag?.moved && drag.ticket.id === ticket.id}
              style={{ ...span(from, to), top }} onReviewer={actions.openReviewer}
              onMoveStart={(e) => actions.startMove(e, ticket)} onResizeStart={(e) => actions.startResize(e, item)}
              onKeyDown={(e) => actions.cardKey(e, ticket)}
            />
          );
        })}
        {target && <div className="ph" style={{ ...span(target.start, cal.end(member.id, target.start, drag.ticket.estimate)), top: Math.max(0, height - CARD - 6) }} />}
        <OffDays cal={cal} member={member.id} />
      </div>
    </div>
  );
}

export default function PlanGrid(props) {
  const { cal, planner, actions } = props;
  const today = ymd(new Date());
  return (
    <section id="gridwrap" className="scroll">
      <div className="grid">
        <div className="hrow">
          <div />
          <div className="days">
            {cal.days.map((day, i) => (
              <button key={i} title="Holiday for everyone" className={[i === 5 && 'wk', cal.dates[i] === today && 'now'].filter(Boolean).join(' ')} onClick={() => actions.toggleHoliday(cal.dates[i])}>
                <b>{weekday(day)}</b>{shortDate(day)}
              </button>
            ))}
          </div>
        </div>
        {planner.state.team.map((member) => <Row key={member.id} member={member} {...props} />)}
      </div>
    </section>
  );
}
