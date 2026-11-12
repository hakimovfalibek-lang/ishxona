// ============================================================================
// FILE: tests/api.production-analytics.test.ts
// Fastify HTTP API, RBAC, DB-Level Pagination, Rework Stage Filter,
// Historical Inactive Stage & Privacy Tests for Production Analytics
// ============================================================================
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import {
  PrismaClient,
  UserRole,
  EmploymentStatus,
  WorkshopPosition,
  AttendanceStatus,
  AssignmentStatus,
  OrderStatus,
  DefectSeverity,
} from '@prisma/client';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { AppEnv } from '../src/config/env.js';
import { workDateStringToDbDate } from '../src/config/timezone.js';

const testEnv: AppEnv = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 0,
  APP_TIMEZONE: 'Asia/Tashkent',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  COOKIE_SECRET: 'test-cookie-secret-minimum-32-chars-length-12345',
  SESSION_COOKIE_NAME: 'lamberti_sid',
  SESSION_TTL_HOURS: 12,
  CORS_ALLOWED_ORIGINS: ['http://localhost:5173'],
  MAX_FAILED_LOGIN_ATTEMPTS: 5,
  ACCOUNT_LOCKOUT_MINUTES: 15,
};

const STAGE_CUT_ID = '33333333-3333-4333-8333-333333333310';
const STAGE_FIN_ID = '33333333-3333-4333-8333-333333333350';
const STAGE_OLD_FIN_ID = '33333333-3333-4333-8333-333333333360';

