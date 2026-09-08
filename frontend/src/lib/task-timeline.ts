
export interface TimelineTask {
  id: string
  title?: string
  description?: string
  status?: string
  is_high_priority?: boolean
  due_datetime?: string | null
  created_at?: string | null
  [key: string]: unknown
}

export type ChoiceGroup = Record<string, { label?: string; is_closed?: boolean }>

export type FieldChoices = Record<string, ChoiceGroup>

export interface TimelineSection {
  key: string
  title: string
  badge?: string
  tasks: TimelineTask[]
}

export const UPCOMING_KEY = 'upcoming_overdue'
export const NO_DUE_DATE_KEY = 'no_due_date'

export function isTaskClosed(task: TimelineTask, choices?: FieldChoices): boolean {
  const status = task.status
  if (!status) return false
  return choices?.status?.[status]?.is_closed === true
}

export function statusKeyFor(closed: boolean, choices?: FieldChoices): string | undefined {
  const statuses = choices?.status
  if (!statuses) return undefined
  return Object.keys(statuses).find(key => (statuses[key]?.is_closed === true) === closed)
}

export function parseDue(task: TimelineTask): Date | null {
  if (!task.due_datetime) return null
  const date = new Date(task.due_datetime)
  return Number.isNaN(date.getTime()) ? null : date
}

export function isOverdue(task: TimelineTask, now: Date, choices?: FieldChoices): boolean {
  const due = parseDue(task)
  if (!due) return false
  return !isTaskClosed(task, choices) && due.getTime() < now.getTime()
}

function daysFromToday(date: Date, now: Date): number {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const MS_PER_DAY = 86_400_000
  return Math.round((startOfDay(date) - startOfDay(now)) / MS_PER_DAY)
}

export function formatDueLabel(date: Date, now: Date): string {
  const offset = daysFromToday(date, now)
  if (offset === 0) return 'Today'
  if (offset === 1) return 'Tomorrow'
  if (offset === -1) return 'Yesterday'

  const day = String(date.getDate()).padStart(2, '0')
  const month = date.toLocaleString('en-US', { month: 'short' })
  const label = `${day}-${month}`
  return date.getFullYear() === now.getFullYear() ? label : `${label}-${date.getFullYear()}`
}

function monthTitle(date: Date): string {
  return `${date.toLocaleString('en-US', { month: 'long' })} • ${date.getFullYear()}`
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function buildTimelineSections(
  tasks: TimelineTask[],
  now: Date,
  choices?: FieldChoices
): TimelineSection[] {
  const upcoming: TimelineTask[] = []
  const undated: TimelineTask[] = []
  const byMonth = new Map<string, { title: string; date: Date; tasks: TimelineTask[] }>()

  for (const task of tasks) {
    const due = parseDue(task)

    if (!due) {
      undated.push(task)
    } else if (!isTaskClosed(task, choices)) {
      upcoming.push(task)
    } else {
      const key = monthKey(due)
      const bucket = byMonth.get(key) || { title: monthTitle(due), date: due, tasks: [] }
      bucket.tasks.push(task)
      byMonth.set(key, bucket)
    }
  }

  const dueTime = (task: TimelineTask) => parseDue(task)?.getTime() ?? 0
  const sections: TimelineSection[] = []

  if (upcoming.length > 0) {
    sections.push({
      key: UPCOMING_KEY,
      title: 'Upcoming & Overdue',
      tasks: upcoming.sort((a, b) => dueTime(a) - dueTime(b)),
    })
  }

  const currentMonth = monthKey(now)
  for (const key of [...byMonth.keys()].sort().reverse()) {
    const bucket = byMonth.get(key)!
    sections.push({
      key,
      title: bucket.title,
      badge: key === currentMonth ? 'This Month' : undefined,
      tasks: bucket.tasks.sort((a, b) => dueTime(b) - dueTime(a)),
    })
  }

  if (undated.length > 0) {
    sections.push({ key: NO_DUE_DATE_KEY, title: 'No Due Date', tasks: undated })
  }

  return sections
}
