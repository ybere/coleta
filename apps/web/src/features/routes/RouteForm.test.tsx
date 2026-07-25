import { SdkError } from '@coleta/sdk'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import type { RouteFormValues } from './diff'
import { RouteForm } from './RouteForm'

const create = vi.fn()
const patch = vi.fn()
const setLocalities = vi.fn()
const setQuality = vi.fn()
const sdk = { routes: { create, patch, setLocalities, setQuality } }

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

// Every write answers with the route model itself now.
const MODEL = {
  name: 'Rota Sul',
  weekday: 'tuesday' as const,
  driver: { id: DRIVER_A, name: 'Antônio Silva' },
  localities: [{ id: LOC_A, name: 'Vale Verde', producers_count: 8 }],
  quality: { active: false, tests: [] },
}

beforeEach(() => {
  for (const fn of [create, patch, setLocalities, setQuality]) {
    fn.mockReset().mockResolvedValue(MODEL)
  }
})

describe('RouteForm', () => {
  it('issues only a PATCH when the name changed on Save', async () => {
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
    // The route is named by the path; the body carries only what changed.
    await waitFor(() => {
      expect(patch).toHaveBeenCalledWith(ROUTE_ID, { name: 'Rota Nova' })
    })
    expect(setLocalities).not.toHaveBeenCalled()
    expect(setQuality).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalled()
  })

  it('PUTs the localities sub-resource with the target set when a locality is toggled on', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    await user.click(screen.getByRole('checkbox', { name: /Serra Azul/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))
    await waitFor(() => {
      expect(setLocalities).toHaveBeenCalledWith(ROUTE_ID, { locality_ids: [LOC_A, LOC_B] })
    })
    expect(patch).not.toHaveBeenCalled()
  })

  it('enabling a test PUTs the quality sub-resource with the full set and updates the summary', async () => {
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
      expect(setQuality).toHaveBeenCalledWith(ROUTE_ID, {
        tests: expect.arrayContaining([
          expect.objectContaining({ type: 'temperature', enabled: true }),
        ]),
      })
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
    expect(patch).not.toHaveBeenCalled()
  })

  it('surfaces the refusal code from a thrown SdkError', async () => {
    const code = 'driver not found'
    patch.mockRejectedValue(
      new SdkError(404, { type: `/errors/${code}`, title: code, status: 404, code }),
    )
    const user = userEvent.setup()
    renderWithProviders(
      <RouteForm route={original} drivers={drivers} localities={localities} onSaved={vi.fn()} />,
      { sdk },
    )
    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Rota Nova')
    await user.click(screen.getByRole('button', { name: 'Salvar rota' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('driver not found')
  })
})
