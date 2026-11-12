// ============================================================================
// FILE: prisma/seed.ts
// Safe, Idempotent Development & Reference Data Seed for LAMBERTI OS
// ============================================================================
import {
  PrismaClient,
  UserRole,
  WorkshopPosition,
  EmploymentStatus,
  AttendanceStatus,
  LeaveType,
  LeaveApprovalStatus,
  AlertType,
  AlertPriority,
  AlertResolutionStatus,
} from '@prisma/client';
import argon2 from 'argon2';
import crypto from 'node:crypto';
import {
  createTashkentTimestamp,
  workDateStringToDbDate,
} from '../src/config/timezone.js';

export const SEED_IDS = {
  SCHEDULE_6DAY_MAIN: '00000000-0000-4000-8000-000000000001',
  SCHEDULE_5DAY_HELPER: '00000000-0000-4000-8000-000000000002',
  LEAVE_SAMPLE_EMP7: '00000000-0000-4000-8000-000000000101',
} as const;

export interface SeedEnvironmentConfig {
  NODE_ENV?: string;
  LAMBERTI_ALLOW_PRODUCTION_REFERENCE_SEED?: string;
  SEED_ADMIN_INITIAL_PASSWORD?: string;
}

export interface SeedExecutionSummary {
  mode: 'development_full' | 'production_reference_only';
  schedulesUpserted: number;
  productTypesUpserted: number;
  stagesUpserted: number;
  employeesProcessed: number;
  attendanceRecordsCreated: number;
  alertsCreated: number;
}

export function assertSeedEnvironmentSafe(
  env: SeedEnvironmentConfig = process.env
): 'development_full' | 'production_reference_only' {
  const nodeEnv = (env.NODE_ENV ?? 'development').toLowerCase();

  if (nodeEnv === 'production') {
    if (env.LAMBERTI_ALLOW_PRODUCTION_REFERENCE_SEED !== 'true') {
      throw new Error(
        'XAVFSIZLIK RAD ETILISHI: prisma/seed.ts production muhitida bloklangan. ' +
          'Faqat ma’lumotnoma jadvallarini (sozlamalar, smena, bosqichlar) kiritish uchun ' +
          'LAMBERTI_ALLOW_PRODUCTION_REFERENCE_SEED="true" o‘zgaruvchisini aniq belgilang.'
      );
    }
    return 'production_reference_only';
  }

  return 'development_full';
}

