import { type Sdk, SdkError } from '@coleta/sdk'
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
    const setMemberRoles = vi.fn().mockResolvedValue(baseMember)
    renderDetail({ member, setMemberRoles })

    await screen.findByText('Ana')
    await user.click(screen.getByLabelText('Motorista'))

    // The membership is named by the PATH; the body carries only the complete desired set.
    await waitFor(() =>
      expect(setMemberRoles).toHaveBeenCalledWith(MEMBERSHIP, { roles: ['admin', 'driver'] }),
    )
  })

  it('refuses to remove the last role locally, without calling the server', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue(baseMember)
    const setMemberRoles = vi.fn()
    renderDetail({ member, setMemberRoles })

    await screen.findByText('Ana')
    await user.click(screen.getByLabelText('Administrador'))

    expect(await screen.findByRole('alert')).toHaveTextContent('ao menos um papel')
    expect(setMemberRoles).not.toHaveBeenCalled()
  })

  it('translates the orphan-admin refusal, which now arrives as a thrown 409', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue({ ...baseMember, roles: ['admin', 'driver'] })
    const code = 'the company would be left without an admin'
    const setMemberRoles = vi
      .fn()
      .mockRejectedValue(
        new SdkError(409, { type: `/errors/${code}`, title: code, status: 409, code }),
      )
    renderDetail({ member, setMemberRoles })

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
    const resendInvite = vi.fn().mockResolvedValue(undefined)
    renderDetail({ member, resendInvite })

    await screen.findByText('Ana')
    await user.click(screen.getByRole('button', { name: /reenviar convite/i }))

    await waitFor(() => expect(resendInvite).toHaveBeenCalledWith(INVITE))
  })

  it('deactivates an active member', async () => {
    const user = userEvent.setup()
    const member = vi.fn().mockResolvedValue(baseMember)
    const setMemberActive = vi.fn().mockResolvedValue(baseMember)
    renderDetail({ member, setMemberActive })

    await screen.findByText('Ana')
    await user.click(screen.getByRole('button', { name: /desativar/i }))

    await waitFor(() => expect(setMemberActive).toHaveBeenCalledWith(MEMBERSHIP, { active: false }))
  })
})
