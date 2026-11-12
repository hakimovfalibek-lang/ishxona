// ============================================================================
// FILE: src/routes/v1/production-analytics.routes.ts
// Production Analytics Read-Only Endpoint (RBAC: reports:read)
// ============================================================================
import { FastifyInstance } from 'fastify';
import { createAuthGuards } from '../../middleware/auth.guard.js';
import { ProductionAnalyticsQuerySchema } from '../../validation/production-analytics.schema.js';
import {
  ProductionAnalyticsService,
  ProductionAnalyticsDomainError,
} from '../../services/production-analytics.service.js';

export async function registerProductionAnalyticsRoutes(
  app: FastifyInstance,
  deps: {
    productionAnalyticsService: ProductionAnalyticsService;
    guards: ReturnType<typeof createAuthGuards>;
  }
) {
  const { productionAnalyticsService, guards } = deps;

  app.get(
    '/api/v1/analytics/production',
    { preHandler: [guards.requirePermission('reports:read')] },
    async (request, reply) => {
      const parsed = ProductionAnalyticsQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz:
            parsed.error.issues[0]?.message ??
            'Ishlab chiqarish tahlili parametrlari noto‘g‘ri kiritildi.',
        });
      }

      try {
        return await productionAnalyticsService.getProductionAnalytics(parsed.data);
      } catch (err: unknown) {
        if (err instanceof ProductionAnalyticsDomainError) {
          return reply.status(err.statusCode).send({
            errorCode: err.code,
            messageUz: err.message,
          });
        }
        throw err;
      }
    }
  );
}