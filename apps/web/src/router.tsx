import { Navigate, type RouteObject } from 'react-router-dom'
import { LocalitiesList } from './features/localities/LocalitiesList'
import { ProducersList } from './features/producers/ProducersList'

export const appRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/producers" replace /> },
  { path: '/producers', element: <ProducersList /> },
  { path: '/localities', element: <LocalitiesList /> },
]
