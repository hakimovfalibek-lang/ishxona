// ============================================================================
// FILE: src/services/employee.service.ts
// Employee Management Service with Default WorkSchedule Resolution & Safe DTOs
// ============================================================================
import {
  PrismaClient,
  Prisma,
  WorkshopPosition,
  EmploymentStatus,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import {
  workDateStringToDbDate,
  dbDateToWorkDateString,
  WORK_DATE_REGEX,
} from '../config/timezone.js';
import { hasPermission } from '../types/domain.js';
import { AuthenticatedPrincipal } from '../auth/session.service.js';

export const CreateEmployeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(3, 'Xodim kodi kamida 3 belgidan iborat bo‘lishi shart')
    .max(32),
  fullName: z
    .string()
    .trim()
    .min(3, 'Xodimning ism-sharifi kamida 3 belgidan iborat bo‘lishi shart')
    .max(120),
  position: z.nativeEnum(WorkshopPosition),
  phone: z.string().trim().max(30).nullable().optional(),
  workScheduleId: z.string().uuid('Ish jadvali identifikatori (UUID) noto‘g‘ri').optional(),
  hiredDate: z
    .string()
    .regex(WORK_DATE_REGEX, 'Ishga kirgan sana YYYY-MM-DD formatida bo‘lishi shart'),
  notes: z.string().max(500).nullable().optional(),
});

