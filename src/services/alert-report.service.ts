// ============================================================================
// FILE: src/services/alert-report.service.ts
// Alert Management & Attendance Reporting Service
// ============================================================================
import {
  PrismaClient,
  AlertResolutionStatus,
  AlertPriority,
  AlertType,
  AttendanceStatus,
  EmploymentStatus,
  LeaveApprovalStatus,
} from '@prisma/client';
import {
  WORK_DATE_REGEX,
  workDateStringToDbDate,
  dbDateToWorkDateString,
  toTashkentWorkDateString,
  getIsoDayOfWeekForWorkDate,
} from '../config/timezone.js';
import { AuthenticatedPrincipal } from '../auth/session.service.js';
import { AttendanceDomainError } from './attendance.service.js';

export interface DailyAttendanceSummaryDto {
  workDate: string;
  totalActiveEmployees: number;
  scheduledWorkingEmployees: number;
  presentOnTimeCount: number;
  lateCount: number;
  totalArrivedCount: number;
  confirmedAbsentCount: number;
  onApprovedLeaveCount: number;
  scheduledDayOffCount: number;
  unrecordedCount: number;
  incompleteRecordCount: number;
}

export class AlertAndReportService {
  constructor(private readonly prisma: PrismaClient) {}

  async listAlerts(params: {
    resolutionStatus?: AlertResolutionStatus;
    priority?: AlertPriority;
    type?: AlertType;
    workDate?: string;
    page: number;
    pageSize: number;
  }) {
    const where: Record<string, unknown> = {};
    if (params.resolutionStatus) where.resolutionStatus = params.resolutionStatus;
    if (params.priority) where.priority = params.priority;
    if (params.type) where.type = params.type;
    if (params.workDate) {
      if (!WORK_DATE_REGEX.test(params.workDate)) {
        throw new AttendanceDomainError('VALIDATION_ERROR', 'Noto‘g‘ri sana formati');
      }
      where.workDate = workDateStringToDbDate(params.workDate);
    }

    const skip = (params.page - 1) * params.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.alert.findMany({
        where,
        include: {
          employee: {
            select: { id: true, employeeCode: true, fullName: true, position: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: params.pageSize,
      }),
      this.prisma.alert.count({ where }),
    ]);

    return {
      items: items.map((a) => this.serializeAlert(a)),
      total,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async getAlertById(alertId: string) {
    const alert = await this.prisma.alert.findUnique({
      where: { id: alertId },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, position: true },
        },
      },
    });

    if (!alert) {
      throw new AttendanceDomainError('ALERT_NOT_FOUND', 'Ogohlantirish topilmadi');
    }

    return this.serializeAlert(alert);
  }