export async function runSafeSeed(
  prisma: PrismaClient,
  env: SeedEnvironmentConfig = process.env
): Promise<SeedExecutionSummary> {
  const mode = assertSeedEnvironmentSafe(env);

  await prisma.workshopSettings.upsert({
    where: { id: 'lamberti-default-settings' },
    update: {},
    create: {
      id: 'lamberti-default-settings',
      workshopName: 'Lamberti',
      timezone: 'Asia/Tashkent',
      currency: 'UZS',
      defaultWorkStartTime: '08:30',
      defaultWorkEndTime: '18:00',
      defaultGracePeriodMinutes: 15,
      missingCheckInAlertTime: '09:15',
      missingCheckOutAlertTime: '18:30',
      aiAssistantEnabled: false,
    },
  });

  await prisma.workSchedule.upsert({
    where: { id: SEED_IDS.SCHEDULE_6DAY_MAIN },
    update: {},
    create: {
      id: SEED_IDS.SCHEDULE_6DAY_MAIN,
      name: 'Du–Sha, 08:30–18:00 (Asosiy smena)',
      startTime: '08:30',
      endTime: '18:00',
      gracePeriodMinutes: 15,
      isDefault: true,
    },
  });

  for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek++) {
    await prisma.workScheduleDay.upsert({
      where: {
        workScheduleId_dayOfWeek: {
          workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
          dayOfWeek,
        },
      },
      update: {},
      create: {
        workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
        dayOfWeek,
        isWorkingDay: dayOfWeek <= 6,
      },
    });
  }

  await prisma.workSchedule.upsert({
    where: { id: SEED_IDS.SCHEDULE_5DAY_HELPER },
    update: {},
    create: {
      id: SEED_IDS.SCHEDULE_5DAY_HELPER,
      name: 'Du–Ju, 08:30–18:00 (5 kunlik smena)',
      startTime: '08:30',
      endTime: '18:00',
      gracePeriodMinutes: 15,
      isDefault: false,
    },
  });

  for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek++) {
    await prisma.workScheduleDay.upsert({
      where: {
        workScheduleId_dayOfWeek: {
          workScheduleId: SEED_IDS.SCHEDULE_5DAY_HELPER,
          dayOfWeek,
        },
      },
      update: {},
      create: {
        workScheduleId: SEED_IDS.SCHEDULE_5DAY_HELPER,
        dayOfWeek,
        isWorkingDay: dayOfWeek <= 5,
      },
    });
  }

  const productTypes = [
    { code: 'SUIT', nameUz: 'Erkaklar klassik kostyumi' },
    { code: 'TROUSERS', nameUz: 'Klassik shim' },
    { code: 'COAT', nameUz: 'Erkaklar paltosi' },
  ];

  for (const pt of productTypes) {
    await prisma.productType.upsert({
      where: { code: pt.code },
      update: {},
      create: { code: pt.code, nameUz: pt.nameUz, isActive: true },
    });
  }

  const stages = [
    { code: 'CUTTING', nameUz: 'Bichish', sequenceOrder: 10, isFinalStage: false },
    { code: 'SEWING', nameUz: 'Tikish', sequenceOrder: 20, isFinalStage: false },
    { code: 'PRESSING', nameUz: 'Dazmollash', sequenceOrder: 30, isFinalStage: false },
    { code: 'QC', nameUz: 'Sifat nazorati', sequenceOrder: 40, isFinalStage: false },
    { code: 'FINISHED', nameUz: 'Tayyor mahsulot', sequenceOrder: 50, isFinalStage: true },
  ];

  for (const st of stages) {
    await prisma.productionStage.upsert({
      where: { code: st.code },
      update: {},
      create: st,
    });
  }

  if (mode === 'production_reference_only') {
    return {
      mode,
      schedulesUpserted: 2,
      productTypesUpserted: productTypes.length,
      stagesUpserted: stages.length,
      employeesProcessed: 0,
      attendanceRecordsCreated: 0,
      alertsCreated: 0,
    };
  }

  const rawAdminPassword =
    env.SEED_ADMIN_INITIAL_PASSWORD && env.SEED_ADMIN_INITIAL_PASSWORD.trim().length >= 12
      ? env.SEED_ADMIN_INITIAL_PASSWORD.trim()
      : crypto.randomBytes(18).toString('base64url');

  const passwordHash = await argon2.hash(rawAdminPassword, {
    type: argon2.argon2id,
  });

  const supervisorUser = await prisma.user.upsert({
    where: { username: 'administrator' },
    update: {},
    create: {
      username: 'administrator',
      fullName: 'Administrator',
      displayRole: 'Nazoratchi',
      role: UserRole.SUPERVISOR,
      passwordHash,
      isActive: true,
    },
  });

  const fictionalEmployees: Array<{
    employeeCode: string;
    fullName: string;
    position: WorkshopPosition;
    phone: string;
    employmentStatus: EmploymentStatus;
    workScheduleId: string;
    hiredDate: string;
    terminatedDate?: string;
    notes: string;
  }> = [
    {
      employeeCode: 'LMB-DEMO-001',
      fullName: 'Rustamov Sardor (Demo)',
      position: WorkshopPosition.CUTTER,
      phone: '+998 90 000 00 01',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2023-03-15',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-002',
      fullName: 'Karimova Dilnoza (Demo)',
      position: WorkshopPosition.TAILOR,
      phone: '+998 90 000 00 02',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2023-05-10',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-003',
      fullName: 'Aliyev Javohir (Demo)',
      position: WorkshopPosition.TAILOR,
      phone: '+998 90 000 00 03',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2024-01-20',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-004',
      fullName: 'Tursunov Bekzod (Demo)',
      position: WorkshopPosition.PRESSER,
      phone: '+998 90 000 00 04',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2023-11-02',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-007',
      fullName: 'Yusupova Madina (Demo)',
      position: WorkshopPosition.TAILOR,
      phone: '+998 90 000 00 07',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2024-04-05',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-008',
      fullName: 'Xolmatov Aziz (Demo)',
      position: WorkshopPosition.HELPER,
      phone: '+998 90 000 00 08',
      employmentStatus: EmploymentStatus.ACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_5DAY_HELPER,
      hiredDate: '2024-06-12',
      notes: 'O‘quv-sinov ma’lumoti (Fictional)',
    },
    {
      employeeCode: 'LMB-DEMO-011',
      fullName: 'Abdurahmonov Farhod (Demo)',
      position: WorkshopPosition.HELPER,
      phone: '+998 90 000 00 11',
      employmentStatus: EmploymentStatus.INACTIVE,
      workScheduleId: SEED_IDS.SCHEDULE_6DAY_MAIN,
      hiredDate: '2023-01-10',
      terminatedDate: '2026-09-30',
      notes: 'Nofaol xodim (tarix saqlanadi)',
    },
  ];

  const employeeByCode = new Map<string, { id: string; fullName: string }>();

  for (const emp of fictionalEmployees) {
    const record = await prisma.employee.upsert({
      where: { employeeCode: emp.employeeCode },
      update: {},
      create: {
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        position: emp.position,
        phone: emp.phone,
        employmentStatus: emp.employmentStatus,
        workScheduleId: emp.workScheduleId,
        hiredDate: workDateStringToDbDate(emp.hiredDate),
        terminatedDate: emp.terminatedDate ? workDateStringToDbDate(emp.terminatedDate) : null,
        notes: emp.notes,
      },
    });
    employeeByCode.set(emp.employeeCode, { id: record.id, fullName: record.fullName });
  }

  const emp7 = employeeByCode.get('LMB-DEMO-007')!;
  await prisma.leaveRecord.upsert({
    where: { id: SEED_IDS.LEAVE_SAMPLE_EMP7 },
    update: {},
    create: {
      id: SEED_IDS.LEAVE_SAMPLE_EMP7,
      employeeId: emp7.id,
      leaveType: LeaveType.FAMILY_REASON,
      startDate: workDateStringToDbDate('2026-10-24'),
      endDate: workDateStringToDbDate('2026-10-24'),
      status: LeaveApprovalStatus.APPROVED,
      reason: 'Oilaviy sabab bilan 1 kunga tasdiqlangan javob',
      approvedById: supervisorUser.id,
    },
  });

  const sampleAttendances: Array<{
    employeeCode: string;
    workDate: string;
    status: AttendanceStatus;
    checkInHHMM?: string;
    checkOutHHMM?: string;
    lateMinutes: number;
    isIncomplete: boolean;
    note?: string;
    confirmedAbsent?: boolean;
  }> = [
    {
      employeeCode: 'LMB-DEMO-001',
      workDate: '2026-10-24',
      status: AttendanceStatus.PRESENT,
      checkInHHMM: '08:22',
      lateMinutes: 0,
      isIncomplete: false,
      note: 'Kostyum matolarini bichishda',
    },
    {
      employeeCode: 'LMB-DEMO-003',
      workDate: '2026-10-24',
      status: AttendanceStatus.LATE,
      checkInHHMM: '08:54',
      lateMinutes: 24,
      isIncomplete: false,
      note: 'Tirbandlik sababli kechikdi',
    },
    {
      employeeCode: 'LMB-DEMO-004',
      workDate: '2026-10-24',
      status: AttendanceStatus.UNRECORDED,
      lateMinutes: 0,
      isIncomplete: false,
      note: 'Belgilanmagan — tekshirish kerak',
    },
    {
      employeeCode: 'LMB-DEMO-007',
      workDate: '2026-10-24',
      status: AttendanceStatus.ON_APPROVED_LEAVE,
      lateMinutes: 0,
      isIncomplete: false,
      note: 'Tasdiqlangan 1 kunlik ruxsatda',
    },
    {
      employeeCode: 'LMB-DEMO-008',
      workDate: '2026-10-24',
      status: AttendanceStatus.SCHEDULED_DAY_OFF,
      lateMinutes: 0,
      isIncomplete: false,
      note: '5 kunlik jadval bo‘yicha shanba dam olish kuni',
    },
    {
      employeeCode: 'LMB-DEMO-003',
      workDate: '2026-10-23',
      status: AttendanceStatus.PRESENT,
      checkInHHMM: '08:30',
      lateMinutes: 0,
      isIncomplete: true,
      note: 'Ketish vaqti yozilmay qolgan (chala yozuv)',
    },
    {
      employeeCode: 'LMB-DEMO-008',
      workDate: '2026-10-23',
      status: AttendanceStatus.CONFIRMED_ABSENT,
      lateMinutes: 0,
      isIncomplete: false,
      confirmedAbsent: true,
      note: 'Nazoratchi tomonidan tasdiqlangan kelmaslik',
    },
  ];

  let attendanceRecordsCreated = 0;
  let alertsCreated = 0;

  for (const item of sampleAttendances) {
    const emp = employeeByCode.get(item.employeeCode)!;
    const workDateDb = workDateStringToDbDate(item.workDate);

    const existing = await prisma.attendanceRecord.findUnique({
      where: {
        employeeId_workDate: {
          employeeId: emp.id,
          workDate: workDateDb,
        },
      },
    });

    if (!existing) {
      const createdAtt = await prisma.attendanceRecord.create({
        data: {
          employeeId: emp.id,
          workDate: workDateDb,
          status: item.status,
          checkInAt: item.checkInHHMM
            ? createTashkentTimestamp(item.workDate, item.checkInHHMM)
            : null,
          checkOutAt: item.checkOutHHMM
            ? createTashkentTimestamp(item.workDate, item.checkOutHHMM)
            : null,
          lateMinutes: item.lateMinutes,
          isIncomplete: item.isIncomplete,
          note: item.note ?? null,
          absenceConfirmedById: item.confirmedAbsent ? supervisorUser.id : null,
          absenceConfirmedAt: item.confirmedAbsent ? new Date() : null,
          absenceReason: item.confirmedAbsent ? item.note ?? null : null,
          recordedById: supervisorUser.id,
          lastUpdatedById: supervisorUser.id,
        },
      });
      attendanceRecordsCreated++;

      if (item.isIncomplete) {
        const dedupeKey = `MISSING_CHECK_OUT:${emp.id}:${item.workDate}`;
        await prisma.alert.upsert({
          where: { dedupeKey },
          update: {},
          create: {
            dedupeKey,
            type: AlertType.MISSING_CHECK_OUT,
            priority: AlertPriority.HIGH,
            resolutionStatus: AlertResolutionStatus.OPEN,
            workDate: workDateDb,
            titleUz: 'Ketish vaqti belgilanmagan',
            explanationUz: `${emp.fullName} uchun ${item.workDate} sanasida kelish vaqti (${item.checkInHHMM}) kiritilgan, ammo ketish vaqti belgilanmagan.`,
            employeeId: emp.id,
            attendanceRecordId: createdAtt.id,
          },
        });
        alertsCreated++;
      }
    }
  }

  return {
    mode,
    schedulesUpserted: 2,
    productTypesUpserted: productTypes.length,
    stagesUpserted: stages.length,
    employeesProcessed: fictionalEmployees.length,
    attendanceRecordsCreated,
    alertsCreated,
  };
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'));

if (isMainModule) {
  const prisma = new PrismaClient();
  runSafeSeed(prisma)
    .then(async (summary) => {
      console.info('[LAMBERTI OS SEED] Muvaffaqiyatli yakunlandi:', summary);
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('[LAMBERTI OS SEED] Xatolik:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
