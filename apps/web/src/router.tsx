import { Navigate, type RouteObject } from 'react-router-dom'
import { ConflictsQueue } from './features/collection/ConflictsQueue'
import { LooseEntriesQueue } from './features/collection/LooseEntriesQueue'
import { PendingQueuesLayout } from './features/collection/PendingQueuesLayout'
import { RunDetail } from './features/collection/RunDetail'
import { RunsList } from './features/collection/RunsList'
import { LocalitiesList } from './features/localities/LocalitiesList'
import { ProducerFormPage } from './features/producers/ProducerFormPage'
import { ProducersList } from './features/producers/ProducersList'
import { ProfilePage } from './features/profile/ProfilePage'
import { RouteDetail } from './features/routes/RouteDetail'
import { RouteFormPage } from './features/routes/RouteFormPage'
import { RoutesList } from './features/routes/RoutesList'
import { InviteForm } from './features/team/InviteForm'
import { MemberDetail } from './features/team/MemberDetail'
import { TeamList } from './features/team/TeamList'

export const appRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/producers" replace /> },
  { path: '/producers', element: <ProducersList /> },
  { path: '/producers/new', element: <ProducerFormPage /> },
  { path: '/producers/:id', element: <ProducerFormPage /> },
  { path: '/localities', element: <LocalitiesList /> },
  { path: '/routes', element: <RoutesList /> },
  { path: '/routes/new', element: <RouteFormPage /> },
  { path: '/routes/:id', element: <RouteDetail /> },
  { path: '/routes/:id/edit', element: <RouteFormPage /> },
  { path: '/collection', element: <RunsList /> },
  { path: '/collection/runs/:id', element: <RunDetail /> },
  {
    path: '/pendencias',
    element: <PendingQueuesLayout />,
    children: [
      { index: true, element: <Navigate to="/pendencias/conflitos" replace /> },
      { path: 'conflitos', element: <ConflictsQueue /> },
      { path: 'avulsas', element: <LooseEntriesQueue /> },
    ],
  },
  { path: '/team', element: <TeamList /> },
  { path: '/team/new', element: <InviteForm /> },
  { path: '/team/:membershipId', element: <MemberDetail /> },
  { path: '/profile', element: <ProfilePage /> },
]
