import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { RouteFormPage } from './RouteFormPage'

const create = vi.fn()
const describeRoute = vi.fn()
const composeLocalities = vi.fn()
const configureQuality = vi.fn()
const editor = vi.fn()
const sdk = {
  routes: { create, describe: describeRoute, composeLocalities, configureQuality, editor },
}

const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const DRIVER_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
const LOC_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aaa'

beforeEach(() => {
  for (const fn of [create, describeRoute, composeLocalities, configureQuality]) {
    fn.mockReset().mockResolvedValue({ status: 'accepted', id: ROUTE_ID })
  }
  editor.mockReset().mockResolvedValue({
    weekday_options: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    available_drivers: [
      { id: DRIVER_A, name: 'Antônio Silva' },
      { id: DRIVER_B, name: 'Carla Nunes' },
    ],
    localities: [{ id: LOC_A, name: 'Vale Verde', producers_count: 8 }],
  })
})

describe('RouteFormPage (creation mode)', () => {
  it('creates with the first available driver when the driver select is left untouched', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RouteFormPage />, { sdk })

    // The page must block on the editor query even without an :id, so the form only mounts
    // once the drivers universe has arrived — otherwise the lazy driver_id freezes at ''.
    await screen.findByRole('heading', { name: 'Nova rota' })

    await user.type(screen.getByLabelText('Nome'), 'Rota Norte')
    await user.click(screen.getByRole('checkbox', { name: /Vale Verde/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))

    await waitFor(() => {
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ driver_id: DRIVER_A }))
    })
  })
})
