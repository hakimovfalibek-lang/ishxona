import { FastifyInstance } from 'fastify';
import { AnalyticsAttendanceQuerySchema } from '../../validation/analytics.schema.js';
import { AnalyticsService, AnalyticsDomainError } from '../../services/analytics.service.js';

export async function registerAnalyticsRoutes(
  app: FastifyInstance,
  deps: { analyticsService: AnalyticsService; guards: any }
) {
  const { analyticsService, guards } = deps;

  app.get(
    '/api/v1/analytics/attendance',
    { preHandler: [guards.requirePermission('reports:read')] },
    async (request, reply) => {
      const parsed = AnalyticsAttendanceQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.status(400).send({ errorCode: 'VALIDATION_ERROR', messageUz: 'Noto‘g‘ri parametrlar' });
      try {
        return await analyticsService.getAttendanceAnalytics(parsed.data);
      } catch (err: unknown) {
        if (err instanceof AnalyticsDomainError) return reply.status(err.statusCode).send({ errorCode: err.code, messageUz: err.message });
        throw err;
      }
    }
  );
}
