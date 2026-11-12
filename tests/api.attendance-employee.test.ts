// ============================================================================
// FILE: tests/api.attendance-employee.test.ts
// Automated Fastify API Tests for Attendance Endpoints & Reports
// ============================================================================
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import {
  PrismaClient,
  UserRole,
  EmploymentStatus,
  WorkshopPosition,
  AttendanceStatus,
} from '@prisma/client';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { AppEnv } from '../src/config/env.js';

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

function createAttendanceApiFakePrisma(passwordHash: string) {
  const EMP_ID = '11111111-1111-4111-8111-111111111111';
  const SUP_ID = '99999999-9999-4999-8999-999999999999';

  const supervisor = {
    id: SUP_ID,
    username: 'administrator',
    fullName: 'Administrator',
    displayRole: 'Nazoratchi',
    role: UserRole.SUPERVISOR,
    passwordHash,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    employeeProfile: null,
  };

  const schedule = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Duâ€“Sha, 08:30â€“18:00',
    startTime: '08:30',
    endTime: '18:00',
    gracePeriodMinutes: 15,
    isDefault: true,
    days: [{ dayOfWeek: 6, isWorkingDay: true }],
  };

  const employee = {
    id: EMP_ID,
    employeeCode: 'LMB-001',
    fullName: 'Rustamov Sardor (Demo)',
    position: WorkshopPosition.CUTTER,
    phone: '+998 90 000 00 01',
    employmentStatus: EmploymentStatus.ACTIVE,
    workScheduleId: schedule.id,
    workSchedule: schedule,
  };

  const sessions = new Map<string, any>();
  const attendanceRecords: any[] = [];

  const prismaFake: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(prismaFake),
    user: {
      findUnique: async ({ where }: any) =>
        where.username === 'administrator' || where.id === SUP_ID ? supervisor : null,
      update: async () => supervisor,
    },
    userSession: {
      create: async ({ data }: any) => {
        const s = { id: 'sess-1', revokedAt: null, ...data };
        sessions.set(s.tokenHash, s);
        return s;
      },
      findUnique: async ({ where }: any) => {
        const s = sessions.get(where.tokenHash);
        return s ? { ...s, user: supervisor } : null;
      },
    },
    auditLog: { create: async () => ({}) },
    workSchedule: {
      findMany: async () => [schedule],
    },
    employee: {
      findUnique: async ({ where }: any) => (where.id === EMP_ID ? employee : null),
      findMany: async () => [employee],
    },
    leaveRecord: {
      findFirst: async () => null,
      findMany: async () => [],
    },
    attendanceRecord: {
      findUnique: async () => null,
      findMany: async () => attendanceRecords,
    },
  };

  return prismaFake;
}

describe('LAMBERTI OS â€” Attendance & Schedules HTTP API Tests', () => {
  let app: FastifyInstance;
  let authCookie: { name: string; value: string };

  beforeEach(async () => {
    const hash = await hashPassword('SupervisorPass!234');
    const fakePrisma = createAttendanceApiFakePrisma(hash);
    app = await buildApp({
      prisma: fakePrisma as unknown as PrismaClient,
      env: testEnv,
    });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'administrator', password: 'SupervisorPass!234' },
    });
    if (loginRes.statusCode !== 200) throw new Error('LOGIN XATOSI: ' + loginRes.body); authCookie = loginRes.cookies[0];
  });

  afterEach(async () => {
    await app.close();
  });

  it('Belgilanmagan davomat GET /api/v1/attendance da UNRECORDED boâ€˜lib qoladi', async () => {
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance?workDate=2026-10-24',
      cookies: { [authCookie.name]: authCookie.value },
    });

    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().items[0].effectiveStatus).toBe(AttendanceStatus.UNRECORDED);
  });

  it('GET /api/v1/employees/schedules ish jadvallari roâ€˜yxatini qaytaradi', async () => {
    const schedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/employees/schedules',
      cookies: { [authCookie.name]: authCookie.value },
    });

    expect(schedRes.statusCode).toBe(200);
    expect(schedRes.json().items).toHaveLength(1);
  });
});
