// ============================================================================
// FILE: tests/api.auth-rbac.test.ts
// Automated Fastify API Tests for Authentication, Session Lifecycle, CSRF & RBAC
// ============================================================================
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import { PrismaClient, UserRole, EmploymentStatus, WorkshopPosition } from '@prisma/client';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { AppEnv } from '../src/config/env.js';

const testEnv: AppEnv = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 0,
  APP_TIMEZONE: 'Asia/Tashkent',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  COOKIE_SECRET: 'test-cookie-secret-minimum-32-chars-length-12345',
  SESSION_COOKIE_NAME: 'lamberti_sid',
  SESSION_TTL_HOURS: 12,
  CORS_ALLOWED_ORIGINS: ['http://localhost:5173'],
  MAX_FAILED_LOGIN_ATTEMPTS: 5,
  ACCOUNT_LOCKOUT_MINUTES: 15,
};

function createInMemoryAuthPrisma(passwordHash: string) {
  const users = new Map<string, any>();
  const sessions = new Map<string, any>();
  const auditLogs: any[] = [];

  const supervisorUser = {
    id: '10000000-0000-4000-8000-000000000002',
    username: 'administrator',
    fullName: 'Administrator',
    displayRole: 'Nazoratchi',
    role: UserRole.SUPERVISOR,
    passwordHash,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    employeeProfile: null,
  };

  users.set(supervisorUser.username, supervisorUser);

  const prismaFake: any = {
    __sessions: sessions,
    $queryRaw: async () => [{ '?column?': 1 }],
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(prismaFake),
    user: {
      findUnique: async ({ where }: any) => {
        if (where.username) return users.get(where.username) ?? null;
        if (where.id) return Array.from(users.values()).find((u) => u.id === where.id) ?? null;
        return null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const u = Array.from(users.values()).find((item) => item.id === where.id);
        if (!u) throw new Error('User not found');
        return u;
      },
      update: async ({ where, data }: any) => {
        const u = Array.from(users.values()).find((item) => item.id === where.id);
        Object.assign(u, data);
        return u;
      },
    },
    userSession: {
      create: async ({ data }: any) => {
        const s = { id: `sess-${sessions.size + 1}`, revokedAt: null, ...data };
        sessions.set(s.id, s);
        return s;
      },
      findUnique: async ({ where }: any) => {
        const s = Array.from(sessions.values()).find((item) => item.tokenHash === where.tokenHash);
        if (!s) return null;
        const u = Array.from(users.values()).find((item) => item.id === s.userId);
        return { ...s, user: u };
      },
      update: async ({ where, data }: any) => {
        const s = sessions.get(where.id);
        Object.assign(s, data);
        return s;
      },
      updateMany: async ({ where, data }: any) => {
        const s = sessions.get(where.id);
        if (!s || s.revokedAt !== null) {
          return { count: 0 };
        }
        Object.assign(s, data);
        return { count: 1 };
      },
    },
    __auditLogs: auditLogs,
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
  };

  return prismaFake;
}

