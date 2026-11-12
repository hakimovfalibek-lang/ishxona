import { z } from 'zod';
import { toTashkentWorkDateString, WORK_DATE_REGEX, workDateStringToDbDate, dbDateToWorkDateString } from '../config/timezone.js';

export function isValidTashkentWorkDate(dateStr: string): boolean {
  if (!WORK_DATE_REGEX.test(dateStr)) return false;
  try {
    const dbDate = workDateStringToDbDate(dateStr);
    if (Number.isNaN(dbDate.getTime())) return false;
    return dbDateToWorkDateString(dbDate) === dateStr;
  } catch {
    return false;
  }
}

export function enumerateWorkDatesInclusive(startWorkDate: string, endWorkDate: string): string[] {
  if (!isValidTashkentWorkDate(startWorkDate) || !isValidTashkentWorkDate(endWorkDate)) {
    throw new Error('Sana formati noto‘g‘ri (YYYY-MM-DD).');
  }
  if (startWorkDate > endWorkDate) throw new Error('Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas.');

  const dates: string[] = [];
  const cursor = workDateStringToDbDate(startWorkDate);
  const end = workDateStringToDbDate(endWorkDate);

  while (cursor.getTime() <= end.getTime()) {
    dates.push(dbDateToWorkDateString(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (dates.length > 366) throw new Error('Sana oralig‘i maksimal 366 kundan oshmasligi shart.');
  }
  return dates;
}

export const AnalyticsAttendanceQuerySchema = z.object({
  preset: z.enum(['today', 'this_week', 'this_month', 'custom']).optional().default('this_week'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  groupBy: z.enum(['day', 'week', 'month']).optional().default('day'),
  employeeIds: z.union([z.string(), z.array(z.string())]).optional().transform((val) => {
    if (!val) return [];
    const rawList = Array.isArray(val) ? val.flatMap((v) => v.split(',')) : val.split(',');
    return Array.from(new Set(rawList.map((s) => s.trim()).filter(Boolean)));
  }),
}).superRefine((data, ctx) => {
  const todayWorkDate = toTashkentWorkDateString();
  if (data.preset === 'custom') {
    if (!data.startDate || !data.endDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startDate'], message: 'Sana oralig‘i kiritilishi shart.' });
      return;
    }
  }
  if (data.startDate && data.endDate && isValidTashkentWorkDate(data.startDate) && isValidTashkentWorkDate(data.endDate)) {
    if (data.startDate > data.endDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startDate'], message: 'Boshlanish sanasi katta bo‘lishi mumkin emas.' });
    } else if (data.endDate > todayWorkDate || data.startDate > todayWorkDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'Kelajakdagi sanalar uchun tahlil tuzilmaydi.' });
    }
  }
});
export type AnalyticsAttendanceQueryInput = z.infer<typeof AnalyticsAttendanceQuerySchema>;
