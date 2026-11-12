// ============================================================================
// FILE: src/services/production-analytics.service.ts
// Production Analytics Service (Historical Stage Preservation, DB-Level
// Aggregations & Pagination, Filter Scope Transparency, Overdue Backlog
// Separation, Rework Stage Filtering & Safe Employee Output Normalization)
// ============================================================================
import {
  PrismaClient,
  WorkshopPosition,
  EmploymentStatus,
  AttendanceStatus,
  AssignmentStatus,
  OrderStatus,
  DefectSeverity,
} from '@prisma/client';
import {
  WORKSHOP_TIMEZONE,
  toTashkentWorkDateString,
  toTashkentTimeHHMM,
  workDateStringToDbDate,
  dbDateToWorkDateString,
} from '../config/timezone.js';
import {
  ProductionAnalyticsQueryInput,
  enumerateTashkentWorkDatesInclusive,
  getTashkentTimestampBounds,
} from '../validation/production-analytics.schema.js';

export class ProductionAnalyticsDomainError extends Error {
  constructor(
    public readonly code: 'VALIDATION_ERROR' | 'STAGE_NOT_FOUND' | 'EMPLOYEE_NOT_FOUND',
    messageUz: string,
    public readonly statusCode: number = 400
  ) {
    super(messageUz);
    this.name = 'ProductionAnalyticsDomainError';
  }
}

export const POSITION_LABELS_UZ: Record<WorkshopPosition, string> = {
  SUPERVISOR: 'Nazoratchi',
  CUTTER: 'Bichuvchi',
  TAILOR: 'Tikuvchi',
  PRESSER: 'Dazmolchi',
  QUALITY_QC: 'Sifat nazoratchisi (OTK)',
  HELPER: 'Yordamchi xodim',
};

export interface SectionFilterScopeMeta {
  applied: string[];
  ignored: string[];
  explanationUz: string;
}

export interface StageCatalogItem {
  id: string;
  code: string;
  nameUz: string;
  sequenceOrder: number;
  isFinalStage: boolean;
  isActive: boolean;
}

export interface StageOutputSummaryItem {
  stageId: string;
  stageCode: string;
  stageNameUz: string;
  sequenceOrder: number;
  isFinalStage: boolean;
  isActive: boolean;
  completedQty: number;
  outputRecordsCount: number;
  distinctEmployeesCount: number;
  byPosition: Array<{
    position: WorkshopPosition;
    positionLabelUz: string;
    completedQty: number;
    outputRecordsCount: number;
  }>;
}

export interface FinalStageOutputSection {
  labelUz: 'Tayyor mahsulot bosqichida qayd etilgan miqdor';
  disclaimerUz: string;
  filterScope: SectionFilterScopeMeta;
  finalStages: Array<{
    stageId: string;
    stageCode: string;
    stageNameUz: string;
    sequenceOrder: number;
    isActive: boolean;
    completedQty: number;
    outputRecordsCount: number;
  }>;
  totalFinalStageCompletedQty: number;
  totalFinalStageRecordsCount: number;
}

export interface AssignmentStageProgressItem {
  stageId: string;
  stageCode: string;
  stageNameUz: string;
  sequenceOrder: number;
  isActive: boolean;
  assignmentsCount: number;
  assignedQty: number;
  assignmentCompletedQty: number;
  inProgressOrAssignedCount: number;
  completedStatusCount: number;
  cancelledStatusCount: number;
  overdueFromPeriodAssignedCount: number;
  currentActiveOverdueBacklogCount: number;
  currentActiveOverdueRemainingQty: number;
}

export interface AssignmentProgressSection {
  labelUz: string;
  separationNoteUz: string;
  filterScope: SectionFilterScopeMeta;
  periodAssigned: {
    dateBasis: 'ProductionAssignment.assignedDate';
    labelUz: string;
    totalAssignmentsCount: number;
    byStatus: Record<AssignmentStatus, number>;
    totalAssignedQty: number;
    totalAssignmentCompletedQty: number;
    activeRemainingQty: number;
    overdueFromPeriodAssignedCount: number;
    overdueFromPeriodAssignedLabelUz: string;
  };
  currentActiveOverdueBacklog: {
    dateBasis: 'ProductionAssignment.dueDate < referenceTodayWorkDate (barcha ochiq topshiriqlar)';
    includesAssignmentsBeforePeriod: true;
    labelUz: string;
    overdueActiveAssignmentsCount: number;
    overdueAssignedQty: number;
    overdueCompletedQty: number;
    overdueRemainingQty: number;
  };
  byStage: AssignmentStageProgressItem[];
}

export interface CurrentOrderSnapshotSection {
  labelUz: string;
  isCumulativeSnapshot: true;
  isGlobalUnfilteredSnapshot: true;
  filterScope: SectionFilterScopeMeta;
  snapshotWarningUz: string;
  totalOrdersCount: number;
  ordersByStatus: Record<OrderStatus, number>;
  overdueOpenOrdersCount: number;
  orderItemsCumulativeTotals: {
    totalOrderItemsCount: number;
    plannedQty: number;
    inProgressQty: number;
    completedQty: number;
    rejectedQty: number;
  };
}

export interface QualityAndReworkSection {
  labelUz: string;
  separationNoteUz: string;
  qualityIssues: {
    dateFieldUsed: 'QualityIssue.workDate';
    filterScope: SectionFilterScopeMeta;
    totalIssuesCount: number;
    totalAffectedQty: number;
    requiresReworkIssuesCount: number;
    requiresReworkAffectedQty: number;
    scrappedIssuesCount: number;
    scrappedAffectedQty: number;
    bySeverity: Array<{
      severity: DefectSeverity;
      issuesCount: number;
      affectedQty: number;
    }>;
    byStage: Array<{
      stageId: string;
      stageCode: string;
      stageNameUz: string;
      isActive: boolean;
      issuesCount: number;
      affectedQty: number;
      scrappedQty: number;
    }>;
  };
  rework: {
    timestampFieldUsed: 'ReworkRecord.createdAt (Asia/Tashkent)';
    stageRelationUsed: 'ReworkRecord.qualityIssue.stageId';
    filterScope: SectionFilterScopeMeta;
    totalReworkRecordsCount: number;
    totalReworkedQty: number;
    resolvedRecordsCount: number;
    resolvedReworkedQty: number;
    unresolvedRecordsCount: number;
    unresolvedReworkedQty: number;
  };
}

export interface EmployeePositionGroupItem {
  position: WorkshopPosition;
  positionLabelUz: string;
  comparisonRuleUz: string;
  normalizationFormulaUz: string;
  normalizationDisclaimerUz: string;
  employeesCount: number;
  totalPositionStageOperationUnits: number;
  employees: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    position: WorkshopPosition;
    positionLabelUz: string;
    employmentStatus: EmploymentStatus;
    recordedArrivalDays: number;
    recordedArrivalDaysLabelUz: string;
    totalStageOperationUnits: number;
    avgStageUnitsPerArrivalDay: number | null;
    outputRecordsCount: number;
    finalStageCompletedQty: number;
    stageOutputs: Array<{
      stageId: string;
      stageCode: string;
      stageNameUz: string;
      sequenceOrder: number;
      isFinalStage: boolean;
      isActive: boolean;
      completedQty: number;
      outputRecordsCount: number;
    }>;
    assignmentMetrics: {
      totalAssignmentsCount: number;
      assignedStatusCount: number;
      inProgressStatusCount: number;
      completedStatusCount: number;
      assignedQtyTotal: number;
      assignmentCompletedQtyTotal: number;
    };
    reworkMetrics: {
      reworkRecordsCount: number;
      reworkedQtyTotal: number;
      resolvedCount: number;
      unresolvedCount: number;
    };
  }>;
}

export interface ProductionTrendBucket {
  periodKey: string;
  labelUz: string;
  startDate: string;
  endDate: string;
  finalStageCompletedQty: number;
  totalStageOperationUnits: number;
  qualityIssueAffectedQty: number;
  reworkedQty: number;
  stageBreakdown: Array<{
    stageId: string;
    stageCode: string;
    stageNameUz: string;
    isFinalStage: boolean;
    isActive: boolean;
    completedQty: number;
  }>;
}

export interface ProductionOutputInspectionRow {
  id: string;
  workDate: string;
  recordedAtTashkentHHMM: string;
  stageId: string;
  stageCode: string;
  stageNameUz: string;
  isFinalStage: boolean;
  isStageActive: boolean;
  employeeId: string;
  employeeCode: string;
  employeeFullName: string;
  employeePosition: WorkshopPosition;
  employeePositionLabelUz: string;
  orderItemId: string;
  modelName: string | null;
  sizeSpec: string | null;
  assignmentId: string | null;
  completedQty: number;
  notes: string | null;
}

