import type { SessionId } from '@/lib/sessions';
import type { WorkoutDay, WorkoutPlan } from '@/types/api';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const DAY_LABELS: Record<string, string> = {
  monday: 'Segunda',
  tuesday: 'Terça',
  wednesday: 'Quarta',
  thursday: 'Quinta',
  friday: 'Sexta',
  saturday: 'Sábado',
  sunday: 'Domingo',
};

export function todaysWorkout(plan: WorkoutPlan | undefined): WorkoutDay | undefined {
  const today = DAYS[new Date().getDay()];
  return plan?.days?.find((d) => d.day_of_week === today);
}

/** Plan days ordered Monday → Sunday. */
export function sortedDays(plan: WorkoutPlan | undefined): WorkoutDay[] {
  const order = (d: WorkoutDay) => (DAYS.indexOf(d.day_of_week) + 6) % 7;
  return [...(plan?.days ?? [])].sort((a, b) => order(a) - order(b));
}

export function formatDuration(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** dd/MM/yyyy on the phone's calendar. */
export function formatDateBR(iso: string | null | undefined) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('pt-BR');
}

// ---------- Volt Fit display helpers ----------

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAY_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** Monday → Sunday of the current week. */
export function currentWeek(from = new Date()): Date[] {
  const monday = new Date(from);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

/** "16 Nov 2026" (or "16 Nov" without the year). */
export function formatDayMonth(d: Date | string | null | undefined, withYear = true) {
  if (d == null || d === '') return '-';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '-';
  const base = `${String(date.getDate()).padStart(2, '0')} ${MONTH_SHORT[date.getMonth()]}`;
  return withYear ? `${base} ${date.getFullYear()}` : base;
}

/** "Segunda, 16 Nov 2026" */
export function formatLongDate(d = new Date(), withYear = true) {
  return `${WEEKDAY_LONG[d.getDay()]}, ${formatDayMonth(d, withYear)}`;
}

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Plan days scheduled from today on (up to 7 days ahead), with their date. */
export function upcomingWorkouts(plan: WorkoutPlan | undefined, count = 2) {
  const out: { date: Date; day: WorkoutDay }[] = [];
  for (let i = 0; i < 7 && out.length < count; i++) {
    const date = new Date();
    date.setDate(date.getDate() + i);
    const day = plan?.days?.find((d) => d.day_of_week === DAYS[date.getDay()]);
    if (day) out.push({ date, day });
  }
  return out;
}

export const workoutTitle = (day: WorkoutDay) => day.name || day.focus || DAY_LABELS[day.day_of_week] || 'Treino';

/** Gym English that sometimes comes in a plan's names, in the app's own language. */
const GYM_WORDS: [RegExp, string][] = [
  [/\bfull[\s-]?body\b/gi, 'corpo inteiro'],
  [/\bupper(?:[\s-]body)?\b/gi, 'membros superiores'],
  [/\blower(?:[\s-]body)?\b/gi, 'membros inferiores'],
  [/\bchest\b/gi, 'peito'],
  [/\bback\b/gi, 'costas'],
  [/\blegs?\b/gi, 'pernas'],
  [/\bshoulders?\b/gi, 'ombros'],
  [/\barms?\b/gi, 'braços'],
];

/** "Treino C - Pernas e Core" and "Treino de Pernas e Core" → "Pernas e Core": the photo already says it is a workout. */
export function shortTitle(title: string) {
  let short = title.replace(/^treino\s+(?:\S{1,2}\s*[-–—:]|d[eao]s?\s)\s*(?=\S)/i, '');
  // The word keeps the capital it had: "Chest e Tríceps" → "Peito e Tríceps".
  for (const [word, own] of GYM_WORDS) short = short.replace(word, (found) => /^[A-Z]/.test(found) ? own.charAt(0).toUpperCase() + own.slice(1) : own);
  // "Treino corpo inteiro…" reads better without the word the photo already says.
  short = short.replace(/^treino\s+(?=corpo inteiro|membros )/i, '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** "6 exercícios · 55 min" (duration estimated from sets × reps + rest). */
export function workoutSummary(day: WorkoutDay) {
  const minutes = Math.round(
    day.exercises.reduce((s, ex) => s + ex.sets * (45 + (ex.rest_seconds ?? 60)), 0) / 60,
  );
  return `${day.exercises.length} exercícios${minutes ? ` · ${minutes} min` : ''}`;
}

/** 1234.5 → "1.235" (pt-BR thousands). */
export const formatInt = (n: number) => Number.isFinite(n) ? Math.round(n).toLocaleString('pt-BR') : '—';

/** 1800 ml → "1,8 L" */
export const formatLiters = (ml: number, unit = true) =>
  `${(ml / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}${unit ? ' L' : ''}`;

/** "82,4" */
export const formatDecimal = (n: number, digits = 1) =>
  Number.isFinite(n) ? n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';

/** Whole weeks elapsed since an ISO date. */
export function weeksSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return null;
  return Math.max(0, Math.floor((Date.now() - timestamp) / (7 * 864e5)));
}

// ---------- Week strip, next workout and exercise summaries ----------

export type WeekCell = {
  date: Date;
  weekday: string;
  /** Planned workout for that weekday, if any. */
  day?: WorkoutDay;
  /** Guided session planned for a weekday without a workout. */
  practice?: SessionId;
  /** A workout or guided session of at least 5 minutes was logged on that date (health app imports don't count). */
  done: boolean;
  today: boolean;
};

/** Shorter sessions (opened by mistake, a quick test) never count as a workout done. */
export const MIN_WORKOUT_SECONDS = 5 * 60;

type LoggedSession = { started_at: string; from_health?: boolean; duration_seconds: number; workout_name?: string; workout_day_id?: string | null; practice_key?: string };

/** A workout logged in the app (not imported from a health app) that lasted long enough to count. */
export function countsAsWorkout(s: LoggedSession) {
  return !s.from_health && s.duration_seconds >= MIN_WORKOUT_SECONDS;
}

const sameName = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Same planned day: by id when the server sends it, else by name (older history); a day without a name takes any. */
function didDay(s: LoggedSession, day: WorkoutDay) {
  if (s.practice_key) return false;
  if (s.workout_day_id) return s.workout_day_id === day.id;
  return !day.name || sameName(s.workout_name, day.name);
}

/** The session that did `day`'s workout on `date`, if any, long enough to count. Renaming the day keeps it. */
export function sessionForDay<S extends LoggedSession>(day: WorkoutDay | undefined, sessions: S[], date = new Date()): S | undefined {
  if (!day) return undefined;
  return sessions
    .filter((s) => countsAsWorkout(s) && isSameDay(new Date(s.started_at), date) && didDay(s, day))
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
}

/** Monday → Sunday of this week with the planned workout and whether it was trained. */
export function weekCells(plan: WorkoutPlan | undefined, sessions: LoggedSession[] = []): WeekCell[] {
  const now = new Date();
  return currentWeek(now).map((date) => ({
    date,
    weekday: WEEKDAY_SHORT[date.getDay()],
    day: plan?.days?.find((d) => d.day_of_week === DAYS[date.getDay()]),
    practice: plannedPractice(plan, date),
    done: sessions.some((s) => countsAsWorkout(s) && isSameDay(new Date(s.started_at), date)),
    today: isSameDay(date, now),
  }));
}

/** A calendar day of the month grid; days of the neighbouring months only complete the first and last weeks. */
export type MonthCell = WeekCell & { inMonth: boolean };

/** Every Monday → Sunday week that touches this month, and which one is the current week. */
export function monthWeeks(plan: WorkoutPlan | undefined, sessions: LoggedSession[] = []): { weeks: MonthCell[][]; current: number } {
  const now = new Date();
  const trained = new Set(sessions.filter(countsAsWorkout).map((s) => new Date(s.started_at).toDateString()));
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0, 12);
  const thisMonday = currentWeek(now)[0];
  const weeks: MonthCell[][] = [];
  let current = 0;
  for (let monday = currentWeek(new Date(now.getFullYear(), now.getMonth(), 1, 12))[0]; monday <= last;
    monday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7, 12)) {
    if (isSameDay(monday, thisMonday)) current = weeks.length;
    weeks.push(currentWeek(monday).map((date) => ({
      date,
      weekday: WEEKDAY_SHORT[date.getDay()],
      // The plan only speaks for this week on: it may not have existed in the earlier ones.
      day: monday < thisMonday && !isSameDay(monday, thisMonday) ? undefined : plan?.days?.find((d) => d.day_of_week === DAYS[date.getDay()]),
      practice: monday < thisMonday && !isSameDay(monday, thisMonday) ? undefined : plannedPractice(plan, date),
      done: trained.has(date.toDateString()),
      today: isSameDay(date, now),
      inMonth: date.getMonth() === now.getMonth(),
    })));
  }
  return { weeks, current };
}

