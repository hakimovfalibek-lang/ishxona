// ============================================================================
// FILE: tests/production-analytics.service.test.ts
// Unit Tests for Production Analytics: Historical Inactive Stages, Rework
// Stage Filtering, Employee Output Normalization, Overdue Backlog Separation,
// DefectSeverity Enum Compliance & Asia/Tashkent Boundaries
// ============================================================================
import { describe, it, expect } from 'vitest';
import {
  WorkshopPosition,
  EmploymentStatus,
  AttendanceStatus,
  AssignmentStatus,
  OrderStatus,
  DefectSeverity,
} from '@prisma/client';
import {
  computeProductionAnalyticsPure,
  calculateNormalizedOutputPerArrivalDay,
  StageCatalogItem,
} from '../src/services/production-analytics.service.js';
import {
  ProductionAnalyticsQuerySchema,
  isValidTashkentWorkDate,
  getTashkentTimestampBounds,
} from '../src/validation/production-analytics.schema.js';

const SEEDED_STAGES: StageCatalogItem[] = [
  {
    id: '10000000-0000-4000-8000-000000000010',
    code: 'CUTTING',
    nameUz: 'Bichish',
    sequenceOrder: 10,
    isFinalStage: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000020',
    code: 'SEWING',
    nameUz: 'Tikish',
    sequenceOrder: 20,
    isFinalStage: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000030',
    code: 'PRESSING',
    nameUz: 'Dazmollash',
    sequenceOrder: 30,
    isFinalStage: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000040',
    code: 'QC',
    nameUz: 'Sifat nazorati',
    sequenceOrder: 40,
    isFinalStage: false,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000050',
    code: 'FINISHED',
    nameUz: 'Tayyor mahsulot',
    sequenceOrder: 50,
    isFinalStage: true,
    isActive: true,
  },
  {
    id: '10000000-0000-4000-8000-000000000060',
    code: 'LEGACY_FINISHED',
    nameUz: 'Eski yakuniy qadoqlash (Arxiv)',
    sequenceOrder: 60,
    isFinalStage: true,
    isActive: false, // Historical inactive final stage
  },
];

const SAMPLE_EMPLOYEES = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    employeeCode: 'LMB-001',
    fullName: 'Rustamov Sardor',
    position: WorkshopPosition.CUTTER,
    employmentStatus: EmploymentStatus.ACTIVE,
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    employeeCode: 'LMB-002',
    fullName: 'Karimova Dilnoza',
    position: WorkshopPosition.TAILOR,
    employmentStatus: EmploymentStatus.ACTIVE,
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    employeeCode: 'LMB-003',
    fullName: 'Aliyev Jasur',
    position: WorkshopPosition.QUALITY_QC,
    employmentStatus: EmploymentStatus.ACTIVE,
  },
];