export interface ProductionAnalyticsResponse {
  timezone: typeof WORKSHOP_TIMEZONE;
  appliedFilters: {
    startDate: string;
    endDate: string;
    daysInPeriod: number;
    stageId: string | null;
    employeeId: string | null;
    position: WorkshopPosition | null;
    groupBy: 'day' | 'month';
    page: number;
    pageSize: number;
    sectionFilterScopeMatrix: {
      stageOutput: SectionFilterScopeMeta;
      finalStageOutput: SectionFilterScopeMeta;
      assignmentProgressPeriod: SectionFilterScopeMeta;
      assignmentProgressCurrentOverdueBacklog: SectionFilterScopeMeta;
      currentOrderSnapshot: SectionFilterScopeMeta;
      qualityIssues: SectionFilterScopeMeta;
      rework: SectionFilterScopeMeta;
      employeeOutputByPosition: SectionFilterScopeMeta;
    };
  };
  overview: {
    activeStagesCount: number;
    inactiveStagesWithHistoricalActivityCount: number;
    finalStageCompletedQty: number;
    finalStageLabelUz: 'Tayyor mahsulot bosqichida qayd etilgan miqdor';
    totalStageOperationUnits: number;
    totalStageOperationWarningUz: string;
    totalOutputRecordsCount: number;
    distinctEmployeesWithOutputCount: number;
    periodAssignmentsCount: number;
    currentActiveOverdueBacklogCount: number;
    periodQualityAffectedQty: number;
    periodReworkedQty: number;
  };
  stageOutput: StageOutputSummaryItem[];
  finalStageOutput: FinalStageOutputSection;
  assignmentProgress: AssignmentProgressSection;
  currentOrderSnapshot: CurrentOrderSnapshotSection;
  qualityAndRework: QualityAndReworkSection;
  employeeOutputByPosition: EmployeePositionGroupItem[];
  productionTrends: {
    groupBy: 'day' | 'month';
    filterScope: SectionFilterScopeMeta;
    buckets: ProductionTrendBucket[];
    paginatedOutputRecords: {
      page: number;
      pageSize: number;
      totalRecords: number;
      totalPages: number;
      items: ProductionOutputInspectionRow[];
    };
  };
}

// Input structures for computeProductionAnalyticsPure (supports both grouped DB results and unit-test fixtures)
export interface GroupedOutputSummaryRow {
  workDateStr: string;
  stageId: string;
  employeeId: string;
  completedQtySum: number;
  recordsCount: number;
}

export interface GroupedAssignmentSummaryRow {
  stageId: string;
  employeeId: string;
  status: AssignmentStatus;
  assignedQtySum: number;
  completedQtySum: number;
  assignmentsCount: number;
}

export interface GroupedOverdueAssignmentStageRow {
  stageId: string;
  overdueCount: number;
  assignedQtySum: number;
  completedQtySum: number;
}

export interface GroupedQualityIssueSummaryRow {
  workDateStr: string;
  stageId: string;
  severity: DefectSeverity;
  requiresRework: boolean;
  isScrapped: boolean;
  affectedQtySum: number;
  issuesCount: number;
}

function buildTrendPeriodKey(
  workDateStr: string,
  groupBy: 'day' | 'month'
): { periodKey: string; labelUz: string } {
  if (groupBy === 'month') {
    const [y, m] = workDateStr.split('-').map(Number);
    const monthNamesUz = [
      'Yanvar',
      'Fevral',
      'Mart',
      'Aprel',
      'May',
      'Iyun',
      'Iyul',
      'Avgust',
      'Sentabr',
      'Oktabr',
      'Noyabr',
      'Dekabr',
    ];
    return {
      periodKey: `${y}-${String(m).padStart(2, '0')}`,
      labelUz: `${monthNamesUz[m - 1]} ${y}`,
    };
  }
  const [, m, d] = workDateStr.split('-');
  return {
    periodKey: workDateStr,
    labelUz: `${d}.${m}`,
  };
}

/**
 * Pure calculation function for normalized employee output per recorded arrival day.
 * Returns null when recordedArrivalDays <= 0 to prevent division by zero, Infinity, or NaN.
 */
export function calculateNormalizedOutputPerArrivalDay(
  totalStageOperationUnits: number,
  recordedArrivalDays: number
): number | null {
  if (recordedArrivalDays <= 0) {
    return null;
  }
  return Math.round((totalStageOperationUnits / recordedArrivalDays) * 100) / 100;
}

/**
 * Pure, deterministic calculation engine for Production Analytics.
 * Supports pre-grouped database summaries + DB-paginated rows, as well as raw unit-test arrays.
 */
