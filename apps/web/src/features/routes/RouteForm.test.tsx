import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import type { RouteFormValues } from './diff'
import { RouteForm } from './RouteForm'

const create = vi.fn()
const describeRoute = vi.fn()
const composeLocalities = vi.fn()
const configureQuality = vi.fn()
const sdk = { routes: { create, describe: describeRoute, composeLocalities, configureQuality } }

const ROUTE_ID = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a01'
const DRIVER_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a02'
const DRIVER_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5a03'
const LOC_A = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5aaa'
const LOC_B = '018f3e2a-aaaa-7b4e-89ab-1c2d3e4f5abb'

const original: RouteFormValues = {
  id: ROUTE_ID,
  name: 'Rota Sul',
  weekday: 'tuesday',
  driver_id: DRIVER_A,
  substitute_driver_id: null,
  locality_ids: [LOC_A],
  tests: [
    { type: 'temperature', enabled: false, evidence: 'none' },
    { type: 'alizarol', enabled: false, evidence: 'none' },
    { type: 'ph', enabled: false, evidence: 'none' },
  ],
}

const drivers = [
  { id: DRIVER_A, name: 'Antônio Silva' },
  { id: DRIVER_B, name: 'Carla Nunes' },
]
const localities = [
  { id: LOC_A, name: 'Vale Verde', producers_count: 8 },
  { id: LOC_B, name: 'Serra Azul', producers_count: 6 },
]

beforeEach(() => {
  for (const fn of [create, describeRoute, composeLocalities, configureQuality]) {
    fn.mockReset().mockResolvedValue({ status: 'accepted', id: ROUTE_ID })
  }
})

describe('RouteForm', () => {
  it('issues only a describe when the name changed on Save', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={onSaved} />,
      { sdk },
    )
    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Rota Nova')
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    await waitFor(() => {
      expect(describeRoute).toHaveBeenCalledWith({ id: ROUTE_ID, name: 'Rota Nova' })
    })
    expect(composeLocalities).not.toHaveBeenCalled()
    expect(configureQuality).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalled()
  })

  it('issues a compose-localities with the target set when a locality is toggled on', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    await user.click(screen.getByRole('checkbox', { name: /Serra Azul/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    await waitFor(() => {
      expect(composeLocalities).toHaveBeenCalledWith(
        expect.objectContaining({ route_id: ROUTE_ID, locality_ids: [LOC_A, LOC_B] }),
      )
    })
    expect(describeRoute).not.toHaveBeenCalled()
  })

  it('enabling a test issues configure-quality with the full test set and updates the summary', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    expect(screen.getByText('Exame desativado nesta rota')).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: 'Temperatura' }))
    expect(screen.getByText(/Formulário de qualidade ativo · 1 teste/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    await waitFor(() => {
      expect(configureQuality).toHaveBeenCalledWith(
        expect.objectContaining({
          route_id: ROUTE_ID,
          tests: expect.arrayContaining([
            expect.objectContaining({ type: 'temperature', enabled: true }),
          ]),
        }),
      )
    })
  })

  it('creates with a single create command when there is no original', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={null} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    await user.type(screen.getByLabelText('Nome'), 'Rota Norte')
    await user.click(screen.getByRole('checkbox', { name: /Vale Verde/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    await waitFor(() => {
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Rota Norte', locality_ids: [LOC_A] }),
      )
    })
    expect(describeRoute).not.toHaveBeenCalled()
  })

  it('surfaces the rejection reason', async () => {
    describeRoute.mockResolvedValue({
      status: 'rejected',
      id: ROUTE_ID,
      reason: 'driver not found',
    })
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    await user.selectOptions(screen.getByLabelText('Motorista responsável'), DRIVER_B)
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('driver not found')
  })
})
