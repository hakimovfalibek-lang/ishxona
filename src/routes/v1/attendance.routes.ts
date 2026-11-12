// ============================================================================
// FILE: src/routes/v1/attendance.routes.ts
// Versioned Attendance Endpoints Delegating Exclusively to AttendanceService
// ============================================================================
import { FastifyInstance } from 'fastify';
import { PrismaClient, AttendanceStatus, EmploymentStatus, UserRole } from '@prisma/client';
import { z } from 'zod';
import {
  AttendanceService,
  AttendanceDomainError,
} from '../../services/attendance.service.js';
import { createAuthGuards } from '../../middleware/auth.guard.js';
import {
  WORK_DATE_REGEX,
  toTashkentWorkDateString,
  dbDateToWorkDateString,
  workDateStringToDbDate,
} from '../../config/timezone.js';

const ArrivalHttpBodySchema = z.object({
  workDate: z.string().regex(WORK_DATE_REGEX, 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'),
  checkInAt: z.coerce.date({ error: 'Kelish vaqti ISO timestamp bo‘lishi shart' }),
  note: z.string().max(500).optional(),
});

const DepartureHttpBodySchema = z.object({
  workDate: z.string().regex(WORK_DATE_REGEX, 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'),
  checkOutAt: z.coerce.date({ error: 'Ketish vaqti ISO timestamp bo‘lishi shart' }),
  note: z.string().max(500).optional(),
});

const ConfirmAbsenceHttpBodySchema = z.object({
  workDate: z.string().regex(WORK_DATE_REGEX, 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'),
  confirmAbsence: z.boolean(),
  absenceReason: z.string().trim().min(3).max(500),
  note: z.string().max(500).optional(),
});

const CorrectAttendanceHttpBodySchema = z.object({
  workDate: z.string().regex(WORK_DATE_REGEX, 'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'),
  targetStatus: z.nativeEnum(AttendanceStatus),
  checkInAt: z.coerce.date().nullable().optional(),
  checkOutAt: z.coerce.date().nullable().optional(),
  confirmAbsence: z.boolean().optional().default(false),
  correctionReason: z.string().trim().min(4).max(500),
  note: z.string().max(500).optional(),
});

export async function registerAttendanceRoutes(
  app: FastifyInstance,
  deps: {
    prisma: PrismaClient;
    attendanceService: AttendanceService;
    guards: ReturnType<typeof createAuthGuards>;
  }
) {
  const { prisma, attendanceService, guards } = deps;

  app.get<{ Querystring: { workDate?: string; employeeId?: string } }>(
    '/api/v1/attendance',
    { preHandler: [guards.requirePermission('attendance:read')] },
    async (request, reply) => {
      const principal = request.principal!;
      const actor = request.actorContext!;
      const workDate = request.query.workDate ?? toTashkentWorkDateString();

      if (!WORK_DATE_REGEX.test(workDate)) {
        throw new AttendanceDomainError(
          'VALIDATION_ERROR',
          'Ish sanasi YYYY-MM-DD formatida bo‘lishi shart'
        );
      }

      if (principal.role === UserRole.EMPLOYEE) {
        if (!principal.employeeId) {
          return reply.status(403).send({
            errorCode: 'FORBIDDEN_RESOURCE',
            messageUz: 'Foydalanuvchi profiliga xodim biriktirilmagan',
          });
        }
        if (request.query.employeeId && request.query.employeeId !== principal.employeeId) {
          return reply.status(403).send({
            errorCode: 'FORBIDDEN_RESOURCE',
            messageUz: 'Boshqa xodimning davomat yozuvini ko‘rish taqiqlangan',
          });
        }
        const single = await attendanceService.getEmployeeDailyAttendanceState(
          actor,
          principal.employeeId,
          workDate
        );
        return { workDate, items: [single] };
      }

      if (request.query.employeeId) {
        const single = await attendanceService.getEmployeeDailyAttendanceState(
          actor,
          request.query.employeeId,
          workDate
        );
        return { workDate, items: [single] };
      }

      const activeEmployees = await prisma.employee.findMany({
        where: { employmentStatus: EmploymentStatus.ACTIVE },
        orderBy: { fullName: 'asc' },
        select: { id: true },
      });

      const items = await Promise.all(
        activeEmployees.map((emp) =>
          attendanceService.getEmployeeDailyAttendanceState(actor, emp.id, workDate)
        )
      );

      return { workDate, items };
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/attendance/:id',
    { preHandler: [guards.requirePermission('attendance:read')] },
    async (request, reply) => {
      const principal = request.principal!;
      const record = await prisma.attendanceRecord.findUnique({
        where: { id: request.params.id },
        include: {
          employee: {
            select: { id: true, employeeCode: true, fullName: true, position: true },
          },
        },
      });

      if (!record) {
        return reply.status(404).send({
          errorCode: 'ATTENDANCE_RECORD_NOT_FOUND',
          messageUz: 'Davomat yozuvi topilmadi',
        });
      }

      if (principal.role === UserRole.EMPLOYEE && principal.employeeId !== record.employeeId) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_RESOURCE',
          messageUz: 'Boshqa xodimning davomat yozuvini ko‘rish taqiqlangan',
        });
      }

      return {
        record: serializeAttendanceRecord(record),
      };
    }
  );

  app.get<{
    Params: { employeeId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>(
    '/api/v1/attendance/employees/:employeeId/history',
    { preHandler: [guards.requirePermission('attendance:read')] },
    async (request, reply) => {
      const principal = request.principal!;
      const { employeeId } = request.params;

      if (principal.role === UserRole.EMPLOYEE && principal.employeeId !== employeeId) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_RESOURCE',
          messageUz: 'Siz faqat o‘z davomat tarixingizni ko‘ra olasiz',
        });
      }

      const endDate = request.query.endDate ?? toTashkentWorkDateString();
      const startDate = request.query.startDate ?? '2026-01-01';

      if (!WORK_DATE_REGEX.test(startDate) || !WORK_DATE_REGEX.test(endDate)) {
        throw new AttendanceDomainError(
          'VALIDATION_ERROR',
          'Sana YYYY-MM-DD formatida bo‘lishi shart'
        );
      }

      const records = await prisma.attendanceRecord.findMany({
        where: {
          employeeId,
          workDate: {
            gte: workDateStringToDbDate(startDate),
            lte: workDateStringToDbDate(endDate),
          },
        },
        orderBy: { workDate: 'desc' },
        take: 90,
      });

      return {
        employeeId,
        startDate,
        endDate,
        items: records.map(serializeAttendanceRecord),
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/attendance/:id/arrival',
    { preHandler: [guards.requirePermission('attendance:write')] },
    async (request, reply) => {
      const parsed = ArrivalHttpBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Kelish vaqti noto‘g‘ri',
        });
      }

      const saved = await attendanceService.recordArrival(request.actorContext!, {
        employeeId: request.params.id,
        workDate: parsed.data.workDate,
        checkInAt: parsed.data.checkInAt,
        note: parsed.data.note,
      });

      return {
        messageUz: 'Xodimning ishga kelish vaqti saqlandi',
        record: serializeAttendanceRecord(saved),
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/attendance/:id/departure',
    { preHandler: [guards.requirePermission('attendance:write')] },
    async (request, reply) => {
      const parsed = DepartureHttpBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Ketish vaqti noto‘g‘ri',
        });
      }

      const saved = await attendanceService.recordDeparture(request.actorContext!, {
        employeeId: request.params.id,
        workDate: parsed.data.workDate,
        checkOutAt: parsed.data.checkOutAt,
        note: parsed.data.note,
      });

      return {
        messageUz: 'Xodimning ishdan ketish vaqti saqlandi',
        record: serializeAttendanceRecord(saved),
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/attendance/:id/confirm-absence',
    { preHandler: [guards.requirePermission('attendance:confirm_absence')] },
    async (request, reply) => {
      const parsed = ConfirmAbsenceHttpBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Kelmaslik ma’lumotlari noto‘g‘ri',
        });
      }

      const saved = await attendanceService.confirmAbsence(request.actorContext!, {
        employeeId: request.params.id,
        workDate: parsed.data.workDate,
        confirmAbsence: parsed.data.confirmAbsence,
        absenceReason: parsed.data.absenceReason,
        note: parsed.data.note,
      });

      return {
        messageUz: 'Xodimning ishga kelmagani tasdiqlandi',
        record: serializeAttendanceRecord(saved),
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/v1/attendance/:id',
    { preHandler: [guards.requirePermission('attendance:write')] },
    async (request, reply) => {
      const parsed = CorrectAttendanceHttpBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Tahrirlash ma’lumotlari noto‘g‘ri',
        });
      }

      const saved = await attendanceService.correctAttendanceRecord(request.actorContext!, {
        employeeId: request.params.id,
        workDate: parsed.data.workDate,
        targetStatus: parsed.data.targetStatus,
        checkInAt: parsed.data.checkInAt,
        checkOutAt: parsed.data.checkOutAt,
        confirmAbsence: parsed.data.confirmAbsence,
        correctionReason: parsed.data.correctionReason,
        note: parsed.data.note,
      });

      return {
        messageUz: 'Davomat yozuvi yangilandi va audit tarixiga yozildi',
        record: serializeAttendanceRecord(saved),
      };
    }
  );
}

function serializeAttendanceRecord(record: any) {
  return {
    id: record.id,
    employeeId: record.employeeId,
    employee: record.employee ?? undefined,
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
