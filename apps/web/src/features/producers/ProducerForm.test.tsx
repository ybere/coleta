import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import type { ProducerFormValues } from './diff'

const describeProducer = vi.fn()
const moveProducer = vi.fn()
const setProducerActive = vi.fn()
const createProducer = vi.fn()

vi.mock('../../lib/sdk', () => ({
  sdk: {
    catalog: {
      describeProducer: (...a: unknown[]) => describeProducer(...a),
      moveProducer: (...a: unknown[]) => moveProducer(...a),
      setProducerActive: (...a: unknown[]) => setProducerActive(...a),
      createProducer: (...a: unknown[]) => createProducer(...a),
    },
  },
}))

import { ProducerForm } from './ProducerForm'

const PRODUCER_ID = '018f0000-0000-7000-8000-000000000001'
const LOCALITY_A = '018f0000-0000-7000-8000-0000000000aa'
const LOCALITY_B = '018f0000-0000-7000-8000-0000000000bb'

const original: ProducerFormValues = {
  id: PRODUCER_ID,
  name: 'Sítio Boa Vista',
  locality_id: LOCALITY_A,
  active: true,
}

const localities = [
  { id: LOCALITY_A, name: 'Vale Verde' },
  { id: LOCALITY_B, name: 'Serra Azul' },
]

beforeEach(() => {
  describeProducer.mockReset().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })
  moveProducer.mockReset().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })
  setProducerActive.mockReset().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })
  createProducer.mockReset().mockResolvedValue({ status: 'accepted', id: PRODUCER_ID })
})

describe('ProducerForm', () => {
  it('issues a describe-producer command when only the name changed on Save', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderWithProviders(
      <ProducerForm producer={original} localities={localities} onSaved={onSaved} />,
    )

    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Sítio Novo')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => {
      expect(describeProducer).toHaveBeenCalledWith({ id: PRODUCER_ID, name: 'Sítio Novo' })
    })
    expect(moveProducer).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalled()
  })

  it('surfaces the rejection reason and stops at the first non-accepted command', async () => {
    describeProducer.mockResolvedValue({
      status: 'rejected',
      id: PRODUCER_ID,
      reason: 'name already used',
    })
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderWithProviders(
      <ProducerForm producer={original} localities={localities} onSaved={onSaved} />,
    )

    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Repetido')
    await user.selectOptions(screen.getByLabelText('Localidade'), LOCALITY_B)
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('name already used')
    expect(moveProducer).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
