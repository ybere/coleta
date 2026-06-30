import { create } from 'zustand'

/** UI state for the localities screen: which modal (create / edit) is open. */
type LocalitiesUiState = {
  creating: boolean
  editingId: string | null
  openCreate: () => void
  openEdit: (id: string) => void
  close: () => void
}

export const useLocalitiesUi = create<LocalitiesUiState>((set) => ({
  creating: false,
  editingId: null,
  openCreate: () => set({ creating: true, editingId: null }),
  openEdit: (id) => set({ creating: false, editingId: id }),
  close: () => set({ creating: false, editingId: null }),
}))
