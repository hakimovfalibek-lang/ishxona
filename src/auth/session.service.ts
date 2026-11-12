// ============================================================================
// FILE: src/auth/session.service.ts
// Revocable Server-Side Session & Authentication Service
// ============================================================================
import { PrismaClient, UserRole, EmploymentStatus } from '@prisma/client';
import {
  verifyPasswordSafe,
  sha256Hex,
  generateHighEntropyToken,
  timingSafeHexEqual,
} from './password.js';
import { PermissionAction, ROLE_PERMISSIONS } from '../types/domain.js';

export interface AuthenticatedPrincipal {
  readonly sessionId: string;
  readonly userId: string;
  readonly username: string;
  readonly fullName: string;
  readonly displayRole: string;
  readonly role: UserRole;
  readonly employeeId: string | null;
  readonly csrfTokenHash: string;
  readonly ipAddress?: string;
}

export interface SessionCreateResult {
  rawSessionToken: string;
  rawCsrfToken: string;
  expiresAt: Date;
  principal: AuthenticatedPrincipal;
}

export class AuthError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_CREDENTIALS'
      | 'ACCOUNT_LOCKED'
      | 'ACCOUNT_DISABLED'
      | 'SESSION_EXPIRED_OR_INVALID'
      | 'CSRF_TOKEN_INVALID',
    public readonly statusCode: 401 | 403 | 423,
    messageUz: string
  ) {
    super(messageUz);
    this.name = 'AuthError';
  }
}

export interface AuthConfigOptions {
  sessionTtlHours: number;
  maxFailedLoginAttempts: number;
  accountLockoutMinutes: number;
}