/** The guided session planned for a date: only on weekdays without a workout. */
export function plannedPractice(plan: WorkoutPlan | undefined, date = new Date()): SessionId | undefined {
  const weekday = DAYS[date.getDay()];
  return plan?.days?.some((d) => d.day_of_week === weekday) ? undefined : plan?.practices?.[weekday];
}

/** The guided session `id` done on `date`, if any (`any` length: finishing it is what counts here). */
export function practiceDone<S extends LoggedSession>(id: SessionId | undefined, sessions: S[], date = new Date()): S | undefined {
  return id ? sessions.find((s) => s.practice_key === id && isSameDay(new Date(s.started_at), date)) : undefined;
}

/** One planned day of the week: a workout or a guided session. */
export type WeekEntry = { weekday: string; date: Date; day?: WorkoutDay; practice?: SessionId };

/** What is planned from today on, one week ahead, in order. */
export function weekAhead(plan: WorkoutPlan | undefined, from = new Date()): WeekEntry[] {
  return Array.from({ length: 7 }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12)).flatMap((date): WeekEntry[] => {
    const weekday = DAYS[date.getDay()];
    const day = plan?.days?.find((d) => d.day_of_week === weekday);
    const practice = plannedPractice(plan, date);
    return day || practice ? [{ weekday, date, day, practice }] : [];
  });
}

