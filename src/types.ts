export type TaskStatus = 'todo' | 'done';

export type Task = {
  id: string;
  title: string;
  notes: string;
  plannedDate: string;
  deadline: string;
  epicId: string | null;
  status: TaskStatus;
  estimatedPomodoros: number;
  pomodoroMinutes: number;
  spentSeconds: number;
  createdAt: string;
  completedAt: string | null;
};

export type Epic = {
  id: string;
  title: string;
  goal: string;
  createdAt: string;
};

export type ActiveTimer = {
  taskId: string;
  startedAt: string;
  durationSeconds: number;
};

export type WorkLog = {
  id: string;
  taskId: string;
  date: string;
  seconds: number;
  source: 'timer' | 'completion-credit';
  createdAt: string;
};

export type AppData = {
  tasks: Task[];
  epics: Epic[];
  workLogs: WorkLog[];
  activeTimer: ActiveTimer | null;
  pomodoroMinutes: number;
};

export type ReportDay = {
  date: string;
  plannedTasks: number;
  completedTasks: number;
  trackedSeconds: number;
  creditedSeconds: number;
};
