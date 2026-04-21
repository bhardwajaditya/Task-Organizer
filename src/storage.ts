import Storage from 'expo-sqlite/kv-store';

import type { AppData, Task } from './types';

const STORAGE_KEY = 'task-organizer-offline:v1';

export const emptyData: AppData = {
  tasks: [],
  epics: [],
  workLogs: [],
  activeTimer: null,
  pomodoroMinutes: 25
};

function normalizeTask(task: Task): Task {
  return {
    ...task,
    notes: task.notes ?? '',
    deadline: task.deadline ?? '',
    epicId: task.epicId ?? null,
    estimatedPomodoros: task.estimatedPomodoros || 1,
    pomodoroMinutes: task.pomodoroMinutes || 25,
    spentSeconds: task.spentSeconds || 0,
    completedAt: task.completedAt ?? null
  };
}

export async function loadAppData(): Promise<AppData> {
  const raw = await Storage.getItem(STORAGE_KEY);

  if (!raw) {
    return emptyData;
  }

  const parsed = JSON.parse(raw) as Partial<AppData>;

  return {
    tasks: (parsed.tasks ?? []).map(normalizeTask),
    epics: parsed.epics ?? [],
    workLogs: parsed.workLogs ?? [],
    activeTimer: parsed.activeTimer ?? null,
    pomodoroMinutes: parsed.pomodoroMinutes || 25
  };
}

export async function saveAppData(data: AppData): Promise<void> {
  await Storage.setItem(STORAGE_KEY, JSON.stringify(data));
}