  async resolveAlert(
    principal: AuthenticatedPrincipal,
    alertId: string,
    resolutionNoteUz: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.alert.findUnique({ where: { id: alertId } });
      if (!existing) {
        throw new AttendanceDomainError('ALERT_NOT_FOUND', 'Ogohlantirish topilmadi');
      }

      const now = new Date();
      const updated = await tx.alert.update({
        where: { id: alertId },
        data: {
          resolutionStatus: AlertResolutionStatus.RESOLVED,
          resolvedById: principal.userId,
          resolvedAt: now,
          resolutionNote: resolutionNoteUz.trim() || 'Nazoratchi tomonidan ko‘rib chiqildi',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: principal.userId,
          entityType: 'Alert',
          entityId: updated.id,
          action: 'RESOLVE_ALERT',
          reason: updated.resolutionNote,
          beforeState: { resolutionStatus: existing.resolutionStatus },
          afterState: { resolutionStatus: updated.resolutionStatus },
          ipAddress: principal.ipAddress ?? null,
        },
      });

      return {
        id: updated.id,
        resolutionStatus: updated.resolutionStatus,
        resolvedAt: updated.resolvedAt?.toISOString() ?? null,
        resolutionNote: updated.resolutionNote,
      };
    });
  }

  async getDailyAttendanceSummary(
    workDateStr: string,
    currentTashkentDateStr: string = toTashkentWorkDateString()
  ): Promise<DailyAttendanceSummaryDto> {
    if (!WORK_DATE_REGEX.test(workDateStr)) {
      throw new AttendanceDomainError('VALIDATION_ERROR', 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart');
    }

    const workDateDb = workDateStringToDbDate(workDateStr);
    const isoDay = getIsoDayOfWeekForWorkDate(workDateStr);
    const isPastDay = workDateStr < currentTashkentDateStr;

    const [activeEmployees, attendanceRecords, approvedLeaves] = await Promise.all([
      this.prisma.employee.findMany({
        where: { employmentStatus: EmploymentStatus.ACTIVE },
        include: { workSchedule: { include: { days: true } } },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { workDate: workDateDb },
      }),
      this.prisma.leaveRecord.findMany({
        where: {
          status: LeaveApprovalStatus.APPROVED,
          startDate: { lte: workDateDb },
          endDate: { gte: workDateDb },
        },
      }),
    ]);

    const recordByEmpId = new Map(attendanceRecords.map((r) => [r.employeeId, r]));
    const leaveEmpIds = new Set(approvedLeaves.map((l) => l.employeeId));

    let presentOnTimeCount = 0;
    let lateCount = 0;
    let confirmedAbsentCount = 0;
    let onApprovedLeaveCount = 0;
    let scheduledDayOffCount = 0;
    let unrecordedCount = 0;
    let incompleteRecordCount = 0;

    for (const emp of activeEmployees) {
      const rec = recordByEmpId.get(emp.id);
      const dayRule = emp.workSchedule.days.find((d) => d.dayOfWeek === isoDay);
      const isDayOff = dayRule ? !dayRule.isWorkingDay : isoDay === 7;
      const hasLeave = leaveEmpIds.has(emp.id);

      const effectiveStatus = rec
        ? rec.status
        : hasLeave
        ? AttendanceStatus.ON_APPROVED_LEAVE
        : isDayOff
        ? AttendanceStatus.SCHEDULED_DAY_OFF
        : AttendanceStatus.UNRECORDED;

      if (effectiveStatus === AttendanceStatus.PRESENT) presentOnTimeCount++;
      else if (effectiveStatus === AttendanceStatus.LATE) lateCount++;
      else if (effectiveStatus === AttendanceStatus.CONFIRMED_ABSENT) confirmedAbsentCount++;
      else if (effectiveStatus === AttendanceStatus.ON_APPROVED_LEAVE) onApprovedLeaveCount++;
      else if (effectiveStatus === AttendanceStatus.SCHEDULED_DAY_OFF) scheduledDayOffCount++;
      else if (effectiveStatus === AttendanceStatus.UNRECORDED) unrecordedCount++;

      if (
        rec &&
        (rec.isIncomplete ||
          ((rec.status === AttendanceStatus.PRESENT || rec.status === AttendanceStatus.LATE) &&
            Boolean(rec.checkInAt) &&
            !rec.checkOutAt &&
            isPastDay))
      ) {
        incompleteRecordCount++;
      }
    }

    const totalActiveEmployees = activeEmployees.length;
    const scheduledWorkingEmployees = Math.max(
      0,
      totalActiveEmployees - scheduledDayOffCount - onApprovedLeaveCount
    );

    return {
      workDate: workDateStr,
      totalActiveEmployees,
      scheduledWorkingEmployees,
      presentOnTimeCount,
      lateCount,
      totalArrivedCount: presentOnTimeCount + lateCount,
      confirmedAbsentCount,
      onApprovedLeaveCount,
      scheduledDayOffCount,
      unrecordedCount,
      incompleteRecordCount,
    };
  }

  async getDateRangeAttendanceReport(startDateStr: string, endDateStr: string) {
    if (!WORK_DATE_REGEX.test(startDateStr) || !WORK_DATE_REGEX.test(endDateStr)) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Boshlanish va tugash sanalari YYYY-MM-DD formatida bo‘lishi shart'
      );
    }
    if (endDateStr < startDateStr) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Tugash sanasi boshlanish sanasidan oldin bo‘lishi mumkin emas'
      );
    }

    const startDb = workDateStringToDbDate(startDateStr);
    const endDb = workDateStringToDbDate(endDateStr);
    const diffDays = Math.round((endDb.getTime() - startDb.getTime()) / 86_400_000) + 1;

    if (diffDays > 62) {
      throw new AttendanceDomainError(
        'VALIDATION_ERROR',
        'Hisobot sanalar oralig‘i 62 kundan oshmasligi kerak'
      );
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        workDate: { gte: startDb, lte: endDb },
      },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, position: true },
        },
      },
      orderBy: [{ workDate: 'desc' }, { employee: { fullName: 'asc' } }],
    });

    const counts = {
      PRESENT: 0,
      LATE: 0,
      CONFIRMED_ABSENT: 0,
      ON_APPROVED_LEAVE: 0,
      SCHEDULED_DAY_OFF: 0,
      UNRECORDED: 0,
      incompleteCount: 0,
    };

    for (const r of records) {
      counts[r.status] = (counts[r.status] ?? 0) + 1;
      if (r.isIncomplete) counts.incompleteCount++;
    }

    return {
      startDate: startDateStr,
      endDate: endDateStr,
      daysInRange: diffDays,
      persistedRecordCounts: counts,
      records: records.map((r) => ({
        id: r.id,
        workDate: dbDateToWorkDateString(r.workDate),
        employee: r.employee,
        status: r.status,
        checkInAt: r.checkInAt ? r.checkInAt.toISOString() : null,
        checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
        lateMinutes: r.lateMinutes,
        isIncomplete: r.isIncomplete,
        note: r.note,
      })),
    };
  }

  private serializeAlert(a: any) {
    return {
      id: a.id,
      dedupeKey: a.dedupeKey,
      type: a.type,
      priority: a.priority,
      resolutionStatus: a.resolutionStatus,
      workDate: dbDateToWorkDateString(a.workDate),
      titleUz: a.titleUz,
      explanationUz: a.explanationUz,
      employee: a.employee ?? null,
      attendanceRecordId: a.attendanceRecordId,
      resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
      resolutionNote: a.resolutionNote,
    };
  }
}
