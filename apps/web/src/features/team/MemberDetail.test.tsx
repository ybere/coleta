import type { Sdk } from '@coleta/sdk'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { MemberDetail } from './MemberDetail'

const MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8002'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const INVITE = '01890a5d-ac96-774b-bcce-b302099a8004'
const PHONE = { country_code: '+55', number: '11999999999' }

const baseMember = {
  type: 'membership' as const,
  membership_id: MEMBERSHIP,
  user_id: USER,
  name: 'Ana',
  phone: PHONE,
  roles: ['admin'] as const,
  status: 'active' as const,
  pending_invite: null,
}

function renderDetail(access: Partial<Sdk['access']>) {
  return renderWithProviders(
    <Routes>
      <Route path="/team/:membershipId" element={<MemberDetail />} />
    </Routes>,
    { initialEntries: [`/team/${MEMBERSHIP}`], sdk: { access } },
  )
}

describe('MemberDetail', () => {
  it('sends the complete desired role set when a role is toggled on', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue(baseMember)
    const setRoles = vi.fn().mockResolvedValue({ status: 'accepted', id: MEMBERSHIP })
    renderDetail({ member, setRoles })

    await screen.findByText('Ana')
    await user.click(screen.getByLabelText('Motorista'))

    await waitFor(() =>
      expect(setRoles).toHaveBeenCalledWith(
        expect.objectContaining({ membership_id: MEMBERSHIP, roles: ['admin', 'driver'] }),
      ),
    )
  })

  it('refuses to remove the last role locally, without calling the server', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue(baseMember)
    const setRoles = vi.fn()
    renderDetail({ member, setRoles })

    await screen.findByText('Ana')
    await user.click(screen.getByLabelText('Administrador'))

    expect(await screen.findByRole('alert')).toHaveTextContent('ao menos um papel')
    expect(setRoles).not.toHaveBeenCalled()
  })

  it('translates the orphan-admin rejection from the server', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue({ ...baseMember, roles: ['admin', 'driver'] })
    const setRoles = vi.fn().mockResolvedValue({
      status: 'rejected',
      id: MEMBERSHIP,
      reason: 'the company would be left without an admin',
    })
    renderDetail({ member, setRoles })

    await screen.findByText('Ana')
    await user.click(screen.getByLabelText('Administrador'))

    expect(await screen.findByRole('alert')).toHaveTextContent('ficaria sem administrador')
  })

  it('resends the pending invite when one exists', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue({
      ...baseMember,
      pending_invite: { invite_id: INVITE, sent_at: 'now', expires_at: 'later' },
    })
    const resendInvite = vi.fn().mockResolvedValue({ status: 'accepted', id: INVITE })
    renderDetail({ member, resendInvite })

    await screen.findByText('Ana')
    await user.click(screen.getByRole('button', { name: /reenviar convite/i }))

    await waitFor(() =>
      expect(resendInvite).toHaveBeenCalledWith(expect.objectContaining({ invite_id: INVITE })),
    )
  })

  it('deactivates an active member', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue(baseMember)
    const setMembershipStatus = vi.fn().mockResolvedValue({ status: 'accepted', id: MEMBERSHIP })
    renderDetail({ member, setMembershipStatus })

    await screen.findByText('Ana')
    await user.click(screen.getByRole('button', { name: /desativar/i }))

    await waitFor(() =>
      expect(setMembershipStatus).toHaveBeenCalledWith(
        expect.objectContaining({ membership_id: MEMBERSHIP, active: false }),
      ),
    )
  })
})
