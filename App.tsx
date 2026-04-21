import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';

import {
  addDays,
  buildMonthGrid,
  dateKey,
  formatClock,
  formatDuration,
  formatShortDate,
  isDateKey,
  monthKey,
  monthLabel,
  shiftMonth
} from './src/date';
import { emptyData, loadAppData, saveAppData } from './src/storage';
import type { AppData, Epic, ReportDay, Task, WorkLog } from './src/types';

type Tab = 'today' | 'calendar' | 'epics' | 'reports';

type TaskDraft = {
  title: string;
  notes: string;
  plannedDate: string;
  deadline: string;
  estimatedPomodoros: string;
};

const today = dateKey();
const nowIso = () => new Date().toISOString();
const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

const blankTaskDraft = (): TaskDraft => ({
  title: '',
  notes: '',
  plannedDate: today,
  deadline: '',
  estimatedPomodoros: '1'
});

export default function App() {
  const [data, setData] = useState<AppData>(emptyData);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [selectedDate, setSelectedDate] = useState(today);
  const [visibleMonth, setVisibleMonth] = useState(monthKey());
  const [draft, setDraft] = useState<TaskDraft>(blankTaskDraft);
  const [epicTitle, setEpicTitle] = useState('');
  const [epicGoal, setEpicGoal] = useState('');
  const [epicStartDate, setEpicStartDate] = useState(today);
  const [epicTasks, setEpicTasks] = useState('Research the work\nDraft the first version\nReview and finish');
  const [tick, setTick] = useState(Date.now());

  useEffect(() => {
    loadAppData()
      .then(setData)
      .catch(() => Alert.alert('Could not load tasks', 'Local storage could not be opened.'))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }

    saveAppData(data).catch(() => {
      Alert.alert('Could not save', 'Your latest change could not be written to local storage.');
    });
  }, [data, ready]);

  useEffect(() => {
    const interval = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const activeTask = useMemo(
    () => data.tasks.find(task => task.id === data.activeTimer?.taskId) ?? null,
    [data.activeTimer?.taskId, data.tasks]
  );

  const activeElapsedSeconds = useMemo(() => {
    if (!data.activeTimer) {
      return 0;
    }

    return Math.max(0, Math.floor((tick - new Date(data.activeTimer.startedAt).getTime()) / 1000));
  }, [data.activeTimer, tick]);

  const activeRemainingSeconds = data.activeTimer
    ? Math.max(0, data.activeTimer.durationSeconds - activeElapsedSeconds)
    : 0;

  useEffect(() => {
    if (!data.activeTimer || activeRemainingSeconds > 0) {
      return;
    }

    finishTimer(data.activeTimer.durationSeconds);
  }, [activeRemainingSeconds, data.activeTimer]);

  const openTasks = data.tasks
    .filter(task => task.status === 'todo')
    .sort(sortTasks);

  const selectedTasks = data.tasks
    .filter(task => task.plannedDate === selectedDate)
    .sort(sortTasks);

  const todaysTasks = data.tasks
    .filter(task => task.plannedDate === today || (task.deadline === today && task.status === 'todo'))
    .sort(sortTasks);

  const reportDays = useMemo(() => buildReports(data.tasks, data.workLogs), [data.tasks, data.workLogs]);

  function updateData(updater: (current: AppData) => AppData) {
    setData(current => updater(current));
  }

  function addTask(epicId: string | null = null, titleOverride?: string, plannedDateOverride?: string) {
    const title = (titleOverride ?? draft.title).trim();
    const plannedDate = plannedDateOverride ?? draft.plannedDate.trim();
    const deadline = draft.deadline.trim();
    const estimatedPomodoros = Number.parseInt(draft.estimatedPomodoros, 10);

    if (!title) {
      Alert.alert('Task needs a title', 'Add a short task name first.');
      return;
    }

    if (!isDateKey(plannedDate)) {
      Alert.alert('Use YYYY-MM-DD', 'Planned date should look like 2026-04-20.');
      return;
    }

    if (deadline && !isDateKey(deadline)) {
      Alert.alert('Use YYYY-MM-DD', 'Deadline should look like 2026-04-20.');
      return;
    }

    const task: Task = {
      id: makeId(),
      title,
      notes: draft.notes.trim(),
      plannedDate,
      deadline,
      epicId,
      status: 'todo',
      estimatedPomodoros: Number.isFinite(estimatedPomodoros) && estimatedPomodoros > 0 ? estimatedPomodoros : 1,
      pomodoroMinutes: data.pomodoroMinutes,
      spentSeconds: 0,
      createdAt: nowIso(),
      completedAt: null
    };

    updateData(current => ({
      ...current,
      tasks: [task, ...current.tasks]
    }));

    if (!titleOverride) {
      setDraft(blankTaskDraft());
    }
  }

  function createEpic() {
    const title = epicTitle.trim();
    const taskSplits = epicTasks
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        const [titlePart, plannedPart = '', deadlinePart = ''] = line.split('|').map(part => part.trim());
        return {
          title: titlePart,
          plannedDate: plannedPart || addDays(epicStartDate, index),
          deadline: deadlinePart
        };
      });

    if (!title) {
      Alert.alert('Epic needs a title', 'Name the larger outcome first.');
      return;
    }

    if (!isDateKey(epicStartDate)) {
      Alert.alert('Use YYYY-MM-DD', 'Epic start date should look like 2026-04-20.');
      return;
    }

    if (taskSplits.length === 0) {
      Alert.alert('Add task splits', 'Write each child task on its own line.');
      return;
    }

    const invalidSplit = taskSplits.find(split => !split.title || !isDateKey(split.plannedDate) || (split.deadline && !isDateKey(split.deadline)));

    if (invalidSplit) {
      Alert.alert('Check task splits', 'Use "Task title | YYYY-MM-DD | YYYY-MM-DD" when adding dates to epic lines.');
      return;
    }

    const epic: Epic = {
      id: makeId(),
      title,
      goal: epicGoal.trim(),
      createdAt: nowIso()
    };

    const tasks = taskSplits.map((split): Task => ({
      id: makeId(),
      title: split.title,
      notes: epic.goal,
      plannedDate: split.plannedDate,
      deadline: split.deadline,
      epicId: epic.id,
      status: 'todo',
      estimatedPomodoros: 1,
      pomodoroMinutes: data.pomodoroMinutes,
      spentSeconds: 0,
      createdAt: nowIso(),
      completedAt: null
    }));

    updateData(current => ({
      ...current,
      epics: [epic, ...current.epics],
      tasks: [...tasks, ...current.tasks]
    }));

    setEpicTitle('');
    setEpicGoal('');
    setEpicStartDate(today);
    setEpicTasks('');
    setSelectedDate(tasks[0].plannedDate);
    setVisibleMonth(tasks[0].plannedDate.slice(0, 7));
    setTab('calendar');
  }

  function startTimer(task: Task) {
    if (data.activeTimer) {
      Alert.alert('Timer already running', 'Stop or finish the current Pomodoro first.');
      return;
    }

    updateData(current => ({
      ...current,
      activeTimer: {
        taskId: task.id,
        startedAt: nowIso(),
        durationSeconds: task.pomodoroMinutes * 60
      }
    }));
  }

  function stopTimer() {
    if (!data.activeTimer) {
      return;
    }

    finishTimer(Math.min(activeElapsedSeconds, data.activeTimer.durationSeconds));
  }

  function finishTimer(seconds: number) {
    const timer = data.activeTimer;

    if (!timer) {
      return;
    }

    if (seconds <= 0) {
      updateData(current => ({
        ...current,
        activeTimer: null
      }));
      return;
    }

    updateData(current => ({
      ...current,
      activeTimer: null,
      workLogs: [
        ...current.workLogs,
        makeWorkLog(timer.taskId, seconds, 'timer')
      ],
      tasks: current.tasks.map(task => {
        if (task.id !== timer.taskId) {
          return task;
        }

        return {
          ...task,
          spentSeconds: task.spentSeconds + seconds
        };
      })
    }));
  }

  function markDone(taskId: string) {
    const completedAt = nowIso();
    const timerSeconds = data.activeTimer?.taskId === taskId
      ? Math.min(activeElapsedSeconds, data.activeTimer.durationSeconds)
      : 0;

    updateData(current => {
      const workLogs = [...current.workLogs];

      return {
        ...current,
        activeTimer: current.activeTimer?.taskId === taskId ? null : current.activeTimer,
        workLogs,
        tasks: current.tasks.map(task => {
          if (task.id !== taskId) {
            return task;
          }

          const spentSeconds = task.spentSeconds + timerSeconds;
          const allocatedSeconds = task.estimatedPomodoros * task.pomodoroMinutes * 60;
          const completionCreditSeconds = Math.max(0, allocatedSeconds - spentSeconds);

          if (timerSeconds > 0) {
            workLogs.push(makeWorkLog(task.id, timerSeconds, 'timer', completedAt));
          }

          if (completionCreditSeconds > 0) {
            workLogs.push(makeWorkLog(task.id, completionCreditSeconds, 'completion-credit', completedAt));
          }

          return {
            ...task,
            status: 'done',
            spentSeconds,
            completedAt
          };
        })
      };
    });
  }

  function reopenTask(taskId: string) {
    updateData(current => ({
      ...current,
      workLogs: current.workLogs.filter(log => log.taskId !== taskId || log.source !== 'completion-credit'),
      tasks: current.tasks.map(task => {
        if (task.id !== taskId) {
          return task;
        }

        return {
          ...task,
          status: 'todo',
          completedAt: null
        };
      })
    }));
  }

  function moveTask(taskId: string, plannedDate: string) {
    updateData(current => ({
      ...current,
      tasks: current.tasks.map(task => (task.id === taskId ? { ...task, plannedDate } : task))
    }));
  }

  function renderTask(task: Task) {
    const epic = data.epics.find(item => item.id === task.epicId);
    const creditedSeconds = getCreditedSeconds(task);
    const overdue = task.deadline && task.deadline < today && task.status === 'todo';

    return (
      <View key={task.id} style={styles.taskRow}>
        <View style={styles.taskHeader}>
          <View style={styles.taskTitleWrap}>
            <Text style={[styles.taskTitle, task.status === 'done' && styles.doneText]}>{task.title}</Text>
            <Text style={styles.taskMeta}>
              {formatShortDate(task.plannedDate)} plan
              {task.deadline ? ` | due ${formatShortDate(task.deadline)}` : ''}
              {epic ? ` | ${epic.title}` : ''}
            </Text>
          </View>
          <StatusPill label={task.status === 'done' ? 'Done' : overdue ? 'Due' : 'Open'} tone={task.status === 'done' ? 'green' : overdue ? 'red' : 'blue'} />
        </View>

        {task.notes ? <Text style={styles.taskNotes}>{task.notes}</Text> : null}

        <View style={styles.metricsRow}>
          <Metric label="Allocated" value={formatDuration(task.estimatedPomodoros * task.pomodoroMinutes * 60)} />
          <Metric label="Tracked" value={formatDuration(task.spentSeconds)} />
          <Metric label="Report credit" value={formatDuration(creditedSeconds)} />
        </View>

        {task.status === 'todo' ? (
          <View style={styles.actionRow}>
            <SmallButton label="Pomodoro" onPress={() => startTimer(task)} />
            <SmallButton label="Done" onPress={() => markDone(task.id)} filled />
            {task.plannedDate !== selectedDate ? (
              <SmallButton label="Move here" onPress={() => moveTask(task.id, selectedDate)} />
            ) : null}
          </View>
        ) : (
          <View style={styles.actionRow}>
            <SmallButton label="Reopen" onPress={() => reopenTask(task.id)} />
          </View>
        )}
      </View>
    );
  }

  if (!ready) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color="#1f6f68" />
        <Text style={styles.loadingText}>Opening local planner</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.kicker}>Offline Task Organizer</Text>
        <Text style={styles.title}>Plan the day. Bank the work.</Text>
      </View>

      <View style={styles.tabs}>
        <TabButton label="Today" active={tab === 'today'} onPress={() => setTab('today')} />
        <TabButton label="Calendar" active={tab === 'calendar'} onPress={() => setTab('calendar')} />
        <TabButton label="Epics" active={tab === 'epics'} onPress={() => setTab('epics')} />
        <TabButton label="Reports" active={tab === 'reports'} onPress={() => setTab('reports')} />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {data.activeTimer ? (
          <View style={styles.timerBand}>
            <Text style={styles.timerLabel}>Current Pomodoro</Text>
            <Text style={styles.timerTask}>{activeTask?.title ?? 'Task removed'}</Text>
            <Text style={styles.timerClock}>{formatClock(activeRemainingSeconds)}</Text>
            <View style={styles.actionRow}>
              <SmallButton label="Stop and save" onPress={stopTimer} filled />
              <SmallButton label="Finish now" onPress={() => finishTimer(data.activeTimer?.durationSeconds ?? 0)} />
            </View>
          </View>
        ) : null}

        {tab === 'today' ? (
          <View>
            <SectionTitle title="Add Task" subtitle="Give it a date, a deadline, and a Pomodoro estimate." />
            <View style={styles.formBand}>
              <Input label="Task" value={draft.title} onChangeText={value => setDraft({ ...draft, title: value })} placeholder="Write launch checklist" />
              <Input label="Notes" value={draft.notes} onChangeText={value => setDraft({ ...draft, notes: value })} placeholder="Optional context" multiline />
              <View style={styles.twoColumn}>
                <Input label="Plan date" value={draft.plannedDate} onChangeText={value => setDraft({ ...draft, plannedDate: value })} placeholder="YYYY-MM-DD" />
                <Input label="Deadline" value={draft.deadline} onChangeText={value => setDraft({ ...draft, deadline: value })} placeholder="YYYY-MM-DD" />
              </View>
              <Input
                label="Pomodoros"
                value={draft.estimatedPomodoros}
                onChangeText={value => setDraft({ ...draft, estimatedPomodoros: value.replace(/[^0-9]/g, '') })}
                placeholder="1"
                keyboardType="number-pad"
              />
              <PrimaryButton label="Add task" onPress={() => addTask()} />
            </View>

            <SectionTitle title="Today" subtitle={`${todaysTasks.length} tasks planned or due today`} />
            {todaysTasks.length ? todaysTasks.map(renderTask) : <EmptyState text="Nothing planned for today yet." />}

            <SectionTitle title="Open Queue" subtitle={`${openTasks.length} active tasks across your calendar`} />
            {openTasks.slice(0, 6).map(renderTask)}
          </View>
        ) : null}

        {tab === 'calendar' ? (
          <View>
            <View style={styles.monthHeader}>
              <SmallButton label="Prev" onPress={() => setVisibleMonth(shiftMonth(visibleMonth, -1))} />
              <Text style={styles.monthTitle}>{monthLabel(visibleMonth)}</Text>
              <SmallButton label="Next" onPress={() => setVisibleMonth(shiftMonth(visibleMonth, 1))} />
            </View>

            <View style={styles.weekHeader}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekDay}>{day}</Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {buildMonthGrid(visibleMonth).map(day => {
                const tasksForDay = data.tasks.filter(task => task.plannedDate === day);
                const isSelected = day === selectedDate;
                const inMonth = day.startsWith(visibleMonth);

                return (
                  <Pressable
                    key={day}
                    style={[styles.calendarCell, isSelected && styles.calendarCellSelected, !inMonth && styles.calendarCellMuted]}
                    onPress={() => setSelectedDate(day)}
                  >
                    <Text style={[styles.calendarDay, isSelected && styles.calendarDaySelected]}>{Number(day.slice(-2))}</Text>
                    {tasksForDay.length ? <Text style={[styles.calendarCount, isSelected && styles.calendarCountSelected]}>{tasksForDay.length}</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            <SectionTitle title={selectedDate} subtitle={`${selectedTasks.length} planned tasks`} />
            {selectedTasks.length ? selectedTasks.map(renderTask) : <EmptyState text="No tasks on this date." />}
          </View>
        ) : null}

        {tab === 'epics' ? (
          <View>
            <SectionTitle title="Create Epic" subtitle="Split a larger outcome into dated child tasks." />
            <View style={styles.formBand}>
              <Input label="Epic" value={epicTitle} onChangeText={setEpicTitle} placeholder="Launch beta" />
              <Input label="Goal" value={epicGoal} onChangeText={setEpicGoal} placeholder="Optional shared notes for every split" multiline />
              <Input label="Start date" value={epicStartDate} onChangeText={setEpicStartDate} placeholder="YYYY-MM-DD" />
              <Input label="Task splits" value={epicTasks} onChangeText={setEpicTasks} placeholder="Task title | plan date | deadline" multiline tall />
              <Text style={styles.helpText}>Leave dates blank to place one task per day from the start date. Use pipes for exact dates.</Text>
              <PrimaryButton label="Create epic plan" onPress={createEpic} />
            </View>

            <SectionTitle title="Epics" subtitle={`${data.epics.length} larger plans`} />
            {data.epics.length ? (
              data.epics.map(epic => {
                const childTasks = data.tasks.filter(task => task.epicId === epic.id);
                const doneCount = childTasks.filter(task => task.status === 'done').length;

                return (
                  <View key={epic.id} style={styles.epicRow}>
                    <Text style={styles.taskTitle}>{epic.title}</Text>
                    {epic.goal ? <Text style={styles.taskNotes}>{epic.goal}</Text> : null}
                    <Text style={styles.taskMeta}>{doneCount}/{childTasks.length} tasks done</Text>
                    <View style={styles.epicChildren}>
                      {childTasks.sort(sortTasks).map(task => (
                        <Text key={task.id} style={styles.epicChild}>{formatShortDate(task.plannedDate)} | {task.title}</Text>
                      ))}
                    </View>
                  </View>
                );
              })
            ) : (
              <EmptyState text="No epics yet." />
            )}
          </View>
        ) : null}

        {tab === 'reports' ? (
          <View>
            <SectionTitle title="Reports" subtitle="Daily totals use completed tasks and tracked Pomodoro time." />
            <View style={styles.reportSummary}>
              <Metric label="Total tasks" value={String(data.tasks.length)} />
              <Metric label="Completed" value={String(data.tasks.filter(task => task.status === 'done').length)} />
              <Metric label="Tracked" value={formatDuration(data.workLogs.filter(log => log.source === 'timer').reduce((sum, log) => sum + log.seconds, 0))} />
              <Metric label="Credited" value={formatDuration(data.workLogs.reduce((sum, log) => sum + log.seconds, 0))} />
            </View>

            {reportDays.length ? (
              reportDays.map(day => (
                <View key={day.date} style={styles.reportRow}>
                  <View>
                    <Text style={styles.reportDate}>{day.date}</Text>
                    <Text style={styles.taskMeta}>{day.plannedTasks} planned | {day.completedTasks} done</Text>
                  </View>
                  <View style={styles.reportMetrics}>
                    <Text style={styles.reportMetric}>Tracked {formatDuration(day.trackedSeconds)}</Text>
                    <Text style={styles.reportMetric}>Credit {formatDuration(day.creditedSeconds)}</Text>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState text="Complete tasks or run Pomodoros to build reports." />
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function sortTasks(a: Task, b: Task) {
  if (a.status !== b.status) {
    return a.status === 'todo' ? -1 : 1;
  }

  return `${a.plannedDate}${a.deadline}${a.title}`.localeCompare(`${b.plannedDate}${b.deadline}${b.title}`);
}

function getCreditedSeconds(task: Task) {
  if (task.status !== 'done') {
    return task.spentSeconds;
  }

  return Math.max(task.spentSeconds, task.estimatedPomodoros * task.pomodoroMinutes * 60);
}

function makeWorkLog(taskId: string, seconds: number, source: WorkLog['source'], createdAt = nowIso()): WorkLog {
  return {
    id: makeId(),
    taskId,
    date: dateKey(new Date(createdAt)),
    seconds,
    source,
    createdAt
  };
}

function buildReports(tasks: Task[], workLogs: WorkLog[]): ReportDay[] {
  const reports = new Map<string, ReportDay>();

  for (const task of tasks) {
    const plannedReport = reports.get(task.plannedDate) ?? {
      date: task.plannedDate,
      plannedTasks: 0,
      completedTasks: 0,
      trackedSeconds: 0,
      creditedSeconds: 0
    };

    plannedReport.plannedTasks += 1;
    reports.set(task.plannedDate, plannedReport);

    if (task.status === 'done' && task.completedAt) {
      const completedDate = dateKey(new Date(task.completedAt));
      const completedReport = reports.get(completedDate) ?? {
        date: completedDate,
        plannedTasks: 0,
        completedTasks: 0,
        trackedSeconds: 0,
        creditedSeconds: 0
      };

      completedReport.completedTasks += 1;
      reports.set(completedDate, completedReport);
    }
  }

  for (const log of workLogs) {
    const report = reports.get(log.date) ?? {
      date: log.date,
      plannedTasks: 0,
      completedTasks: 0,
      trackedSeconds: 0,
      creditedSeconds: 0
    };

    if (log.source === 'timer') {
      report.trackedSeconds += log.seconds;
    }

    report.creditedSeconds += log.seconds;
    reports.set(log.date, report);
  }

  return Array.from(reports.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionHeading}>{title}</Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

function Input({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  tall,
  keyboardType
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  tall?: boolean;
  keyboardType?: 'default' | 'number-pad';
}) {
  return (
    <View style={styles.inputWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMultiline, tall && styles.inputTall]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#7b827b"
        multiline={multiline}
        keyboardType={keyboardType}
      />
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.primaryButton} onPress={onPress}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SmallButton({ label, onPress, filled }: { label: string; onPress: () => void; filled?: boolean }) {
  return (
    <Pressable style={[styles.smallButton, filled && styles.smallButtonFilled]} onPress={onPress}>
      <Text style={[styles.smallButtonText, filled && styles.smallButtonTextFilled]}>{label}</Text>
    </Pressable>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.tabButton, active && styles.tabButtonActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function StatusPill({ label, tone }: { label: string; tone: 'green' | 'red' | 'blue' }) {
  const toneStyle = tone === 'green' ? styles.pillgreen : tone === 'red' ? styles.pillred : styles.pillblue;

  return (
    <View style={[styles.statusPill, toneStyle]}>
      <Text style={styles.statusText}>{label}</Text>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f7f8f3'
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f7f8f3'
  },
  loadingText: {
    marginTop: 12,
    color: '#2c3431',
    fontSize: 15
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: '#f7f8f3'
  },
  kicker: {
    color: '#c0452f',
    fontSize: 13,
    fontWeight: '700'
  },
  title: {
    color: '#18211f',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 4
  },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 6,
    backgroundColor: '#f7f8f3'
  },
  tabButton: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d5dbd0',
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#ffffff'
  },
  tabButtonActive: {
    backgroundColor: '#1f6f68',
    borderColor: '#1f6f68'
  },
  tabText: {
    color: '#33413d',
    fontSize: 13,
    fontWeight: '700'
  },
  tabTextActive: {
    color: '#ffffff'
  },
  content: {
    flex: 1
  },
  contentInner: {
    paddingHorizontal: 16,
    paddingBottom: 32
  },
  sectionTitle: {
    marginTop: 18,
    marginBottom: 10
  },
  sectionHeading: {
    color: '#18211f',
    fontSize: 22,
    fontWeight: '800'
  },
  sectionSubtitle: {
    color: '#5e6964',
    fontSize: 14,
    marginTop: 3
  },
  formBand: {
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dfe4da',
    backgroundColor: '#ffffff',
    gap: 12
  },
  inputWrap: {
    flex: 1,
    gap: 6
  },
  inputLabel: {
    color: '#26312e',
    fontSize: 13,
    fontWeight: '800'
  },
  input: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cfd8d0',
    color: '#18211f',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    backgroundColor: '#fbfcf8'
  },
  inputMultiline: {
    minHeight: 74,
    textAlignVertical: 'top'
  },
  inputTall: {
    minHeight: 132
  },
  helpText: {
    color: '#61706a',
    fontSize: 13,
    lineHeight: 18
  },
  twoColumn: {
    flexDirection: 'row',
    gap: 10
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 8,
    backgroundColor: '#c0452f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800'
  },
  taskRow: {
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dfe4da',
    backgroundColor: '#ffffff',
    marginBottom: 10
  },
  taskHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  taskTitleWrap: {
    flex: 1
  },
  taskTitle: {
    color: '#18211f',
    fontSize: 17,
    fontWeight: '800'
  },
  doneText: {
    color: '#6a756f',
    textDecorationLine: 'line-through'
  },
  taskMeta: {
    color: '#61706a',
    fontSize: 13,
    marginTop: 4
  },
  taskNotes: {
    color: '#384541',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8
  },
  statusPill: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5
  },
  pillgreen: {
    backgroundColor: '#d9ead7'
  },
  pillred: {
    backgroundColor: '#f6d6d2'
  },
  pillblue: {
    backgroundColor: '#d8e8ec'
  },
  statusText: {
    color: '#18211f',
    fontSize: 12,
    fontWeight: '800'
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12
  },
  metric: {
    flex: 1,
    minWidth: 78,
    borderRadius: 8,
    backgroundColor: '#eef2ea',
    padding: 10
  },
  metricValue: {
    color: '#18211f',
    fontSize: 16,
    fontWeight: '800'
  },
  metricLabel: {
    color: '#61706a',
    fontSize: 12,
    marginTop: 2
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12
  },
  smallButton: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1f6f68',
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#ffffff'
  },
  smallButtonFilled: {
    backgroundColor: '#1f6f68'
  },
  smallButtonText: {
    color: '#1f6f68',
    fontSize: 13,
    fontWeight: '800'
  },
  smallButtonTextFilled: {
    color: '#ffffff'
  },
  timerBand: {
    borderRadius: 8,
    padding: 16,
    marginTop: 10,
    backgroundColor: '#18211f'
  },
  timerLabel: {
    color: '#a9d6c8',
    fontSize: 13,
    fontWeight: '800'
  },
  timerTask: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 5
  },
  timerClock: {
    color: '#ffffff',
    fontSize: 48,
    fontWeight: '800',
    marginTop: 8
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 12
  },
  monthTitle: {
    color: '#18211f',
    fontSize: 18,
    fontWeight: '800'
  },
  weekHeader: {
    flexDirection: 'row',
    marginBottom: 6
  },
  weekDay: {
    flex: 1,
    color: '#61706a',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800'
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderColor: '#dfe4da',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#ffffff'
  },
  calendarCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#e6ebe2',
    padding: 6,
    backgroundColor: '#ffffff'
  },
  calendarCellSelected: {
    backgroundColor: '#1f6f68'
  },
  calendarCellMuted: {
    backgroundColor: '#f0f2ec'
  },
  calendarDay: {
    color: '#26312e',
    fontSize: 13,
    fontWeight: '800'
  },
  calendarDaySelected: {
    color: '#ffffff'
  },
  calendarCount: {
    color: '#c0452f',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 4
  },
  calendarCountSelected: {
    color: '#ffffff'
  },
  epicRow: {
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dfe4da',
    backgroundColor: '#ffffff',
    marginBottom: 10
  },
  epicChildren: {
    marginTop: 10,
    gap: 5
  },
  epicChild: {
    color: '#384541',
    fontSize: 13
  },
  reportSummary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12
  },
  reportRow: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dfe4da',
    backgroundColor: '#ffffff',
    padding: 14,
    marginBottom: 10,
    gap: 10
  },
  reportDate: {
    color: '#18211f',
    fontSize: 17,
    fontWeight: '800'
  },
  reportMetrics: {
    flexDirection: 'row',
    gap: 8
  },
  reportMetric: {
    flex: 1,
    color: '#26312e',
    backgroundColor: '#eef2ea',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    fontWeight: '800'
  },
  emptyState: {
    padding: 18,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#cfd8d0',
    backgroundColor: '#ffffff'
  },
  emptyText: {
    color: '#61706a',
    fontSize: 14,
    textAlign: 'center'
  }
});
