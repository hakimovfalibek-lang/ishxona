// ============================================================================
// FILE: tests/attendance.postgres.int.test.ts
// Real PostgreSQL Integration Tests for ACID Rollback & Concurrent Upserts
// Requires: TEST_DATABASE_URL environment variable pointing to a test database
// ============================================================================
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient, UserRole } from '@prisma/client';
import { AttendanceService } from '../src/services/attendance.service.js';
import { runSafeSeed } from '../prisma/seed.js';
import { createTashkentTimestamp } from '../src/config/timezone.js';

const testDbUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDbUrl)(
  'AttendanceService — Haqiqiy PostgreSQL ACID Tranzaksiya va Konkurentlik Testlari',
  () => {
    let prisma: PrismaClient;
    let service: AttendanceService;
    let supervisorId: string;
    let targetEmployeeId: string;

    beforeAll(async () => {
      prisma = new PrismaClient({
        datasources: { db: { url: testDbUrl } },
      });
      await runSafeSeed(prisma, { NODE_ENV: 'test' });
      service = new AttendanceService(prisma);

      const supervisor = await prisma.user.findUniqueOrThrow({
        where: { username: 'administrator' },
      });
      const employee = await prisma.employee.findUniqueOrThrow({
        where: { employeeCode: 'LMB-DEMO-002' },
      });
      supervisorId = supervisor.id;
      targetEmployeeId = employee.id;
    });

    afterAll(async () => {
      if (prisma) {
        await prisma.$disconnect();
      }
    });

    it('Parallel (Promise.all) kelish so‘rovlari dublikat kunlik davomat yozuvi yaratmaydi', async () => {
      const workDate = '2026-10-26';
      const actor = { userId: supervisorId, role: UserRole.SUPERVISOR };

      const results = await Promise.allSettled([
        service.recordArrival(actor, {
          employeeId: targetEmployeeId,
          workDate,
          checkInAt: createTashkentTimestamp(workDate, '08:20'),
        }),
        service.recordArrival(actor, {
          employeeId: targetEmployeeId,
          workDate,
          checkInAt: createTashkentTimestamp(workDate, '08:21'),
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);

      const countInDb = await prisma.attendanceRecord.count({
        where: { employeeId: targetEmployeeId },
      });
      expect(countInDb).toBe(1);
    });
  }
);
