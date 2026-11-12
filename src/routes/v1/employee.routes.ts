// ============================================================================
// FILE: src/routes/v1/employee.routes.ts
// Versioned Employee & WorkSchedule Management REST Endpoints
// ============================================================================
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { EmployeeService } from '../../services/employee.service.js';
import { createAuthGuards } from '../../middleware/auth.guard.js';
import { toTashkentWorkDateString } from '../../config/timezone.js';

const DeactivateBodySchema = z.object({
  terminatedDate: z.string().optional(),
  reason: z
    .string()
    .trim()
    .min(3, 'Nofaol holatga o‘tkazish sababini kiriting (kamida 3 ta belgi)')
    .max(500),
});

export async function registerEmployeeRoutes(
  app: FastifyInstance,
  deps: {
    employeeService: EmployeeService;
    guards: ReturnType<typeof createAuthGuards>;
  }
) {
  const { employeeService, guards } = deps;

  app.get(
    '/api/v1/employees/schedules',
    { preHandler: [guards.requirePermission('employee:read_basic')] },
    async () => {
      const schedules = await employeeService.listWorkSchedules();
      return { items: schedules };
    }
  );

  app.get(
    '/api/v1/employees',
    { preHandler: [guards.requirePermission('employee:read_basic')] },
    async (request) => {
      return employeeService.listEmployees(request.principal!, request.query);
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/employees/:id',
    { preHandler: [guards.requirePermission('employee:read_basic')] },
    async (request) => {
      const employee = await employeeService.getEmployeeById(
        request.principal!,
        request.params.id
      );
      return { employee };
    }
  );

  app.post(
    '/api/v1/employees',
    { preHandler: [guards.requirePermission('employee:write')] },
    async (request, reply) => {
      const employee = await employeeService.createEmployee(
        request.principal!,
        request.body
      );
      return reply.status(201).send({
        messageUz: `${employee.fullName} xodimlar ro‘yxatiga qo‘shildi`,
        employee,
      });
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/v1/employees/:id',
    { preHandler: [guards.requirePermission('employee:write')] },
    async (request) => {
      const employee = await employeeService.updateEmployee(
        request.principal!,
        request.params.id,
        request.body
      );
      return {
        messageUz: `${employee.fullName} ma’lumotlari yangilandi`,
        employee,
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/employees/:id/deactivate',
    { preHandler: [guards.requirePermission('employee:deactivate')] },
    async (request, reply) => {
      const parsed = DeactivateBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Sabab kiritilmadi',
        });
      }

      const employee = await employeeService.deactivateEmployee(
        request.principal!,
        request.params.id,
        parsed.data.terminatedDate ?? toTashkentWorkDateString(),
        parsed.data.reason
      );

      return {
        messageUz: `${employee.fullName} nofaol holatga o‘tkazildi (davomat tarixi saqlandi)`,
        employee,
      };
    }
  );
}