export function computeProductionAnalyticsPure(params: {
  query: ProductionAnalyticsQueryInput;
  referenceTodayWorkDate: string;
  stages: StageCatalogItem[];
  employees: Array<{
    id: string;
    employeeCode: string;
    fullName: string;
    position: WorkshopPosition;
    employmentStatus: EmploymentStatus;
  }>;
  attendanceRecords: Array<{
    employeeId: string;
    workDateStr: string;
    status: AttendanceStatus;
  }>;
  // Option A: Pre-aggregated / DB-paginated inputs (used by ProductionAnalyticsService)
  outputGroups?: GroupedOutputSummaryRow[];
  paginatedOutputRows?: {
    totalRecords: number;
    items: Array<{
      id: string;
      orderItemId: string;
      modelName: string | null;
      sizeSpec: string | null;
      stageId: string;
      assignmentId: string | null;
      employeeId: string;
      workDateStr: string;
      completedQty: number;
      notes: string | null;
      recordedAt: Date;
    }>;
  };
  periodAssignmentGroups?: GroupedAssignmentSummaryRow[];
  periodAssignedOverdueByStage?: GroupedOverdueAssignmentStageRow[];
  globalActiveOverdueByStage?: GroupedOverdueAssignmentStageRow[];
  ordersByStatusCounts?: Partial<Record<OrderStatus, number>>;
  overdueOpenOrdersCount?: number;
  orderItemsAggregate?: {
    totalOrderItemsCount: number;
    plannedQty: number;
    inProgressQty: number;
    completedQty: number;
    rejectedQty: number;
  };
  qualityIssueGroups?: GroupedQualityIssueSummaryRow[];
  // Option B: Raw fixture arrays (automatically converted to grouped structures if Option A is omitted)
  productionOutputs?: Array<{
    id: string;
    orderItemId: string;
    modelName: string | null;
    sizeSpec: string | null;
    stageId: string;
    assignmentId: string | null;
    employeeId: string;
    workDateStr: string;
    completedQty: number;
    notes: string | null;
    recordedAt: Date;
  }>;
  productionAssignments?: Array<{
    id: string;
    orderItemId: string;
    stageId: string;
    employeeId: string;
    assignedQty: number;
    completedQty: number;
    status: AssignmentStatus;
    assignedDateStr: string;
    dueDateStr: string | null;
  }>;
  ordersSnapshot?: Array<{
    id: string;
    status: OrderStatus;
    dueDateStr: string | null;
  }>;
  orderItemsSnapshot?: Array<{
    id: string;
    orderId: string;
    plannedQty: number;
    inProgressQty: number;
    completedQty: number;
    rejectedQty: number;
  }>;
  qualityIssues?: Array<{
    id: string;
    orderItemId: string;
    stageId: string;
    workDateStr: string;
    defectTypeUz: string;
    severity: DefectSeverity;
    affectedQty: number;
    requiresRework: boolean;
    isScrapped: boolean;
  }>;
  reworkRecords: Array<{
    id: string;
    qualityIssueId: string;
    stageId?: string;
    qualityIssue?: { stageId: string };
    assignedToEmployeeId: string;
    reworkedQty: number;
    isResolved: boolean;
    createdAt: Date;
  }>;
}): ProductionAnalyticsResponse {
  const { query } = params;
  const workDates = enumerateTashkentWorkDatesInclusive(query.startDate, query.endDate);

  // --------------------------------------------------------------------------
  // 0. Stage Catalog (Active + Historical Inactive Stages Preserved)
  // --------------------------------------------------------------------------
  const sortedStages = [...params.stages].sort(
    (a, b) => a.sequenceOrder - b.sequenceOrder || a.code.localeCompare(b.code)
  );
  const stageMap = new Map<string, StageCatalogItem>();
  for (const st of sortedStages) {
    stageMap.set(st.id, st);
  }

  // Employee lookup map
  const employeeMap = new Map<string, (typeof params.employees)[number]>();
  for (const emp of params.employees) {
    employeeMap.set(emp.id, emp);
  }

  const filteredEmployees = params.employees.filter((emp) => {
    if (query.employeeId && emp.id !== query.employeeId) return false;
    if (query.position && emp.position !== query.position) return false;
    return true;
  });
  const allowedEmployeeIds = new Set(filteredEmployees.map((e) => e.id));

  // Build qualityIssueId -> stageId lookup when raw qualityIssues are provided
  const qualityIssueStageLookup = new Map<string, string>();
  if (params.qualityIssues) {
    for (const qi of params.qualityIssues) {
      qualityIssueStageLookup.set(qi.id, qi.stageId);
    }
  }

  // Normalize outputs into grouped rows + paginated slice if raw fixtures were passed
  let resolvedOutputGroups: GroupedOutputSummaryRow[];
  let resolvedPaginatedOutputs: {
    totalRecords: number;
    items: NonNullable<typeof params.productionOutputs>;
  };

  if (params.outputGroups && params.paginatedOutputRows) {
    resolvedOutputGroups = params.outputGroups.filter((g) => {
      if (g.workDateStr < query.startDate || g.workDateStr > query.endDate) return false;
      if (query.stageId && g.stageId !== query.stageId) return false;
      if (query.employeeId && g.employeeId !== query.employeeId) return false;
      const emp = employeeMap.get(g.employeeId);
      if (query.position && (!emp || emp.position !== query.position)) return false;
      return true;
    });
    resolvedPaginatedOutputs = params.paginatedOutputRows;
  } else {
    const rawOutputs = (params.productionOutputs ?? []).filter((out) => {
      if (out.workDateStr < query.startDate || out.workDateStr > query.endDate) return false;
      if (query.stageId && out.stageId !== query.stageId) return false;
      if (query.employeeId && out.employeeId !== query.employeeId) return false;
      const emp = employeeMap.get(out.employeeId);
      if (query.position && (!emp || emp.position !== query.position)) return false;
      return true;
    });

    const grpMap = new Map<string, GroupedOutputSummaryRow>();
    for (const out of rawOutputs) {
      const key = `${out.workDateStr}__${out.stageId}__${out.employeeId}`;
      const existing = grpMap.get(key);
      if (existing) {
        existing.completedQtySum += out.completedQty;
        existing.recordsCount += 1;
      } else {
        grpMap.set(key, {
          workDateStr: out.workDateStr,
          stageId: out.stageId,
          employeeId: out.employeeId,
          completedQtySum: out.completedQty,
          recordsCount: 1,
        });
      }
    }
    resolvedOutputGroups = Array.from(grpMap.values());

    const sortedRaw = [...rawOutputs].sort((a, b) => {
      if (a.workDateStr !== b.workDateStr) {
        return b.workDateStr.localeCompare(a.workDateStr);
      }
      return b.recordedAt.getTime() - a.recordedAt.getTime();
    });
    const offset = (query.page - 1) * query.pageSize;
    resolvedPaginatedOutputs = {
      totalRecords: sortedRaw.length,
      items: sortedRaw.slice(offset, offset + query.pageSize),
    };
  }

  // Track which inactive stages have historical activity so they are never hidden or labeled UNKNOWN
  const stagesWithHistoricalActivity = new Set<string>();
  for (const g of resolvedOutputGroups) {
    stagesWithHistoricalActivity.add(g.stageId);
  }

  // --------------------------------------------------------------------------
  // 1. Stage-Level Production Output & 2. Final-Stage Output
  // --------------------------------------------------------------------------
  const stageAggMap = new Map<
    string,
    {
      stage: StageCatalogItem;
      completedQty: number;
      outputRecordsCount: number;
      employeeIds: Set<string>;
      byPositionMap: Map<WorkshopPosition, { completedQty: number; outputRecordsCount: number }>;
    }
  >();

  for (const st of sortedStages) {
    if (query.stageId && st.id !== query.stageId) continue;
    if (
      st.isActive ||
      stagesWithHistoricalActivity.has(st.id) ||
      query.stageId === st.id
    ) {
      stageAggMap.set(st.id, {
        stage: st,
        completedQty: 0,
        outputRecordsCount: 0,
        employeeIds: new Set<string>(),
        byPositionMap: new Map(),
      });
    }
  }

  let totalStageOperationUnits = 0;
  let totalOutputRecordsCount = 0;
  const distinctOutputEmployeeIds = new Set<string>();

  // Also pre-index employee output summaries in a single O(G) pass
  const empStageOutputMap = new Map<
    string,
    Map<
      string,
      {
        stage: StageCatalogItem;
        completedQty: number;
        outputRecordsCount: number;
      }
    >
  >();
  const empOutputTotalsMap = new Map<
    string,
    {
      totalStageOperationUnits: number;
      outputRecordsCount: number;
      finalStageCompletedQty: number;
    }
  >();

  for (const grp of resolvedOutputGroups) {
    let stEntry = stageAggMap.get(grp.stageId);
    if (!stEntry) {
      const stageMeta: StageCatalogItem = stageMap.get(grp.stageId) ?? {
        id: grp.stageId,
        code: 'UNKNOWN',
        nameUz: 'Noma’lum bosqich',
        sequenceOrder: 999,
        isFinalStage: false,
        isActive: false,
      };
      stEntry = {
        stage: stageMeta,
        completedQty: 0,
        outputRecordsCount: 0,
        employeeIds: new Set<string>(),
        byPositionMap: new Map(),
      };
      stageAggMap.set(grp.stageId, stEntry);
    }

    stEntry.completedQty += grp.completedQtySum;
    stEntry.outputRecordsCount += grp.recordsCount;
    stEntry.employeeIds.add(grp.employeeId);

    totalStageOperationUnits += grp.completedQtySum;
    totalOutputRecordsCount += grp.recordsCount;
    distinctOutputEmployeeIds.add(grp.employeeId);

    const emp = employeeMap.get(grp.employeeId);
    if (emp) {
      const posAgg = stEntry.byPositionMap.get(emp.position) ?? {
        completedQty: 0,
        outputRecordsCount: 0,
      };
      posAgg.completedQty += grp.completedQtySum;
      posAgg.outputRecordsCount += grp.recordsCount;
      stEntry.byPositionMap.set(emp.position, posAgg);
    }

    // Employee-level pre-indexing
    let empStMap = empStageOutputMap.get(grp.employeeId);
    if (!empStMap) {
      empStMap = new Map();
      empStageOutputMap.set(grp.employeeId, empStMap);
    }
    const existingEmpSt = empStMap.get(grp.stageId) ?? {
      stage: stEntry.stage,
      completedQty: 0,
      outputRecordsCount: 0,
    };
    existingEmpSt.completedQty += grp.completedQtySum;
    existingEmpSt.outputRecordsCount += grp.recordsCount;
    empStMap.set(grp.stageId, existingEmpSt);

    const empTot = empOutputTotalsMap.get(grp.employeeId) ?? {
      totalStageOperationUnits: 0,
      outputRecordsCount: 0,
      finalStageCompletedQty: 0,
    };
    empTot.totalStageOperationUnits += grp.completedQtySum;
    empTot.outputRecordsCount += grp.recordsCount;
    if (stEntry.stage.isFinalStage) {
      empTot.finalStageCompletedQty += grp.completedQtySum;
    }
    empOutputTotalsMap.set(grp.employeeId, empTot);
  }

  const stageOutput: StageOutputSummaryItem[] = Array.from(stageAggMap.values())
    .sort(
      (a, b) =>
        a.stage.sequenceOrder - b.stage.sequenceOrder ||
        a.stage.code.localeCompare(b.stage.code)
    )
    .map((entry) => ({
      stageId: entry.stage.id,
      stageCode: entry.stage.code,
      stageNameUz: entry.stage.nameUz,
      sequenceOrder: entry.stage.sequenceOrder,
      isFinalStage: entry.stage.isFinalStage,
      isActive: entry.stage.isActive,
      completedQty: entry.completedQty,
      outputRecordsCount: entry.outputRecordsCount,
      distinctEmployeesCount: entry.employeeIds.size,
      byPosition: Array.from(entry.byPositionMap.entries()).map(([position, metrics]) => ({
        position,
        positionLabelUz: POSITION_LABELS_UZ[position],
        completedQty: metrics.completedQty,
        outputRecordsCount: metrics.outputRecordsCount,
      })),
    }));

  const finalStagesList = stageOutput
    .filter((s) => s.isFinalStage)
    .map((s) => ({
      stageId: s.stageId,
      stageCode: s.stageCode,
      stageNameUz: s.stageNameUz,
      sequenceOrder: s.sequenceOrder,
      isActive: s.isActive,
      completedQty: s.completedQty,
      outputRecordsCount: s.outputRecordsCount,
    }));

  const totalFinalStageCompletedQty = finalStagesList.reduce((acc, s) => acc + s.completedQty, 0);
  const totalFinalStageRecordsCount = finalStagesList.reduce(
    (acc, s) => acc + s.outputRecordsCount,
    0
  );

  const outputFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId', 'employeeId', 'position'],
    ignored: [],
    explanationUz:
      'Ishlab chiqarish natijalari (ProductionOutput) tanlangan sana oralig‘i, bosqich, xodim va lavozim filtrlari bo‘yicha to‘liq saralanadi.',
  };

  const finalStageOutput: FinalStageOutputSection = {
    labelUz: 'Tayyor mahsulot bosqichida qayd etilgan miqdor',
    disclaimerUz:
      'Ushbu ko‘rsatkich faqat yakuniy ishlab chiqarish bosqichida (isFinalStage = true, jumladan tarixiy nofaol yakuniy bosqichlarda) qayd etilgan miqdorni ifodalaydi. U mijozga topshirilgan buyurtmalar yoki oraliq bosqichlar yig‘indisi bilan tenglashtirilmasligi kerak.',
    filterScope: outputFilterScope,
    finalStages: finalStagesList,
    totalFinalStageCompletedQty,
    totalFinalStageRecordsCount,
  };

  // --------------------------------------------------------------------------
  // 3. Assignment Progress (Period Assigned vs. Global Active Overdue Backlog)
  // --------------------------------------------------------------------------
  let resolvedPeriodAssignmentGroups: GroupedAssignmentSummaryRow[];
  let resolvedPeriodOverdueByStage: GroupedOverdueAssignmentStageRow[];
  let resolvedGlobalOverdueByStage: GroupedOverdueAssignmentStageRow[];

  if (
    params.periodAssignmentGroups &&
    params.periodAssignedOverdueByStage &&
    params.globalActiveOverdueByStage
  ) {
    resolvedPeriodAssignmentGroups = params.periodAssignmentGroups.filter((g) => {
      if (query.stageId && g.stageId !== query.stageId) return false;
      if (query.employeeId && g.employeeId !== query.employeeId) return false;
      const emp = employeeMap.get(g.employeeId);
      if (query.position && (!emp || emp.position !== query.position)) return false;
      return true;
    });
    resolvedPeriodOverdueByStage = params.periodAssignedOverdueByStage.filter(
      (g) => !query.stageId || g.stageId === query.stageId
    );
    resolvedGlobalOverdueByStage = params.globalActiveOverdueByStage.filter(
      (g) => !query.stageId || g.stageId === query.stageId
    );
  } else {
    const allRawAssignments = (params.productionAssignments ?? []).filter((asg) => {
      if (query.stageId && asg.stageId !== query.stageId) return false;
      if (query.employeeId && asg.employeeId !== query.employeeId) return false;
      const emp = employeeMap.get(asg.employeeId);
      if (query.position && (!emp || emp.position !== query.position)) return false;
      return true;
    });

    const periodRaw = allRawAssignments.filter(
      (asg) => asg.assignedDateStr >= query.startDate && asg.assignedDateStr <= query.endDate
    );

    const periodGrpMap = new Map<string, GroupedAssignmentSummaryRow>();
    const periodOverdueMap = new Map<string, GroupedOverdueAssignmentStageRow>();

    for (const asg of periodRaw) {
      const key = `${asg.stageId}__${asg.employeeId}__${asg.status}`;
      const cur = periodGrpMap.get(key) ?? {
        stageId: asg.stageId,
        employeeId: asg.employeeId,
        status: asg.status,
        assignedQtySum: 0,
        completedQtySum: 0,
        assignmentsCount: 0,
      };
      cur.assignedQtySum += asg.assignedQty;
      cur.completedQtySum += asg.completedQty;
      cur.assignmentsCount += 1;
      periodGrpMap.set(key, cur);

      const isActive = asg.status === 'ASSIGNED' || asg.status === 'IN_PROGRESS';
      if (
        isActive &&
        asg.dueDateStr !== null &&
        asg.dueDateStr < params.referenceTodayWorkDate
      ) {
        const ov = periodOverdueMap.get(asg.stageId) ?? {
          stageId: asg.stageId,
          overdueCount: 0,
          assignedQtySum: 0,
          completedQtySum: 0,
        };
        ov.overdueCount += 1;
        ov.assignedQtySum += asg.assignedQty;
        ov.completedQtySum += asg.completedQty;
        periodOverdueMap.set(asg.stageId, ov);
      }
    }

    // Global active overdue backlog: ALL active assignments with dueDate < today regardless of assignedDate
    const globalOverdueMap = new Map<string, GroupedOverdueAssignmentStageRow>();
    for (const asg of allRawAssignments) {
      const isActive = asg.status === 'ASSIGNED' || asg.status === 'IN_PROGRESS';
      if (
        isActive &&
        asg.dueDateStr !== null &&
        asg.dueDateStr < params.referenceTodayWorkDate
      ) {
        const ov = globalOverdueMap.get(asg.stageId) ?? {
          stageId: asg.stageId,
          overdueCount: 0,
          assignedQtySum: 0,
          completedQtySum: 0,
        };
        ov.overdueCount += 1;
        ov.assignedQtySum += asg.assignedQty;
        ov.completedQtySum += asg.completedQty;
        globalOverdueMap.set(asg.stageId, ov);
      }
    }

    resolvedPeriodAssignmentGroups = Array.from(periodGrpMap.values());
    resolvedPeriodOverdueByStage = Array.from(periodOverdueMap.values());
    resolvedGlobalOverdueByStage = Array.from(globalOverdueMap.values());
  }

  for (const g of resolvedPeriodAssignmentGroups) stagesWithHistoricalActivity.add(g.stageId);
  for (const g of resolvedGlobalOverdueByStage) stagesWithHistoricalActivity.add(g.stageId);

  const assignmentsByStatus: Record<AssignmentStatus, number> = {
    ASSIGNED: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  };

  let totalPeriodAssignmentsCount = 0;
  let totalAssignedQty = 0;
  let totalAssignmentCompletedQty = 0;
  let activeRemainingQty = 0;

  const assignmentStageMap = new Map<
    string,
    {
      stage: StageCatalogItem;
      assignmentsCount: number;
      assignedQty: number;
      assignmentCompletedQty: number;
      inProgressOrAssignedCount: number;
      completedStatusCount: number;
      cancelledStatusCount: number;
      overdueFromPeriodAssignedCount: number;
      currentActiveOverdueBacklogCount: number;
      currentActiveOverdueRemainingQty: number;
    }
  >();

  for (const st of sortedStages) {
    if (query.stageId && st.id !== query.stageId) continue;
    if (
      st.isActive ||
      stagesWithHistoricalActivity.has(st.id) ||
      query.stageId === st.id
    ) {
      assignmentStageMap.set(st.id, {
        stage: st,
        assignmentsCount: 0,
        assignedQty: 0,
        assignmentCompletedQty: 0,
        inProgressOrAssignedCount: 0,
        completedStatusCount: 0,
        cancelledStatusCount: 0,
        overdueFromPeriodAssignedCount: 0,
        currentActiveOverdueBacklogCount: 0,
        currentActiveOverdueRemainingQty: 0,
      });
    }
  }

  const ensureAssignmentStageEntry = (stageId: string) => {
    let entry = assignmentStageMap.get(stageId);
    if (!entry) {
      const st = stageMap.get(stageId) ?? {
        id: stageId,
        code: 'UNKNOWN',
        nameUz: 'Noma’lum bosqich',
        sequenceOrder: 999,
        isFinalStage: false,
        isActive: false,
      };
      entry = {
        stage: st,
        assignmentsCount: 0,
        assignedQty: 0,
        assignmentCompletedQty: 0,
        inProgressOrAssignedCount: 0,
        completedStatusCount: 0,
        cancelledStatusCount: 0,
        overdueFromPeriodAssignedCount: 0,
        currentActiveOverdueBacklogCount: 0,
        currentActiveOverdueRemainingQty: 0,
      };
      assignmentStageMap.set(stageId, entry);
    }
    return entry;
  };

  // Pre-index employee assignment metrics in O(G)
  const empAssignmentTotalsMap = new Map<
    string,
    {
      totalAssignmentsCount: number;
      assignedStatusCount: number;
      inProgressStatusCount: number;
      completedStatusCount: number;
      assignedQtyTotal: number;
      assignmentCompletedQtyTotal: number;
    }
  >();

  for (const grp of resolvedPeriodAssignmentGroups) {
    assignmentsByStatus[grp.status] =
      (assignmentsByStatus[grp.status] ?? 0) + grp.assignmentsCount;
    totalPeriodAssignmentsCount += grp.assignmentsCount;
    totalAssignedQty += grp.assignedQtySum;
    totalAssignmentCompletedQty += grp.completedQtySum;

    const isActiveStatus = grp.status === 'ASSIGNED' || grp.status === 'IN_PROGRESS';
    if (isActiveStatus) {
      activeRemainingQty += Math.max(0, grp.assignedQtySum - grp.completedQtySum);
    }

    const stAsg = ensureAssignmentStageEntry(grp.stageId);
    stAsg.assignmentsCount += grp.assignmentsCount;
    stAsg.assignedQty += grp.assignedQtySum;
    stAsg.assignmentCompletedQty += grp.completedQtySum;
    if (isActiveStatus) stAsg.inProgressOrAssignedCount += grp.assignmentsCount;
    if (grp.status === 'COMPLETED') stAsg.completedStatusCount += grp.assignmentsCount;
    if (grp.status === 'CANCELLED') stAsg.cancelledStatusCount += grp.assignmentsCount;

    const empAsg = empAssignmentTotalsMap.get(grp.employeeId) ?? {
      totalAssignmentsCount: 0,
      assignedStatusCount: 0,
      inProgressStatusCount: 0,
      completedStatusCount: 0,
      assignedQtyTotal: 0,
      assignmentCompletedQtyTotal: 0,
    };
    empAsg.totalAssignmentsCount += grp.assignmentsCount;
    if (grp.status === 'ASSIGNED') empAsg.assignedStatusCount += grp.assignmentsCount;
    if (grp.status === 'IN_PROGRESS') empAsg.inProgressStatusCount += grp.assignmentsCount;
    if (grp.status === 'COMPLETED') empAsg.completedStatusCount += grp.assignmentsCount;
    empAsg.assignedQtyTotal += grp.assignedQtySum;
    empAsg.assignmentCompletedQtyTotal += grp.completedQtySum;
    empAssignmentTotalsMap.set(grp.employeeId, empAsg);
  }

  let overdueFromPeriodAssignedCount = 0;
  for (const ov of resolvedPeriodOverdueByStage) {
    overdueFromPeriodAssignedCount += ov.overdueCount;
    const stAsg = ensureAssignmentStageEntry(ov.stageId);
    stAsg.overdueFromPeriodAssignedCount += ov.overdueCount;
  }

  let globalOverdueCount = 0;
  let globalOverdueAssignedQty = 0;
  let globalOverdueCompletedQty = 0;
  let globalOverdueRemainingQty = 0;

  for (const ov of resolvedGlobalOverdueByStage) {
    globalOverdueCount += ov.overdueCount;
    globalOverdueAssignedQty += ov.assignedQtySum;
    globalOverdueCompletedQty += ov.completedQtySum;
    const rem = Math.max(0, ov.assignedQtySum - ov.completedQtySum);
    globalOverdueRemainingQty += rem;

    const stAsg = ensureAssignmentStageEntry(ov.stageId);
    stAsg.currentActiveOverdueBacklogCount += ov.overdueCount;
    stAsg.currentActiveOverdueRemainingQty += rem;
  }

  const assignmentFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId', 'employeeId', 'position'],
    ignored: [],
    explanationUz:
      'periodAssigned bo‘limi tanlangan davrda berilgan (assignedDate) topshiriqlarni ko‘rsatadi. currentActiveOverdueBacklog esa berilgan sanasidan qat’i nazar hozirda muddati o‘tgan barcha ochiq topshiriqlarni (stageId, employeeId, position filtrlari bilan) ifodalaydi.',
  };

  const assignmentBacklogFilterScope: SectionFilterScopeMeta = {
    applied: ['stageId', 'employeeId', 'position'],
    ignored: ['startDate', 'endDate'],
    explanationUz:
      'Joriy muddati o‘tgan ochiq topshiriqlar (currentActiveOverdueBacklog) tanlangan davrdan oldin berilgan bo‘lsa ham hisobga olinadi (assignedDate bilan cheklanmaydi).',
  };

  const assignmentProgress: AssignmentProgressSection = {
    labelUz: 'Topshiriqlar (ProductionAssignment) bajarilishi va muddati o‘tgan yuklama',
    separationNoteUz:
      'Topshiriq ko‘rsatkichlari ProductionAssignment jadvalidan olinadi va kunlik ProductionOutput yozuvlariga qo‘shib yuborilmaydi.',
    filterScope: assignmentFilterScope,
    periodAssigned: {
      dateBasis: 'ProductionAssignment.assignedDate',
      labelUz: 'Tanlangan davrda berilgan topshiriqlar',
      totalAssignmentsCount: totalPeriodAssignmentsCount,
      byStatus: assignmentsByStatus,
      totalAssignedQty,
      totalAssignmentCompletedQty,
      activeRemainingQty,
      overdueFromPeriodAssignedCount,
      overdueFromPeriodAssignedLabelUz:
        'Faqat tanlangan davrda berilgan (assignedDate) va bugungi kunda muddati o‘tgan ochiq topshiriqlar soni',
    },
    currentActiveOverdueBacklog: {
      dateBasis: 'ProductionAssignment.dueDate < referenceTodayWorkDate (barcha ochiq topshiriqlar)',
      includesAssignmentsBeforePeriod: true,
      labelUz: 'Joriy muddati o‘tgan barcha ochiq topshiriqlar (davrdan oldingilar ham)',
      overdueActiveAssignmentsCount: globalOverdueCount,
      overdueAssignedQty: globalOverdueAssignedQty,
      overdueCompletedQty: globalOverdueCompletedQty,
      overdueRemainingQty: globalOverdueRemainingQty,
    },
    byStage: Array.from(assignmentStageMap.values())
      .sort((a, b) => a.stage.sequenceOrder - b.stage.sequenceOrder)
      .map((item) => ({
        stageId: item.stage.id,
        stageCode: item.stage.code,
        stageNameUz: item.stage.nameUz,
        sequenceOrder: item.stage.sequenceOrder,
        isActive: item.stage.isActive,
        assignmentsCount: item.assignmentsCount,
        assignedQty: item.assignedQty,
        assignmentCompletedQty: item.assignmentCompletedQty,
        inProgressOrAssignedCount: item.inProgressOrAssignedCount,
        completedStatusCount: item.completedStatusCount,
        cancelledStatusCount: item.cancelledStatusCount,
        overdueFromPeriodAssignedCount: item.overdueFromPeriodAssignedCount,
        currentActiveOverdueBacklogCount: item.currentActiveOverdueBacklogCount,
        currentActiveOverdueRemainingQty: item.currentActiveOverdueRemainingQty,
      })),
  };

  // --------------------------------------------------------------------------
  // 4. Current Order Snapshot (Global Cumulative Snapshot — Not Filtered by Employee/Stage)
  // --------------------------------------------------------------------------
  const ordersByStatus: Record<OrderStatus, number> = {
    DRAFT: 0,
    CONFIRMED: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  };

  let totalOrdersCount = 0;
  let resolvedOverdueOpenOrdersCount = 0;

  if (params.ordersByStatusCounts !== undefined && params.overdueOpenOrdersCount !== undefined) {
    for (const statusKey of Object.keys(ordersByStatus) as OrderStatus[]) {
      const cnt = params.ordersByStatusCounts[statusKey] ?? 0;
      ordersByStatus[statusKey] = cnt;
      totalOrdersCount += cnt;
    }
    resolvedOverdueOpenOrdersCount = params.overdueOpenOrdersCount;
  } else {
    for (const ord of params.ordersSnapshot ?? []) {
      ordersByStatus[ord.status] = (ordersByStatus[ord.status] ?? 0) + 1;
      totalOrdersCount += 1;
      const isOpen =
        ord.status === 'DRAFT' || ord.status === 'CONFIRMED' || ord.status === 'IN_PROGRESS';
      if (isOpen && ord.dueDateStr !== null && ord.dueDateStr < params.referenceTodayWorkDate) {
        resolvedOverdueOpenOrdersCount += 1;
      }
    }
  }

  let orderItemsCumulativeTotals = {
    totalOrderItemsCount: 0,
    plannedQty: 0,
    inProgressQty: 0,
    completedQty: 0,
    rejectedQty: 0,
  };

  if (params.orderItemsAggregate) {
    orderItemsCumulativeTotals = { ...params.orderItemsAggregate };
  } else {
    for (const item of params.orderItemsSnapshot ?? []) {
      orderItemsCumulativeTotals.totalOrderItemsCount += 1;
      orderItemsCumulativeTotals.plannedQty += item.plannedQty;
      orderItemsCumulativeTotals.inProgressQty += item.inProgressQty;
      orderItemsCumulativeTotals.completedQty += item.completedQty;
      orderItemsCumulativeTotals.rejectedQty += item.rejectedQty;
    }
  }

  const orderSnapshotFilterScope: SectionFilterScopeMeta = {
    applied: [],
    ignored: ['startDate', 'endDate', 'stageId', 'employeeId', 'position'],
    explanationUz:
      'Buyurtmalar (ProductionOrder va ProductionOrderItem) jadvali global kumulyativ snapshot hisoblanadi; u sana, bosqich yoki xodim filtrlari bilan kesilmaydi.',
  };

  const currentOrderSnapshot: CurrentOrderSnapshotSection = {
    labelUz: 'Buyurtmalar va buyurtma bandlarining joriy holati (Global kumulyativ snapshot)',
    isCumulativeSnapshot: true,
    isGlobalUnfilteredSnapshot: true,
    filterScope: orderSnapshotFilterScope,
    snapshotWarningUz:
      'ProductionOrderItem miqdorlari (plannedQty, inProgressQty, completedQty, rejectedQty) butun sex bo‘yicha bazadagi joriy kumulyativ holatni ifodalaydi va tarixiy kunlik/oylik dinamika sifatida talqin qilinmasligi shart.',
    totalOrdersCount,
    ordersByStatus,
    overdueOpenOrdersCount: resolvedOverdueOpenOrdersCount,
    orderItemsCumulativeTotals,
  };

  // --------------------------------------------------------------------------
  // 5. Quality Issues & Rework Records (Rework Strictly Respects query.stageId)
  // --------------------------------------------------------------------------
  let resolvedQualityGroups: GroupedQualityIssueSummaryRow[];

  if (params.qualityIssueGroups) {
    resolvedQualityGroups = params.qualityIssueGroups.filter((qi) => {
      if (qi.workDateStr < query.startDate || qi.workDateStr > query.endDate) return false;
      if (query.stageId && qi.stageId !== query.stageId) return false;
      return true;
    });
  } else {
    const rawQuality = (params.qualityIssues ?? []).filter((qi) => {
      if (qi.workDateStr < query.startDate || qi.workDateStr > query.endDate) return false;
      if (query.stageId && qi.stageId !== query.stageId) return false;
      return true;
    });
    const qMap = new Map<string, GroupedQualityIssueSummaryRow>();
    for (const qi of rawQuality) {
      const key = `${qi.workDateStr}__${qi.stageId}__${qi.severity}__${qi.requiresRework}__${qi.isScrapped}`;
      const cur = qMap.get(key) ?? {
        workDateStr: qi.workDateStr,
        stageId: qi.stageId,
        severity: qi.severity,
        requiresRework: qi.requiresRework,
        isScrapped: qi.isScrapped,
        affectedQtySum: 0,
        issuesCount: 0,
      };
      cur.affectedQtySum += qi.affectedQty;
      cur.issuesCount += 1;
      qMap.set(key, cur);
    }
    resolvedQualityGroups = Array.from(qMap.values());
  }

  let totalQualityIssuesCount = 0;
  let totalAffectedQty = 0;
  let requiresReworkIssuesCount = 0;
  let requiresReworkAffectedQty = 0;
  let scrappedIssuesCount = 0;
  let scrappedAffectedQty = 0;

  const severityMap = new Map<DefectSeverity, { issuesCount: number; affectedQty: number }>();
  const qualityStageMap = new Map<
    string,
    {
      stageCode: string;
      stageNameUz: string;
      isActive: boolean;
      issuesCount: number;
      affectedQty: number;
      scrappedQty: number;
    }
  >();

  for (const qg of resolvedQualityGroups) {
    stagesWithHistoricalActivity.add(qg.stageId);
    totalQualityIssuesCount += qg.issuesCount;
    totalAffectedQty += qg.affectedQtySum;

    if (qg.requiresRework) {
      requiresReworkIssuesCount += qg.issuesCount;
      requiresReworkAffectedQty += qg.affectedQtySum;
    }
    if (qg.isScrapped) {
      scrappedIssuesCount += qg.issuesCount;
      scrappedAffectedQty += qg.affectedQtySum;
    }

    const sevEntry = severityMap.get(qg.severity) ?? { issuesCount: 0, affectedQty: 0 };
    sevEntry.issuesCount += qg.issuesCount;
    sevEntry.affectedQty += qg.affectedQtySum;
    severityMap.set(qg.severity, sevEntry);

    const st = stageMap.get(qg.stageId);
    const stEntry = qualityStageMap.get(qg.stageId) ?? {
      stageCode: st?.code ?? 'UNKNOWN',
      stageNameUz: st?.nameUz ?? 'Noma’lum bosqich',
      isActive: st?.isActive ?? false,
      issuesCount: 0,
      affectedQty: 0,
      scrappedQty: 0,
    };
    stEntry.issuesCount += qg.issuesCount;
    stEntry.affectedQty += qg.affectedQtySum;
    if (qg.isScrapped) {
      stEntry.scrappedQty += qg.affectedQtySum;
    }
    qualityStageMap.set(qg.stageId, stEntry);
  }

  const { startTimestamp, endTimestamp } = getTashkentTimestampBounds(
    query.startDate,
    query.endDate
  );

  // Filter ReworkRecord by createdAt (Asia/Tashkent), employeeId, position, AND QualityIssue.stageId
  const filteredReworks = params.reworkRecords.filter((rw) => {
    const ms = rw.createdAt.getTime();
    if (ms < startTimestamp.getTime() || ms > endTimestamp.getTime()) return false;

    const rwStageId =
      rw.stageId ??
      rw.qualityIssue?.stageId ??
      qualityIssueStageLookup.get(rw.qualityIssueId);

    if (query.stageId) {
      if (!rwStageId || rwStageId !== query.stageId) {
        return false;
      }
    }

    if (query.employeeId && rw.assignedToEmployeeId !== query.employeeId) return false;
    const emp = employeeMap.get(rw.assignedToEmployeeId);
    if (query.position && (!emp || emp.position !== query.position)) return false;
    return true;
  });

  let totalReworkedQty = 0;
  let resolvedRecordsCount = 0;
  let resolvedReworkedQty = 0;
  let unresolvedRecordsCount = 0;
  let unresolvedReworkedQty = 0;

  // Pre-index employee rework metrics in O(R)
  const empReworkTotalsMap = new Map<
    string,
    {
      reworkRecordsCount: number;
      reworkedQtyTotal: number;
      resolvedCount: number;
      unresolvedCount: number;
    }
  >();

  for (const rw of filteredReworks) {
    const rwStageId =
      rw.stageId ??
      rw.qualityIssue?.stageId ??
      qualityIssueStageLookup.get(rw.qualityIssueId);
    if (rwStageId) stagesWithHistoricalActivity.add(rwStageId);

    totalReworkedQty += rw.reworkedQty;
    if (rw.isResolved) {
      resolvedRecordsCount += 1;
      resolvedReworkedQty += rw.reworkedQty;
    } else {
      unresolvedRecordsCount += 1;
      unresolvedReworkedQty += rw.reworkedQty;
    }

    const empRw = empReworkTotalsMap.get(rw.assignedToEmployeeId) ?? {
      reworkRecordsCount: 0,
      reworkedQtyTotal: 0,
      resolvedCount: 0,
      unresolvedCount: 0,
    };
    empRw.reworkRecordsCount += 1;
    empRw.reworkedQtyTotal += rw.reworkedQty;
    if (rw.isResolved) empRw.resolvedCount += 1;
    else empRw.unresolvedCount += 1;
    empReworkTotalsMap.set(rw.assignedToEmployeeId, empRw);
  }

  const qualityFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId'],
    ignored: ['employeeId', 'position'],
    explanationUz:
      'QualityIssue jadvalida nuqson uchun javobgar xodim maydoni mavjud emas (reportedById faqat xabar bergan shaxsni bildiradi), shu sababli sifat muammolari faqat sana va bosqich (stageId) bo‘yicha filtrlanadi.',
  };

  const reworkFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId', 'employeeId', 'position'],
    ignored: [],
    explanationUz:
      'ReworkRecord yozuvlari createdAt (Asia/Tashkent), biriktirilgan xodim (assignedToEmployeeId / position) hamda bog‘langan QualityIssue.stageId orqali to‘liq filtrlanadi.',
  };

  const qualityAndRework: QualityAndReworkSection = {
    labelUz: 'Sifat muammolari (QualityIssue) va qayta ishlash (ReworkRecord) ko‘rsatkichlari',
    separationNoteUz:
      'Sifat muammolari va qayta ishlash miqdorlari alohida hisoblanadi hamda ishlab chiqarish miqdoridan avtomatik chegirib tashlanmaydi.',
    qualityIssues: {
      dateFieldUsed: 'QualityIssue.workDate',
      filterScope: qualityFilterScope,
      totalIssuesCount: totalQualityIssuesCount,
      totalAffectedQty,
      requiresReworkIssuesCount,
      requiresReworkAffectedQty,
      scrappedIssuesCount,
      scrappedAffectedQty,
      bySeverity: Array.from(severityMap.entries()).map(([severity, val]) => ({
        severity,
        issuesCount: val.issuesCount,
        affectedQty: val.affectedQty,
      })),
      byStage: Array.from(qualityStageMap.entries()).map(([stageId, val]) => ({
        stageId,
        stageCode: val.stageCode,
        stageNameUz: val.stageNameUz,
        isActive: val.isActive,
        issuesCount: val.issuesCount,
        affectedQty: val.affectedQty,
        scrappedQty: val.scrappedQty,
      })),
    },
    rework: {
      timestampFieldUsed: 'ReworkRecord.createdAt (Asia/Tashkent)',
      stageRelationUsed: 'ReworkRecord.qualityIssue.stageId',
      filterScope: reworkFilterScope,
      totalReworkRecordsCount: filteredReworks.length,
      totalReworkedQty,
      resolvedRecordsCount,
      resolvedReworkedQty,
      unresolvedRecordsCount,
      unresolvedReworkedQty,
    },
  };

  // --------------------------------------------------------------------------
  // 6. Employee Output Strictly Grouped by WorkshopPosition (With Safe Normalization)
  // --------------------------------------------------------------------------
  const arrivalDaysByEmp = new Map<string, Set<string>>();
  for (const att of params.attendanceRecords) {
    if (att.workDateStr < query.startDate || att.workDateStr > query.endDate) continue;
    if (!allowedEmployeeIds.has(att.employeeId)) continue;
    if (att.status === AttendanceStatus.PRESENT || att.status === AttendanceStatus.LATE) {
      let set = arrivalDaysByEmp.get(att.employeeId);
      if (!set) {
        set = new Set<string>();
        arrivalDaysByEmp.set(att.employeeId, set);
      }
      set.add(att.workDateStr);
    }
  }

  const positionOrder: WorkshopPosition[] = [
    WorkshopPosition.CUTTER,
    WorkshopPosition.TAILOR,
    WorkshopPosition.PRESSER,
    WorkshopPosition.QUALITY_QC,
    WorkshopPosition.HELPER,
    WorkshopPosition.SUPERVISOR,
  ];

  const employeeOutputByPosition: EmployeePositionGroupItem[] = [];

  for (const pos of positionOrder) {
    if (query.position && query.position !== pos) continue;

    const posEmployees = filteredEmployees
      .filter((e) => e.position === pos)
      .sort(
        (a, b) =>
          a.fullName.localeCompare(b.fullName) || a.employeeCode.localeCompare(b.employeeCode)
      );

    if (posEmployees.length === 0) continue;

    let totalPositionStageOperationUnits = 0;

    const employeeRows = posEmployees.map((emp) => {
      const empTot = empOutputTotalsMap.get(emp.id) ?? {
        totalStageOperationUnits: 0,
        outputRecordsCount: 0,
        finalStageCompletedQty: 0,
      };
      const empStMap = empStageOutputMap.get(emp.id) ?? new Map();
      const empAsg = empAssignmentTotalsMap.get(emp.id) ?? {
        totalAssignmentsCount: 0,
        assignedStatusCount: 0,
        inProgressStatusCount: 0,
        completedStatusCount: 0,
        assignedQtyTotal: 0,
        assignmentCompletedQtyTotal: 0,
      };
      const empRw = empReworkTotalsMap.get(emp.id) ?? {
        reworkRecordsCount: 0,
        reworkedQtyTotal: 0,
        resolvedCount: 0,
        unresolvedCount: 0,
      };

      const recordedArrivalDays = arrivalDaysByEmp.get(emp.id)?.size ?? 0;
      const avgStageUnitsPerArrivalDay = calculateNormalizedOutputPerArrivalDay(
        empTot.totalStageOperationUnits,
        recordedArrivalDays
      );

      totalPositionStageOperationUnits += empTot.totalStageOperationUnits;

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        position: emp.position,
        positionLabelUz: POSITION_LABELS_UZ[emp.position],
        employmentStatus: emp.employmentStatus,
        recordedArrivalDays,
        recordedArrivalDaysLabelUz:
          'Qayd etilgan kelish kunlari (PRESENT va LATE holatlari; tasdiqlangan to‘liq ish kunlari yoki ish soatlari emas)',
        totalStageOperationUnits: empTot.totalStageOperationUnits,
        avgStageUnitsPerArrivalDay,
        outputRecordsCount: empTot.outputRecordsCount,
        finalStageCompletedQty: empTot.finalStageCompletedQty,
        stageOutputs: Array.from(empStMap.values())
          .sort((a, b) => a.stage.sequenceOrder - b.stage.sequenceOrder)
          .map((s) => ({
            stageId: s.stage.id,
            stageCode: s.stage.code,
            stageNameUz: s.stage.nameUz,
            sequenceOrder: s.stage.sequenceOrder,
            isFinalStage: s.stage.isFinalStage,
            isActive: s.stage.isActive,
            completedQty: s.completedQty,
            outputRecordsCount: s.outputRecordsCount,
          })),
        assignmentMetrics: empAsg,
        reworkMetrics: empRw,
      };
    });

    employeeOutputByPosition.push({
      position: pos,
      positionLabelUz: POSITION_LABELS_UZ[pos],
      comparisonRuleUz:
        'Xodimlar faqat o‘z lavozimi (WorkshopPosition) doirasida alifbo tartibida ko‘rsatiladi; turli lavozimlar o‘zaro solishtirilmaydi va avtomatik reyting tuzilmaydi.',
      normalizationFormulaUz:
        'avgStageUnitsPerArrivalDay = totalStageOperationUnits / recordedArrivalDays (agar recordedArrivalDays === 0 bo‘lsa, null)',
      normalizationDisclaimerUz:
        'Maxraj faqat davomatda PRESENT yoki LATE deb qayd etilgan kelish kunlarini bildiradi (tasdiqlangan ish soatlari emas). Ushbu ko‘rsatkich yakka holda xodim samaradorligini baholash uchun asos bo‘la olmaydi.',
      employeesCount: employeeRows.length,
      totalPositionStageOperationUnits,
      employees: employeeRows,
    });
  }

  // --------------------------------------------------------------------------
  // 7. Production Trends & Database-Paginated Detailed Inspection Rows
  // --------------------------------------------------------------------------
  const trendMap = new Map<
    string,
    {
      periodKey: string;
      labelUz: string;
      startDate: string;
      endDate: string;
      finalStageCompletedQty: number;
      totalStageOperationUnits: number;
      qualityIssueAffectedQty: number;
      reworkedQty: number;
      stageQtyMap: Map<string, number>;
    }
  >();

  for (const workDateStr of workDates) {
    const { periodKey, labelUz } = buildTrendPeriodKey(workDateStr, query.groupBy);
    let bucket = trendMap.get(periodKey);
    if (!bucket) {
      bucket = {
        periodKey,
        labelUz,
        startDate: workDateStr,
        endDate: workDateStr,
        finalStageCompletedQty: 0,
        totalStageOperationUnits: 0,
        qualityIssueAffectedQty: 0,
        reworkedQty: 0,
        stageQtyMap: new Map<string, number>(),
      };
      trendMap.set(periodKey, bucket);
    } else {
      bucket.endDate = workDateStr;
    }
  }

  for (const grp of resolvedOutputGroups) {
    const { periodKey } = buildTrendPeriodKey(grp.workDateStr, query.groupBy);
    const bucket = trendMap.get(periodKey);
    if (!bucket) continue;

    bucket.totalStageOperationUnits += grp.completedQtySum;
    const st = stageMap.get(grp.stageId);
    if (st?.isFinalStage) {
      bucket.finalStageCompletedQty += grp.completedQtySum;
    }
    bucket.stageQtyMap.set(
      grp.stageId,
      (bucket.stageQtyMap.get(grp.stageId) ?? 0) + grp.completedQtySum
    );
  }

  for (const qg of resolvedQualityGroups) {
    const { periodKey } = buildTrendPeriodKey(qg.workDateStr, query.groupBy);
    const bucket = trendMap.get(periodKey);
    if (bucket) {
      bucket.qualityIssueAffectedQty += qg.affectedQtySum;
    }
  }

  for (const rw of filteredReworks) {
    const rwWorkDateStr = toTashkentWorkDateString(rw.createdAt);
    const { periodKey } = buildTrendPeriodKey(rwWorkDateStr, query.groupBy);
    const bucket = trendMap.get(periodKey);
    if (bucket) {
      bucket.reworkedQty += rw.reworkedQty;
    }
  }

  const trendCatalogStages = sortedStages.filter(
    (st) =>
      (!query.stageId || st.id === query.stageId) &&
      (st.isActive || stagesWithHistoricalActivity.has(st.id) || query.stageId === st.id)
  );

  const trendBuckets: ProductionTrendBucket[] = Array.from(trendMap.values()).map((b) => ({
    periodKey: b.periodKey,
    labelUz: b.labelUz,
    startDate: b.startDate,
    endDate: b.endDate,
    finalStageCompletedQty: b.finalStageCompletedQty,
    totalStageOperationUnits: b.totalStageOperationUnits,
    qualityIssueAffectedQty: b.qualityIssueAffectedQty,
    reworkedQty: b.reworkedQty,
    stageBreakdown: trendCatalogStages.map((st) => ({
      stageId: st.id,
      stageCode: st.code,
      stageNameUz: st.nameUz,
      isFinalStage: st.isFinalStage,
      isActive: st.isActive,
      completedQty: b.stageQtyMap.get(st.id) ?? 0,
    })),
  }));

  const totalRecords = resolvedPaginatedOutputs.totalRecords;
  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / query.pageSize);

  const paginatedItems: ProductionOutputInspectionRow[] = resolvedPaginatedOutputs.items.map(
    (out) => {
      const st = stageMap.get(out.stageId);
      const emp = employeeMap.get(out.employeeId);
      const pos = emp?.position ?? WorkshopPosition.TAILOR;
      return {
        id: out.id,
        workDate: out.workDateStr,
        recordedAtTashkentHHMM: toTashkentTimeHHMM(out.recordedAt),
        stageId: out.stageId,
        stageCode: st?.code ?? 'UNKNOWN',
        stageNameUz: st?.nameUz ?? 'Noma’lum bosqich',
        isFinalStage: st?.isFinalStage ?? false,
        isStageActive: st?.isActive ?? false,
        employeeId: out.employeeId,
        employeeCode: emp?.employeeCode ?? 'UNKNOWN',
        employeeFullName: emp?.fullName ?? 'Noma’lum xodim',
        employeePosition: pos,
        employeePositionLabelUz: POSITION_LABELS_UZ[pos],
        orderItemId: out.orderItemId,
        modelName: out.modelName,
        sizeSpec: out.sizeSpec,
        assignmentId: out.assignmentId,
        completedQty: out.completedQty,
        notes: out.notes,
      };
    }
  );

  const inactiveStagesWithHistoricalActivityCount = Array.from(
    stagesWithHistoricalActivity
  ).filter((stageId) => {
    const st = stageMap.get(stageId);
    return st !== undefined && !st.isActive;
  }).length;

  const employeeFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId', 'employeeId', 'position'],
    ignored: [],
    explanationUz:
      'Xodimlar guruhi tanlangan davr, bosqich (stageId — jumladan qayta ishlash yozuvlari uchun QualityIssue.stageId), xodim va lavozim filtrlari asosida shakllantiriladi.',
  };

  const trendsFilterScope: SectionFilterScopeMeta = {
    applied: ['startDate', 'endDate', 'stageId', 'employeeId', 'position', 'groupBy', 'page', 'pageSize'],
    ignored: ['employeeId (faqatbucket.qualityIssueAffectedQty uchun)'],
    explanationUz:
      'Trend davrlaridagi ishlab chiqarish va qayta ishlash barcha filtrlar bilan, sifat muammolari (qualityIssueAffectedQty) esa sana va stageId bo‘yicha hisoblanadi. Batafsil yozuvlar bazadan skip/take orqali sahifalanadi.',
  };

  return {
    timezone: WORKSHOP_TIMEZONE,
    appliedFilters: {
      startDate: query.startDate,
      endDate: query.endDate,
      daysInPeriod: workDates.length,
      stageId: query.stageId ?? null,
      employeeId: query.employeeId ?? null,
      position: query.position ?? null,
      groupBy: query.groupBy,
      page: query.page,
      pageSize: query.pageSize,
      sectionFilterScopeMatrix: {
        stageOutput: outputFilterScope,
        finalStageOutput: outputFilterScope,
        assignmentProgressPeriod: assignmentFilterScope,
        assignmentProgressCurrentOverdueBacklog: assignmentBacklogFilterScope,
        currentOrderSnapshot: orderSnapshotFilterScope,
        qualityIssues: qualityFilterScope,
        rework: reworkFilterScope,
        employeeOutputByPosition: employeeFilterScope,
      },
    },
    overview: {
      activeStagesCount: sortedStages.filter((s) => s.isActive).length,
      inactiveStagesWithHistoricalActivityCount,
      finalStageCompletedQty: totalFinalStageCompletedQty,
      finalStageLabelUz: 'Tayyor mahsulot bosqichida qayd etilgan miqdor',
      totalStageOperationUnits,
      totalStageOperationWarningUz:
        'Bosqichlar bo‘yicha bajarilgan operatsiyalar yig‘indisi tayyor kiyimlar soniga teng emas, chunki bitta mahsulot bir nechta bosqichdan o‘tadi.',
      totalOutputRecordsCount,
      distinctEmployeesWithOutputCount: distinctOutputEmployeeIds.size,
      periodAssignmentsCount: totalPeriodAssignmentsCount,
      currentActiveOverdueBacklogCount: globalOverdueCount,
      periodQualityAffectedQty: totalAffectedQty,
      periodReworkedQty: totalReworkedQty,
    },
    stageOutput,
    finalStageOutput,
    assignmentProgress,
    currentOrderSnapshot,
    qualityAndRework,
    employeeOutputByPosition,
    productionTrends: {
      groupBy: query.groupBy,
      filterScope: trendsFilterScope,
      buckets: trendBuckets,
      paginatedOutputRecords: {
        page: query.page,
        pageSize: query.pageSize,
        totalRecords,
        totalPages,
        items: paginatedItems,
      },
    },
  };
}