export const UpdateEmployeeSchema = z.object({
  fullName: z.string().trim().min(3).max(120).optional(),
  position: z.nativeEnum(WorkshopPosition).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  workScheduleId: z.string().uuid().optional(),
  employmentStatus: z.enum([EmploymentStatus.ACTIVE, EmploymentStatus.ON_LEAVE]).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export const ListEmployeesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  position: z.nativeEnum(WorkshopPosition).optional(),
  status: z.nativeEnum(EmploymentStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export interface WorkScheduleSafeDto {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  gracePeriodMinutes: number;
  isDefault: boolean;
}

export interface EmployeeSafeDto {
  id: string;
  employeeCode: string;
  fullName: string;
  position: WorkshopPosition;
  phone: string | null;
  employmentStatus: EmploymentStatus;
  hiredDate: string;
  terminatedDate: string | null;
  notes: string | null;
  workSchedule: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    gracePeriodMinutes: number;
  };
}

export class EmployeeDomainError extends Error {
  constructor(
    public readonly code:
      | 'EMPLOYEE_NOT_FOUND'
      | 'DUPLICATE_EMPLOYEE_CODE'
      | 'SCHEDULE_NOT_FOUND'
      | 'FORBIDDEN_EMPLOYEE_ACCESS'
      | 'VALIDATION_ERROR',
    public readonly statusCode: 400 | 403 | 404 | 409,
    messageUz: string
  ) {
    super(messageUz);
    this.name = 'EmployeeDomainError';
  }
}

export class EmployeeService {
  constructor(private readonly prisma: PrismaClient) {}

  async listWorkSchedules(): Promise<WorkScheduleSafeDto[]> {
    const schedules = await this.prisma.workSchedule.findMany({
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return schedules.map((s) => ({
      id: s.id,
      name: s.name,
      startTime: s.startTime,
      endTime: s.endTime,
      gracePeriodMinutes: s.gracePeriodMinutes,
      isDefault: s.isDefault,
    }));
  }

  async listEmployees(
    principal: AuthenticatedPrincipal,
    rawQuery: unknown
  ): Promise<{ items: EmployeeSafeDto[]; total: number; page: number; pageSize: number }> {
    if (principal.role === UserRole.EMPLOYEE) {
      throw new EmployeeDomainError(
        'FORBIDDEN_EMPLOYEE_ACCESS',
        403,
        'Oddiy xodim barcha xodimlar ro‘yxatini ko‘ra olmaydi'
      );
    }

    const parsed = ListEmployeesQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new EmployeeDomainError(
        'VALIDATION_ERROR',
        400,
        parsed.error.issues[0]?.message ?? 'Qidiruv parametrlari noto‘g‘ri'
      );
    }
    const query = parsed.data;

    const where: Prisma.EmployeeWhereInput = {};
    if (query.status) {
      where.employmentStatus = query.status;
    }
    if (query.position) {
      where.position = query.position;
    }
    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { employeeCode: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.pageSize;
    const [records, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        include: { workSchedule: true },
        orderBy: [{ employmentStatus: 'asc' }, { fullName: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.employee.count({ where }),
    ]);

    const includeSensitive = hasPermission(principal.role, 'employee:read_sensitive');
    return {
      items: records.map((r) => this.toSafeDto(r, includeSensitive)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getEmployeeById(
    principal: AuthenticatedPrincipal,
    employeeId: string
  ): Promise<EmployeeSafeDto> {
    if (principal.role === UserRole.EMPLOYEE && principal.employeeId !== employeeId) {
      throw new EmployeeDomainError(
        'FORBIDDEN_EMPLOYEE_ACCESS',
        403,
        'Siz faqat o‘zingizga tegishli xodim ma’lumotlarini ko‘ra olasiz'
      );
    }

    const record = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: { workSchedule: true },
    });

    if (!record) {
      throw new EmployeeDomainError('EMPLOYEE_NOT_FOUND', 404, 'Xodim topilmadi');
    }

    const includeSensitive = hasPermission(principal.role, 'employee:read_sensitive');
    return this.toSafeDto(record, includeSensitive);
  }

  async createEmployee(
    principal: AuthenticatedPrincipal,
    rawBody: unknown
  ): Promise<EmployeeSafeDto> {
    const parsed = CreateEmployeeSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new EmployeeDomainError(
        'VALIDATION_ERROR',
        400,
        parsed.error.issues[0]?.message ?? 'Xodim ma’lumotlari noto‘g‘ri'
      );
    }
    const input = parsed.data;

    const schedule = input.workScheduleId
      ? await this.prisma.workSchedule.findUnique({
          where: { id: input.workScheduleId },
        })
      : await this.prisma.workSchedule.findFirst({
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        });

    if (!schedule) {
      throw new EmployeeDomainError('SCHEDULE_NOT_FOUND', 404, 'Tanlangan ish jadvali topilmadi');
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const emp = await tx.employee.create({
          data: {
            employeeCode: input.employeeCode,
            fullName: input.fullName,
            position: input.position,
            phone: input.phone ?? null,
            employmentStatus: EmploymentStatus.ACTIVE,
            workScheduleId: schedule.id,
            hiredDate: workDateStringToDbDate(input.hiredDate),
            notes: input.notes ?? null,
          },
          include: { workSchedule: true },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: principal.userId,
            entityType: 'Employee',
            entityId: emp.id,
            action: 'CREATE_EMPLOYEE',
            reason: 'Yangi xodim ro‘yxatga qo‘shildi',
            beforeState: Prisma.JsonNull,
            afterState: {
              employeeCode: emp.employeeCode,
              fullName: emp.fullName,
              position: emp.position,
              employmentStatus: emp.employmentStatus,
            },
            ipAddress: principal.ipAddress ?? null,
          },
        });

        return emp;
      });

      return this.toSafeDto(created, true);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new EmployeeDomainError(
          'DUPLICATE_EMPLOYEE_CODE',
          409,
          `Ushbu xodim kodi (${input.employeeCode}) allaqachon mavjud`
        );
      }
      throw err;
    }
  }

  async updateEmployee(
    principal: AuthenticatedPrincipal,
    employeeId: string,
    rawBody: unknown
  ): Promise<EmployeeSafeDto> {
    const parsed = UpdateEmployeeSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new EmployeeDomainError(
        'VALIDATION_ERROR',
        400,
        parsed.error.issues[0]?.message ?? 'Tahrirlash ma’lumotlari noto‘g‘ri'
      );
    }
    const input = parsed.data;

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.employee.findUnique({
        where: { id: employeeId },
        include: { workSchedule: true },
      });
      if (!existing) {
        throw new EmployeeDomainError('EMPLOYEE_NOT_FOUND', 404, 'Xodim topilmadi');
      }

      if (input.workScheduleId) {
        const schedule = await tx.workSchedule.findUnique({
          where: { id: input.workScheduleId },
        });
        if (!schedule) {
          throw new EmployeeDomainError('SCHEDULE_NOT_FOUND', 404, 'Ish jadvali topilmadi');
        }
      }

      const saved = await tx.employee.update({
        where: { id: employeeId },
        data: {
          fullName: input.fullName ?? existing.fullName,
          position: input.position ?? existing.position,
          phone: input.phone !== undefined ? input.phone : existing.phone,
          workScheduleId: input.workScheduleId ?? existing.workScheduleId,
          employmentStatus: input.employmentStatus ?? existing.employmentStatus,
          notes: input.notes !== undefined ? input.notes : existing.notes,
        },
        include: { workSchedule: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: principal.userId,
          entityType: 'Employee',
          entityId: saved.id,
          action: 'UPDATE_EMPLOYEE',
          reason: 'Xodim ma’lumotlari tahrirlandi',
          beforeState: {
            fullName: existing.fullName,
            position: existing.position,
            employmentStatus: existing.employmentStatus,
            workScheduleId: existing.workScheduleId,
          },
          afterState: {
            fullName: saved.fullName,
            position: saved.position,
            employmentStatus: saved.employmentStatus,
            workScheduleId: saved.workScheduleId,
          },
          ipAddress: principal.ipAddress ?? null,
        },
      });

      return saved;
    });

    return this.toSafeDto(updated, true);
  }

  async deactivateEmployee(
    principal: AuthenticatedPrincipal,
    employeeId: string,
    terminatedDateStr: string,
    reasonUz: string
  ): Promise<EmployeeSafeDto> {
    if (!WORK_DATE_REGEX.test(terminatedDateStr)) {
      throw new EmployeeDomainError(
        'VALIDATION_ERROR',
        400,
        'Bo‘shagan sana YYYY-MM-DD formatida bo‘lishi shart'
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.employee.findUnique({
        where: { id: employeeId },
        include: { workSchedule: true },
      });
      if (!existing) {
        throw new EmployeeDomainError('EMPLOYEE_NOT_FOUND', 404, 'Xodim topilmadi');
      }

      const saved = await tx.employee.update({
        where: { id: employeeId },
        data: {
          employmentStatus: EmploymentStatus.INACTIVE,
          terminatedDate: workDateStringToDbDate(terminatedDateStr),
          notes: reasonUz
            ? `${existing.notes ? existing.notes + ' | ' : ''}${reasonUz}`
            : existing.notes,
        },
        include: { workSchedule: true },
      });

      if (existing.userId) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive: false },
        });
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'EMPLOYEE_DEACTIVATED' },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: principal.userId,
          entityType: 'Employee',
          entityId: saved.id,
          action: 'DEACTIVATE_EMPLOYEE',
          reason: reasonUz || 'Xodim nofaol holatga o‘tkazildi (tarix saqlanadi)',
          beforeState: { employmentStatus: existing.employmentStatus },
          afterState: {
            employmentStatus: saved.employmentStatus,
            terminatedDate: terminatedDateStr,
          },
          ipAddress: principal.ipAddress ?? null,
        },
      });

      return saved;
    });

    return this.toSafeDto(updated, true);
  }

  private toSafeDto(
    record: {
      id: string;
      employeeCode: string;
      fullName: string;
      position: WorkshopPosition;
      phone: string | null;
      employmentStatus: EmploymentStatus;
      hiredDate: Date;
      terminatedDate: Date | null;
      notes: string | null;
      workSchedule: {
        id: string;
        name: string;
        startTime: string;
        endTime: string;
        gracePeriodMinutes: number;
      };
    },
    includeSensitive: boolean
  ): EmployeeSafeDto {
    return {
      id: record.id,
      employeeCode: record.employeeCode,
      fullName: record.fullName,
      position: record.position,
      phone: includeSensitive ? record.phone : null,
      employmentStatus: record.employmentStatus,
      hiredDate: dbDateToWorkDateString(record.hiredDate),
      terminatedDate: record.terminatedDate
        ? dbDateToWorkDateString(record.terminatedDate)
        : null,
      notes: includeSensitive ? record.notes : null,
      workSchedule: {
        id: record.workSchedule.id,
        name: record.workSchedule.name,
        startTime: record.workSchedule.startTime,
        endTime: record.workSchedule.endTime,
        gracePeriodMinutes: record.workSchedule.gracePeriodMinutes,
      },
    };
  }
}
