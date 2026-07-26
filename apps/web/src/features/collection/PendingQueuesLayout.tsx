import { NavLink, Outlet } from 'react-router-dom'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive
    ? 'rounded-pill bg-muted px-3 py-1 font-medium text-sm'
    : 'rounded-pill px-3 py-1 text-muted-foreground text-sm'

/**
 * Pendências holds the two sibling queues — conflicts and loose collections — as tabs, so each is
 * one click from the other and neither depends on a typed URL. The nav's "Pendências" link lands on
 * conflicts; this layout is what makes the loose queue reachable at all.
 */
export function PendingQueuesLayout() {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Pendências" className="flex gap-2">
        <NavLink to="/pendencias/conflitos" className={tabClass}>
          Conflitos
        </NavLink>
        <NavLink to="/pendencias/avulsas" className={tabClass}>
          Avulsas
        </NavLink>
      </nav>
      <Outlet />
    </div>
  )
}
