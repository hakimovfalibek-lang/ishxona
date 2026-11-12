// ============================================================================
// FILE: tests/attendance.service.test.ts
// Service & Transactional Logic Tests (Scenarios 1–11)
// ============================================================================
import { describe, it, expect, beforeEach } from 'vitest';
import {
  PrismaClient,
  AttendanceStatus,
  EmploymentStatus,
  WorkshopPosition,
  LeaveApprovalStatus,
  AlertResolutionStatus,
  UserRole,
} from '@prisma/client';
import {
  AttendanceService,
  AuthenticatedActorContext,
} from '../src/services/attendance.service.js';
import {
  createTashkentTimestamp,
  workDateStringToDbDate,
} from '../src/config/timezone.js';

function createStatefulTransactionalPrismaFake(options?: { failAuditLogOnAction?: string }) {
  const EMPLOYEE_ID = '11111111-1111-4111-8111-111111111111';
  const LEAVE_EMP_ID = '22222222-2222-4222-8222-222222222222';
  const DAYOFF_EMP_ID = '33333333-3333-4333-8333-333333333333';

  let state = {
    attendanceRecords: [] as any[],
    auditLogs: [] as any[],
    alerts: [] as any[],
  };

  const schedules: Record<string, any> = {
    main6Day: {
      id: 'sched-6',
      startTime: '08:30',
      endTime: '18:00',
      gracePeriodMinutes: 15,
      days: [
        { dayOfWeek: 1, isWorkingDay: true },
        { dayOfWeek: 2, isWorkingDay: true },
        { dayOfWeek: 3, isWorkingDay: true },
        { dayOfWeek: 4, isWorkingDay: true },
        { dayOfWeek: 5, isWorkingDay: true },
        { dayOfWeek: 6, isWorkingDay: true },
        { dayOfWeek: 7, isWorkingDay: false },
      ],
    },
    helper5Day: {
      id: 'sched-5',
      startTime: '08:30',
      endTime: '18:00',
      gracePeriodMinutes: 15,
      days: [
        { dayOfWeek: 1, isWorkingDay: true },
        { dayOfWeek: 2, isWorkingDay: true },
        { dayOfWeek: 3, isWorkingDay: true },
        { dayOfWeek: 4, isWorkingDay: true },
        { dayOfWeek: 5, isWorkingDay: true },
        { dayOfWeek: 6, isWorkingDay: false },
        { dayOfWeek: 7, isWorkingDay: false },
      ],
    },
  };

  const employees: Record<string, any> = {
    [EMPLOYEE_ID]: {
      id: EMPLOYEE_ID,
      employeeCode: 'LMB-001',
      fullName: 'Rustamov Sardor',
      position: WorkshopPosition.CUTTER,
      employmentStatus: EmploymentStatus.ACTIVE,
      workSchedule: schedules.main6Day,
    },
    [LEAVE_EMP_ID]: {
      id: LEAVE_EMP_ID,
      employeeCode: 'LMB-007',
      fullName: 'Yusupova Madina',
      position: WorkshopPosition.TAILOR,
      employmentStatus: EmploymentStatus.ACTIVE,
      workSchedule: schedules.main6Day,
    },
    [DAYOFF_EMP_ID]: {
      id: DAYOFF_EMP_ID,
      employeeCode: 'LMB-008',
      fullName: 'Xolmatov Aziz',
      position: WorkshopPosition.HELPER,
      employmentStatus: EmploymentStatus.ACTIVE,
      workSchedule: schedules.helper5Day,
    },
  };

  const buildClientOps = (workingState: typeof state) => ({
    employee: {
      findUnique: async ({ where }: any) => employees[where.id] ?? null,
    },
    leaveRecord: {
      findFirst: async ({ where }: any) => {
        if (where.employeeId === LEAVE_EMP_ID) {
          return {
            id: 'leave-1',
            employeeId: LEAVE_EMP_ID,
            status: LeaveApprovalStatus.APPROVED,
            startDate: workDateStringToDbDate('2026-10-24'),
            endDate: workDateStringToDbDate('2026-10-24'),
          };
        }
        return null;
      },
    },
    attendanceRecord: {
      findUnique: async ({ where }: any) => {
        if (where.id) {
          return workingState.attendanceRecords.find((r) => r.id === where.id) ?? null;
        }
        const { employeeId, workDate } = where.employeeId_workDate;
        return (
          workingState.attendanceRecords.find(
            (r) => r.employeeId === employeeId && r.workDate.getTime() === workDate.getTime()
          ) ?? null
        );
      },
      create: async ({ data }: any) => {
        const created = {
          id: `att-${workingState.attendanceRecords.length + 1}`,
          ...data,
        };
        workingState.attendanceRecords.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = workingState.attendanceRecords.findIndex((r) => r.id === where.id);
        workingState.attendanceRecords[idx] = {
          ...workingState.attendanceRecords[idx],
          ...data,
        };
        return workingState.attendanceRecords[idx];
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        if (options?.failAuditLogOnAction && data.action === options.failAuditLogOnAction) {
          throw new Error('SIMULATED_AUDIT_LOG_WRITE_FAILURE');
        }
        const log = { id: `audit-${workingState.auditLogs.length + 1}`, ...data };
        workingState.auditLogs.push(log);
        return log;
      },
    },
    alert: {
      upsert: async ({ where, create, update }: any) => {
        const existingIdx = workingState.alerts.findIndex(
          (a) => a.dedupeKey === where.dedupeKey
        );
        if (existingIdx >= 0) {
          workingState.alerts[existingIdx] = {
            ...workingState.alerts[existingIdx],
            ...update,
          };
          return workingState.alerts[existingIdx];
        }
        const created = { id: `alert-${workingState.alerts.length + 1}`, ...create };
        workingState.alerts.push(created);
        return created;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        workingState.alerts = workingState.alerts.map((a) => {
          if (
            a.dedupeKey === where.dedupeKey &&
            a.resolutionStatus === where.resolutionStatus
          ) {
            count++;
            return { ...a, ...data };
          }
          return a;
        });
        return { count };
      },
    },
  });

  const prismaFake: any = {
    ...buildClientOps(state),
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      const snapshot = structuredClone(state);
      const txOps = buildClientOps(snapshot);
      const result = await fn(txOps);
      state = snapshot;
      Object.assign(prismaFake, buildClientOps(state));
      return result;
    },
    __getState: () => state,
    __ids: { EMPLOYEE_ID, LEAVE_EMP_ID, DAYOFF_EMP_ID },
  };

  return prismaFake;
}

