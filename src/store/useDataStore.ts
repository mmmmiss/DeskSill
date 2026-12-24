import { create } from 'zustand';

interface DataSyncState {
  version: number;
  todosVersion: number;
  checkinVersion: number;
  pomodoroVersion: number;
  notesVersion: number;
  diagramsVersion: number;
  bumpTodos: () => void;
  bumpCheckin: () => void;
  bumpPomodoro: () => void;
  bumpNotes: () => void;
  bumpDiagrams: () => void;
  bumpAll: () => void;
}

export const useDataStore = create<DataSyncState>((set) => ({
  version: 0,
  todosVersion: 0,
  checkinVersion: 0,
  pomodoroVersion: 0,
  notesVersion: 0,
  diagramsVersion: 0,
  bumpTodos: () => set((s) => ({ todosVersion: s.todosVersion + 1, version: s.version + 1 })),
  bumpCheckin: () => set((s) => ({ checkinVersion: s.checkinVersion + 1, version: s.version + 1 })),
  bumpPomodoro: () => set((s) => ({ pomodoroVersion: s.pomodoroVersion + 1, version: s.version + 1 })),
  bumpNotes: () => set((s) => ({ notesVersion: s.notesVersion + 1, version: s.version + 1 })),
  bumpDiagrams: () => set((s) => ({ diagramsVersion: s.diagramsVersion + 1, version: s.version + 1 })),
  bumpAll: () =>
    set((s) => ({
      version: s.version + 1,
      todosVersion: s.todosVersion + 1,
      checkinVersion: s.checkinVersion + 1,
      pomodoroVersion: s.pomodoroVersion + 1,
      notesVersion: s.notesVersion + 1,
      diagramsVersion: s.diagramsVersion + 1,
    })),
}));
