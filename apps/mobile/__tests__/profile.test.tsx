import type { Sdk } from '@coleta/sdk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import * as ImagePicker from 'expo-image-picker'
import type { ReactElement } from 'react'
import ProfileScreen from '../app/profile'
import { pickImage } from '../features/profile/hooks'
import { SdkProvider } from '../providers/app'

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}))

const requestPermission = ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock
const launchLibrary = ImagePicker.launchImageLibraryAsync as jest.Mock

const meMock = jest.fn()
const uploadPhotoMock = jest.fn()
const deletePhotoMock = jest.fn()
// The SDK arrives by context, so the test injects a fake client instead of mocking the module — no network.
const sdk = {
  auth: { me: meMock, uploadPhoto: uploadPhotoMock, deletePhoto: deletePhotoMock },
} as unknown as Sdk

const profile = {
  user_id: '0192a7c1-0000-7000-8000-000000000001',
  name: 'Ana Souza',
  phone: '+5511999999999',
  initials: 'AS',
  language: 'pt-BR',
  photo_url: null,
  photo_status: null,
  roles: ['admin'],
}

// RNTL 14: render() is async — it awaits React's concurrent commit before handing back the queries.
async function renderWithClient(ui: ReactElement) {
  // gcTime:0 so no cache-GC timer survives the test and keeps the jest worker alive.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <SdkProvider sdk={sdk}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </SdkProvider>,
  )
}

describe('pickImage', () => {
  beforeEach(() => {
    requestPermission.mockReset()
    launchLibrary.mockReset()
  })

  it('returns nothing and never opens the picker when permission is denied', async () => {
    requestPermission.mockResolvedValue({ granted: false })

    expect(await pickImage()).toBeUndefined()
    expect(launchLibrary).not.toHaveBeenCalled()
  })

  it('returns nothing when the user backs out of the picker', async () => {
    requestPermission.mockResolvedValue({ granted: true })
    launchLibrary.mockResolvedValue({ canceled: true, assets: null })

    expect(await pickImage()).toBeUndefined()
  })

  it('returns the chosen asset', async () => {
    requestPermission.mockResolvedValue({ granted: true })
    launchLibrary.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///photo.jpg', mimeType: 'image/jpeg' }],
    })

    expect(await pickImage()).toEqual({ uri: 'file:///photo.jpg', mimeType: 'image/jpeg' })
  })
})

describe('ProfileScreen', () => {
  beforeEach(() => {
    meMock.mockReset()
    uploadPhotoMock.mockReset()
    deletePhotoMock.mockReset()
    requestPermission.mockReset()
    launchLibrary.mockReset()
  })

  it('falls back to the initials and offers no remove while there is no photo', async () => {
    meMock.mockResolvedValue(profile)

    await renderWithClient(<ProfileScreen />)

    expect(await screen.findByText('AS')).toBeTruthy()
    expect(screen.getByText('Enviar foto')).toBeTruthy()
    expect(screen.queryByText('Remover')).toBeNull()
  })

  it('offers replace and remove once a photo has landed', async () => {
    meMock.mockResolvedValue({
      ...profile,
      photo_url: 'https://storage.example/photo.jpg',
      photo_status: 'available',
    })

    await renderWithClient(<ProfileScreen />)

    expect(await screen.findByText('Trocar foto')).toBeTruthy()
    expect(screen.getByText('Remover')).toBeTruthy()
  })

  it('shows the in-flight notice while the previous upload is still being verified', async () => {
    meMock.mockResolvedValue({ ...profile, photo_status: 'uploading' })

    await renderWithClient(<ProfileScreen />)

    expect(await screen.findByText('Processando o envio…')).toBeTruthy()
  })

  it('shows the failure notice when the last upload did not land', async () => {
    meMock.mockResolvedValue({ ...profile, photo_status: 'failed' })

    await renderWithClient(<ProfileScreen />)

    expect(await screen.findByText('O último envio falhou. Tente de novo.')).toBeTruthy()
  })

  it('uploads nothing when the picker is dismissed', async () => {
    meMock.mockResolvedValue(profile)
    requestPermission.mockResolvedValue({ granted: true })
    launchLibrary.mockResolvedValue({ canceled: true, assets: null })

    await renderWithClient(<ProfileScreen />)
    fireEvent.press(await screen.findByText('Enviar foto'))

    // Wait for the picker to actually have run, otherwise "no upload" would hold vacuously.
    await waitFor(() => expect(launchLibrary).toHaveBeenCalled())
    expect(uploadPhotoMock).not.toHaveBeenCalled()
  })

  it('deletes the photo when Remover is pressed', async () => {
    meMock.mockResolvedValue({
      ...profile,
      photo_url: 'https://storage.example/photo.jpg',
      photo_status: 'available',
    })
    deletePhotoMock.mockResolvedValue(undefined)

    await renderWithClient(<ProfileScreen />)
    fireEvent.press(await screen.findByText('Remover'))

    await waitFor(() => expect(deletePhotoMock).toHaveBeenCalled())
  })
})