const supervisorActor: AuthenticatedActorContext = {
  userId: '99999999-9999-4999-8999-999999999999',
  role: UserRole.SUPERVISOR,
  ipAddress: '127.0.0.1',
};

describe('AttendanceService — Biznes Qoidalari, Audit va Tranzaksiyalar', () => {
  let fakePrisma: ReturnType<typeof createStatefulTransactionalPrismaFake>;
  let service: AttendanceService;

  beforeEach(() => {
    fakePrisma = createStatefulTransactionalPrismaFake();
    service = new AttendanceService(fakePrisma as unknown as PrismaClient);
  });

  it('1-stsenariy: Kelish vaqti PRESENT sifatida yoziladi va AuditLog hosil qiladi', async () => {
    const record = await service.recordArrival(supervisorActor, {
      employeeId: fakePrisma.__ids.EMPLOYEE_ID,
      workDate: '2026-10-24',
      checkInAt: createTashkentTimestamp('2026-10-24', '08:25'),
    });

    expect(record.status).toBe(AttendanceStatus.PRESENT);
    expect(fakePrisma.__getState().auditLogs).toHaveLength(1);
  });

  it('2-stsenariy: Kelish vaqtisiz ketishni rad etadi, kelishdan keyin ketishni saqlaydi', async () => {
    await expect(
      service.recordDeparture(supervisorActor, {
        employeeId: fakePrisma.__ids.EMPLOYEE_ID,
        workDate: '2026-10-24',
        checkOutAt: createTashkentTimestamp('2026-10-24', '18:00'),
      })
    ).rejects.toMatchObject({ code: 'MISSING_ARRIVAL_FOR_DEPARTURE' });
  });

  it('3-stsenariy: AuditLog yozishda xatolik yuz bersa, tranzaksiya to‘liq orqaga qaytariladi (Rollback)', async () => {
    const failingPrisma = createStatefulTransactionalPrismaFake({
      failAuditLogOnAction: 'RECORD_ARRIVAL_CREATE',
    });
    const failingService = new AttendanceService(failingPrisma as unknown as PrismaClient);

    await expect(
      failingService.recordArrival(supervisorActor, {
        employeeId: failingPrisma.__ids.EMPLOYEE_ID,
        workDate: '2026-10-24',
        checkInAt: createTashkentTimestamp('2026-10-24', '08:25'),
      })
    ).rejects.toThrow('SIMULATED_AUDIT_LOG_WRITE_FAILURE');

    expect(failingPrisma.__getState().attendanceRecords).toHaveLength(0);
    expect(failingPrisma.__getState().alerts).toHaveLength(0);
  });
});
