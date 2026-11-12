// ============================================================================
// FILE: src/routes/v1/auth.routes.ts
// Authentication & Readiness Endpoints
// ============================================================================
import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { AuthSessionService } from '../../auth/session.service.js';
import { createAuthGuards } from '../../middleware/auth.guard.js';

const LoginBodySchema = z.object({
  username: z.string().trim().min(2, 'Foydalanuvchi nomi kamida 2 ta belgidan iborat bo‘lishi shart').max(64),
  password: z.string().min(6, 'Parol kamida 6 ta belgidan iborat bo‘lishi shart').max(128),
});

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: {
    prisma: PrismaClient;
    authService: AuthSessionService;
    guards: ReturnType<typeof createAuthGuards>;
    cookieName: string;
    isProduction: boolean;
  }
) {
  const { prisma, authService, guards, cookieName, isProduction } = deps;

  const setSessionCookie = (reply: any, rawToken: string, expiresAt: Date) => {
    reply.setCookie(cookieName, rawToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });
  };

  app.get('/api/v1/health', async () => {
    return {
      status: 'ok',
      service: 'lamberti-os-backend',
      timezone: 'Asia/Tashkent',
    };
  });

  app.get('/api/v1/ready', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ready', database: 'connected' };
    } catch {
      return reply.status(503).send({
        errorCode: 'DATABASE_NOT_READY',
        messageUz: 'Ma’lumotlar bazasi bilan aloqa yo‘q',
      });
    }
  });

  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const parsed = LoginBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          errorCode: 'VALIDATION_ERROR',
          messageUz: parsed.error.issues[0]?.message ?? 'Login ma’lumotlari noto‘g‘ri',
        });
      }

      const sessionResult = await authService.loginWithPassword({
        username: parsed.data.username,
        password: parsed.data.password,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      setSessionCookie(reply, sessionResult.rawSessionToken, sessionResult.expiresAt);

      return reply.status(200).send({
        user: authService.formatMeProfile(sessionResult.principal),
        csrfToken: sessionResult.rawCsrfToken,
        expiresAt: sessionResult.expiresAt.toISOString(),
      });
    }
  );

  app.get(
    '/api/v1/auth/me',
    { preHandler: [guards.requireAuthenticated] },
    async (request) => {
      return {
        user: authService.formatMeProfile(request.principal!),
      };
    }
  );

  app.post(
    '/api/v1/auth/logout',
    { preHandler: [guards.requireAuthenticated] },
    async (request, reply) => {
      const principal = request.principal!;
      await authService.revokeSessionById(principal.sessionId, principal.userId, 'USER_LOGOUT');
      reply.clearCookie(cookieName, { path: '/' });
      return reply.status(200).send({
        messageUz: 'Tizimdan muvaffaqiyatli chiqildi',
      });
    }
  );

  app.post(
    '/api/v1/auth/refresh',
    { preHandler: [guards.requireAuthenticated] },
    async (request, reply) => {
      const rotated = await authService.rotateSession(
        request.principal!,
        request.ip,
        request.headers['user-agent']
      );
      setSessionCookie(reply, rotated.rawSessionToken, rotated.expiresAt);
      return reply.status(200).send({
        user: authService.formatMeProfile(rotated.principal),
        csrfToken: rotated.rawCsrfToken,
        expiresAt: rotated.expiresAt.toISOString(),
      });
    }
  );
}
