// ============================================================================
// FILE: src/cli/bootstrap-admin.ts
// Guarded Administrative Bootstrap CLI (Reads credentials from .env)
// ============================================================================
import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { hashPassword } from '../auth/password.js';

export async function bootstrapInitialAdmin(
  prisma: PrismaClient,
  env: NodeJS.ProcessEnv = process.env
) {
  const username = (env.BOOTSTRAP_ADMIN_USERNAME ?? 'owner').trim().toLowerCase();
  const password = env.BOOTSTRAP_ADMIN_PASSWORD?.trim();

  if (!password || password.length < 12 || password.includes('CHANGE_ME')) {
    throw new Error(
      'XAVFSIZLIK XATOLIGI: .env faylida BOOTSTRAP_ADMIN_PASSWORD kamida 12 ta belgidan iborat haqiqiy parolga o‘zgartirilishi shart.'
    );
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    throw new Error(
      `RAD ETILDI: "${username}" foydalanuvchisi allaqachon mavjud. Mavjud administratorni ustidan yozish taqiqlangan.`
    );
  }

  const passwordHash = await hashPassword(password);
  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        username,
        fullName: 'Administrator',
        displayRole: 'Nazoratchi',
        role: UserRole.WORKSHOP_OWNER,
        passwordHash,
        isActive: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        entityType: 'User',
        entityId: user.id,
        action: 'BOOTSTRAP_INITIAL_ADMIN',
        reason: 'CLI orqali dastlabki administrator yaratildi',
      },
    });

    return user;
  });

  return { id: created.id, username: created.username, role: created.role };
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('bootstrap-admin.ts') ||
    process.argv[1].endsWith('bootstrap-admin.js'));

if (isMainModule) {
  const prisma = new PrismaClient();
  bootstrapInitialAdmin(prisma)
    .then(async (res) => {
      console.info('[LAMBERTI OS BOOTSTRAP] Administrator muvaffaqiyatli yaratildi:', res);
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('[LAMBERTI OS BOOTSTRAP] Xatolik:', err.message);
      await prisma.$disconnect();
      process.exit(1);
    });
}