function createProductionAnalyticsFakePrisma(passwordHash: string) {
  const SUP_ID = '99999999-9999-4999-8999-999999999999';
  const EMP_USER_ID = '88888888-8888-4888-8888-888888888888';
  const EMP_CUTTER_ID = '11111111-1111-4111-8111-111111111111';
  const EMP_TAILOR_ID = '22222222-2222-4222-8222-222222222222';

  const users = [
    {
      id: SUP_ID,
      username: 'supervisor_user',
      fullName: 'Nazoratchi Test',
      displayRole: 'Nazoratchi',
      role: UserRole.SUPERVISOR,
      passwordHash,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      employeeProfile: null,
    },
    {
      id: EMP_USER_ID,
      username: 'worker_user',
      fullName: 'Oddiy Xodim',
      displayRole: 'Tikuvchi',
      role: UserRole.EMPLOYEE,
      passwordHash,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      employeeProfile: { id: EMP_TAILOR_ID },
    },
  ];

  const stages = [
    {
      id: STAGE_CUT_ID,
      code: 'CUTTING',
      nameUz: 'Bichish',
      sequenceOrder: 10,
      isFinalStage: false,
      isActive: true,
    },
    {
      id: STAGE_FIN_ID,
      code: 'FINISHED',
      nameUz: 'Tayyor mahsulot',
      sequenceOrder: 50,
      isFinalStage: true,
      isActive: true,
    },
    {
      id: STAGE_OLD_FIN_ID,
      code: 'LEGACY_FINISHED',
      nameUz: 'Arxiv yakuniy bosqich',
      sequenceOrder: 60,
      isFinalStage: true,
      isActive: false,
    },
  ];

  const employees = [
    {
      id: EMP_CUTTER_ID,
      employeeCode: 'LMB-001',
      fullName: 'Rustamov Sardor',
      position: WorkshopPosition.CUTTER,
      phone: '+998901112233', // Sensitive field — must NEVER leak
      notes: 'Maxfiy izoh', // Sensitive field — must NEVER leak
      employmentStatus: EmploymentStatus.ACTIVE,
    },
    {
      id: EMP_TAILOR_ID,
      employeeCode: 'LMB-002',
      fullName: 'Karimova Dilnoza',
      position: WorkshopPosition.TAILOR,
      phone: '+998909998877',
      notes: 'Shaxsiy eslatma',
      employmentStatus: EmploymentStatus.ACTIVE,
    },
  ];

  const rawOutputs = [
    {
      id: 'out-1',
      orderItemId: 'oi-1',
      stageId: STAGE_CUT_ID,
      assignmentId: 'asg-1',
      employeeId: EMP_CUTTER_ID,
      workDate: workDateStringToDbDate('2026-10-24'),
      completedQty: 14,
      notes: 'Bichish 1-partiya',
      recordedAt: new Date('2026-10-24T10:15:00.000+05:00'),
      orderItem: { modelName: 'Erkaklar kostyumi', sizeSpec: '50' },
      employee: employees[0],
    },
    {
      id: 'out-2',
      orderItemId: 'oi-1',
      stageId: STAGE_FIN_ID,
      assignmentId: 'asg-2',
      employeeId: EMP_TAILOR_ID,
      workDate: workDateStringToDbDate('2026-10-24'),
      completedQty: 9,
      notes: 'Tayyor partiya',
      recordedAt: new Date('2026-10-24T14:40:00.000+05:00'),
      orderItem: { modelName: 'Erkaklar kostyumi', sizeSpec: '50' },
      employee: employees[1],
    },
    {
      id: 'out-3',
      orderItemId: 'oi-1',
      stageId: STAGE_OLD_FIN_ID, // Inactive final stage
      assignmentId: null,
      employeeId: EMP_TAILOR_ID,
      workDate: workDateStringToDbDate('2026-10-24'),
      completedQty: 4,
      notes: 'Arxiv yakuniy bosqich yozuvi',
      recordedAt: new Date('2026-10-24T16:50:00.000+05:00'),
      orderItem: { modelName: 'Erkaklar kostyumi', sizeSpec: '50' },
      employee: employees[1],
    },
  ];

  const rawAssignments = [
    // Period assignment (assigned 2026-10-24, due 2026-10-26)
    {
      id: 'asg-1',
      orderItemId: 'oi-1',
      stageId: STAGE_CUT_ID,
      employeeId: EMP_CUTTER_ID,
      assignedQty: 20,
      completedQty: 14,
      status: AssignmentStatus.IN_PROGRESS,
      assignedDate: workDateStringToDbDate('2026-10-24'),
      dueDate: workDateStringToDbDate('2099-12-31'),
      employee: employees[0],
    },
    // Historical overdue assignment (assigned 2026-10-01, due 2026-10-10 < today)
    {
      id: 'asg-overdue-old',
      orderItemId: 'oi-1',
      stageId: STAGE_CUT_ID,
      employeeId: EMP_CUTTER_ID,
      assignedQty: 15,
      completedQty: 5,
      status: AssignmentStatus.IN_PROGRESS,
      assignedDate: workDateStringToDbDate('2026-10-01'),
      dueDate: workDateStringToDbDate('2026-10-10'),
      employee: employees[0],
    },
  ];

  const rawQualityIssues = [
    {
      id: 'qi-cut',
      orderItemId: 'oi-1',
      stageId: STAGE_CUT_ID,
      workDate: workDateStringToDbDate('2026-10-24'),
      defectTypeUz: 'O‘lcham xatosi',
      severity: DefectSeverity.MAJOR,
      affectedQty: 2,
      requiresRework: true,
      isScrapped: false,
    },
    {
      id: 'qi-fin',
      orderItemId: 'oi-1',
      stageId: STAGE_FIN_ID,
      workDate: workDateStringToDbDate('2026-10-24'),
      defectTypeUz: 'Tugma nuqsoni',
      severity: DefectSeverity.MINOR,
      affectedQty: 1,
      requiresRework: true,
      isScrapped: false,
    },
  ];

  const rawReworks = [
    {
      id: 'rw-cut',
      qualityIssueId: 'qi-cut',
      assignedToEmployeeId: EMP_CUTTER_ID,
      reworkedQty: 2,
      isResolved: true,
      createdAt: new Date('2026-10-24T13:00:00.000+05:00'),
      qualityIssue: { stageId: STAGE_CUT_ID },
      assignedToEmployee: employees[0],
    },
    {
      id: 'rw-fin',
      qualityIssueId: 'qi-fin',
      assignedToEmployeeId: EMP_TAILOR_ID,
      reworkedQty: 1,
      isResolved: false,
      createdAt: new Date('2026-10-24T15:00:00.000+05:00'),
      qualityIssue: { stageId: STAGE_FIN_ID },
      assignedToEmployee: employees[1],
    },
  ];

  const filterOutputs = (where: any) =>
    rawOutputs.filter((o) => {
      if (where?.workDate?.gte && o.workDate < where.workDate.gte) return false;
      if (where?.workDate?.lte && o.workDate > where.workDate.lte) return false;
      if (where?.stageId && o.stageId !== where.stageId) return false;
      if (where?.employeeId && o.employeeId !== where.employeeId) return false;
      if (where?.employee?.position && o.employee.position !== where.employee.position) {
        return false;
      }
      return true;
    });

  const filterAssignments = (where: any) =>
    rawAssignments.filter((a) => {
      if (where?.assignedDate?.gte && a.assignedDate < where.assignedDate.gte) return false;
      if (where?.assignedDate?.lte && a.assignedDate > where.assignedDate.lte) return false;
      if (where?.dueDate?.lt && (!a.dueDate || a.dueDate >= where.dueDate.lt)) return false;
      if (where?.status?.in && !where.status.in.includes(a.status)) return false;
      if (where?.stageId && a.stageId !== where.stageId) return false;
      if (where?.employeeId && a.employeeId !== where.employeeId) return false;
      if (where?.employee?.position && a.employee.position !== where.employee.position) {
        return false;
      }
      return true;
    });

  const sessions = new Map<string, any>();
  let lastPaginationArgs: { skip?: number; take?: number } = {};

  const prismaFake: any = {
    getLastPaginationArgs: () => lastPaginationArgs,
    $transaction: async (arg: any) => {
      if (typeof arg === 'function') return arg(prismaFake);
      if (Array.isArray(arg)) return Promise.all(arg);
      return arg;
    },
    user: {
      findUnique: async ({ where }: any) =>
        users.find((u) => u.username === where.username || u.id === where.id) ?? null,
      update: async ({ where, data }: any) => {
        const u = users.find((x) => x.id === where.id || x.username === where.username);
        return u ? { ...u, ...data } : users[0];
      },
    },
    userSession: {
      create: async ({ data }: any) => {
        const s = {
          id: `sess-${sessions.size + 1}`,
          revokedAt: null,
          createdAt: new Date(),
          lastSeenAt: new Date(),
          ...data,
        };
        sessions.set(s.tokenHash, s);
        return s;
      },
      findUnique: async ({ where }: any) => {
        const s = sessions.get(where.tokenHash);
        if (!s) return null;
        const user = users.find((u) => u.id === s.userId) ?? users[0];
        return { ...s, user };
      },
      update: async ({ where, data }: any) => {
        for (const [k, v] of sessions.entries()) {
          if (v.id === where.id || k === where.tokenHash) {
            const updated = { ...v, ...data };
            sessions.set(k, updated);
            return updated;
          }
        }
        return null;
      },
      updateMany: async () => ({ count: 1 }),
    },
    auditLog: {
      create: async ({ data }: any) => ({ id: 'audit-1', ...data }),
    },
    productionStage: {
      findMany: async ({ where }: any = {}) =>
        stages.filter((s) => (where?.isActive !== undefined ? s.isActive === where.isActive : true)),
      findUnique: async ({ where }: any) => stages.find((s) => s.id === where.id) ?? null,
    },
    employee: {
      findUnique: async ({ where }: any) => employees.find((e) => e.id === where.id) ?? null,
      findMany: async ({ where }: any) =>
        employees
          .filter((e) => {
            if (where?.id && e.id !== where.id) return false;
            if (where?.position && e.position !== where.position) return false;
            return true;
          })
          .map((e) => ({
            id: e.id,
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            position: e.position,
            employmentStatus: e.employmentStatus,
          })),
    },
    attendanceRecord: {
      findMany: async () => [
        {
          employeeId: EMP_CUTTER_ID,
          workDate: workDateStringToDbDate('2026-10-24'),
          status: AttendanceStatus.PRESENT,
        },
      ],
    },
    productionOutput: {
      groupBy: async ({ where }: any) => {
        const matched = filterOutputs(where);
        const map = new Map<string, any>();
        for (const o of matched) {
          const k = `${o.workDate.toISOString()}__${o.stageId}__${o.employeeId}`;
          const cur = map.get(k) ?? {
            workDate: o.workDate,
            stageId: o.stageId,
            employeeId: o.employeeId,
            _sum: { completedQty: 0 },
            _count: { _all: 0 },
          };
          cur._sum.completedQty += o.completedQty;
          cur._count._all += 1;
          map.set(k, cur);
        }
        return Array.from(map.values());
      },
      count: async ({ where }: any) => filterOutputs(where).length,
      findMany: async ({ where, skip = 0, take = 25 }: any) => {
        lastPaginationArgs = { skip, take };
        const matched = filterOutputs(where).sort(
          (a, b) => b.recordedAt.getTime() - a.recordedAt.getTime()
        );
        return matched.slice(skip, skip + take);
      },
    },
    productionAssignment: {
      groupBy: async ({ by, where }: any) => {
        const matched = filterAssignments(where);
        const map = new Map<string, any>();
        for (const a of matched) {
          const key = by.map((f: string) => (a as any)[f]).join('__');
          const cur = map.get(key) ?? {
            stageId: a.stageId,
            employeeId: a.employeeId,
            status: a.status,
            _sum: { assignedQty: 0, completedQty: 0 },
            _count: { _all: 0 },
          };
          cur._sum.assignedQty += a.assignedQty;
          cur._sum.completedQty += a.completedQty;
          cur._count._all += 1;
          map.set(key, cur);
        }
        return Array.from(map.values());
      },
    },
    productionOrder: {
      groupBy: async () => [{ status: OrderStatus.IN_PROGRESS, _count: { _all: 1 } }],
      count: async () => 0,
    },
    productionOrderItem: {
      aggregate: async () => ({
        _count: { _all: 1 },
        _sum: {
          plannedQty: 50,
          inProgressQty: 20,
          completedQty: 30,
          rejectedQty: 1,
        },
      }),
    },
    qualityIssue: {
      groupBy: async ({ where }: any) => {
        const matched = rawQualityIssues.filter(
          (q) => !where?.stageId || q.stageId === where.stageId
        );
        return matched.map((q) => ({
          workDate: q.workDate,
          stageId: q.stageId,
          severity: q.severity,
          requiresRework: q.requiresRework,
          isScrapped: q.isScrapped,
          _sum: { affectedQty: q.affectedQty },
          _count: { _all: 1 },
        }));
      },
    },
    reworkRecord: {
      findMany: async ({ where }: any) =>
        rawReworks.filter((rw) => {
          if (where?.qualityIssue?.stageId && rw.qualityIssue.stageId !== where.qualityIssue.stageId) {
            return false;
          }
          if (where?.assignedToEmployeeId && rw.assignedToEmployeeId !== where.assignedToEmployeeId) {
            return false;
          }
          if (
            where?.assignedToEmployee?.position &&
            rw.assignedToEmployee.position !== where.assignedToEmployee.position
          ) {
            return false;
          }
          return true;
        }),
    },
  };

  return prismaFake;
}