export class AuthSessionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: AuthConfigOptions
  ) {}

  async loginWithPassword(params: {
    username: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<SessionCreateResult> {
    const normalizedUsername = params.username.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { username: normalizedUsername },
      include: { employeeProfile: true },
    });

    const now = new Date();

    if (user?.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      throw new AuthError(
        'ACCOUNT_LOCKED',
        423,
        'Ko‘p marta noto‘g‘ri urinish sababli hisob vaqtincha bloklangan. Birozdan so‘ng qayta urinib ko‘ring.'
      );
    }

    const passwordMatched = await verifyPasswordSafe(user?.passwordHash, params.password);

    if (!user || !passwordMatched) {
      if (user) {
        const nextFailed = (user.failedLoginAttempts ?? 0) + 1;
        const shouldLock = nextFailed >= this.config.maxFailedLoginAttempts;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: nextFailed,
            lockedUntil: shouldLock
              ? new Date(now.getTime() + this.config.accountLockoutMinutes * 60_000)
              : null,
          },
        });
      }
      throw new AuthError(
        'INVALID_CREDENTIALS',
        401,
        'Login yoki parol noto‘g‘ri kiritildi'
      );
    }

    if (
      !user.isActive ||
      user.employeeProfile?.employmentStatus === EmploymentStatus.INACTIVE
    ) {
      throw new AuthError(
        'ACCOUNT_DISABLED',
        403,
        'Foydalanuvchi hisobi faol emas. Administratorga murojaat qiling.'
      );
    }

    return this.createSessionForUser(user, params.ipAddress, params.userAgent);
  }

  async validateSessionToken(
    rawSessionToken: string,
    ipAddress?: string
  ): Promise<AuthenticatedPrincipal> {
    if (!rawSessionToken || rawSessionToken.length < 20) {
      throw new AuthError(
        'SESSION_EXPIRED_OR_INVALID',
        401,
        'Avtorizatsiya sessiyasi yaroqsiz yoki muddati tugagan'
      );
    }

    const tokenHash = sha256Hex(rawSessionToken);
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { employeeProfile: true },
        },
      },
    });

    const now = new Date();
    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= now.getTime()
    ) {
      throw new AuthError(
        'SESSION_EXPIRED_OR_INVALID',
        401,
        'Avtorizatsiya sessiyasi yaroqsiz yoki muddati tugagan'
      );
    }

    const { user } = session;
    if (
      !user.isActive ||
      user.employeeProfile?.employmentStatus === EmploymentStatus.INACTIVE
    ) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'USER_DEACTIVATED',
        },
      });
      throw new AuthError(
        'ACCOUNT_DISABLED',
        403,
        'Hisobingiz nofaol holatga o‘tkazilgan'
      );
    }

    return {
      sessionId: session.id,
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      displayRole: user.displayRole,
      role: user.role,
      employeeId: user.employeeProfile?.id ?? null,
      csrfTokenHash: session.csrfTokenHash,
      ipAddress,
    };
  }

  assertValidCsrfToken(principal: AuthenticatedPrincipal, rawCsrfToken?: string): void {
    if (!rawCsrfToken) {
      throw new AuthError(
        'CSRF_TOKEN_INVALID',
        403,
        'Xavfsizlik (CSRF) tokeni taqdim etilmadi'
      );
    }
    const candidateHash = sha256Hex(rawCsrfToken);
    if (!timingSafeHexEqual(principal.csrfTokenHash, candidateHash)) {
      throw new AuthError(
        'CSRF_TOKEN_INVALID',
        403,
        'Xavfsizlik (CSRF) tokeni yaroqsiz'
      );
    }
  }

  async revokeSessionById(sessionId: string, actorUserId: string, reason = 'USER_LOGOUT'): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.userSession.updateMany({
        where: {
          id: sessionId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: reason,
        },
      });

      if (result.count !== 1) {
        throw new AuthError(
          'SESSION_EXPIRED_OR_INVALID',
          401,
          'Avtorizatsiya sessiyasi yaroqsiz yoki muddati tugagan'
        );
      }

      const isSessionRotation = reason === 'SESSION_ROTATED';

      await tx.auditLog.create({
        data: {
          actorUserId,
          entityType: 'UserSession',
          entityId: sessionId,
          action: isSessionRotation ? 'AUTH_SESSION_ROTATED' : 'AUTH_LOGOUT',
          reason: isSessionRotation
            ? 'Sessiya yangilandi'
            : 'Foydalanuvchi tizimdan chiqdi',
        },
      });
    });
  }

  async rotateSession(
    currentPrincipal: AuthenticatedPrincipal,
    ipAddress?: string,
    userAgent?: string
  ): Promise<SessionCreateResult> {
    await this.revokeSessionById(currentPrincipal.sessionId, currentPrincipal.userId, 'SESSION_ROTATED');

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: currentPrincipal.userId },
      include: { employeeProfile: true },
    });

    if (!user.isActive) {
      throw new AuthError('ACCOUNT_DISABLED', 403, 'Hisob faol emas');
    }

    return this.createSessionForUser(user, ipAddress, userAgent);
  }

  public formatMeProfile(principal: AuthenticatedPrincipal) {
    const permissions: readonly PermissionAction[] = ROLE_PERMISSIONS[principal.role] ?? [];
    return {
      userId: principal.userId,
      username: principal.username,
      fullName: principal.fullName,
      displayRole: principal.displayRole,
      role: principal.role,
      employeeId: principal.employeeId,
      permissions,
    };
  }

  private async createSessionForUser(
    user: {
      id: string;
      username: string;
      fullName: string;
      displayRole: string;
      role: UserRole;
      employeeProfile?: { id: string } | null;
    },
    ipAddress?: string,
    userAgent?: string
  ): Promise<SessionCreateResult> {
    const rawSessionToken = generateHighEntropyToken(32);
    const rawCsrfToken = generateHighEntropyToken(24);
    const tokenHash = sha256Hex(rawSessionToken);
    const csrfTokenHash = sha256Hex(rawCsrfToken);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlHours * 3_600_000);

    const createdSession = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });

      const session = await tx.userSession.create({
        data: {
          userId: user.id,
          tokenHash,
          csrfTokenHash,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ? userAgent.slice(0, 255) : null,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          entityType: 'UserSession',
          entityId: session.id,
          action: 'AUTH_LOGIN_SUCCESS',
          reason: 'Muvaffaqiyatli kirish',
          ipAddress: ipAddress ?? null,
        },
      });

      return session;
    });

    return {
      rawSessionToken,
      rawCsrfToken,
      expiresAt,
      principal: {
        sessionId: createdSession.id,
        userId: user.id,
        username: user.username,
        fullName: user.fullName,
        displayRole: user.displayRole,
        role: user.role,
        employeeId: user.employeeProfile?.id ?? null,
        csrfTokenHash,
        ipAddress,
      },
    };
  }
}
