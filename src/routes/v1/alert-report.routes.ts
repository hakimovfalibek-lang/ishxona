// ============================================================================
// FILE: src/routes/v1/alert-report.routes.ts
// Alerts & Attendance Reports Endpoints
// ============================================================================
import { FastifyInstance } from 'fastify';
import { AlertResolutionStatus, AlertPriority, AlertType } from '@prisma/client';
import { z } from 'zod';
import { AlertAndReportService } from '../../services/alert-report.service.js';
import { createAuthGuards } from '../../middleware/auth.guard.js';
import { toTashkentWorkDateString } from '../../config/timezone.js';

const AlertsQuerySchema = z.object({
  resolutionStatus: z.nativeEnum(AlertResolutionStatus).optional(),
  priority: z.nativeEnum(AlertPriority).optional(),
  type: z.nativeEnum(AlertType).optional(),
  workDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function registerAlertAndReportRoutes(
  app: FastifyInstance,
  deps: {
    alertReportService: AlertAndReportService;
    guards: ReturnType<typeof createAuthGuards>;
  }
) {
  const { alertReportService, guards } = deps;

  app.get(
    '/api/v1/alerts',
    { preHandler: [guards.requirePermission('alerts:read')] },
    async (request, reply) => {
      const parsed = AlertsQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Filtr parametrlari noto‘g‘ri',
        });
      }
      return alertReportService.listAlerts(parsed.data);
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/alerts/:id',
    { preHandler: [guards.requirePermission('alerts:read')] },
    async (request) => {
      const alert = await alertReportService.getAlertById(request.params.id);
      return { alert };
    }
  );

  app.post<{ Params: { id: string }; Body: { resolutionNote?: string } }>(
    '/api/v1/alerts/:id/resolve',
    { preHandler: [guards.requirePermission('alerts:resolve')] },
    async (request) => {
      const note = request.body?.resolutionNote ?? 'Nazoratchi tomonidan ko‘rib chiqildi';
      const resolved = await alertReportService.resolveAlert(
        request.principal!,
        request.params.id,
        note
      );
      return {
        messageUz: 'Ogohlantirish hal qilindi deb belgilandi',
        alert: resolved,
      };
    }
  );

  app.get<{ Querystring: { workDate?: string } }>(
    '/api/v1/reports/attendance/daily',
    { preHandler: [guards.requirePermission('reports:read')] },
    async (request) => {
      const workDate = request.query.workDate ?? toTashkentWorkDateString();
      const summary = await alertReportService.getDailyAttendanceSummary(workDate);
      return { summary };
    }
  );

  app.get<{ Querystring: { startDate: string; endDate: string } }>(
    '/api/v1/reports/attendance/range',
    { preHandler: [guards.requirePermission('reports:read')] },
    async (request) => {
      return alertReportService.getDateRangeAttendanceReport(
        request.query.startDate,
        request.query.endDate
      );
    }
  );
}
