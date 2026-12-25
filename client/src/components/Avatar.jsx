export const initials = (name) => name.slice(0, 2).toUpperCase();

export default function Avatar({ member }) {
  return <span className="av" style={{ '--a': member.color }} aria-hidden="true">{initials(member.name)}</span>;
}
