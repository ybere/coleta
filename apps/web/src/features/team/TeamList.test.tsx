import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { TeamList } from './TeamList'

const ID = '01890a5d-ac96-774b-bcce-b302099a8001'
const PHONE = { country_code: '+55', number: '11987654321' }

const roster = {
  items: [
    {
      type: 'invite',
      invite_id: ID,
      name: 'Carla',
      phone: PHONE,
      roles: ['driver'],
      status: 'pending',
    },
    {
      type: 'membership',
      membership_id: '01890a5d-ac96-774b-bcce-b302099a8002',
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      roles: ['admin'],
      status: 'active',
    },
  ],
  next_cursor: null,
  active_total: 1,
}

describe('TeamList', () => {
  it('shows invites and members in ONE list, and the active count apart', async () => {
    const members = vi.fn().mockResolvedValue(roster)
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Carla')).toBeInTheDocument()
    // The counter counts memberships only — an invite is not a member yet.
    expect(screen.getByText(/1 ativo/i)).toBeInTheDocument()
  })

  it('marks a pending invite as pending, not as a member', async () => {
    const members = vi.fn().mockResolvedValue(roster)
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    const carla = (await screen.findByText('Carla')).closest('li')
    expect(carla).toHaveTextContent(/convite pendente/i)
  })

  it('passes the search term to the API', async () => {
    const user = userEvent.setup()
    const members = vi.fn().mockResolvedValue({ items: [], next_cursor: null, active_total: 0 })
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    await user.type(await screen.findByLabelText(/buscar/i), 'ana')

    await waitFor(() =>
      expect(members).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ana' })),
    )
  })
})
