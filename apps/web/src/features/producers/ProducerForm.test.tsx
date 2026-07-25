import { SdkError } from '@coleta/sdk'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import type { ProducerFormValues } from './diff'
import { ProducerForm } from './ProducerForm'

const patchProducer = vi.fn()
const setProducerLocality = vi.fn()
const setProducerActive = vi.fn()
const createProducer = vi.fn()

// The SDK arrives by context, so the test injects a fake client instead of mocking the module.
const sdk = { catalog: { patchProducer, setProducerLocality, setProducerActive, createProducer } }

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

// Every write answers with the resource itself now, so the fakes resolve to one.
const saved = { ...original, locality_name: 'Vale Verde', producer_id: PRODUCER_ID }

beforeEach(() => {
  patchProducer.mockReset().mockResolvedValue(saved)
  setProducerLocality.mockReset().mockResolvedValue(saved)
  setProducerActive.mockReset().mockResolvedValue(saved)
  createProducer.mockReset().mockResolvedValue(saved)
})

describe('ProducerForm', () => {
  it('PATCHes only the changed attribute when only the name changed on Save', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderWithProviders(
      <ProducerForm producer={original} localities={localities} onSaved={onSaved} />,
      { sdk },
    )

    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Sítio Novo')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    // The producer is named by the path; the body carries only what changed.
    await waitFor(() => {
      expect(patchProducer).toHaveBeenCalledWith(PRODUCER_ID, { name: 'Sítio Novo' })
    })
    expect(setProducerLocality).not.toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalled()
  })

  it('surfaces the refusal code and stops at the first failed write', async () => {
    const code = 'producer not found'
    patchProducer.mockRejectedValue(
      new SdkError(404, { type: `/errors/${code}`, title: code, status: 404, code }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderWithProviders(
      <ProducerForm producer={original} localities={localities} onSaved={onSaved} />,
      { sdk },
    )

    const nameInput = screen.getByLabelText('Nome')
    await user.clear(nameInput)
    await user.type(nameInput, 'Repetido')
    await user.selectOptions(screen.getByLabelText('Localidade'), LOCALITY_B)
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('producer not found')
    expect(setProducerLocality).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