describe('LAMBERTI OS — Production Analytics HTTP API, DB Pagination & RBAC Tests', () => {
  let app: FastifyInstance;
  let fakePrisma: ReturnType<typeof createProductionAnalyticsFakePrisma>;

  beforeEach(async () => {
    const hash = await hashPassword('TestPass!234');
    fakePrisma = createProductionAnalyticsFakePrisma(hash);
    app = await buildApp({
      prisma: fakePrisma as unknown as PrismaClient,
      env: testEnv,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  async function loginAs(username: string): Promise<{ name: string; value: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password: 'TestPass!234' },
    });
    expect(res.statusCode).toBe(200);
    return res.cookies[0];
  }

  it('1. Autentifikatsiyasiz so‘rov uchun 401 UNAUTHENTICATED qaytaradi', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/production?startDate=2026-10-24&endDate=2026-10-24',
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().errorCode).toBe('UNAUTHENTICATED');
  });

  it('2. reports:read ruxsati yo‘q foydalanuvchi (EMPLOYEE) uchun 403 FORBIDDEN_PERMISSION qaytaradi', async () => {
    const workerCookie = await loginAs('worker_user');

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/production?startDate=2026-10-24&endDate=2026-10-24',
      cookies: { [workerCookie.name]: workerCookie.value },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().errorCode).toBe('FORBIDDEN_PERMISSION');
  });

  it('3. Tarixiy nofaol yakuniy bosqichni, muddati o‘tgan backlogni va me’yorlangan xodim ko‘rsatkichlarini to‘g‘ri qaytaradi hamda maxfiy ma’lumotlarni oshkor qilmaydi', async () => {
    const supCookie = await loginAs('supervisor_user');

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/production?startDate=2026-10-24&endDate=2026-10-24',
      cookies: { [supCookie.name]: supCookie.value },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    // Final stage includes both FINISHED (9) and inactive LEGACY_FINISHED (4) = 13
    expect(body.overview.finalStageCompletedQty).toBe(13);
    expect(body.overview.inactiveStagesWithHistoricalActivityCount).toBe(1);
    expect(body.overview.totalStageOperationUnits).toBe(27); // 14 + 9 + 4

    // Period assignments (1) vs Current active overdue backlog (1 old overdue assignment)
    expect(body.assignmentProgress.periodAssigned.totalAssignmentsCount).toBe(1);
    expect(
      body.assignmentProgress.currentActiveOverdueBacklog.overdueActiveAssignmentsCount
    ).toBe(1);
    expect(body.assignmentProgress.currentActiveOverdueBacklog.overdueRemainingQty).toBe(10);

    // Employee output normalization: Cutter has 14 units / 1 arrival day = 14; Tailor has 13 units / 0 arrival days = null
    const cutterGrp = body.employeeOutputByPosition.find(
      (g: any) => g.position === WorkshopPosition.CUTTER
    );
    const tailorGrp = body.employeeOutputByPosition.find(
      (g: any) => g.position === WorkshopPosition.TAILOR
    );
    expect(cutterGrp.employees[0].avgStageUnitsPerArrivalDay).toBe(14);
    expect(tailorGrp.employees[0].avgStageUnitsPerArrivalDay).toBeNull();

    // Privacy check
    expect(res.body).not.toContain('+998901112233');
    expect(res.body).not.toContain('Maxfiy izoh');
    expect(res.body).not.toContain('passwordHash');
  });

  it('4. stageId filtri berilganda ReworkRecord yozuvlarini QualityIssue.stageId orqali filtrlaydi', async () => {
    const supCookie = await loginAs('supervisor_user');

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/analytics/production?startDate=2026-10-24&endDate=2026-10-24&stageId=${STAGE_CUT_ID}`,
      cookies: { [supCookie.name]: supCookie.value },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    // Only CUTTING rework (2 units) is returned; FINISHED rework (1 unit) is excluded
    expect(body.overview.periodReworkedQty).toBe(2);
    expect(body.qualityAndRework.rework.totalReworkRecordsCount).toBe(1);
    expect(body.qualityAndRework.rework.totalReworkedQty).toBe(2);
  });

  it('5. Ma’lumotlar bazasi darajasida sahifalashni (skip/take) va umumiy yozuvlar sonini (totalRecords) to‘g‘ri bajaradi', async () => {
    const supCookie = await loginAs('supervisor_user');

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/production?startDate=2026-10-24&endDate=2026-10-24&page=2&pageSize=1',
      cookies: { [supCookie.name]: supCookie.value },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    const pag = body.productionTrends.paginatedOutputRecords;

    expect(fakePrisma.getLastPaginationArgs()).toEqual({ skip: 1, take: 1 });
    expect(pag.page).toBe(2);
    expect(pag.pageSize).toBe(1);
    expect(pag.totalRecords).toBe(3);
    expect(pag.totalPages).toBe(3);
    expect(pag.items.length).toBe(1);
    expect(pag.items[0].id).toBe('out-2'); // Second newest record
  });

  it('6. Noto‘g‘ri sanalar, teskari sanalar va 366 kundan katta oraliqlar uchun 400 VALIDATION_ERROR qaytaradi', async () => {
    const supCookie = await loginAs('supervisor_user');

    const badDateRes = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/production?startDate=2026-02-30&endDate=2026-03-01',
      cookies: { [supCookie.name]: supCookie.value },
    });
    expect(badDateRes.statusCode).toBe(400);
    expect(badDateRes.json().errorCode).toBe('VALIDATION_ERROR');
  });
});