describe('LAMBERTI OS — Production Analytics Domain & Business Rules', () => {
  it('1. Bosqichlar kesimida ishlab chiqarishni jamlaydi va yakuniy bosqichni (isFinalStage=true) alohida ajratadi', () => {
    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-20',
      endDate: '2026-10-24',
      groupBy: 'day',
      page: 1,
      pageSize: 25,
    });

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES.slice(0, 5),
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [],
      productionOutputs: [
        {
          id: 'out-1',
          orderItemId: 'item-1',
          modelName: 'Klassik kostyum',
          sizeSpec: '50/4',
          stageId: SEEDED_STAGES[0].id, // CUTTING
          assignmentId: 'asg-1',
          employeeId: SAMPLE_EMPLOYEES[0].id,
          workDateStr: '2026-10-21',
          completedQty: 15,
          notes: null,
          recordedAt: new Date('2026-10-21T09:00:00.000+05:00'),
        },
        {
          id: 'out-2',
          orderItemId: 'item-1',
          modelName: 'Klassik kostyum',
          sizeSpec: '50/4',
          stageId: SEEDED_STAGES[1].id, // SEWING
          assignmentId: 'asg-2',
          employeeId: SAMPLE_EMPLOYEES[1].id,
          workDateStr: '2026-10-22',
          completedQty: 12,
          notes: null,
          recordedAt: new Date('2026-10-22T14:30:00.000+05:00'),
        },
        {
          id: 'out-3',
          orderItemId: 'item-1',
          modelName: 'Klassik kostyum',
          sizeSpec: '50/4',
          stageId: SEEDED_STAGES[4].id, // FINISHED (isFinalStage=true)
          assignmentId: 'asg-3',
          employeeId: SAMPLE_EMPLOYEES[2].id,
          workDateStr: '2026-10-24',
          completedQty: 10,
          notes: 'Yakuniy qabul',
          recordedAt: new Date('2026-10-24T17:15:00.000+05:00'),
        },
      ],
      productionAssignments: [],
      ordersSnapshot: [],
      orderItemsSnapshot: [],
      qualityIssues: [],
      reworkRecords: [],
    });

    expect(result.finalStageOutput.labelUz).toBe(
      'Tayyor mahsulot bosqichida qayd etilgan miqdor'
    );
    expect(result.finalStageOutput.totalFinalStageCompletedQty).toBe(10);
    expect(result.overview.finalStageCompletedQty).toBe(10);
    expect(result.overview.totalStageOperationUnits).toBe(37);
  });

  it('2. Tarixiy nofaol yakuniy bosqich (isActive=false, isFinalStage=true) yozuvlarini UNKNOWN qilmasdan isFinalStage sifatida saqlaydi', () => {
    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-01',
      endDate: '2026-10-24',
    });

    const inactiveFinalStage = SEEDED_STAGES[5]; // LEGACY_FINISHED (isActive=false, isFinalStage=true)

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES,
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [],
      productionOutputs: [
        {
          id: 'out-hist-final',
          orderItemId: 'item-legacy',
          modelName: 'Kostyum',
          sizeSpec: '48',
          stageId: inactiveFinalStage.id,
          assignmentId: null,
          employeeId: SAMPLE_EMPLOYEES[2].id,
          workDateStr: '2026-10-05',
          completedQty: 7,
          notes: 'Arxiv bosqichida yakunlangan',
          recordedAt: new Date('2026-10-05T16:00:00.000+05:00'),
        },
      ],
      productionAssignments: [],
      ordersSnapshot: [],
      orderItemsSnapshot: [],
      qualityIssues: [],
      reworkRecords: [],
    });

    expect(result.overview.activeStagesCount).toBe(5);
    expect(result.overview.inactiveStagesWithHistoricalActivityCount).toBe(1);
    expect(result.finalStageOutput.totalFinalStageCompletedQty).toBe(7);

    const legacyStageRow = result.stageOutput.find((s) => s.stageId === inactiveFinalStage.id);
    expect(legacyStageRow).toBeDefined();
    expect(legacyStageRow?.stageCode).toBe('LEGACY_FINISHED');
    expect(legacyStageRow?.isFinalStage).toBe(true);
    expect(legacyStageRow?.isActive).toBe(false);
    expect(legacyStageRow?.completedQty).toBe(7);

    const detailedItem = result.productionTrends.paginatedOutputRecords.items[0];
    expect(detailedItem.stageCode).toBe('LEGACY_FINISHED');
    expect(detailedItem.isFinalStage).toBe(true);
    expect(detailedItem.isStageActive).toBe(false);
  });

  it('3. stageId filtri berilganda boshqa bosqichdagi QualityIssue ga tegishli ReworkRecord yozuvlarini hisobdan chiqaradi', () => {
    const cuttingStageId = SEEDED_STAGES[0].id;
    const sewingStageId = SEEDED_STAGES[1].id;

    // Query filtered strictly to SEWING stage
    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-24',
      endDate: '2026-10-24',
      stageId: sewingStageId,
    });

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES,
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [],
      productionOutputs: [],
      productionAssignments: [],
      ordersSnapshot: [],
      orderItemsSnapshot: [],
      qualityIssues: [
        {
          id: 'qi-cut',
          orderItemId: 'oi-1',
          stageId: cuttingStageId, // CUTTING stage issue
          workDateStr: '2026-10-24',
          defectTypeUz: 'Bichish xatosi',
          severity: DefectSeverity.MINOR,
          affectedQty: 5,
          requiresRework: true,
          isScrapped: false,
        },
        {
          id: 'qi-sew',
          orderItemId: 'oi-1',
          stageId: sewingStageId, // SEWING stage issue
          workDateStr: '2026-10-24',
          defectTypeUz: 'Chok xatosi',
          severity: DefectSeverity.MAJOR,
          affectedQty: 3,
          requiresRework: true,
          isScrapped: false,
        },
      ],
      reworkRecords: [
        {
          id: 'rw-cut',
          qualityIssueId: 'qi-cut',
          stageId: cuttingStageId,
          assignedToEmployeeId: SAMPLE_EMPLOYEES[0].id,
          reworkedQty: 5,
          isResolved: true,
          createdAt: new Date('2026-10-24T11:00:00.000+05:00'),
        },
        {
          id: 'rw-sew',
          qualityIssueId: 'qi-sew',
          stageId: sewingStageId,
          assignedToEmployeeId: SAMPLE_EMPLOYEES[1].id,
          reworkedQty: 3,
          isResolved: false,
          createdAt: new Date('2026-10-24T14:00:00.000+05:00'),
        },
      ],
    });

    // Only SEWING rework (3 units) must be included; CUTTING rework (5 units) must be excluded
    expect(result.overview.periodReworkedQty).toBe(3);
    expect(result.qualityAndRework.rework.totalReworkRecordsCount).toBe(1);
    expect(result.qualityAndRework.rework.totalReworkedQty).toBe(3);
    expect(result.qualityAndRework.rework.unresolvedReworkedQty).toBe(3);
    expect(result.productionTrends.buckets[0].reworkedQty).toBe(3);

    const cutterGroup = result.employeeOutputByPosition.find(
      (g) => g.position === WorkshopPosition.CUTTER
    );
    const tailorGroup = result.employeeOutputByPosition.find(
      (g) => g.position === WorkshopPosition.TAILOR
    );
    expect(cutterGroup?.employees[0].reworkMetrics.reworkedQtyTotal).toBe(0);
    expect(tailorGroup?.employees[0].reworkMetrics.reworkedQtyTotal).toBe(3);
  });

  it('4. Tanlangan davrda berilgan topshiriqlarni (periodAssigned) va davrdan oldin berilib hozirda muddati o‘tgan ochiq topshiriqlarni (currentActiveOverdueBacklog) alohida hisoblaydi', () => {
    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-20',
      endDate: '2026-10-24',
    });

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES,
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [],
      productionOutputs: [],
      productionAssignments: [
        // Assigned BEFORE selected period (2026-10-05), due 2026-10-15 -> overdue today!
        {
          id: 'asg-old-overdue',
          orderItemId: 'item-old',
          stageId: SEEDED_STAGES[1].id,
          employeeId: SAMPLE_EMPLOYEES[1].id,
          assignedQty: 30,
          completedQty: 10,
          status: AssignmentStatus.IN_PROGRESS,
          assignedDateStr: '2026-10-05',
          dueDateStr: '2026-10-15',
        },
        // Assigned INSIDE selected period (2026-10-21), due 2026-10-22 -> also overdue today!
        {
          id: 'asg-period-overdue',
          orderItemId: 'item-new',
          stageId: SEEDED_STAGES[1].id,
          employeeId: SAMPLE_EMPLOYEES[1].id,
          assignedQty: 20,
          completedQty: 5,
          status: AssignmentStatus.IN_PROGRESS,
          assignedDateStr: '2026-10-21',
          dueDateStr: '2026-10-22',
        },
      ],
      ordersSnapshot: [],
      orderItemsSnapshot: [],
      qualityIssues: [],
      reworkRecords: [],
    });

    // Period-assigned only includes the 2026-10-21 assignment
    expect(result.assignmentProgress.periodAssigned.totalAssignmentsCount).toBe(1);
    expect(result.assignmentProgress.periodAssigned.totalAssignedQty).toBe(20);
    expect(result.assignmentProgress.periodAssigned.overdueFromPeriodAssignedCount).toBe(1);

    // Current active overdue backlog includes BOTH (old + period) overdue assignments
    expect(
      result.assignmentProgress.currentActiveOverdueBacklog.includesAssignmentsBeforePeriod
    ).toBe(true);
    expect(
      result.assignmentProgress.currentActiveOverdueBacklog.overdueActiveAssignmentsCount
    ).toBe(2);
    expect(result.assignmentProgress.currentActiveOverdueBacklog.overdueAssignedQty).toBe(50);
    expect(result.assignmentProgress.currentActiveOverdueBacklog.overdueCompletedQty).toBe(15);
    expect(result.assignmentProgress.currentActiveOverdueBacklog.overdueRemainingQty).toBe(35);
    expect(result.overview.currentActiveOverdueBacklogCount).toBe(2);
  });

  it('5. Xodimlar ishlab chiqarishini qayd etilgan kelish kunlariga (PRESENT + LATE) bo‘lib me’yorlaydi va 0 kunda null qaytaradi', () => {
    expect(calculateNormalizedOutputPerArrivalDay(30, 3)).toBe(10);
    expect(calculateNormalizedOutputPerArrivalDay(25, 0)).toBeNull();

    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-20',
      endDate: '2026-10-24',
    });

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES,
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [
        // EMP 0 (Cutter): 2 arrival days (PRESENT + LATE)
        {
          employeeId: SAMPLE_EMPLOYEES[0].id,
          workDateStr: '2026-10-20',
          status: AttendanceStatus.PRESENT,
        },
        {
          employeeId: SAMPLE_EMPLOYEES[0].id,
          workDateStr: '2026-10-21',
          status: AttendanceStatus.LATE,
        },
        {
          employeeId: SAMPLE_EMPLOYEES[0].id,
          workDateStr: '2026-10-22',
          status: AttendanceStatus.CONFIRMED_ABSENT,
        },
        // EMP 1 (Tailor): 0 arrival days
      ],
      productionOutputs: [
        {
          id: 'out-c1',
          orderItemId: 'oi-1',
          modelName: 'Kostyum',
          sizeSpec: '50',
          stageId: SEEDED_STAGES[0].id,
          assignmentId: null,
          employeeId: SAMPLE_EMPLOYEES[0].id,
          workDateStr: '2026-10-20',
          completedQty: 25,
          notes: null,
          recordedAt: new Date('2026-10-20T12:00:00.000+05:00'),
        },
        {
          id: 'out-t1',
          orderItemId: 'oi-1',
          modelName: 'Kostyum',
          sizeSpec: '50',
          stageId: SEEDED_STAGES[1].id,
          assignmentId: null,
          employeeId: SAMPLE_EMPLOYEES[1].id,
          workDateStr: '2026-10-20',
          completedQty: 10,
          notes: null,
          recordedAt: new Date('2026-10-20T15:00:00.000+05:00'),
        },
      ],
      productionAssignments: [],
      ordersSnapshot: [],
      orderItemsSnapshot: [],
      qualityIssues: [],
      reworkRecords: [],
    });

    const cutterGroup = result.employeeOutputByPosition.find(
      (g) => g.position === WorkshopPosition.CUTTER
    );
    const tailorGroup = result.employeeOutputByPosition.find(
      (g) => g.position === WorkshopPosition.TAILOR
    );

    expect(cutterGroup?.employees[0].recordedArrivalDays).toBe(2);
    expect(cutterGroup?.employees[0].totalStageOperationUnits).toBe(25);
    expect(cutterGroup?.employees[0].avgStageUnitsPerArrivalDay).toBe(12.5);

    // Zero recorded arrival days -> null (never Infinity or NaN)
    expect(tailorGroup?.employees[0].recordedArrivalDays).toBe(0);
    expect(tailorGroup?.employees[0].totalStageOperationUnits).toBe(10);
    expect(tailorGroup?.employees[0].avgStageUnitsPerArrivalDay).toBeNull();
  });

  it('6. Global snapshot va bo‘limlarning filterScope ma’lumotlarini shaffof qaytaradi', () => {
    const query = ProductionAnalyticsQuerySchema.parse({
      startDate: '2026-10-24',
      endDate: '2026-10-24',
      employeeId: SAMPLE_EMPLOYEES[0].id,
    });

    const result = computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate: '2026-10-24',
      stages: SEEDED_STAGES,
      employees: SAMPLE_EMPLOYEES,
      attendanceRecords: [],
      productionOutputs: [],
      productionAssignments: [],
      ordersSnapshot: [{ id: 'ord-1', status: OrderStatus.IN_PROGRESS, dueDateStr: '2026-10-20' }],
      orderItemsSnapshot: [
        {
          id: 'oi-1',
          orderId: 'ord-1',
          plannedQty: 100,
          inProgressQty: 40,
          completedQty: 55,
          rejectedQty: 5,
        },
      ],
      qualityIssues: [],
      reworkRecords: [],
    });

    expect(result.currentOrderSnapshot.isCumulativeSnapshot).toBe(true);
    expect(result.currentOrderSnapshot.isGlobalUnfilteredSnapshot).toBe(true);
    expect(result.currentOrderSnapshot.filterScope.ignored).toContain('employeeId');
    expect(result.qualityAndRework.qualityIssues.filterScope.ignored).toContain('employeeId');
    expect(result.qualityAndRework.rework.filterScope.applied).toContain('stageId');
  });

  it('7. Asia/Tashkent vaqt chegaralari va kalendar validatsiyasini tekshiradi', () => {
    expect(isValidTashkentWorkDate('2026-02-30')).toBe(false);
    expect(isValidTashkentWorkDate('2026-04-31')).toBe(false);
    expect(isValidTashkentWorkDate('2026-10-24')).toBe(true);

    expect(
      ProductionAnalyticsQuerySchema.safeParse({
        startDate: '2026-10-25',
        endDate: '2026-10-20',
      }).success
    ).toBe(false);

    expect(
      ProductionAnalyticsQuerySchema.safeParse({
        startDate: '2025-01-01',
        endDate: '2026-06-01',
      }).success
    ).toBe(false);

    const bounds = getTashkentTimestampBounds('2026-10-24', '2026-10-24');
    expect(bounds.startTimestamp.toISOString()).toBe('2026-10-23T19:00:00.000Z');
    expect(bounds.endTimestamp.toISOString()).toBe('2026-10-24T18:59:59.999Z');
  });
});