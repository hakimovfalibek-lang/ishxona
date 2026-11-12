// ============================================================================
// FILE: tests/attendance-rules.test.ts
// Automated Unit Tests for Critical LAMBERTI OS Attendance Business Rules
// ============================================================================
import { describe, it, expect } from 'vitest';
import { AttendanceStatus, UserRole } from '@prisma/client';
import {
  UpsertAttendanceInputSchema,
  evaluateAttendanceRecord,
  ScheduleContext,
} from '../src/validation/attendance.schema.js';
import { createTashkentTimestamp } from '../src/config/timezone.js';

const baseSchedule: ScheduleContext = {
  scheduledStartTimeHHMM: '08:30',
  gracePeriodMinutes: 15,
  isScheduledDayOff: false,
  hasApprovedLeave: false,
  currentTashkentDateStr: '2026-10-24',
};

const sampleEmployeeId = '11111111-1111-4111-8111-111111111111';
const sampleSupervisorId = '22222222-2222-4222-8222-222222222222';

describe('LAMBERTI OS — Kritikal Davomat Biznes Qoidalari', () => {
  it('1-qoida: Belgilanmagan davomat yozuvi (UNRECORDED) kelmagan (CONFIRMED_ABSENT) deb hisoblanmasligi kerak', () => {
    const parsed = UpsertAttendanceInputSchema.parse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-24',
      status: AttendanceStatus.UNRECORDED,
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    const evaluated = evaluateAttendanceRecord(parsed, baseSchedule);
    expect(evaluated.finalStatus).toBe(AttendanceStatus.UNRECORDED);
    expect(evaluated.requiresAbsenceConfirmation).toBe(false);
  });

  it('2-qoida: Imtiyozli vaqt ichida (08:40) kelgan xodim PRESENT deb baholanishi va lateMinutes = 0 bo‘lishi kerak', () => {
    const parsed = UpsertAttendanceInputSchema.parse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-24',
      status: AttendanceStatus.PRESENT,
      checkInAt: createTashkentTimestamp('2026-10-24', '08:40'),
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    const evaluated = evaluateAttendanceRecord(parsed, baseSchedule);
    expect(evaluated.finalStatus).toBe(AttendanceStatus.PRESENT);
    expect(evaluated.lateMinutes).toBe(0);
  });

  it('3-qoida: Imtiyozli vaqtdan keyin (08:54) kelgan xodim avtomatik LATE bo‘lishi va kechikish daqiqasi hisoblanishi kerak', () => {
    const parsed = UpsertAttendanceInputSchema.parse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-24',
      status: AttendanceStatus.PRESENT,
      checkInAt: createTashkentTimestamp('2026-10-24', '08:54'),
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    const evaluated = evaluateAttendanceRecord(parsed, baseSchedule);
    expect(evaluated.finalStatus).toBe(AttendanceStatus.LATE);
    expect(evaluated.lateMinutes).toBe(24);
  });

  it('4-qoida: Tasdiqlash bayroqchasisiz (confirmAbsence: false) xodimni CONFIRMED_ABSENT qilish rad etilishi shart', () => {
    const result = UpsertAttendanceInputSchema.safeParse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-24',
      status: AttendanceStatus.CONFIRMED_ABSENT,
      confirmAbsence: false,
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    expect(result.success).toBe(false);
  });

  it('5-qoida: O‘tgan kun (2026-10-23) uchun kelish vaqti bor, ammo ketish vaqti yo‘q bo‘lsa isIncomplete = true bo‘lishi shart', () => {
    const parsed = UpsertAttendanceInputSchema.parse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-23',
      status: AttendanceStatus.PRESENT,
      checkInAt: createTashkentTimestamp('2026-10-23', '08:25'),
      checkOutAt: null,
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    const evaluated = evaluateAttendanceRecord(parsed, baseSchedule);
    expect(evaluated.isIncomplete).toBe(true);
  });

  it('6-qoida: Tasdiqlangan ruxsatdagi xodim uchun UNRECORDED holati avtomatik ON_APPROVED_LEAVE ga o‘tishi kerak', () => {
    const parsed = UpsertAttendanceInputSchema.parse({
      employeeId: sampleEmployeeId,
      workDate: '2026-10-24',
      status: AttendanceStatus.UNRECORDED,
      actorUserId: sampleSupervisorId,
      actorRole: UserRole.SUPERVISOR,
    });

    const evaluated = evaluateAttendanceRecord(parsed, {
      ...baseSchedule,
      hasApprovedLeave: true,
    });
    expect(evaluated.finalStatus).toBe(AttendanceStatus.ON_APPROVED_LEAVE);
  });
});
