import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { registerAnalyticsRoutes } from '../src/routes/v1/analytics.routes.js';
import { AnalyticsService } from '../src/services/analytics.service.js';
import { PrismaClient } from '@prisma/client';

describe('LAMBERTI OS — Analytics API HTTP Tests', () => {
  it('403 Forbidden qaytaradi agar reports:read ruxsati bo‘lmasa', async () => {
    const app = Fastify();
    const fakeGuards = {
      requirePermission: () => async (request: any, reply: any) => {
        return reply.status(403).send({ errorCode: 'FORBIDDEN_PERMISSION', messageUz: 'Ruxsat yo‘q' });
      }
    };
    await registerAnalyticsRoutes(app, { analyticsService: {} as AnalyticsService, guards: fakeGuards });

    const res = await app.inject({ method: 'GET', url: '/api/v1/analytics/attendance' });
    expect(res.statusCode).toBe(403);
    expect(res.json().errorCode).toBe('FORBIDDEN_PERMISSION');
  });

  it('400 Validation Error qaytaradi noto‘g‘ri sana formati uchun', async () => {
    const app = Fastify();
    const fakeGuards = { requirePermission: () => async () => {} }; // Allow access
    const fakeService = { getAttendanceAnalytics: async () => ({ overview: {} }) };
    await registerAnalyticsRoutes(app, { analyticsService: fakeService as any, guards: fakeGuards });

    const res = await app.inject({ method: 'GET', url: '/api/v1/analytics/attendance?preset=custom&startDate=INVALID' });
    expect(res.statusCode).toBe(400);
    expect(res.json().errorCode).toBe('VALIDATION_ERROR');
  });
});
