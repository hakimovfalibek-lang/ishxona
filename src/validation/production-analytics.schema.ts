// ============================================================================
// FILE: src/validation/production-analytics.schema.ts
// Zod Query Validation for Production Analytics (Asia/Tashkent)
// ============================================================================
import { z } from 'zod';
import { WorkshopPosition } from '@prisma/client';
import {
  WORK_DATE_REGEX,
  toTashkentWorkDateString,
  workDateStringToDbDate,
  dbDateToWorkDateString,
} from '../config/timezone.js';

export const MAX_ANALYTICS_DATE_WINDOW_DAYS = 366;

/**
 * Validates that a string is strictly YYYY-MM-DD and represents a real calendar date
 * (rejects impossible dates such as 2026-02-30 or 2026-04-31 via round-trip UTC conversion).
 */
export function isValidTashkentWorkDate(dateStr: string): boolean {
  if (!WORK_DATE_REGEX.test(dateStr)) {
    return false;
  }
  try {
    const dbDate = workDateStringToDbDate(dateStr);
    if (Number.isNaN(dbDate.getTime())) {
      return false;
    }
    return dbDateToWorkDateString(dbDate) === dateStr;
  } catch {
    return false;
  }
}

/**
 * Enumerates all YYYY-MM-DD dates in [startWorkDate, endWorkDate] inclusive.
 * Enforces valid calendar dates, startWorkDate <= endWorkDate, and max 366 days.
 */
export function enumerateTashkentWorkDatesInclusive(
  startWorkDate: string,
  endWorkDate: string
): string[] {
  if (!isValidTashkentWorkDate(startWorkDate) || !isValidTashkentWorkDate(endWorkDate)) {
    throw new Error('Sana formati noto‘g‘ri (haqiqiy YYYY-MM-DD kalendar sanasi bo‘lishi shart).');
  }
  if (startWorkDate > endWorkDate) {
    throw new Error('Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas.');
  }

  const dates: string[] = [];
  const cursor = workDateStringToDbDate(startWorkDate);
  const end = workDateStringToDbDate(endWorkDate);

  while (cursor.getTime() <= end.getTime()) {
    dates.push(dbDateToWorkDateString(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (dates.length > MAX_ANALYTICS_DATE_WINDOW_DAYS) {
      throw new Error(
        `Sana oralig‘i maksimal ${MAX_ANALYTICS_DATE_WINDOW_DAYS} kalendar kundan oshmasligi shart.`
      );
    }
  }

  return dates;
}

/**
 * Computes exact Asia/Tashkent (UTC+05:00, no DST) start-of-day and end-of-day
 * instants for timestamp columns such as ReworkRecord.createdAt.
 */
export function getTashkentTimestampBounds(
  startWorkDate: string,
  endWorkDate: string
): { startTimestamp: Date; endTimestamp: Date } {
  if (!isValidTashkentWorkDate(startWorkDate) || !isValidTashkentWorkDate(endWorkDate)) {
    throw new Error('Sana formati noto‘g‘ri (YYYY-MM-DD).');
  }
  if (startWorkDate > endWorkDate) {
    throw new Error('Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas.');
  }

  const startTimestamp = new Date(`${startWorkDate}T00:00:00.000+05:00`);
  const endTimestamp = new Date(`${endWorkDate}T23:59:59.999+05:00`);

  return { startTimestamp, endTimestamp };
}

export const ProductionAnalyticsQuerySchema = z
  .object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    stageId: z
      .string()
      .uuid('Bosqich identifikatori (stageId) haqiqiy UUID formatida bo‘lishi shart.')
      .optional(),
    employeeId: z
      .string()
      .uuid('Xodim identifikatori (employeeId) haqiqiy UUID formatida bo‘lishi shart.')
      .optional(),
    position: z.nativeEnum(WorkshopPosition).optional(),
    workshopPosition: z.nativeEnum(WorkshopPosition).optional(),
    groupBy: z.enum(['day', 'month']).optional().default('day'),
    page: z.coerce.number().int().min(1).optional().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).optional().default(25),
  })
  .superRefine((data, ctx) => {
    const hasStart = data.startDate !== undefined && data.startDate !== '';
    const hasEnd = data.endDate !== undefined && data.endDate !== '';

    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasStart ? 'endDate' : 'startDate'],
        message: 'startDate va endDate parametrlari birgalikda kiritilishi shart.',
      });
      return;
    }

    if (hasStart && hasEnd) {
      const start = data.startDate!;
      const end = data.endDate!;

      const startValid = isValidTashkentWorkDate(start);
      const endValid = isValidTashkentWorkDate(end);

      if (!startValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['startDate'],
          message: 'Boshlanish sanasi (startDate) haqiqiy YYYY-MM-DD kalendar sanasi bo‘lishi shart.',
        });
      }

      if (!endValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message: 'Tugash sanasi (endDate) haqiqiy YYYY-MM-DD kalendar sanasi bo‘lishi shart.',
        });
      }

      if (!startValid || !endValid) {
        return;
      }

      if (start > end) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['startDate'],
          message: 'Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas.',
        });
        return;
      }

      try {
        enumerateTashkentWorkDatesInclusive(start, end);
      } catch (err: unknown) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message:
            err instanceof Error
              ? err.message
              : `Sana oralig‘i maksimal ${MAX_ANALYTICS_DATE_WINDOW_DAYS} kundan oshmasligi shart.`,
        });
      }
    }

    if (
      data.position !== undefined &&
      data.workshopPosition !== undefined &&
      data.position !== data.workshopPosition
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['position'],
        message: 'position va workshopPosition parametrlari bir-biriga zid bo‘lmasligi kerak.',
      });
    }
  })
  .transform((data) => {
    const todayWorkDate = toTashkentWorkDateString();
    const resolvedStart =
      data.startDate && data.startDate !== '' ? data.startDate : todayWorkDate;
    const resolvedEnd = data.endDate && data.endDate !== '' ? data.endDate : todayWorkDate;

    return {
      startDate: resolvedStart,
      endDate: resolvedEnd,
      stageId: data.stageId,
      employeeId: data.employeeId,
      position: data.position ?? data.workshopPosition,
      groupBy: data.groupBy,
      page: data.page,
      pageSize: data.pageSize,
    };
  });

export type ProductionAnalyticsQueryInput = z.infer<typeof ProductionAnalyticsQuerySchema>;