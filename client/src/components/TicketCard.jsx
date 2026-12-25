import { duration } from '../lib/schedule.js';
import { initials } from './Avatar.jsx';

export default function TicketCard({
  ticket, color, team, estimate = ticket.estimate, over, dragging, ghost, style, onMoveStart, onResizeStart, onReviewer, onKeyDown,
}) {
  const reviewer = team.find((m) => m.id === ticket.reviewer);
  const open = !['To do', 'Done'].includes(ticket.status);
  const classes = ['t', color, over && 'over', dragging && 'dragging', ghost && 'ghost',
    ticket.status === 'Done' && 'done', ticket.status === 'Blocked' && 'blk'].filter(Boolean).join(' ');
  return (
    <div
      className={classes} style={style} data-ticket={ghost ? undefined : ticket.id} tabIndex={ghost ? undefined : 0}
      title={`${ticket.key ?? 'New'} ${ticket.title}`} onPointerDown={onMoveStart} onKeyDown={onKeyDown}
    >
      <span className="k">{ticket.key ?? 'New'}{open && <> <i>{ticket.status}</i></>}</span>
      <span className="s">{ticket.title}</span>
      <span className="e">{duration(estimate)}</span>
      <button
        className={reviewer ? 'cr' : 'cr none'} style={reviewer && { '--a': reviewer.color }} tabIndex={ghost ? -1 : 0}
        title={reviewer ? `CR: ${reviewer.name}` : 'Pick a CR'} aria-label={`Code reviewer: ${reviewer?.name ?? 'none'}`}
        onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => onReviewer(ticket, e.currentTarget.getBoundingClientRect())}
      >
        {reviewer ? initials(reviewer.name) : '+'}
      </button>
      {onResizeStart && <div className="rz" onPointerDown={onResizeStart} />}
    </div>
  );
}
