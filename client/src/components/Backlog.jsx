import TicketCard from './TicketCard.jsx';

export default function Backlog({ planner, sprint, drag, actions }) {
  const { tickets, stories, team } = planner.state;
  const group = (key, color, name, title, list) => ({ key, color, name, title, list });
  const groups = [
    group('unplaced', 'gray', 'In this sprint', 'needs a day', tickets.filter((t) => t.sprint === sprint.id && t.start == null)),
    ...stories.map((s) => group(s.key, s.color, s.key, s.title, tickets.filter((t) => !t.sprint && t.story === s.key))),
    group('none', 'gray', 'No story', '', tickets.filter((t) => !t.sprint && !t.story)),
  ].filter((g) => g.list.length);

  return (
    <aside id="backlog" aria-label="Backlog" className={drag?.target?.backlog ? 'over' : ''}>
      <h2>Backlog</h2>
      <div id="bl">
        {groups.map((g) => (
          <div key={g.key} className={`sg ${g.color}`}>
            <h3>{g.name} <span>{g.title}</span></h3>
            {g.list.map((ticket) => (
              <TicketCard
                key={ticket.id} ticket={ticket} team={team} color={actions.story(ticket.story).color}
                dragging={drag?.moved && drag.ticket.id === ticket.id} onReviewer={actions.openReviewer}
                onMoveStart={(e) => actions.startMove(e, ticket)} onKeyDown={(e) => actions.cardKey(e, ticket)}
              />
            ))}
          </div>
        ))}
        {!groups.length && <p className="empty">Backlog is empty. Drag a ticket here to take it out of the sprint.</p>}
      </div>
    </aside>
  );
}
