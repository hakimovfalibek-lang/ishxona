// ============================================================================
// FILE: src/app.ts
// Fastify Application Factory with Security Plugins & Centralized Error Handler
// ============================================================================
import Fastify, { FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { PrismaClient } from '@prisma/client';
import { AppEnv } from './config/env.js';
import { AuthSessionService, AuthError } from './auth/session.service.js';
import { createAuthGuards } from './middleware/auth.guard.js';
import { AttendanceService, AttendanceDomainError } from './services/attendance.service.js';
import { EmployeeService, EmployeeDomainError } from './services/employee.service.js';
import { AlertAndReportService } from './services/alert-report.service.js';
import { AnalyticsService } from './services/analytics.service.js';
import { ProductionAnalyticsService } from './services/production-analytics.service.js';
import { registerAuthRoutes } from './routes/v1/auth.routes.js';
import { registerEmployeeRoutes } from './routes/v1/employee.routes.js';
import { registerAttendanceRoutes } from './routes/v1/attendance.routes.js';
import { registerAlertAndReportRoutes } from './routes/v1/alert-report.routes.js';
import { registerAnalyticsRoutes } from './routes/v1/analytics.routes.js';
import { registerProductionAnalyticsRoutes } from './routes/v1/production-analytics.routes.js';

export interface BuildAppDependencies {
  prisma: PrismaClient;
  env: AppEnv;
}

export async function buildApp({ prisma, env }: BuildAppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: 100 * 1024,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'production' ? 'info' : 'debug',
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'req.headers["x-csrf-token"]',
                'req.body.password',
                'req.body.passwordHash',
                'res.headers["set-cookie"]',
              ],
              censor: '[REDACTED]',
            },
          },
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || env.CORS_ALLOWED_ORIGINS.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('CORS_ORIGIN_NOT_ALLOWED'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  });

  await app.register(cookie, {
    secret: env.COOKIE_SECRET,
    hook: 'onRequest',
  });

  await app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      messageUz: 'So‘rovlar soni me’yordan oshdi. Iltimos, biroz kutib qayta urinib ko‘ring.',
    }),
  });

  const authService = new AuthSessionService(prisma, {
    sessionTtlHours: env.SESSION_TTL_HOURS,
    maxFailedLoginAttempts: env.MAX_FAILED_LOGIN_ATTEMPTS,
    accountLockoutMinutes: env.ACCOUNT_LOCKOUT_MINUTES,
  });

  const guards = createAuthGuards(authService, {
    cookieName: env.SESSION_COOKIE_NAME,
    allowedOrigins: env.CORS_ALLOWED_ORIGINS,
  });

  const attendanceService = new AttendanceService(prisma);
  const employeeService = new EmployeeService(prisma);
  const alertReportService = new AlertAndReportService(prisma);
  const analyticsService = new AnalyticsService(prisma);
  const productionAnalyticsService = new ProductionAnalyticsService(prisma);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof Error && error.message === 'CORS_ORIGIN_NOT_ALLOWED') {
      return reply.status(403).send({
        errorCode: 'FORBIDDEN_ORIGIN',
        messageUz: 'Ushbu manbadan (Origin) so‘rov yuborish taqiqlangan',
      });
    }
    if (error instanceof AuthError) {
      return reply.status(error.statusCode).send({
        errorCode: error.code,
        messageUz: error.message,
      });
    }

    if (error instanceof EmployeeDomainError) {
      return reply.status(error.statusCode).send({
        errorCode: error.code,
        messageUz: error.message,
      });
    }

    if (error instanceof AttendanceDomainError) {
      const statusMap: Record<string, number> = {
        UNAUTHORIZED_ACTION: 403,
        VALIDATION_ERROR: 400,
        EMPLOYEE_NOT_FOUND: 404,
        EMPLOYEE_INACTIVE: 409,
        ATTENDANCE_RECORD_NOT_FOUND: 404,
        ALERT_NOT_FOUND: 404,
        CONFLICTING_ATTENDANCE_STATE: 409,
        MISSING_ARRIVAL_FOR_DEPARTURE: 409,
        ABSENCE_CONFIRMATION_REQUIRED: 400,
      };
      const status = statusMap[error.code] ?? 400;
      return reply.status(status).send({
        errorCode: error.code,
        messageUz: error.message,
      });
    }

    if ((error as any)?.statusCode === 429) {
      return reply.status(429).send({
        errorCode: 'RATE_LIMIT_EXCEEDED',
        messageUz: 'So‘rovlar soni me’yordan oshdi. Birozdan so‘ng qayta urinib ko‘ring.',
      });
    }

    request.log.error({ err: error }, 'Unhandled server error');
    return reply.status(500).send({
      errorCode: 'INTERNAL_SERVER_ERROR',
      messageUz: 'Serverda kutilmagan texnik xatolik yuz berdi',
    });
  });

  await registerAuthRoutes(app, {
    prisma,
    authService,
    guards,
    cookieName: env.SESSION_COOKIE_NAME,
    isProduction: env.NODE_ENV === 'production',
  });

  await registerEmployeeRoutes(app, {
    employeeService,
    guards,
  });

  await registerAttendanceRoutes(app, {
    prisma,
    attendanceService,
    guards,
  });

  await registerAlertAndReportRoutes(app, {
    alertReportService,
    guards,
  });

  await registerAnalyticsRoutes(app, {
    analyticsService,
    guards,
  });

  await registerProductionAnalyticsRoutes(app, {
    productionAnalyticsService,
    guards,
  });

  return app;
}