export class ProductionAnalyticsService {
  constructor(private readonly prisma: PrismaClient) {}

  async getProductionAnalytics(
    query: ProductionAnalyticsQueryInput
  ): Promise<ProductionAnalyticsResponse> {
    const startDbDate = workDateStringToDbDate(query.startDate);
    const endDbDate = workDateStringToDbDate(query.endDate);
    const { startTimestamp, endTimestamp } = getTashkentTimestampBounds(
      query.startDate,
      query.endDate
    );
    const referenceTodayWorkDate = toTashkentWorkDateString();
    const todayDbDate = workDateStringToDbDate(referenceTodayWorkDate);

    // 1. Load ALL stages (both active and inactive) so historical records preserve isFinalStage & nameUz
    const dbStages = await this.prisma.productionStage.findMany({
      orderBy: { sequenceOrder: 'asc' },
    });

    if (query.stageId) {
      const stageExists = dbStages.some((s) => s.id === query.stageId);
      if (!stageExists) {
        throw new ProductionAnalyticsDomainError(
          'STAGE_NOT_FOUND',
          'Tanlangan ishlab chiqarish bosqichi topilmadi.',
          404
        );
      }
    }

    if (query.employeeId) {
      const empExists = await this.prisma.employee.findUnique({
        where: { id: query.employeeId },
        select: { id: true },
      });
      if (!empExists) {
        throw new ProductionAnalyticsDomainError(
          'EMPLOYEE_NOT_FOUND',
          'Tanlangan xodim topilmadi.',
          404
        );
      }
    }

    const outputWhere = {
      workDate: { gte: startDbDate, lte: endDbDate },
      ...(query.stageId ? { stageId: query.stageId } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.position ? { employee: { position: query.position } } : {}),
    };

    const periodAssignmentWhere = {
      assignedDate: { gte: startDbDate, lte: endDbDate },
      ...(query.stageId ? { stageId: query.stageId } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.position ? { employee: { position: query.position } } : {}),
    };

    const periodOverdueAssignmentWhere = {
      ...periodAssignmentWhere,
      status: { in: [AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS] },
      dueDate: { lt: todayDbDate },
    };

    const globalOverdueAssignmentWhere = {
      status: { in: [AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS] },
      dueDate: { lt: todayDbDate },
      ...(query.stageId ? { stageId: query.stageId } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.position ? { employee: { position: query.position } } : {}),
    };

    const qualityWhere = {
      workDate: { gte: startDbDate, lte: endDbDate },
      ...(query.stageId ? { stageId: query.stageId } : {}),
    };

    const reworkWhere = {
      createdAt: { gte: startTimestamp, lte: endTimestamp },
      ...(query.stageId ? { qualityIssue: { stageId: query.stageId } } : {}),
      ...(query.employeeId ? { assignedToEmployeeId: query.employeeId } : {}),
      ...(query.position ? { assignedToEmployee: { position: query.position } } : {}),
    };

    const skip = (query.page - 1) * query.pageSize;
    const take = query.pageSize;

    // 2. Bounded parallel DB queries using groupBy, aggregate, count, and skip/take pagination
    const [
      dbEmployees,
      dbAttendance,
      dbOutputGroups,
      totalPaginatedOutputsCount,
      dbPaginatedOutputs,
      dbPeriodAssignmentGroups,
      dbPeriodOverdueGroups,
      dbGlobalOverdueGroups,
      dbOrderGroups,
      overdueOpenOrdersCount,
      dbOrderItemAgg,
      dbQualityGroups,
      dbReworkRecords,
    ] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          ...(query.employeeId ? { id: query.employeeId } : {}),
          ...(query.position ? { position: query.position } : {}),
        },
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          position: true,
          employmentStatus: true,
        },
        orderBy: { fullName: 'asc' },
      }),

      this.prisma.attendanceRecord.findMany({
        where: {
          workDate: { gte: startDbDate, lte: endDbDate },
          status: { in: [AttendanceStatus.PRESENT, AttendanceStatus.LATE] },
          ...(query.employeeId ? { employeeId: query.employeeId } : {}),
          ...(query.position ? { employee: { position: query.position } } : {}),
        },
        select: {
          employeeId: true,
          workDate: true,
          status: true,
        },
      }),

      this.prisma.productionOutput.groupBy({
        by: ['workDate', 'stageId', 'employeeId'],
        where: outputWhere,
        _sum: { completedQty: true },
        _count: { _all: true },
      }),

      this.prisma.productionOutput.count({
        where: outputWhere,
      }),

      this.prisma.productionOutput.findMany({
        where: outputWhere,
        skip,
        take,
        select: {
          id: true,
          orderItemId: true,
          stageId: true,
          assignmentId: true,
          employeeId: true,
          workDate: true,
          completedQty: true,
          notes: true,
          recordedAt: true,
          orderItem: {
            select: {
              modelName: true,
              sizeSpec: true,
            },
          },
        },
        orderBy: [{ workDate: 'desc' }, { recordedAt: 'desc' }],
      }),

      this.prisma.productionAssignment.groupBy({
        by: ['stageId', 'employeeId', 'status'],
        where: periodAssignmentWhere,
        _sum: { assignedQty: true, completedQty: true },
        _count: { _all: true },
      }),

      this.prisma.productionAssignment.groupBy({
        by: ['stageId'],
        where: periodOverdueAssignmentWhere,
        _sum: { assignedQty: true, completedQty: true },
        _count: { _all: true },
      }),

      this.prisma.productionAssignment.groupBy({
        by: ['stageId'],
        where: globalOverdueAssignmentWhere,
        _sum: { assignedQty: true, completedQty: true },
        _count: { _all: true },
      }),

      this.prisma.productionOrder.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),

      this.prisma.productionOrder.count({
        where: {
          status: { in: [OrderStatus.DRAFT, OrderStatus.CONFIRMED, OrderStatus.IN_PROGRESS] },
          dueDate: { lt: todayDbDate },
        },
      }),

      this.prisma.productionOrderItem.aggregate({
        _count: { _all: true },
        _sum: {
          plannedQty: true,
          inProgressQty: true,
          completedQty: true,
          rejectedQty: true,
        },
      }),

      this.prisma.qualityIssue.groupBy({
        by: ['workDate', 'stageId', 'severity', 'requiresRework', 'isScrapped'],
        where: qualityWhere,
        _sum: { affectedQty: true },
        _count: { _all: true },
      }),

      this.prisma.reworkRecord.findMany({
        where: reworkWhere,
        select: {
          id: true,
          qualityIssueId: true,
          assignedToEmployeeId: true,
          reworkedQty: true,
          isResolved: true,
          createdAt: true,
          qualityIssue: {
            select: {
              stageId: true,
            },
          },
        },
      }),
    ]);

    const ordersByStatusCounts: Partial<Record<OrderStatus, number>> = {};
    for (const row of dbOrderGroups) {
      ordersByStatusCounts[row.status] = row._count._all;
    }

    return computeProductionAnalyticsPure({
      query,
      referenceTodayWorkDate,
      stages: dbStages.map((s) => ({
        id: s.id,
        code: s.code,
        nameUz: s.nameUz,
        sequenceOrder: s.sequenceOrder,
        isFinalStage: s.isFinalStage,
        isActive: s.isActive,
      })),
      employees: dbEmployees,
      attendanceRecords: dbAttendance.map((a) => ({
        employeeId: a.employeeId,
        workDateStr: dbDateToWorkDateString(a.workDate),
        status: a.status,
      })),
      outputGroups: dbOutputGroups.map((g) => ({
        workDateStr: dbDateToWorkDateString(g.workDate),
        stageId: g.stageId,
        employeeId: g.employeeId,
        completedQtySum: g._sum.completedQty ?? 0,
        recordsCount: g._count._all,
      })),
      paginatedOutputRows: {
        totalRecords: totalPaginatedOutputsCount,
        items: dbPaginatedOutputs.map((o) => ({
          id: o.id,
          orderItemId: o.orderItemId,
          modelName: o.orderItem?.modelName ?? null,
          sizeSpec: o.orderItem?.sizeSpec ?? null,
          stageId: o.stageId,
          assignmentId: o.assignmentId,
          employeeId: o.employeeId,
          workDateStr: dbDateToWorkDateString(o.workDate),
          completedQty: o.completedQty,
          notes: o.notes,
          recordedAt: o.recordedAt,
        })),
      },
      periodAssignmentGroups: dbPeriodAssignmentGroups.map((g) => ({
        stageId: g.stageId,
        employeeId: g.employeeId,
        status: g.status,
        assignedQtySum: g._sum.assignedQty ?? 0,
        completedQtySum: g._sum.completedQty ?? 0,
        assignmentsCount: g._count._all,
      })),
      periodAssignedOverdueByStage: dbPeriodOverdueGroups.map((g) => ({
        stageId: g.stageId,
        overdueCount: g._count._all,
        assignedQtySum: g._sum.assignedQty ?? 0,
        completedQtySum: g._sum.completedQty ?? 0,
      })),
      globalActiveOverdueByStage: dbGlobalOverdueGroups.map((g) => ({
        stageId: g.stageId,
        overdueCount: g._count._all,
        assignedQtySum: g._sum.assignedQty ?? 0,
        completedQtySum: g._sum.completedQty ?? 0,
      })),
      ordersByStatusCounts,
      overdueOpenOrdersCount,
      orderItemsAggregate: {
        totalOrderItemsCount: dbOrderItemAgg._count._all,
        plannedQty: dbOrderItemAgg._sum.plannedQty ?? 0,
        inProgressQty: dbOrderItemAgg._sum.inProgressQty ?? 0,
        completedQty: dbOrderItemAgg._sum.completedQty ?? 0,
        rejectedQty: dbOrderItemAgg._sum.rejectedQty ?? 0,
      },
      qualityIssueGroups: dbQualityGroups.map((g) => ({
        workDateStr: dbDateToWorkDateString(g.workDate),
        stageId: g.stageId,
        severity: g.severity,
        requiresRework: g.requiresRework,
        isScrapped: g.isScrapped,
        affectedQtySum: g._sum.affectedQty ?? 0,
        issuesCount: g._count._all,
      })),
      reworkRecords: dbReworkRecords.map((rw) => ({
        id: rw.id,
        qualityIssueId: rw.qualityIssueId,
        stageId: rw.qualityIssue.stageId,
        assignedToEmployeeId: rw.assignedToEmployeeId,
        reworkedQty: rw.reworkedQty,
        isResolved: rw.isResolved,
        createdAt: rw.createdAt,
      })),
    });
  }
}