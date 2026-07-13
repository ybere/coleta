import { Navigate, type RouteObject } from 'react-router-dom'
import { LocalitiesList } from './features/localities/LocalitiesList'
import { ProducerFormPage } from './features/producers/ProducerFormPage'
import { ProducersList } from './features/producers/ProducersList'
import { InviteForm } from './features/team/InviteForm'
import { MemberDetail } from './features/team/MemberDetail'
import { TeamList } from './features/team/TeamList'

export const appRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/producers" replace /> },
  { path: '/producers', element: <ProducersList /> },
  { path: '/producers/new', element: <ProducerFormPage /> },
  { path: '/producers/:id', element: <ProducerFormPage /> },
  { path: '/localities', element: <LocalitiesList /> },
  { path: '/team', element: <TeamList /> },
  { path: '/team/new', element: <InviteForm /> },
  { path: '/team/:membershipId', element: <MemberDetail /> },
]
