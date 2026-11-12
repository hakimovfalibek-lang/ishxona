// ============================================================================
// FILE: src/config/timezone.ts
// Asia/Tashkent (UTC+5) Business Date & PostgreSQL @db.Date Utilities
// ============================================================================

export const WORKSHOP_TIMEZONE = 'Asia/Tashkent';
export const WORK_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function toTashkentWorkDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: WORKSHOP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function toTashkentTimeHHMM(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: WORKSHOP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(date);
}

export function hhmmToMinutes(hhmm: string): number {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
}

export function createTashkentTimestamp(workDateStr: string, hhmm: string): Date {
  if (!WORK_DATE_REGEX.test(workDateStr)) {
    throw new Error(`Noto'g'ri ish sanasi formati: ${workDateStr}. Kutilgan format: YYYY-MM-DD`);
  }
  return new Date(`${workDateStr}T${hhmm}:00.000+05:00`);
}

export function workDateStringToDbDate(workDateStr: string): Date {
  if (!WORK_DATE_REGEX.test(workDateStr)) {
    throw new Error(`Noto'g'ri ish sanasi formati: ${workDateStr}. Kutilgan format: YYYY-MM-DD`);
  }
  const parsed = new Date(`${workDateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== workDateStr) {
    throw new Error(`Mavjud bo'lmagan kalendar sanasi: ${workDateStr}`);
  }
  return parsed;
}

export function dbDateToWorkDateString(dbDate: Date): string {
  return dbDate.toISOString().slice(0, 10);
}

export function getIsoDayOfWeekForWorkDate(workDateStr: string): number {
  const dbDate = workDateStringToDbDate(workDateStr);
  const utcDay = dbDate.getUTCDay();
  return utcDay === 0 ? 7 : utcDay;
}