describe('LAMBERTI OS — Auth, Sessions & CSRF Tests', () => {
  let app: FastifyInstance;
  let fakePrisma: ReturnType<typeof createInMemoryAuthPrisma>;

  beforeEach(async () => {
    const hash = await hashPassword('CorrectHorseBatteryStaple!23');
    fakePrisma = createInMemoryAuthPrisma(hash);
    app = await buildApp({
      prisma: fakePrisma as unknown as PrismaClient,
      env: testEnv,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('To‘g‘ri login bilan kirish HttpOnly cookie va csrfToken qaytaradi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().csrfToken).toBeDefined();
    expect(res.headers['set-cookie']).toContain('HttpOnly');
  });

  it('Sahifa yangilanganda (F5) Origin sarlavhasi bilan /api/v1/auth/refresh yangi csrfToken qaytaradi', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });
    const cookie = loginRes.cookies[0];

    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [cookie.name]: cookie.value },
      headers: { origin: 'http://localhost:5173' },
      payload: {},
    });

    expect(refreshRes.statusCode).toBe(200);
    expect(refreshRes.json().csrfToken).toBeDefined();

    const auditActions = fakePrisma.__auditLogs.map((entry: any) => entry.action);
    expect(auditActions).toContain('AUTH_SESSION_ROTATED');
    expect(auditActions).not.toContain('AUTH_LOGOUT');
  });
  it('locks an account after the configured failed login limit', async () => {
    for (let attempt = 1; attempt <= testEnv.MAX_FAILED_LOGIN_ATTEMPTS; attempt++) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: '192.0.2.10',
        payload: {
          username: 'administrator',
          password: 'WrongPassword!23',
        },
      });

      expect(response.statusCode).toBe(401);
    }

    const lockedResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: '198.51.100.20',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });

    expect(lockedResponse.statusCode).toBe(423);
  });
  it('parallel refresh requests with the same session allow only one rotation', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const cookie = loginRes.cookies[0];
    const csrfToken = loginRes.json().csrfToken;

    const [res1, res2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: { [cookie.name]: cookie.value },
        headers: {
          origin: 'http://localhost:5173',
          'x-csrf-token': csrfToken,
        },
        payload: {},
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: { [cookie.name]: cookie.value },
        headers: {
          origin: 'http://localhost:5173',
          'x-csrf-token': csrfToken,
        },
        payload: {},
      }),
    ]);

    expect([res1.statusCode, res2.statusCode].sort()).toEqual([200, 401]);

    const allSessions = Array.from(fakePrisma.__sessions.values());
    expect(allSessions).toHaveLength(2);

    const originalSession = fakePrisma.__sessions.get('sess-1');
    expect(originalSession).toBeDefined();
    expect(originalSession.revokedAt).not.toBeNull();
    expect(originalSession.revokedReason).toBe('SESSION_ROTATED');

    const activeSessions = allSessions.filter((session: any) => session.revokedAt === null);
    expect(activeSessions).toHaveLength(1);
    expect((activeSessions[0] as { id: string }).id).toBe('sess-2');
  });
  it('Rejects logout when the CSRF token is invalid', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });
    const cookie = loginRes.cookies[0];

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { [cookie.name]: cookie.value },
      headers: {
        origin: 'http://localhost:5173',
        'x-csrf-token': 'invalid-csrf-token',
      },
      payload: {},
    });

    expect(logoutRes.statusCode).toBe(403);

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      cookies: { [cookie.name]: cookie.value },
    });
    expect(meRes.statusCode).toBe(200);
  });

  it('Rejects logout when the Origin is not allowed', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });
    const cookie = loginRes.cookies[0];
    const csrfToken = loginRes.json().csrfToken;

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { [cookie.name]: cookie.value },
      headers: {
        origin: 'https://evil.example',
        'x-csrf-token': csrfToken,
      },
      payload: {},
    });

    expect(logoutRes.statusCode).toBe(403);

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      cookies: { [cookie.name]: cookie.value },
    });
    expect(meRes.statusCode).toBe(200);
  });

  it('Logs out successfully and invalidates the session', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'administrator',
        password: 'CorrectHorseBatteryStaple!23',
      },
    });
    const cookie = loginRes.cookies[0];
    const csrfToken = loginRes.json().csrfToken;

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { [cookie.name]: cookie.value },
      headers: {
        origin: 'http://localhost:5173',
        'x-csrf-token': csrfToken,
      },
      payload: {},
    });

    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json().messageUz).toBe('Tizimdan muvaffaqiyatli chiqildi');

    const auditActions = fakePrisma.__auditLogs.map((entry: any) => entry.action);
    expect(auditActions).toContain('AUTH_LOGOUT');
    expect(auditActions).not.toContain('AUTH_SESSION_ROTATED');

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      cookies: { [cookie.name]: cookie.value },
    });
    expect(meRes.statusCode).toBe(401);
  });
});
