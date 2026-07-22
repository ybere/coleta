import { SdkError } from '@coleta/sdk'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { InviteForm } from './InviteForm'

const ID = '01890a5d-ac96-774b-bcce-b302099a8001'

describe('InviteForm', () => {
  it('sends the invite with +55, the typed number and the chosen roles', async () => {
    const user = userEvent.setup()
    const createInvite = vi.fn().mockResolvedValue({ id: ID })
    renderWithProviders(<InviteForm />, { sdk: { access: { createInvite } } })

    await user.type(screen.getByLabelText('Telefone'), '11987654321')
    await user.type(screen.getByLabelText('Nome'), 'Carla')
    await user.click(screen.getByRole('button', { name: /enviar convite/i }))

    await waitFor(() =>
      expect(createInvite).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: { country_code: '+55', number: '11987654321' },
          name: 'Carla',
          roles: ['driver'],
        }),
      ),
    )
  })

  it('strips non-digits from the phone number', async () => {
    const user = userEvent.setup()
    const createInvite = vi.fn().mockResolvedValue({ id: ID })
    renderWithProviders(<InviteForm />, { sdk: { access: { createInvite } } })

    await user.type(screen.getByLabelText('Telefone'), '(11) 98765-4321')
    await user.click(screen.getByRole('button', { name: /enviar convite/i }))

    await waitFor(() =>
      expect(createInvite).toHaveBeenCalledWith(
        expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
      ),
    )
  })

  it('translates a known refusal code and stays on the form', async () => {
    const user = userEvent.setup()
    const createInvite = vi.fn().mockRejectedValue(
      new SdkError(409, {
        type: '/errors/already-a-member',
        title: 'Already a member',
        status: 409,
        code: 'already a member',
      }),
    )
    renderWithProviders(<InviteForm />, { sdk: { access: { createInvite } } })

    await user.type(screen.getByLabelText('Telefone'), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar convite/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('já é membro da empresa')
  })

  it('keeps submit disabled until a role and a full number are present', async () => {
    const user = userEvent.setup()
    const createInvite = vi.fn()
    renderWithProviders(<InviteForm />, { sdk: { access: { createInvite } } })

    const submit = screen.getByRole('button', { name: /enviar convite/i })
    expect(submit).toBeDisabled()

    await user.type(screen.getByLabelText('Telefone'), '11987654321')
    expect(submit).toBeEnabled()

    await user.click(screen.getByLabelText('Motorista'))
    expect(submit).toBeDisabled()
  })
})
