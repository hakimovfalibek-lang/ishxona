import { PrismaClient, AttendanceStatus, WorkshopPosition } from '@prisma/client';
import {
  WORKSHOP_TIMEZONE,
  toTashkentWorkDateString,
  workDateStringToDbDate,
  dbDateToWorkDateString,
  getIsoDayOfWeekForWorkDate,
} from '../config/timezone.js';
import { AnalyticsAttendanceQueryInput, enumerateWorkDatesInclusive } from '../validation/analytics.schema.js';

export class AnalyticsDomainError extends Error {
  constructor(public readonly code: 'VALIDATION_ERROR' | 'SCHEDULE_CONFIGURATION_ERROR', messageUz: string, public readonly statusCode: number = 400) {
    super(messageUz);
    this.name = 'AnalyticsDomainError';
  }
}

export function resolvePresetDateRangeTashkent(
  preset: 'today' | 'this_week' | 'this_month' | 'custom',
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string } {
  const todayStr = toTashkentWorkDateString();
  if (preset === 'custom') {
    if (!customStart || !customEnd) throw new AnalyticsDomainError('VALIDATION_ERROR', 'Sanalarni kiriting.', 400);
    enumerateWorkDatesInclusive(customStart, customEnd);
    return { startDate: customStart, endDate: customEnd };
  }
  if (preset === 'today') return { startDate: todayStr, endDate: todayStr };

  const todayDb = workDateStringToDbDate(todayStr);
  if (preset === 'this_week') {
    const isoDay = getIsoDayOfWeekForWorkDate(todayStr);
    todayDb.setUTCDate(todayDb.getUTCDate() - (isoDay - 1));
    return { startDate: dbDateToWorkDateString(todayDb), endDate: todayStr };
  }
  return { startDate: `${todayStr.slice(0, 7)}-01`, endDate: todayStr };
}

export function resolveIsWorkingDayStrict(scheduleDays: ReadonlyArray<{ dayOfWeek: number; isWorkingDay: boolean }> | undefined, isoDayOfWeek: number, employeeLabel: string): boolean {
  if (!scheduleDays || scheduleDays.length === 0) throw new AnalyticsDomainError('SCHEDULE_CONFIGURATION_ERROR', `Xodim ("${employeeLabel}") jadvali yo'q.`, 422);
  const matchedDay = scheduleDays.find((d) => d.dayOfWeek === isoDayOfWeek || (isoDayOfWeek === 7 && d.dayOfWeek === 0));
  if (!matchedDay) throw new AnalyticsDomainError('SCHEDULE_CONFIGURATION_ERROR', `Xodim ("${employeeLabel}") jadvalida kun topilmadi.`, 422);
  return matchedDay.isWorkingDay;
}

export class AnalyticsService {
  constructor(private readonly prisma: PrismaClient) {}

  async getAttendanceAnalytics(query: AnalyticsAttendanceQueryInput) {
    const range = resolvePresetDateRangeTashkent(query.preset, query.startDate, query.endDate);
    const startDbDate = workDateStringToDbDate(range.startDate);
    const endDbDate = workDateStringToDbDate(range.endDate);

    const employees = await this.prisma.employee.findMany({
      where: { employmentStatus: 'ACTIVE' },
      include: {
        workSchedule: { include: { days: true } },
        leaveRecords: { where: { status: 'APPROVED', startDate: { lte: endDbDate }, endDate: { gte: startDbDate } } },
      },
    });

    const records = await this.prisma.attendanceRecord.findMany({
      where: { workDate: { gte: startDbDate, lte: endDbDate } },
      orderBy: { updatedAt: 'asc' },
    });

    const workDates = enumerateWorkDatesInclusive(range.startDate, range.endDate);
    let presentCount = 0, lateCount = 0, absentCount = 0, offCount = 0, unrecordedCount = 0;

    const recordByEmpDate = new Map();
    for (const r of records) recordByEmpDate.set(`${r.employeeId}__${dbDateToWorkDateString(r.workDate)}`, r);

    for (const workDateStr of workDates) {
      const isoDay = getIsoDayOfWeekForWorkDate(workDateStr);
      for (const emp of employees) {
        const isWorkingDay = resolveIsWorkingDayStrict(emp.workSchedule?.days, isoDay, emp.employeeCode);
        const rec = recordByEmpDate.get(`${emp.id}__${workDateStr}`);
        const hasLeave = emp.leaveRecords.some(lv => dbDateToWorkDateString(lv.startDate) <= workDateStr && dbDateToWorkDateString(lv.endDate) >= workDateStr);

        let status = rec?.status;
        if (!status || status === 'UNRECORDED') {
          if (hasLeave) status = 'ON_APPROVED_LEAVE';
          else if (!isWorkingDay) status = 'SCHEDULED_DAY_OFF';
          else status = 'UNRECORDED';
        }

        if (status === 'PRESENT') presentCount++;
        else if (status === 'LATE') lateCount++;
        else if (status === 'CONFIRMED_ABSENT') absentCount++;
        else if (status === 'ON_APPROVED_LEAVE' || status === 'SCHEDULED_DAY_OFF') offCount++;
        else unrecordedCount++;
      }
    }

    const totalExpected = Math.max(0, (employees.length * workDates.length) - offCount);
    const arrived = presentCount + lateCount;
    const attendancePercentage = totalExpected > 0 ? Math.round((arrived / totalExpected) * 1000) / 10 : 0;

    return {
      overview: { expectedWorkEmployeeDays: totalExpected, arrivedEmployeeDays: arrived, attendancePercentage, unrecordedOrUnverifiedCount: unrecordedCount }
    };
  }
}
