// ============================================================================
// FILE: src/validation/attendance.schema.ts
// Attendance Validation Schema & Pure Business-Rule Evaluation Engine
// ============================================================================
import { z } from 'zod';
import { AttendanceStatus, UserRole } from '@prisma/client';
import {
  WORK_DATE_REGEX,
  toTashkentTimeHHMM,
  hhmmToMinutes,
} from '../config/timezone.js';

export interface ScheduleContext {
  scheduledStartTimeHHMM: string | null;
  scheduledEndTimeHHMM?: string | null;
  gracePeriodMinutes: number;
  isScheduledDayOff: boolean;
  hasApprovedLeave: boolean;
  currentTashkentDateStr: string;
}

export const UpsertAttendanceInputSchema = z
  .object({
    employeeId: z
      .string()
      .uuid({ message: 'Xodim identifikatori (UUID) noto‘g‘ri formatda' }),
    workDate: z
      .string()
      .regex(WORK_DATE_REGEX, { message: 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart' }),
    status: z.nativeEnum(AttendanceStatus),
    checkInAt: z.date().nullable().optional().default(null),
    checkOutAt: z.date().nullable().optional().default(null),
    confirmAbsence: z.boolean().optional().default(false),
    note: z.string().max(500).nullable().optional().default(null),
    actorUserId: z
      .string()
      .uuid({ message: 'Amalni bajaruvchi foydalanuvchi identifikatori (UUID) noto‘g‘ri' }),
    actorRole: z.nativeEnum(UserRole),
  })
  .superRefine((data, ctx) => {
    // 4-qoida: Tasdiqlash bayroqchasisiz (confirmAbsence !== true) xodimni CONFIRMED_ABSENT qilish rad etiladi
    if (data.status === AttendanceStatus.CONFIRMED_ABSENT && data.confirmAbsence !== true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmAbsence'],
        message:
          'Xodimni "Kelmagan (Tasdiqlangan)" deb belgilash uchun confirmAbsence = true bo‘lishi shart.',
      });
    }

    if (
      data.checkInAt instanceof Date &&
      data.checkOutAt instanceof Date &&
      data.checkOutAt.getTime() <= data.checkInAt.getTime()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkOutAt'],
        message: 'Ketish vaqti (checkOutAt) kelish vaqtidan (checkInAt) keyin bo‘lishi shart.',
      });
    }
  });

export type UpsertAttendanceInput = z.infer<typeof UpsertAttendanceInputSchema>;

export interface EvaluatedAttendanceResult {
  finalStatus: AttendanceStatus;
  lateMinutes: number;
  isIncomplete: boolean;
  requiresAbsenceConfirmation: boolean;
}

/**
 * Pure domain evaluator for LAMBERTI OS attendance rules (Asia/Tashkent).
 */
export function evaluateAttendanceRecord(
  input: {
    employeeId: string;
    workDate: string;
    status: AttendanceStatus;
    checkInAt?: Date | null;
    checkOutAt?: Date | null;
    confirmAbsence?: boolean;
    note?: string | null;
    actorUserId: string;
    actorRole: UserRole;
  },
  schedule: ScheduleContext
): EvaluatedAttendanceResult {
  const checkInAt = input.checkInAt ?? null;
  const checkOutAt = input.checkOutAt ?? null;

  // 1 & 6-qoidalar: UNRECORDED holati
  if (input.status === AttendanceStatus.UNRECORDED && !checkInAt) {
    if (schedule.hasApprovedLeave) {
      return {
        finalStatus: AttendanceStatus.ON_APPROVED_LEAVE,
        lateMinutes: 0,
        isIncomplete: false,
        requiresAbsenceConfirmation: false,
      };
    }

    if (schedule.isScheduledDayOff) {
      return {
        finalStatus: AttendanceStatus.SCHEDULED_DAY_OFF,
        lateMinutes: 0,
        isIncomplete: false,
        requiresAbsenceConfirmation: false,
      };
    }

    return {
      finalStatus: AttendanceStatus.UNRECORDED,
      lateMinutes: 0,
      isIncomplete: false,
      requiresAbsenceConfirmation: false,
    };
  }

  // Tasdiqlangan ta'til yoki dam olish kuni
  if (
    input.status === AttendanceStatus.ON_APPROVED_LEAVE ||
    (schedule.hasApprovedLeave && !checkInAt)
  ) {
    return {
      finalStatus: AttendanceStatus.ON_APPROVED_LEAVE,
      lateMinutes: 0,
      isIncomplete: false,
      requiresAbsenceConfirmation: false,
    };
  }

  if (
    input.status === AttendanceStatus.SCHEDULED_DAY_OFF ||
    (schedule.isScheduledDayOff && !checkInAt)
  ) {
    return {
      finalStatus: AttendanceStatus.SCHEDULED_DAY_OFF,
      lateMinutes: 0,
      isIncomplete: false,
      requiresAbsenceConfirmation: false,
    };
  }

  // 4-qoida: CONFIRMED_ABSENT holati
  if (input.status === AttendanceStatus.CONFIRMED_ABSENT) {
    return {
      finalStatus: AttendanceStatus.CONFIRMED_ABSENT,
      lateMinutes: 0,
      isIncomplete: false,
      requiresAbsenceConfirmation: input.confirmAbsence !== true,
    };
  }

  // 2 & 3-qoidalar: Kelish vaqti (checkInAt) asosida PRESENT yoki LATE va kechikish daqiqasini hisoblash
  let finalStatus: AttendanceStatus =
    input.status === AttendanceStatus.LATE ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
  let lateMinutes = 0;

  if (checkInAt && schedule.scheduledStartTimeHHMM && !schedule.isScheduledDayOff) {
    const checkInHHMM = toTashkentTimeHHMM(checkInAt);
    const checkInMinutes = hhmmToMinutes(checkInHHMM);
    const scheduledStartMinutes = hhmmToMinutes(schedule.scheduledStartTimeHHMM);
    const graceCutoffMinutes = scheduledStartMinutes + Math.max(0, schedule.gracePeriodMinutes);

    if (checkInMinutes > graceCutoffMinutes) {
      finalStatus = AttendanceStatus.LATE;
      lateMinutes = checkInMinutes - scheduledStartMinutes;
    } else {
      finalStatus = AttendanceStatus.PRESENT;
      lateMinutes = 0;
    }
  }

  // 5-qoida: O'tgan kun uchun kelish vaqti bor, ammo ketish vaqti yo'q bo'lsa isIncomplete = true
  const isPastWorkDate = input.workDate < schedule.currentTashkentDateStr;
  const isIncomplete = Boolean(checkInAt && !checkOutAt && isPastWorkDate);

  return {
    finalStatus,
    lateMinutes,
    isIncomplete,
    requiresAbsenceConfirmation: false,
  };
}