/** First planned workout after today, with its date ("Amanhã", "Quinta"…). */
export function nextWorkout(plan: WorkoutPlan | undefined): { date: Date; day: WorkoutDay } | undefined {
  for (let i = 1; i <= 7; i++) {
    const date = new Date();
    date.setDate(date.getDate() + i);
    const day = plan?.days?.find((d) => d.day_of_week === DAYS[date.getDay()]);
    if (day) return { date, day };
  }
  return undefined;
}

/** "Amanhã" for tomorrow, otherwise the weekday name. */
export function relativeDayLabel(date: Date) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return isSameDay(date, tomorrow) ? 'Amanhã' : WEEKDAY_LONG[date.getDay()];
}

/** Estimated minutes for a workout day (same estimate as `workoutSummary`). */
export function workoutMinutes(day: WorkoutDay) {
  return Math.round(day.exercises.reduce((s, ex) => s + ex.sets * (45 + (ex.rest_seconds ?? 60)), 0) / 60);
}

/** "8-12" → "8–12". */
export const repsLabel = (reps: string | number | null | undefined) => String(reps ?? '—').replace('-', '–');

/** "4 × 8–12 · 60 s" */
export function exerciseLine(ex: { sets: number; reps: string; rest_seconds?: number }) {
  return `${ex.sets} × ${repsLabel(ex.reps)}${ex.rest_seconds ? ` · ${ex.rest_seconds} s` : ''}`;
}
