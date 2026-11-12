// ============================================================================
// FILE: src/services/attendance.service.ts
// Transactional Attendance Service with Audit Trail & Alert Lifecycle Management
// ============================================================================
import {
  PrismaClient,
  Prisma,
  AttendanceRecord,
  AttendanceStatus,
  EmploymentStatus,
  LeaveApprovalStatus,
  AlertType,
  AlertPriority,
  AlertResolutionStatus,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import {
  WORK_DATE_REGEX,
  workDateStringToDbDate,
  dbDateToWorkDateString,
  toTashkentWorkDateString,
  toTashkentTimeHHMM,
  getIsoDayOfWeekForWorkDate,
} from '../config/timezone.js';
import { hasPermission, PermissionAction } from '../types/domain.js';
import {
  evaluateAttendanceRecord,
  ScheduleContext,
} from '../validation/attendance.schema.js';

export interface AuthenticatedActorContext {
  readonly userId: string;
  readonly role: UserRole;
  readonly ipAddress?: string;
}

export type AttendanceErrorCode =
  | 'UNAUTHORIZED_ACTION'
  | 'VALIDATION_ERROR'
  | 'EMPLOYEE_NOT_FOUND'
  | 'EMPLOYEE_INACTIVE'
  | 'ATTENDANCE_RECORD_NOT_FOUND'
  | 'ALERT_NOT_FOUND'
  | 'CONFLICTING_ATTENDANCE_STATE'
  | 'MISSING_ARRIVAL_FOR_DEPARTURE'
  | 'ABSENCE_CONFIRMATION_REQUIRED';

export class AttendanceDomainError extends Error {
  public readonly code: AttendanceErrorCode;
  public readonly details?: unknown;

  constructor(code: AttendanceErrorCode, messageUz: string, details?: unknown) {
    super(messageUz);
    this.name = 'AttendanceDomainError';
    this.code = code;
    this.details = details;
  }
}

const BaseAttendanceCommandSchema = z.object({
  employeeId: z.string().uuid({ message: 'Xodim identifikatori (UUID) noto‘g‘ri formatda' }),
  workDate: z
    .string()
    .regex(WORK_DATE_REGEX, { message: 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart' }),
  note: z.string().max(500, { message: 'Izoh 500 belgidan oshmasligi kerak' }).optional(),
});

export const RecordArrivalCommandSchema = BaseAttendanceCommandSchema.extend({
  checkInAt: z.date({ error: 'Kelish vaqti (checkInAt) haqiqiy sana bo‘lishi shart' }),
});

export const RecordDepartureCommandSchema = BaseAttendanceCommandSchema.extend({
  checkOutAt: z.date({ error: 'Ketish vaqti (checkOutAt) haqiqiy sana bo‘lishi shart' }),
});

export const ConfirmAbsenceCommandSchema = BaseAttendanceCommandSchema.extend({
  confirmAbsence: z.boolean(),
  absenceReason: z
    .string()
    .trim()
    .min(3, { message: 'Kelmaslik sababi kamida 3 ta belgidan iborat bo‘lishi shart' })
    .max(500),
});

export const CorrectAttendanceCommandSchema = BaseAttendanceCommandSchema.extend({
  targetStatus: z.nativeEnum(AttendanceStatus),
  checkInAt: z.date().nullable().optional(),
  checkOutAt: z.date().nullable().optional(),
  confirmAbsence: z.boolean().optional().default(false),
  correctionReason: z
    .string()
    .trim()
    .min(4, { message: 'Davomatni tahrirlash sababi (correctionReason) kiritilishi shart' })
    .max(500),
});

export type RecordArrivalCommand = z.infer<typeof RecordArrivalCommandSchema>;
export type RecordDepartureCommand = z.infer<typeof RecordDepartureCommandSchema>;
export type ConfirmAbsenceCommand = z.infer<typeof ConfirmAbsenceCommandSchema>;
export type CorrectAttendanceCommand = z.infer<typeof CorrectAttendanceCommandSchema>;

export interface DailyEmployeeAttendanceView {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  workDate: string;
  effectiveStatus: AttendanceStatus;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  lateMinutes: number;
  isIncomplete: boolean;
  isScheduledDayOff: boolean;
  hasApprovedLeave: boolean;
  requiresAttention: boolean;
  note: string | null;
  persistedRecordId: string | null;
}

export class AttendanceService {
  constructor(private readonly prisma: PrismaClient) {}

  async recordArrival(
    actor: AuthenticatedActorContext,
    rawInput: RecordArrivalCommand
  ): Promise<AttendanceRecord> {
    this.assertPermission(actor, 'attendance:write');
    const input = this.parseInput(RecordArrivalCommandSchema, rawInput);
    const workDateDb = workDateStringToDbDate(input.workDate);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { employee, scheduleCtx } = await this.loadEmployeeAndScheduleContext(
          tx,
          input.employeeId,
          input.workDate,
          workDateDb
        );

        const existing = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_workDate: {
              employeeId: employee.id,
              workDate: workDateDb,
            },
          },
        });

        if (existing?.checkOutAt && existing.checkOutAt.getTime() <= input.checkInAt.getTime()) {
          throw new AttendanceDomainError(
            'VALIDATION_ERROR',
            'Kiritilayotgan kelish vaqti mavjud ketish vaqtidan oldin bo‘lishi shart'
          );
        }

        if (existing?.status === AttendanceStatus.CONFIRMED_ABSENT) {
          throw new AttendanceDomainError(
            'CONFLICTING_ATTENDANCE_STATE',
            'Xodim ushbu sana uchun "Kelmagan (Tasdiqlangan)" deb belgilangan. O‘zgartirish uchun tahrirlash amalidan foydalaning.'
          );
        }

        const evaluated = evaluateAttendanceRecord(
          {
            employeeId: employee.id,
            workDate: input.workDate,
            status: AttendanceStatus.PRESENT,
            checkInAt: input.checkInAt,
            checkOutAt: existing?.checkOutAt ?? null,
            confirmAbsence: false,
            note: input.note,
            actorUserId: actor.userId,
            actorRole: actor.role,
          },
          scheduleCtx
        );

        const saved = existing
          ? await tx.attendanceRecord.update({
              where: { id: existing.id },
              data: {
                status: evaluated.finalStatus,
                checkInAt: input.checkInAt,
                lateMinutes: evaluated.lateMinutes,
                isIncomplete: evaluated.isIncomplete,
                note: input.note !== undefined ? input.note : existing.note,
                lastUpdatedById: actor.userId,
              },
            })
          : await tx.attendanceRecord.create({
              data: {
                employeeId: employee.id,
                workDate: workDateDb,
                status: evaluated.finalStatus,
                checkInAt: input.checkInAt,
                checkOutAt: null,
                lateMinutes: evaluated.lateMinutes,
                isIncomplete: evaluated.isIncomplete,
                note: input.note ?? null,
                recordedById: actor.userId,
                lastUpdatedById: actor.userId,
              },
            });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            entityType: 'AttendanceRecord',
            entityId: saved.id,
            action: existing ? 'RECORD_ARRIVAL_UPDATE' : 'RECORD_ARRIVAL_CREATE',
            reason: input.note ?? 'Xodimning ishga kelish vaqti qayd etildi',
            beforeState: existing ? this.toAuditSnapshot(existing) : Prisma.JsonNull,
            afterState: this.toAuditSnapshot(saved),
            ipAddress: actor.ipAddress ?? null,
          },
        });

        await this.syncAttendanceAlertsInTx(
          tx,
          actor,
          employee,
          saved,
          input.workDate,
          scheduleCtx
        );

        return saved;
      });
    } catch (err) {
      throw this.normalizeDatabaseError(err);
    }
  }

  async recordDeparture(
    actor: AuthenticatedActorContext,
    rawInput: RecordDepartureCommand
  ): Promise<AttendanceRecord> {
    this.assertPermission(actor, 'attendance:write');
    const input = this.parseInput(RecordDepartureCommandSchema, rawInput);
    const workDateDb = workDateStringToDbDate(input.workDate);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { employee, scheduleCtx } = await this.loadEmployeeAndScheduleContext(
          tx,
          input.employeeId,
          input.workDate,
          workDateDb
        );

        const existing = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_workDate: {
              employeeId: employee.id,
              workDate: workDateDb,
            },
          },
        });

        if (!existing || !existing.checkInAt) {
          throw new AttendanceDomainError(
            'MISSING_ARRIVAL_FOR_DEPARTURE',
            'Xodimning kelish vaqti kiritilmagan. Soxta kelish vaqti yaratilmasligi uchun avval kelish vaqtini kiriting.'
          );
        }

        if (
          existing.status !== AttendanceStatus.PRESENT &&
          existing.status !== AttendanceStatus.LATE
        ) {
          throw new AttendanceDomainError(
            'CONFLICTING_ATTENDANCE_STATE',
            `Joriy davomat holati (${existing.status}) uchun ketish vaqtini yozib bo‘lmaydi.`
          );
        }

        if (input.checkOutAt.getTime() <= existing.checkInAt.getTime()) {
          throw new AttendanceDomainError(
            'VALIDATION_ERROR',
            'Ketish vaqti kelish vaqtidan keyin bo‘lishi shart'
          );
        }

        const updated = await tx.attendanceRecord.update({
          where: { id: existing.id },
          data: {
            checkOutAt: input.checkOutAt,
            isIncomplete: false,
            note: input.note !== undefined ? input.note : existing.note,
            lastUpdatedById: actor.userId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            entityType: 'AttendanceRecord',
            entityId: updated.id,
            action: 'RECORD_DEPARTURE',
            reason: input.note ?? 'Xodimning ishdan ketish vaqti qayd etildi',
            beforeState: this.toAuditSnapshot(existing),
            afterState: this.toAuditSnapshot(updated),
            ipAddress: actor.ipAddress ?? null,
          },
        });

        await this.syncAttendanceAlertsInTx(
          tx,
          actor,
          employee,
          updated,
          input.workDate,
          scheduleCtx
        );

        return updated;
      });
    } catch (err) {
      throw this.normalizeDatabaseError(err);
    }
  }

  async confirmAbsence(
    actor: AuthenticatedActorContext,
    rawInput: ConfirmAbsenceCommand
  ): Promise<AttendanceRecord> {
    this.assertPermission(actor, 'attendance:confirm_absence');
    const input = this.parseInput(ConfirmAbsenceCommandSchema, rawInput);

    if (!input.confirmAbsence) {
      throw new AttendanceDomainError(
        'ABSENCE_CONFIRMATION_REQUIRED',
        'Xodim haqiqatan kelmaganini tasdiqlash bayroqchasi (confirmAbsence: true) belgilanishi shart'
      );
    }

    const workDateDb = workDateStringToDbDate(input.workDate);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { employee, scheduleCtx } = await this.loadEmployeeAndScheduleContext(
          tx,
          input.employeeId,
          input.workDate,
          workDateDb
        );

        if (scheduleCtx.hasApprovedLeave) {
          throw new AttendanceDomainError(
            'CONFLICTING_ATTENDANCE_STATE',
            'Xodim ushbu sanada tasdiqlangan ruxsatda (ON_APPROVED_LEAVE). Uni kelmagan deb tasdiqlash mumkin emas.'
          );
        }

        if (scheduleCtx.isScheduledDayOff) {
          throw new AttendanceDomainError(
            'CONFLICTING_ATTENDANCE_STATE',
            'Ushbu sana xodimning ish jadvali bo‘yicha dam olish kuni hisoblanadi.'
          );
        }

        const existing = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_workDate: {
              employeeId: employee.id,
              workDate: workDateDb,
            },
          },
        });

        if (existing?.checkInAt) {
          throw new AttendanceDomainError(
            'CONFLICTING_ATTENDANCE_STATE',
            'Xodim uchun kelish vaqti allaqachon yozilgan. Kelish yozuvini o‘chirish uchun tahrirlash amalidan sabab ko‘rsatgan holda foydalaning.'
          );
        }

        const now = new Date();
        const saved = existing
          ? await tx.attendanceRecord.update({
              where: { id: existing.id },
              data: {
                status: AttendanceStatus.CONFIRMED_ABSENT,
                checkInAt: null,
                checkOutAt: null,
                lateMinutes: 0,
                isIncomplete: false,
                absenceConfirmedById: actor.userId,
                absenceConfirmedAt: now,
                absenceReason: input.absenceReason,
                note: input.note ?? input.absenceReason,
                lastUpdatedById: actor.userId,
              },
            })
          : await tx.attendanceRecord.create({
              data: {
                employeeId: employee.id,
                workDate: workDateDb,
                status: AttendanceStatus.CONFIRMED_ABSENT,
                checkInAt: null,
                checkOutAt: null,
                lateMinutes: 0,
                isIncomplete: false,
                absenceConfirmedById: actor.userId,
                absenceConfirmedAt: now,
                absenceReason: input.absenceReason,
                note: input.note ?? input.absenceReason,
                recordedById: actor.userId,
                lastUpdatedById: actor.userId,
              },
            });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            entityType: 'AttendanceRecord',
            entityId: saved.id,
            action: 'CONFIRM_ABSENCE',
            reason: input.absenceReason,
            beforeState: existing ? this.toAuditSnapshot(existing) : Prisma.JsonNull,
            afterState: this.toAuditSnapshot(saved),
            ipAddress: actor.ipAddress ?? null,
          },
        });

        await this.syncAttendanceAlertsInTx(
          tx,
          actor,
          employee,
          saved,
          input.workDate,
          scheduleCtx
        );

        return saved;
      });
    } catch (err) {
      throw this.normalizeDatabaseError(err);
    }
  }

  async correctAttendanceRecord(
    actor: AuthenticatedActorContext,
    rawInput: CorrectAttendanceCommand
  ): Promise<AttendanceRecord> {
    this.assertPermission(actor, 'attendance:write');
    const input = this.parseInput(CorrectAttendanceCommandSchema, rawInput);

    if (input.targetStatus === AttendanceStatus.CONFIRMED_ABSENT) {
      this.assertPermission(actor, 'attendance:confirm_absence');
      if (!input.confirmAbsence) {
        throw new AttendanceDomainError(
          'ABSENCE_CONFIRMATION_REQUIRED',
          'Kelmaganlikni tasdiqlash uchun confirmAbsence: true bo‘lishi shart'
        );
      }
    }

    if (
      (input.targetStatus === AttendanceStatus.PRESENT ||
        input.targetStatus === AttendanceStatus.LATE) &&
      !input.checkInAt
    ) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Kelgan yoki kechikkan holat uchun kelish vaqti (checkInAt) kiritilishi shart'
      );
    }

    if (
      input.checkInAt &&
      input.checkOutAt &&
      input.checkOutAt.getTime() <= input.checkInAt.getTime()
    ) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Ketish vaqti kelish vaqtidan keyin bo‘lishi shart'
      );
    }

    const workDateDb = workDateStringToDbDate(input.workDate);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { employee, scheduleCtx } = await this.loadEmployeeAndScheduleContext(
          tx,
          input.employeeId,
          input.workDate,
          workDateDb
        );

        const existing = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_workDate: {
              employeeId: employee.id,
              workDate: workDateDb,
            },
          },
        });

        const evaluated = evaluateAttendanceRecord(
          {
            employeeId: employee.id,
            workDate: input.workDate,
            status: input.targetStatus,
            checkInAt: input.checkInAt ?? null,
            checkOutAt: input.checkOutAt ?? null,
            confirmAbsence: input.confirmAbsence ?? false,
            note: input.note,
            actorUserId: actor.userId,
            actorRole: actor.role,
          },
          scheduleCtx
        );

        const isConfirmedAbsent = evaluated.finalStatus === AttendanceStatus.CONFIRMED_ABSENT;
        const allowsTimestamps =
          evaluated.finalStatus === AttendanceStatus.PRESENT ||
          evaluated.finalStatus === AttendanceStatus.LATE;

        const now = new Date();
        const saved = existing
          ? await tx.attendanceRecord.update({
              where: { id: existing.id },
              data: {
                status: evaluated.finalStatus,
                checkInAt: allowsTimestamps ? (input.checkInAt ?? null) : null,
                checkOutAt: allowsTimestamps ? (input.checkOutAt ?? null) : null,
                lateMinutes: evaluated.lateMinutes,
                isIncomplete: evaluated.isIncomplete,
                absenceConfirmedById: isConfirmedAbsent ? actor.userId : null,
                absenceConfirmedAt: isConfirmedAbsent ? now : null,
                absenceReason: isConfirmedAbsent ? input.correctionReason : null,
                note: input.note ?? input.correctionReason,
                lastUpdatedById: actor.userId,
              },
            })
          : await tx.attendanceRecord.create({
              data: {
                employeeId: employee.id,
                workDate: workDateDb,
                status: evaluated.finalStatus,
                checkInAt: allowsTimestamps ? (input.checkInAt ?? null) : null,
                checkOutAt: allowsTimestamps ? (input.checkOutAt ?? null) : null,
                lateMinutes: evaluated.lateMinutes,
                isIncomplete: evaluated.isIncomplete,
                absenceConfirmedById: isConfirmedAbsent ? actor.userId : null,
                absenceConfirmedAt: isConfirmedAbsent ? now : null,
                absenceReason: isConfirmedAbsent ? input.correctionReason : null,
                note: input.note ?? input.correctionReason,
                recordedById: actor.userId,
                lastUpdatedById: actor.userId,
              },
            });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            entityType: 'AttendanceRecord',
            entityId: saved.id,
            action: 'CORRECT_ATTENDANCE',
            reason: input.correctionReason,
            beforeState: existing ? this.toAuditSnapshot(existing) : Prisma.JsonNull,
            afterState: this.toAuditSnapshot(saved),
            ipAddress: actor.ipAddress ?? null,
          },
        });

        await this.syncAttendanceAlertsInTx(
          tx,
          actor,
          employee,
          saved,
          input.workDate,
          scheduleCtx
        );

        return saved;
      });
    } catch (err) {
      throw this.normalizeDatabaseError(err);
    }
  }

  async getEmployeeDailyAttendanceState(
    actor: AuthenticatedActorContext,
    employeeId: string,
    workDateStr: string,
    currentTashkentDateStr: string = toTashkentWorkDateString()
  ): Promise<DailyEmployeeAttendanceView> {
    this.assertPermission(actor, 'attendance:read');
    if (!WORK_DATE_REGEX.test(workDateStr)) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'
      );
    }

    const workDateDb = workDateStringToDbDate(workDateStr);

    const { employee, scheduleCtx } = await this.loadEmployeeAndScheduleContext(
      this.prisma,
      employeeId,
      workDateStr,
      workDateDb,
      currentTashkentDateStr
    );

    const existing = await this.prisma.attendanceRecord.findUnique({
      where: {
        employeeId_workDate: {
          employeeId: employee.id,
          workDate: workDateDb,
        },
      },
    });

    if (!existing) {
      const effectiveStatus = scheduleCtx.hasApprovedLeave
        ? AttendanceStatus.ON_APPROVED_LEAVE
        : scheduleCtx.isScheduledDayOff
        ? AttendanceStatus.SCHEDULED_DAY_OFF
        : AttendanceStatus.UNRECORDED;

      return {
        employeeId: employee.id,
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        workDate: workDateStr,
        effectiveStatus,
        checkInAt: null,
        checkOutAt: null,
        lateMinutes: 0,
        isIncomplete: false,
        isScheduledDayOff: scheduleCtx.isScheduledDayOff,
        hasApprovedLeave: scheduleCtx.hasApprovedLeave,
        requiresAttention: effectiveStatus === AttendanceStatus.UNRECORDED,
        note: null,
        persistedRecordId: null,
      };
    }

    const isPastDay = workDateStr < currentTashkentDateStr;
    const isIncomplete =
      existing.isIncomplete ||
      ((existing.status === AttendanceStatus.PRESENT ||
        existing.status === AttendanceStatus.LATE) &&
        Boolean(existing.checkInAt) &&
        !existing.checkOutAt &&
        isPastDay);

    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      workDate: workDateStr,
      effectiveStatus: existing.status,
      checkInAt: existing.checkInAt,
      checkOutAt: existing.checkOutAt,
      lateMinutes: existing.lateMinutes,
      isIncomplete,
      isScheduledDayOff: scheduleCtx.isScheduledDayOff,
      hasApprovedLeave: scheduleCtx.hasApprovedLeave,
      requiresAttention:
        existing.status === AttendanceStatus.UNRECORDED || isIncomplete,
      note: existing.note,
      persistedRecordId: existing.id,
    };
  }

  private assertPermission(actor: AuthenticatedActorContext, action: PermissionAction): void {
    if (!actor?.userId || !hasPermission(actor.role, action)) {
      throw new AttendanceDomainError(
        'UNAUTHORIZED_ACTION',
        `Ushbu amalni bajarish uchun ruxsat yo‘q (${action})`
      );
    }
  }

  private parseInput<T>(schema: z.ZodSchema<T>, rawInput: unknown): T {
    const parsed = schema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Ma’lumotlar validatsiyadan o‘tmadi';
      throw new AttendanceDomainError('VALIDATION_ERROR', firstIssue, parsed.error.issues);
    }
    return parsed.data;
  }

  private async loadEmployeeAndScheduleContext(
    db: Prisma.TransactionClient | PrismaClient,
    employeeId: string,
    workDateStr: string,
    workDateDb: Date,
    currentTashkentDateStr: string = toTashkentWorkDateString()
  ) {
    const employee = await db.employee.findUnique({
      where: { id: employeeId },
      include: {
        workSchedule: {
          include: { days: true },
        },
      },
    });

    if (!employee) {
      throw new AttendanceDomainError('EMPLOYEE_NOT_FOUND', 'Xodim topilmadi');
    }

    if (employee.employmentStatus === EmploymentStatus.INACTIVE) {
      throw new AttendanceDomainError(
        'EMPLOYEE_INACTIVE',
        'Nofaol (bo‘shagan) xodim uchun yangi davomat amali bajarilmaydi'
      );
    }

    const isoDay = getIsoDayOfWeekForWorkDate(workDateStr);
    const dayRule = employee.workSchedule.days.find((d) => d.dayOfWeek === isoDay);
    const isScheduledDayOff = dayRule ? !dayRule.isWorkingDay : isoDay === 7;
    const scheduledStartTimeHHMM = dayRule?.customStart ?? employee.workSchedule.startTime;

    const approvedLeave = await db.leaveRecord.findFirst({
      where: {
        employeeId: employee.id,
        status: LeaveApprovalStatus.APPROVED,
        startDate: { lte: workDateDb },
        endDate: { gte: workDateDb },
      },
    });

    const scheduleCtx: ScheduleContext = {
      scheduledStartTimeHHMM,
      gracePeriodMinutes: employee.workSchedule.gracePeriodMinutes,
      isScheduledDayOff,
      hasApprovedLeave: Boolean(approvedLeave),
      currentTashkentDateStr,
    };

    return { employee, scheduleCtx };
  }

  private async syncAttendanceAlertsInTx(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedActorContext,
    employee: { id: string; fullName: string },
    record: AttendanceRecord,
    workDateStr: string,
    scheduleCtx: ScheduleContext
  ): Promise<void> {
    const missingInKey = `MISSING_CHECK_IN:${employee.id}:${workDateStr}`;
    const missingOutKey = `MISSING_CHECK_OUT:${employee.id}:${workDateStr}`;
    const needsCheckKey = `ATTENDANCE_NEEDS_CHECK:${employee.id}:${workDateStr}`;
    const now = new Date();

    if (record.status !== AttendanceStatus.UNRECORDED) {
      await tx.alert.updateMany({
        where: {
          dedupeKey: missingInKey,
          resolutionStatus: AlertResolutionStatus.OPEN,
        },
        data: {
          resolutionStatus: AlertResolutionStatus.AUTO_RESOLVED,
          resolvedById: actor.userId,
          resolvedAt: now,
          resolutionNote: `Davomat holati "${record.status}" sifatida qayd etildi`,
        },
      });
    } else if (!scheduleCtx.hasApprovedLeave && !scheduleCtx.isScheduledDayOff) {
      await tx.alert.upsert({
        where: { dedupeKey: missingInKey },
        update: {
          resolutionStatus: AlertResolutionStatus.OPEN,
          attendanceRecordId: record.id,
          resolvedById: null,
          resolvedAt: null,
          resolutionNote: null,
        },
        create: {
          dedupeKey: missingInKey,
          type: AlertType.MISSING_CHECK_IN,
          priority: AlertPriority.HIGH,
          resolutionStatus: AlertResolutionStatus.OPEN,
          workDate: record.workDate,
          titleUz: 'Kelganligi belgilanmagan',
          explanationUz: `${employee.fullName} uchun ${workDateStr} sanasida davomat holati belgilanmagan.`,
          employeeId: employee.id,
          attendanceRecordId: record.id,
        },
      });
    }

    if (record.isIncomplete) {
      await tx.alert.upsert({
        where: { dedupeKey: missingOutKey },
        update: {
          resolutionStatus: AlertResolutionStatus.OPEN,
          attendanceRecordId: record.id,
          resolvedById: null,
          resolvedAt: null,
          resolutionNote: null,
        },
        create: {
          dedupeKey: missingOutKey,
          type: AlertType.MISSING_CHECK_OUT,
          priority: AlertPriority.HIGH,
          resolutionStatus: AlertResolutionStatus.OPEN,
          workDate: record.workDate,
          titleUz: 'Ketish vaqti belgilanmagan',
          explanationUz: `${employee.fullName} uchun ${workDateStr} sanasida kelish vaqti kiritilgan, ammo ketish vaqti belgilanmagan (chala yozuv).`,
          employeeId: employee.id,
          attendanceRecordId: record.id,
        },
      });
    } else {
      await tx.alert.updateMany({
        where: {
          dedupeKey: missingOutKey,
          resolutionStatus: AlertResolutionStatus.OPEN,
        },
        data: {
          resolutionStatus: AlertResolutionStatus.AUTO_RESOLVED,
          resolvedById: actor.userId,
          resolvedAt: now,
          resolutionNote: 'Ketish vaqti kiritildi yoki davomat holati yangilandi',
        },
      });
    }

    if (record.status === AttendanceStatus.LATE && record.checkInAt) {
      const checkInHHMM = toTashkentTimeHHMM(record.checkInAt);
      await tx.alert.upsert({
        where: { dedupeKey: needsCheckKey },
        update: {
          attendanceRecordId: record.id,
          explanationUz: `${employee.fullName} ishga belgilangan me’yordan (${scheduleCtx.scheduledStartTimeHHMM}) ${record.lateMinutes} daqiqa kechikib, soat ${checkInHHMM} da keldi.`,
        },
        create: {
          dedupeKey: needsCheckKey,
          type: AlertType.ATTENDANCE_NEEDS_CHECK,
          priority: AlertPriority.MEDIUM,
          resolutionStatus: AlertResolutionStatus.OPEN,
          workDate: record.workDate,
          titleUz: 'Davomat yozuvi tekshirilishi kerak (Kechikish)',
          explanationUz: `${employee.fullName} ishga belgilangan me’yordan (${scheduleCtx.scheduledStartTimeHHMM}) ${record.lateMinutes} daqiqa kechikib, soat ${checkInHHMM} da keldi.`,
          employeeId: employee.id,
          attendanceRecordId: record.id,
        },
      });
    } else {
      await tx.alert.updateMany({
        where: {
          dedupeKey: needsCheckKey,
          resolutionStatus: AlertResolutionStatus.OPEN,
        },
        data: {
          resolutionStatus: AlertResolutionStatus.AUTO_RESOLVED,
          resolvedById: actor.userId,
          resolvedAt: now,
          resolutionNote: 'Davomat holati o‘zgartirildi',
        },
      });
    }
  }

  private toAuditSnapshot(record: AttendanceRecord): Prisma.InputJsonObject {
    return {
      id: record.id,
      employeeId: record.employeeId,
      workDate: dbDateToWorkDateString(record.workDate),
      status: record.status,
      checkInAt: record.checkInAt ? record.checkInAt.toISOString() : null,
      checkOutAt: record.checkOutAt ? record.checkOutAt.toISOString() : null,
      lateMinutes: record.lateMinutes,
      isIncomplete: record.isIncomplete,
      absenceConfirmedById: record.absenceConfirmedById,
      absenceConfirmedAt: record.absenceConfirmedAt
        ? record.absenceConfirmedAt.toISOString()
        : null,
      absenceReason: record.absenceReason,
      note: record.note,
    };
  }

  private normalizeDatabaseError(err: unknown): Error {
    if (err instanceof AttendanceDomainError) {
      return err;
    }
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      return new AttendanceDomainError(
        'CONFLICTING_ATTENDANCE_STATE',
        'Ushbu xodim va ish sanasi uchun davomat yozuvi parallel so‘rov orqali allaqachon yaratilgan (Unique constraint P2002).'
      );
    }
    return err instanceof Error ? err : new Error('Noma’lum ma’lumotlar bazasi xatoligi');
  }
}
