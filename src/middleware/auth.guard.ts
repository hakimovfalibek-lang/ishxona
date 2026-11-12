// ============================================================================
// FILE: src/middleware/auth.guard.ts
// Centralized Authentication, CSRF, Origin, and RBAC Authorization Guards
// ============================================================================
import { FastifyRequest, FastifyReply, preHandlerHookHandler } from 'fastify';
import { UserRole } from '@prisma/client';
import { AuthenticatedPrincipal, AuthSessionService } from '../auth/session.service.js';
import { hasPermission, PermissionAction } from '../types/domain.js';
import { AuthenticatedActorContext } from '../services/attendance.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: AuthenticatedPrincipal;
    actorContext?: AuthenticatedActorContext;
  }
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createAuthGuards(
  authService: AuthSessionService,
  options: {
    cookieName: string;
    allowedOrigins: string[];
  }
) {
  const requireAuthenticated: preHandlerHookHandler = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const rawToken = request.cookies?.[options.cookieName];
    if (!rawToken) {
      return reply.status(401).send({
        errorCode: 'UNAUTHENTICATED',
        messageUz: 'Tizimga kirish talab etiladi',
      });
    }

    const principal = await authService.validateSessionToken(rawToken, request.ip);

    if (STATE_CHANGING_METHODS.has(request.method.toUpperCase())) {
      const originHeader = request.headers.origin;
      if (originHeader && !options.allowedOrigins.includes(originHeader)) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_ORIGIN',
          messageUz: 'Ushbu manbadan (Origin) so‘rov yuborish taqiqlangan',
        });
      }

      const isSessionRefreshRoute = request.routeOptions?.url === '/api/v1/auth/refresh';
      const csrfHeader = request.headers['x-csrf-token'];
      const rawCsrf = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;

      if (!isSessionRefreshRoute || rawCsrf) {
        authService.assertValidCsrfToken(principal, rawCsrf);
      } else if (isSessionRefreshRoute && !originHeader) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_ORIGIN',
          messageUz: 'Sessiyani yangilash uchun Origin yoki X-CSRF-Token sarlavhasi talab etiladi',
        });
      }
    }

    request.principal = principal;
    request.actorContext = {
      userId: principal.userId,
      role: principal.role,
      ipAddress: request.ip,
    };
  };

  const requirePermission = (permission: PermissionAction): preHandlerHookHandler => {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.principal) {
        await (requireAuthenticated as any)(request, reply);
        if (reply.sent) return;
      }

      const principal = request.principal!;
      if (!hasPermission(principal.role, permission)) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_PERMISSION',
          messageUz: 'Sizda ushbu amalni bajarish uchun ruxsat yo‘q',
        });
      }
    };
  };

  const requireRoles = (allowedRoles: readonly UserRole[]): preHandlerHookHandler => {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.principal) {
        await (requireAuthenticated as any)(request, reply);
        if (reply.sent) return;
      }

      const principal = request.principal!;
      if (!allowedRoles.includes(principal.role)) {
        return reply.status(403).send({
          errorCode: 'FORBIDDEN_ROLE',
          messageUz: 'Ushbu bo‘lim faqat yuqori vakolatli foydalanuvchilar uchun ruxsat etilgan',
        });
      }
    };
  };

  return {
    requireAuthenticated,
    requirePermission,
    requireRoles,
  };
}
