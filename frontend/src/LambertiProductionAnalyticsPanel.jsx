// ============================================================================
// FILE: frontend/src/LambertiProductionAnalyticsPanel.jsx
// LAMBERTI OS — Phase 2: Production Analytics Frontend (Dark Enterprise UI)
// ============================================================================
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Factory,
  Layers,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  SlidersHorizontal,
  RotateCcw,
  ShieldAlert,
  Users,
  Briefcase,
  Calendar,
  Info,
  ChevronLeft,
  ChevronRight,
  FileBarChart,
  Wifi,
  Database,
  Check,
  XCircle,
} from 'lucide-react';

const POSITION_OPTIONS = [
  { value: 'CUTTER', labelUz: 'Bichuvchi (CUTTER)' },
  { value: 'TAILOR', labelUz: 'Tikuvchi (TAILOR)' },
  { value: 'PRESSER', labelUz: 'Dazmolchi (PRESSER)' },
  { value: 'QUALITY_QC', labelUz: 'Sifat nazoratchisi — OTK (QUALITY_QC)' },
  { value: 'HELPER', labelUz: 'Yordamchi xodim (HELPER)' },
  { value: 'SUPERVISOR', labelUz: 'Nazoratchi (SUPERVISOR)' },
];

const ORDER_STATUS_LABELS_UZ = {
  DRAFT: 'Qoralama (DRAFT)',
  CONFIRMED: 'Tasdiqlangan (CONFIRMED)',
  IN_PROGRESS: 'Jarayonda (IN_PROGRESS)',
  COMPLETED: 'Yakunlangan (COMPLETED)',
  DELIVERED: 'Topshirilgan (DELIVERED)',
  CANCELLED: 'Bekor qilingan (CANCELLED)',
};

const ASSIGNMENT_STATUS_LABELS_UZ = {
  ASSIGNED: 'Biriktirilgan',
  IN_PROGRESS: 'Bajarilmoqda',
  COMPLETED: 'Yakunlangan',
  CANCELLED: 'Bekor qilingan',
};

const SEVERITY_META = {
  MINOR: {
    labelUz: 'Kichik nuqson (MINOR)',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    barClass: 'bg-amber-400',
  },
  MAJOR: {
    labelUz: 'Jiddiy nuqson (MAJOR)',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    barClass: 'bg-orange-500',
  },
  CRITICAL: {
    labelUz: 'Kritik nuqson (CRITICAL)',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/30',
    barClass: 'bg-red-500',
  },
};

function getTashkentTodayStr() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  return new Date().toISOString().slice(0, 10);
}

function getTashkentDateOffsetStr(daysOffset = -13) {
  const todayStr = getTashkentTodayStr();
  const [y, m, d] = todayStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() + daysOffset);
  const ry = utc.getUTCFullYear();
  const rm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return new Intl.NumberFormat('uz-UZ').format(Number(val));
}

function formatWorkDateUz(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function ScopeBadge({ filterScope }) {
  if (!filterScope) return null;
  const applied = Array.isArray(filterScope.applied) ? filterScope.applied : [];
  const ignored = Array.isArray(filterScope.ignored) ? filterScope.ignored : [];

  return (
    <div className="mt-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/90 text-[11px] text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="flex items-start gap-2">
        <Info className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
        <span>{filterScope.explanationUz}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {applied.length > 0 ? (
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-mono text-[10px]">
            Qo‘llanadi: {applied.join(', ')}
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono text-[10px]">
            Global (filtrlanmaydi)
          </span>
        )}
        {ignored.length > 0 && (
          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 font-mono text-[10px]">
            Inobatga olinmaydi: {ignored.join(', ')}
          </span>
        )}
      </div>
    </div>
  );
}

export default function LambertiProductionAnalyticsPanel({
  operatingMode = 'demo',
  apiBaseUrl = 'http://localhost:4000',
  liveUser = null,
  knownEmployees = [],
  onSwitchToLiveMode = null,
}) {
  const defaultEnd = useMemo(() => getTashkentTodayStr(), []);
  const defaultStart = useMemo(() => getTashkentDateOffsetStr(-13), []);

  // Draft filter inputs in toolbar
  const [draftFilters, setDraftFilters] = useState({
    startDate: defaultStart,
    endDate: defaultEnd,
    stageId: '',
    employeeId: '',
    position: '',
    groupBy: 'day',
    pageSize: 25,
  });

  // Committed query parameters sent to GET /api/v1/analytics/production
  const [committedQuery, setCommittedQuery] = useState({
    startDate: defaultStart,
    endDate: defaultEnd,
    stageId: '',
    employeeId: '',
    position: '',
    groupBy: 'day',
    page: 1,
    pageSize: 25,
  });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorUz, setErrorUz] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [lastUpdatedTime, setLastUpdatedTime] = useState('');

  // Cached catalogs for stage & employee filter dropdowns (discovered from real backend responses & liveEmployees)
  const [stageOptionsMap, setStageOptionsMap] = useState(() => new Map());
  const [employeeOptionsMap, setEmployeeOptionsMap] = useState(() => new Map());

  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  // Merge knownEmployees from parent LambertiOS state if in live mode
  useEffect(() => {
    if (operatingMode !== 'live' || !Array.isArray(knownEmployees) || knownEmployees.length === 0) {
      return;
    }
    setEmployeeOptionsMap((prev) => {
      const next = new Map(prev);
      for (const emp of knownEmployees) {
        if (emp && emp.id && /^[0-9a-f-]{36}$/i.test(String(emp.id))) {
          next.set(emp.id, {
            id: emp.id,
            fullName: emp.fullName || 'Noma’lum xodim',
            employeeCode: emp.employeeCode || '',
            positionLabelUz: emp.role || '',
          });
        }
      }
      return next;
    });
  }, [operatingMode, knownEmployees]);

  const hasReportPermission = useMemo(() => {
    if (operatingMode !== 'live') return true;
    if (!liveUser || !Array.isArray(liveUser.permissions)) return true;
    return liveUser.permissions.includes('reports:read');
  }, [operatingMode, liveUser]);

  const fetchAnalytics = useCallback(
    async (queryToFetch) => {
      if (operatingMode !== 'live') return;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const currentSeq = ++requestSeqRef.current;

      setLoading(true);
      setErrorUz('');
      setErrorCode('');

      const cleanBaseUrl = (apiBaseUrl || 'http://localhost:4000').replace(/\/+$/, '');
      const qs = new URLSearchParams();
      if (queryToFetch.startDate) qs.set('startDate', queryToFetch.startDate);
      if (queryToFetch.endDate) qs.set('endDate', queryToFetch.endDate);
      if (queryToFetch.stageId) qs.set('stageId', queryToFetch.stageId);
      if (queryToFetch.employeeId) qs.set('employeeId', queryToFetch.employeeId);
      if (queryToFetch.position) qs.set('position', queryToFetch.position);
      if (queryToFetch.groupBy) qs.set('groupBy', queryToFetch.groupBy);
      qs.set('page', String(queryToFetch.page || 1));
      qs.set('pageSize', String(queryToFetch.pageSize || 25));

      try {
        const response = await fetch(
          `${cleanBaseUrl}/api/v1/analytics/production?${qs.toString()}`,
          {
            method: 'GET',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );

        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (currentSeq !== requestSeqRef.current) return;

        if (!response.ok) {
          const msg =
            payload?.messageUz ||
            (response.status === 401
              ? 'Sessiya muddati tugagan yoki tizimga kirilmagan. Qayta kiring.'
              : response.status === 403
              ? 'Sizda ishlab chiqarish tahlillarini ko‘rish ruxsati (reports:read) mavjud emas.'
              : `Server xatoligi (${response.status}).`);
          setErrorCode(payload?.errorCode || `HTTP_${response.status}`);
          setErrorUz(msg);
          setLoading(false);
          return;
        }

        setData(payload);
        setLastUpdatedTime(
          new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Tashkent',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date())
        );

        // Harvest real stage and employee options so filter selectors stay populated
        if (Array.isArray(payload?.stageOutput)) {
          setStageOptionsMap((prev) => {
            const next = new Map(prev);
            for (const st of payload.stageOutput) {
              if (st?.stageId) {
                next.set(st.stageId, {
                  id: st.stageId,
                  code: st.stageCode,
                  nameUz: st.stageNameUz,
                  sequenceOrder: st.sequenceOrder ?? 999,
                  isActive: Boolean(st.isActive),
                  isFinalStage: Boolean(st.isFinalStage),
                });
              }
            }
            return next;
          });
        }

        if (Array.isArray(payload?.employeeOutputByPosition)) {
          setEmployeeOptionsMap((prev) => {
            const next = new Map(prev);
            for (const grp of payload.employeeOutputByPosition) {
              if (!Array.isArray(grp?.employees)) continue;
              for (const emp of grp.employees) {
                if (emp?.employeeId) {
                  next.set(emp.employeeId, {
                    id: emp.employeeId,
                    fullName: emp.fullName,
                    employeeCode: emp.employeeCode,
                    positionLabelUz: emp.positionLabelUz || grp.positionLabelUz || emp.position,
                  });
                }
              }
            }
            return next;
          });
        }

        setLoading(false);
      } catch (err) {
        if (err?.name === 'AbortError' || currentSeq !== requestSeqRef.current) {
          return;
        }
        setErrorCode('NETWORK_ERROR');
        setErrorUz(
          `Server (${cleanBaseUrl}) bilan aloqa o‘rnatib bo‘lmadi. Backend ishlayotganini tekshiring.`
        );
        setLoading(false);
      }
    },
    [operatingMode, apiBaseUrl]
  );

  useEffect(() => {
    if (operatingMode === 'live' && hasReportPermission) {
      fetchAnalytics(committedQuery);
    }
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [operatingMode, hasReportPermission, committedQuery, fetchAnalytics]);

  const stageOptions = useMemo(() => {
    return Array.from(stageOptionsMap.values()).sort(
      (a, b) => (a.sequenceOrder ?? 999) - (b.sequenceOrder ?? 999)
    );
  }, [stageOptionsMap]);

  const employeeOptions = useMemo(() => {
    return Array.from(employeeOptionsMap.values()).sort((a, b) =>
      String(a.fullName).localeCompare(String(b.fullName))
    );
  }, [employeeOptionsMap]);

  const handleApplyFilters = (e) => {
    if (e) e.preventDefault();
    if (draftFilters.startDate && draftFilters.endDate && draftFilters.startDate > draftFilters.endDate) {
      setErrorCode('CLIENT_VALIDATION');
      setErrorUz('Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas.');
      return;
    }
    setCommittedQuery({
      ...draftFilters,
      page: 1,
    });
  };

  const handleResetFilters = () => {
    const resetState = {
      startDate: defaultStart,
      endDate: defaultEnd,
      stageId: '',
      employeeId: '',
      position: '',
      groupBy: 'day',
      pageSize: 25,
    };
    setDraftFilters(resetState);
    setCommittedQuery({
      ...resetState,
      page: 1,
    });
  };

  const handlePageChange = (nextPage) => {
    setCommittedQuery((prev) => ({
      ...prev,
      page: nextPage,
    }));
  };

  // Derived data with safe fallbacks
  const overview = data?.overview || null;
  const stageOutput = useMemo(() => {
    if (!Array.isArray(data?.stageOutput)) return [];
    return [...data.stageOutput].sort(
      (a, b) => (a.sequenceOrder ?? 999) - (b.sequenceOrder ?? 999)
    );
  }, [data]);
  const finalStageOutput = data?.finalStageOutput || null;
  const assignmentProgress = data?.assignmentProgress || null;
  const currentOrderSnapshot = data?.currentOrderSnapshot || null;
  const qualityAndRework = data?.qualityAndRework || null;
  const employeeGroups = useMemo(() => {
    return Array.isArray(data?.employeeOutputByPosition) ? data.employeeOutputByPosition : [];
  }, [data]);
  const trendBuckets = useMemo(() => {
    return Array.isArray(data?.productionTrends?.buckets) ? data.productionTrends.buckets : [];
  }, [data]);
  const paginatedRecords = data?.productionTrends?.paginatedOutputRecords || {
    page: committedQuery.page,
    pageSize: committedQuery.pageSize,
    totalRecords: 0,
    totalPages: 0,
    items: [],
  };

  // ==========================================================================
  // PERMISSION GUARD
  // ==========================================================================
  if (operatingMode === 'live' && !hasReportPermission) {
    return (
      <div className="rounded-2xl bg-slate-950 text-slate-100 p-6 sm:p-8 border border-slate-800 shadow-xl">
        <div className="max-w-xl mx-auto text-center space-y-4 py-8">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-white">
            Ruxsat etilmagan bo‘lim (reports:read talab qilinadi)
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Ishlab chiqarish tahlili panelini ko‘rish uchun foydalanuvchi rolida{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-xs">
              reports:read
            </code>{' '}
            huquqi bo‘lishi shart.
          </p>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // DEMO MODE GATE (NEVER INVENT FAKE PRODUCTION DATA IN LIVE OR DEMO MODE)
  // ==========================================================================
  if (operatingMode !== 'live') {
    return (
      <div className="rounded-2xl bg-slate-950 text-slate-100 p-6 sm:p-8 border border-slate-800 shadow-xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <Factory className="w-5 h-5 text-indigo-400" />
              <h2 className="text-xl font-bold text-white tracking-tight">
                Ishlab chiqarish tahlili
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Demo rejimi faol
              </span>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Ishlab chiqarish hajmi, bosqichlar, sifat nazorati va xodimlar natijalari.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 rounded-xl bg-slate-900/90 border border-amber-500/30 max-w-2xl mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
            <Database className="w-6 h-6" />
          </div>
          <h3 className="text-base sm:text-lg font-semibold text-white">
            Ishlab chiqarish tahlili faqat «Haqiqiy tizim (Live API)» rejimida ishlaydi
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Ma’lumotlar yaxlitligi qoidalariga muvofiq, ishlab chiqarish bosqichlari, sifat nazorati
            (OTK) va qayta ishlash ko‘rsatkichlari uchun soxta (demo) raqamlar generatsiya
            qilinmaydi. Haqiqiy PostgreSQL bazasidagi ma’lumotlarni ko‘rish uchun «Haqiqiy tizim»
            rejimiga o‘ting.
          </p>
          {typeof onSwitchToLiveMode === 'function' && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onSwitchToLiveMode}
                className="px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors inline-flex items-center gap-2"
              >
                <Wifi className="w-4 h-4" />
                <span>Haqiqiy tizim (Live API) rejimiga ulanish</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Chart calculations
  const maxTrendUnits = useMemo(() => {
    if (trendBuckets.length === 0) return 1;
    return Math.max(
      1,
      ...trendBuckets.map((b) =>
        Math.max(b.totalStageOperationUnits || 0, b.finalStageCompletedQty || 0)
      )
    );
  }, [trendBuckets]);

  const maxStageCompletedQty = useMemo(() => {
    if (stageOutput.length === 0) return 1;
    return Math.max(1, ...stageOutput.map((s) => s.completedQty || 0));
  }, [stageOutput]);

  const maxQualityTrendQty = useMemo(() => {
    if (trendBuckets.length === 0) return 1;
    return Math.max(
      1,
      ...trendBuckets.map((b) =>
        Math.max(b.qualityIssueAffectedQty || 0, b.reworkedQty || 0)
      )
    );
  }, [trendBuckets]);

  return (
    <div className="rounded-2xl bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-7 border border-slate-800 shadow-2xl space-y-6">
      {/* ====================================================================
          A. HEADER
      ==================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/90 pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Factory className="w-4 h-4" />
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              Ishlab chiqarish tahlili
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Haqiqiy tizim (Live API)
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 text-slate-400 border border-slate-800">
              {data?.timezone || 'Asia/Tashkent'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            Ishlab chiqarish hajmi, bosqichlar, sifat nazorati va xodimlar natijalari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>
              Davr:{' '}
              <strong className="text-white font-mono">
                {formatWorkDateUz(data?.appliedFilters?.startDate || committedQuery.startDate)}
              </strong>{' '}
              —{' '}
              <strong className="text-white font-mono">
                {formatWorkDateUz(data?.appliedFilters?.endDate || committedQuery.endDate)}
              </strong>
              {data?.appliedFilters?.daysInPeriod
                ? ` (${data.appliedFilters.daysInPeriod} kun)`
                : ''}
            </span>
          </div>

          {lastUpdatedTime && (
            <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>Yangilandi: {lastUpdatedTime}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchAnalytics(committedQuery)}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          B. FILTER TOOLBAR
      ==================================================================== */}
      <form
        onSubmit={handleApplyFilters}
        className="p-4 sm:p-5 rounded-xl bg-slate-900/90 border border-slate-800/90 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            <span>Tahlil filtrlari (Asia/Tashkent kalendar sanalari)</span>
          </div>
          <span className="text-[11px] text-slate-400">
            Maksimal oraliq: 366 kalendar kun
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* 1. Start Date */}
          <div>
            <label
              htmlFor="pa-start-date"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Boshlanish sanasi (startDate)
            </label>
            <input
              id="pa-start-date"
              type="date"
              value={draftFilters.startDate}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, startDate: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          {/* 2. End Date */}
          <div>
            <label
              htmlFor="pa-end-date"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Tugash sanasi (endDate)
            </label>
            <input
              id="pa-end-date"
              type="date"
              value={draftFilters.endDate}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, endDate: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          {/* 3. Production Stage */}
          <div>
            <label
              htmlFor="pa-stage-id"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Ishlab chiqarish bosqichi (stageId)
            </label>
            <select
              id="pa-stage-id"
              value={draftFilters.stageId}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, stageId: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Barcha bosqichlar</option>
              {stageOptions.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.nameUz} ({st.code}){!st.isActive ? ' [Tarixiy/Nofaol]' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Workshop Position */}
          <div>
            <label
              htmlFor="pa-position"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Lavozim (position)
            </label>
            <select
              id="pa-position"
              value={draftFilters.position}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, position: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Barcha lavozimlar</option>
              {POSITION_OPTIONS.map((pos) => (
                <option key={pos.value} value={pos.value}>
                  {pos.labelUz}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Employee */}
          <div>
            <label
              htmlFor="pa-employee-id"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Xodim (employeeId)
            </label>
            <select
              id="pa-employee-id"
              value={draftFilters.employeeId}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, employeeId: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">
                {employeeOptions.length > 0
                  ? 'Barcha xodimlar'
                  : 'Barcha xodimlar (ro‘yxat yuklanmoqda)'}
              </option>
              {employeeOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} {emp.employeeCode ? `(${emp.employeeCode})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 6. Grouping */}
          <div>
            <label
              htmlFor="pa-group-by"
              className="block text-[11px] font-medium text-slate-300 mb-1"
            >
              Guruhlash (groupBy)
            </label>
            <select
              id="pa-group-by"
              value={draftFilters.groupBy}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, groupBy: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="day">Kunlik (day)</option>
              <option value="month">Oylik (month)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <span>Sahifa hajmi (pageSize):</span>
            <select
              aria-label="Sahifadagi qatorlar soni"
              value={draftFilters.pageSize}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, pageSize: Number(e.target.value) }))
              }
              className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white font-mono"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={loading}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Filtrlarni tozalash</span>
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Filtrlarni qo‘llash</span>
            </button>
          </div>
        </div>
      </form>

      {/* ====================================================================
          ERROR BANNER
      ==================================================================== */}
      {errorUz && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-red-300">
                Xatolik yuz berdi {errorCode ? `(${errorCode})` : ''}
              </div>
              <p className="text-xs sm:text-sm text-red-100 leading-relaxed">{errorUz}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchAnalytics(committedQuery)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 shrink-0 self-start sm:self-center"
          >
            Qayta urinish
          </button>
        </div>
      )}

      {/* ====================================================================
          INITIAL LOADING SKELETON
      ==================================================================== */}
      {loading && !data && (
        <div className="space-y-4 py-6" aria-busy="true">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-slate-900/90 border border-slate-800 p-4 animate-pulse flex flex-col justify-between"
              >
                <div className="h-3 w-24 bg-slate-800 rounded" />
                <div className="h-6 w-16 bg-slate-800 rounded" />
                <div className="h-2.5 w-32 bg-slate-800/70 rounded" />
              </div>
            ))}
          </div>
          <div className="h-64 rounded-xl bg-slate-900/90 border border-slate-800 animate-pulse p-6 flex items-center justify-center text-xs text-slate-400">
            Ishlab chiqarish tahlili ma’lumotlari yuklanmoqda...
          </div>
        </div>
      )}

      {/* ====================================================================
          MAIN CONTENT (WHEN DATA IS LOADED)
      ==================================================================== */}
      {data && overview && (
        <>
          {/* ================================================================
              C. MAIN KPI CARDS (7 CARDS)
          ================================================================ */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
              {/* KPI 1: Yakuniy mahsulot */}
              <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/30 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-emerald-300">Yakuniy mahsulot</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-white font-mono tracking-tight">
                    {formatNumber(overview.finalStageCompletedQty)}
                  </div>
                  <div className="text-[11px] text-emerald-300/90 mt-0.5 leading-snug">
                    {overview.finalStageLabelUz ||
                      'Tayyor mahsulot bosqichida qayd etilgan miqdor'}
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  Faqat isFinalStage = true bosqichlar
                </div>
              </div>

              {/* KPI 2: Bosqichlar operatsiyalari */}
              <div
                className="p-4 rounded-xl bg-slate-900 border border-indigo-500/30 flex flex-col justify-between"
                title={overview.totalStageOperationWarningUz}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-indigo-300">
                    Bosqichlar operatsiyalari
                  </span>
                  <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-white font-mono tracking-tight">
                    {formatNumber(overview.totalStageOperationUnits)}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {formatNumber(overview.totalOutputRecordsCount)} ta qayd ({formatNumber(overview.distinctEmployeesWithOutputCount)} xodim)
                  </div>
                </div>
                <div className="text-[10px] text-amber-300/90 leading-snug">
                  Tayyor kiyimlar soniga teng emas (oraliq bosqichlar yig‘indisi)
                </div>
              </div>

              {/* KPI 3: Faol bosqichlar */}
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">Faol bosqichlar</span>
                  <Factory className="w-4 h-4 text-blue-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-white font-mono tracking-tight">
                    {formatNumber(overview.activeStagesCount)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Tarixiy nofaol faollik:{' '}
                    <strong className="text-slate-200 font-mono">
                      {formatNumber(overview.inactiveStagesWithHistoricalActivityCount)}
                    </strong>
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  Bazadagi haqiqiy ishlab chiqarish bosqichlari
                </div>
              </div>

              {/* KPI 4: Davrdagi topshiriqlar */}
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">
                    Davrdagi topshiriqlar
                  </span>
                  <Briefcase className="w-4 h-4 text-sky-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-white font-mono tracking-tight">
                    {formatNumber(overview.periodAssignmentsCount)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Tanlangan davrda berilgan
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  ProductionAssignment.assignedDate
                </div>
              </div>

              {/* KPI 5: Muddati o'tgan ochiq topshiriqlar */}
              <div className="p-4 rounded-xl bg-slate-900 border border-amber-500/30 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-amber-300">
                    Muddati o‘tgan ochiq topshiriqlar
                  </span>
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-amber-300 font-mono tracking-tight">
                    {formatNumber(overview.currentActiveOverdueBacklogCount)}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Joriy ochiq yuklama (backlog)
                  </div>
                </div>
                <div className="text-[10px] text-amber-300/80">
                  Davrdan oldin berilganlarni ham o‘z ichiga oladi
                </div>
              </div>

              {/* KPI 6: Sifat muammolari */}
              <div className="p-4 rounded-xl bg-slate-900 border border-red-500/30 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-red-300">Sifat muammolari</span>
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-red-300 font-mono tracking-tight">
                    {formatNumber(overview.periodQualityAffectedQty)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Nuqsonli birliklar (affectedQty)
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  Ishlab chiqarishdan chegirilmaydi
                </div>
              </div>

              {/* KPI 7: Qayta ishlash */}
              <div className="p-4 rounded-xl bg-slate-900 border border-orange-500/30 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-orange-300">Qayta ishlash</span>
                  <RotateCcw className="w-4 h-4 text-orange-400 shrink-0" />
                </div>
                <div className="my-2">
                  <div className="text-2xl font-bold text-orange-300 font-mono tracking-tight">
                    {formatNumber(overview.periodReworkedQty)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Qayta ishlangan (reworkedQty)
                  </div>
                </div>
                <div className="text-[10px] text-slate-400">
                  ReworkRecord.createdAt bo‘yicha
                </div>
              </div>
            </div>

            {/* Mandatory Warning Note for Stage Operations vs Finished Garments */}
            <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-xs text-indigo-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold text-white">Muhim metodologik eslatma:</strong>{' '}
                {overview.totalStageOperationWarningUz}{' '}
                {finalStageOutput?.disclaimerUz}
              </div>
            </div>
          </div>

          {/* ================================================================
              7. DATA VISUALIZATION (3 NATIVE SVG/CSS CHARTS)
          ================================================================ */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* CHART 1: Ishlab chiqarish dinamikasi */}
            <div className="lg:col-span-7 p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    1. Ishlab chiqarish dinamikasi ({data.productionTrends?.groupBy === 'month' ? 'Oylik' : 'Kunlik'})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Yakuniy bosqich miqdori va barcha bosqich operatsiyalari alohida ko‘rsatilgan
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                    Yakuniy mahsulot (isFinalStage)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-indigo-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
                    Bosqich operatsiyalari (jami)
                  </span>
                </div>
              </div>

              {trendBuckets.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Tanlangan davr uchun dinamika ma’lumotlari mavjud emas.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-x-auto pb-2">
                    <svg
                      viewBox={`0 0 ${Math.max(480, trendBuckets.length * 44)} 210`}
                      className="w-full h-52 min-w-[460px]"
                      role="img"
                      aria-label="Ishlab chiqarish dinamikasi grafigi"
                    >
                      {/* Horizontal grid lines */}
                      {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                        const y = 20 + ratio * 150;
                        const val = Math.round(maxTrendUnits * (1 - ratio));
                        return (
                          <g key={idx}>
                            <line
                              x1="42"
                              y1={y}
                              x2={Math.max(465, trendBuckets.length * 44 - 10)}
                              y2={y}
                              stroke="#1e293b"
                              strokeDasharray="3 3"
                            />
                            <text
                              x="36"
                              y={y + 4}
                              textAnchor="end"
                              className="fill-slate-500 text-[10px] font-mono"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      {trendBuckets.map((bucket, idx) => {
                        const groupX = 52 + idx * 38;
                        const opsHeight = Math.round(
                          ((bucket.totalStageOperationUnits || 0) / maxTrendUnits) * 150
                        );
                        const finalHeight = Math.round(
                          ((bucket.finalStageCompletedQty || 0) / maxTrendUnits) * 150
                        );
                        const opsY = 170 - opsHeight;
                        const finalY = 170 - finalHeight;

                        return (
                          <g key={bucket.periodKey}>
                            <title>
                              {`${bucket.labelUz} (${bucket.startDate}): Yakuniy mahsulot = ${bucket.finalStageCompletedQty}, Bosqich operatsiyalari = ${bucket.totalStageOperationUnits}`}
                            </title>
                            {/* Total Stage Operation Units Bar */}
                            <rect
                              x={groupX}
                              y={opsY}
                              width="12"
                              height={Math.max(2, opsHeight)}
                              rx="2"
                              className="fill-indigo-500/85 hover:fill-indigo-400 transition-colors"
                            />
                            {/* Final Stage Completed Qty Bar */}
                            <rect
                              x={groupX + 14}
                              y={finalY}
                              width="12"
                              height={Math.max(2, finalHeight)}
                              rx="2"
                              className="fill-emerald-500 hover:fill-emerald-400 transition-colors"
                            />
                            <text
                              x={groupX + 13}
                              y="190"
                              textAnchor="middle"
                              className="fill-slate-400 text-[9px] font-mono"
                            >
                              {bucket.labelUz}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </div>

            {/* CHART 2: Bosqichlar bo'yicha ishlab chiqarish */}
            <div className="lg:col-span-5 p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between space-y-4">
              <div className="border-b border-slate-800 pb-3">
                <h3 className="text-sm font-semibold text-white">
                  2. Bosqichlar bo‘yicha ishlab chiqarish
                </h3>
                <p className="text-xs text-slate-400">
                  Faol va tarixiy bosqichlarda bajarilgan operatsiyalar miqdori
                </p>
              </div>

              {stageOutput.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Bosqichlar bo‘yicha ma’lumot topilmadi.
                </div>
              ) : (
                <div className="space-y-3 my-auto">
                  {stageOutput.map((st) => {
                    const widthPct = Math.round(
                      ((st.completedQty || 0) / maxStageCompletedQty) * 100
                    );
                    return (
                      <div key={st.stageId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-white">{st.stageNameUz}</span>
                            <span className="text-[11px] font-mono text-slate-400">
                              ({st.stageCode})
                            </span>
                            {st.isFinalStage && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Yakuniy bosqich
                              </span>
                            )}
                            {!st.isActive && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Tarixiy (Nofaol)
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-bold text-white">
                            {formatNumber(st.completedQty)} dona
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              !st.isActive
                                ? 'bg-amber-500'
                                : st.isFinalStage
                                ? 'bg-emerald-500'
                                : 'bg-indigo-500'
                            }`}
                            style={{ width: `${Math.max(widthPct, st.completedQty > 0 ? 4 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <ScopeBadge filterScope={data.appliedFilters?.sectionFilterScopeMatrix?.stageOutput} />
            </div>
          </div>

          {/* CHART 3: Sifat va qayta ishlash vizualizatsiyasi */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  3. Sifat muammolari va qayta ishlash tahlili (Grafik ko‘rinishi)
                </h3>
                <p className="text-xs text-slate-400">
                  Jiddiylik darajasi (MINOR, MAJOR, CRITICAL) va davrlar kesimida nuqson hamda qayta ishlash miqdorlari
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-red-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  Sifat muammosi (affectedQty)
                </span>
                <span className="inline-flex items-center gap-1.5 text-orange-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-orange-400" />
                  Qayta ishlash (reworkedQty)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Severity Bars (MINOR, MAJOR, CRITICAL) */}
              <div className="lg:col-span-5 space-y-3">
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Nuqson jiddiyligi bo‘yicha (DefectSeverity)
                </div>
                {['MINOR', 'MAJOR', 'CRITICAL'].map((sevKey) => {
                  const found = (qualityAndRework?.qualityIssues?.bySeverity || []).find(
                    (s) => s.severity === sevKey
                  );
                  const issuesCount = found?.issuesCount || 0;
                  const affectedQty = found?.affectedQty || 0;
                  const totalAff = Math.max(
                    1,
                    qualityAndRework?.qualityIssues?.totalAffectedQty || 1
                  );
                  const pct = Math.round((affectedQty / totalAff) * 100);
                  const meta = SEVERITY_META[sevKey];

                  return (
                    <div
                      key={sevKey}
                      className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.labelUz}
                        </span>
                        <span className="font-mono text-white font-semibold">
                          {formatNumber(affectedQty)} dona ({formatNumber(issuesCount)} ta holat)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${meta.barClass}`}
                          style={{ width: `${Math.max(pct, affectedQty > 0 ? 5 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Quality vs Rework Trend SVG */}
              <div className="lg:col-span-7 overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(440, trendBuckets.length * 42)} 175`}
                  className="w-full h-44 min-w-[420px]"
                  role="img"
                  aria-label="Sifat muammolari va qayta ishlash dinamikasi"
                >
                  {[0, 0.5, 1].map((ratio, idx) => {
                    const y = 18 + ratio * 120;
                    const val = Math.round(maxQualityTrendQty * (1 - ratio));
                    return (
                      <g key={idx}>
                        <line
                          x1="38"
                          y1={y}
                          x2={Math.max(425, trendBuckets.length * 42 - 10)}
                          y2={y}
                          stroke="#1e293b"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="32"
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {trendBuckets.map((bucket, idx) => {
                    const groupX = 48 + idx * 36;
                    const qHeight = Math.round(
                      ((bucket.qualityIssueAffectedQty || 0) / maxQualityTrendQty) * 120
                    );
                    const rHeight = Math.round(
                      ((bucket.reworkedQty || 0) / maxQualityTrendQty) * 120
                    );
                    return (
                      <g key={bucket.periodKey}>
                        <title>
                          {`${bucket.labelUz}: Sifat muammosi = ${bucket.qualityIssueAffectedQty}, Qayta ishlash = ${bucket.reworkedQty}`}
                        </title>
                        <rect
                          x={groupX}
                          y={138 - qHeight}
                          width="11"
                          height={Math.max(2, qHeight)}
                          rx="2"
                          className="fill-red-500/85"
                        />
                        <rect
                          x={groupX + 13}
                          y={138 - rHeight}
                          width="11"
                          height={Math.max(2, rHeight)}
                          rx="2"
                          className="fill-orange-400"
                        />
                        <text
                          x={groupX + 12}
                          y="156"
                          textAnchor="middle"
                          className="fill-slate-400 text-[9px] font-mono"
                        >
                          {bucket.labelUz}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* ================================================================
              8. PRODUCTION STAGES TABLE (BOSQICHLAR JADVALI)
          ================================================================ */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Ishlab chiqarish bosqichlari jadvali (sequenceOrder tartibida)
                </h3>
                <p className="text-xs text-slate-400">
                  Faol va tarixiy nofaol bosqichlar o‘zining asl nomi hamda yakuniy bosqich belgisi bilan saqlanadi
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">
                Jami bosqichlar: {stageOutput.length} ta
              </span>
            </div>

            {stageOutput.length === 0 ? (
              <div className="p-8 rounded-lg bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                Tanlangan filtrlar bo‘yicha bosqich ma’lumotlari topilmadi.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
                      <th className="py-3 px-4 font-semibold">#</th>
                      <th className="py-3 px-4 font-semibold">Bosqich nomi</th>
                      <th className="py-3 px-4 font-semibold">Stage code</th>
                      <th className="py-3 px-4 font-semibold">Holat (Faol / Tarixiy)</th>
                      <th className="py-3 px-4 font-semibold">Yakuniy bosqich belgisi</th>
                      <th className="py-3 px-4 font-semibold text-right">Bajarilgan miqdor</th>
                      <th className="py-3 px-4 font-semibold text-right">Qaydlar soni</th>
                      <th className="py-3 px-4 font-semibold text-right">Xodimlar soni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {stageOutput.map((st) => (
                      <tr
                        key={st.stageId}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-slate-400">
                          {st.sequenceOrder}
                        </td>
                        <td className="py-3 px-4 font-semibold text-white">
                          {st.stageNameUz}
                        </td>
                        <td className="py-3 px-4 font-mono text-indigo-300">
                          {st.stageCode}
                        </td>
                        <td className="py-3 px-4">
                          {st.isActive ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Faol
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Tarixiy (Nofaol)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {st.isFinalStage ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">
                              <CheckCircle2 className="w-3 h-3" />
                              Yakuniy bosqich (Tayyor mahsulot)
                            </span>
                          ) : (
                            <span className="text-slate-400">Oraliq bosqich</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-white">
                          {formatNumber(st.completedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300">
                          {formatNumber(st.outputRecordsCount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300">
                          {formatNumber(st.distinctEmployeesCount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ================================================================
              9. ASSIGNMENT PROGRESS (2 CLEARLY SEPARATED SECTIONS)
          ================================================================ */}
          {assignmentProgress && (
            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-5">
              <div className="border-b border-slate-800 pb-3">
                <h3 className="text-base font-semibold text-white">
                  {assignmentProgress.labelUz}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {assignmentProgress.separationNoteUz}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Subsection A: Tanlangan davrda berilgan topshiriqlar */}
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                        A. Davr topshiriqlari
                      </span>
                      <h4 className="text-sm font-bold text-white">
                        {assignmentProgress.periodAssigned?.labelUz ||
                          'Tanlangan davrda berilgan topshiriqlar'}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 font-mono text-[11px] border border-slate-800">
                      {assignmentProgress.periodAssigned?.dateBasis}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Jami topshiriq</div>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">
                        {formatNumber(assignmentProgress.periodAssigned?.totalAssignmentsCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Biriktirilgan miqdor</div>
                      <div className="text-lg font-bold font-mono text-sky-300 mt-0.5">
                        {formatNumber(assignmentProgress.periodAssigned?.totalAssignedQty)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Bajarilgan miqdor</div>
                      <div className="text-lg font-bold font-mono text-emerald-300 mt-0.5">
                        {formatNumber(
                          assignmentProgress.periodAssigned?.totalAssignmentCompletedQty
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Qolgan faol miqdor</div>
                      <div className="text-lg font-bold font-mono text-amber-300 mt-0.5">
                        {formatNumber(assignmentProgress.periodAssigned?.activeRemainingQty)}
                      </div>
                    </div>
                  </div>

                  {/* Status breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {Object.entries(ASSIGNMENT_STATUS_LABELS_UZ).map(([statusKey, labelUz]) => (
                      <div
                        key={statusKey}
                        className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800/80 flex items-center justify-between"
                      >
                        <span className="text-slate-400">{labelUz}:</span>
                        <strong className="font-mono text-white">
                          {formatNumber(
                            assignmentProgress.periodAssigned?.byStatus?.[statusKey] || 0
                          )}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 flex items-center justify-between text-xs">
                    <span className="text-amber-200">
                      {assignmentProgress.periodAssigned?.overdueFromPeriodAssignedLabelUz ||
                        'Tanlangan davrda berilgan va hozirda muddati o‘tgan topshiriqlar'}
                      :
                    </span>
                    <strong className="font-mono text-sm text-amber-300 font-bold">
                      {formatNumber(
                        assignmentProgress.periodAssigned?.overdueFromPeriodAssignedCount
                      )}{' '}
                      ta
                    </strong>
                  </div>
                </div>

                {/* Subsection B: Joriy muddati o'tgan ochiq topshiriqlar (Backlog) */}
                <div className="p-4 rounded-xl bg-amber-950/15 border border-amber-500/30 space-y-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2.5">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                          B. Umumiy muddati o‘tgan yuklama (Backlog)
                        </span>
                        <h4 className="text-sm font-bold text-white">
                          {assignmentProgress.currentActiveOverdueBacklog?.labelUz ||
                            'Joriy muddati o‘tgan barcha ochiq topshiriqlar'}
                        </h4>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-500/40">
                        Davrdan oldingilarni ham qamrab oladi
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 rounded-lg bg-slate-950/90 border border-amber-500/30">
                        <div className="text-[11px] text-amber-200/80">Muddati o‘tgan soni</div>
                        <div className="text-lg font-bold font-mono text-amber-300 mt-0.5">
                          {formatNumber(
                            assignmentProgress.currentActiveOverdueBacklog
                              ?.overdueActiveAssignmentsCount
                          )}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-950/90 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Biriktirilgan miqdor</div>
                        <div className="text-lg font-bold font-mono text-white mt-0.5">
                          {formatNumber(
                            assignmentProgress.currentActiveOverdueBacklog?.overdueAssignedQty
                          )}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-950/90 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Shundan bajarilgan</div>
                        <div className="text-lg font-bold font-mono text-emerald-300 mt-0.5">
                          {formatNumber(
                            assignmentProgress.currentActiveOverdueBacklog?.overdueCompletedQty
                          )}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-950/90 border border-red-500/30">
                        <div className="text-[11px] text-red-300">Qolgan qarzdorlik</div>
                        <div className="text-lg font-bold font-mono text-red-300 mt-0.5">
                          {formatNumber(
                            assignmentProgress.currentActiveOverdueBacklog?.overdueRemainingQty
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-950/90 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                    <strong className="text-amber-300">Farqi:</strong> «A» bo‘limi faqat tanlangan
                    sana oralig‘ida berilgan topshiriqlarni ko‘rsatsa, «B» bo‘limi qachon
                    berilganidan qat’i nazar muddati o‘tib ketgan va hali yopilmagan (`ASSIGNED`
                    yoki `IN_PROGRESS`) barcha topshiriqlarni ko‘rsatadi.
                  </div>
                </div>
              </div>

              <ScopeBadge filterScope={assignmentProgress.filterScope} />
            </div>
          )}

          {/* ================================================================
              10. QUALITY CONTROL (QC) AND REWORK SECTION
          ================================================================ */}
          {qualityAndRework && (
            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-5">
              <div className="border-b border-slate-800 pb-3">
                <h3 className="text-base font-semibold text-white">
                  {qualityAndRework.labelUz}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {qualityAndRework.separationNoteUz}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Quality Issues Subsection */}
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <h4 className="text-sm font-bold text-red-300 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-400" />
                      <span>Sifat nazorati (QualityIssue) ko‘rsatkichlari</span>
                    </h4>
                    <span className="text-[11px] font-mono text-slate-400">
                      {qualityAndRework.qualityIssues?.dateFieldUsed}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Jami holatlar</div>
                      <div className="text-lg font-bold font-mono text-white mt-0.5">
                        {formatNumber(qualityAndRework.qualityIssues?.totalIssuesCount)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-red-500/30">
                      <div className="text-[11px] text-red-300">Nuqsonli miqdor</div>
                      <div className="text-lg font-bold font-mono text-red-300 mt-0.5">
                        {formatNumber(qualityAndRework.qualityIssues?.totalAffectedQty)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-amber-500/30">
                      <div className="text-[11px] text-amber-300">Qayta ishlash talab</div>
                      <div className="text-lg font-bold font-mono text-amber-300 mt-0.5">
                        {formatNumber(qualityAndRework.qualityIssues?.requiresReworkAffectedQty)}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          ({formatNumber(qualityAndRework.qualityIssues?.requiresReworkIssuesCount)} ta)
                        </span>
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Yaroqsiz (Brak / Scrap)</div>
                      <div className="text-lg font-bold font-mono text-rose-400 mt-0.5">
                        {formatNumber(qualityAndRework.qualityIssues?.scrappedAffectedQty)}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          ({formatNumber(qualityAndRework.qualityIssues?.scrappedIssuesCount)} ta)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quality Issues grouped by Stage */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-300">
                      Bosqichlar kesimida sifat muammolari:
                    </div>
                    {(qualityAndRework.qualityIssues?.byStage || []).length === 0 ? (
                      <div className="p-3 rounded-lg bg-slate-900 text-xs text-slate-400">
                        Tanlangan davrda sifat muammolari qayd etilmagan.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-800">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                            <tr>
                              <th className="py-2 px-3">Bosqich</th>
                              <th className="py-2 px-3 text-right">Holatlar</th>
                              <th className="py-2 px-3 text-right">Nuqsonli miqdor</th>
                              <th className="py-2 px-3 text-right">Yaroqsiz (Scrap)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800">
                            {qualityAndRework.qualityIssues.byStage.map((st) => (
                              <tr key={st.stageId}>
                                <td className="py-2 px-3 font-medium text-white">
                                  {st.stageNameUz}{' '}
                                  <span className="text-slate-400 font-mono">
                                    ({st.stageCode})
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-slate-300">
                                  {formatNumber(st.issuesCount)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-red-300">
                                  {formatNumber(st.affectedQty)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-rose-300">
                                  {formatNumber(st.scrappedQty)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <ScopeBadge filterScope={qualityAndRework.qualityIssues?.filterScope} />
                </div>

                {/* Rework Subsection */}
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-4 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <h4 className="text-sm font-bold text-orange-300 flex items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-orange-400" />
                        <span>Qayta ishlash (ReworkRecord) ko‘rsatkichlari</span>
                      </h4>
                      <span className="text-[11px] font-mono text-slate-400">
                        {qualityAndRework.rework?.stageRelationUsed}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Jami qayta ishlash qaydi</div>
                        <div className="text-lg font-bold font-mono text-white mt-0.5">
                          {formatNumber(qualityAndRework.rework?.totalReworkRecordsCount)}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-orange-500/30">
                        <div className="text-[11px] text-orange-300">Jami qayta ishlangan miqdor</div>
                        <div className="text-lg font-bold font-mono text-orange-300 mt-0.5">
                          {formatNumber(qualityAndRework.rework?.totalReworkedQty)}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-emerald-500/30">
                        <div className="text-[11px] text-emerald-300">Hal etilgan (Resolved)</div>
                        <div className="text-lg font-bold font-mono text-emerald-300 mt-0.5">
                          {formatNumber(qualityAndRework.rework?.resolvedReworkedQty)} dona{' '}
                          <span className="text-xs font-normal text-slate-400">
                            ({formatNumber(qualityAndRework.rework?.resolvedRecordsCount)} ta)
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-300">
                        Hal etilmagan (Unresolved) qayta ishlash miqdori va yozuvlari:
                      </span>
                      <span className="font-mono font-bold text-amber-300">
                        {formatNumber(qualityAndRework.rework?.unresolvedReworkedQty)} dona (
                        {formatNumber(qualityAndRework.rework?.unresolvedRecordsCount)} ta qayd)
                      </span>
                    </div>
                  </div>

                  <ScopeBadge filterScope={qualityAndRework.rework?.filterScope} />
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              11. EMPLOYEE OUTPUT AND PRODUCTIVITY (GROUPED STRICTLY BY POSITION)
          ================================================================ */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-400" />
                  <span>Lavozimlar kesimida xodimlar natijalari (WorkshopPosition)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Xodimlar faqat o‘z lavozimi doirasida alifbo tartibida ko‘rsatiladi; turli
                  lavozimlar o‘zaro taqqoslanmaydi va avtomatik reyting tuzilmaydi.
                </p>
              </div>
            </div>

            {employeeGroups.length === 0 ? (
              <div className="p-8 rounded-lg bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                Tanlangan filtrlar bo‘yicha xodimlar ma’lumotlari topilmadi.
              </div>
            ) : (
              <div className="space-y-6">
                {employeeGroups.map((group) => (
                  <div
                    key={group.position}
                    className="rounded-xl bg-slate-950/80 border border-slate-800 overflow-hidden space-y-3 p-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                          {group.positionLabelUz} ({group.position})
                        </span>
                        <span className="text-xs text-slate-400">
                          Xodimlar soni:{' '}
                          <strong className="text-white font-mono">
                            {formatNumber(group.employeesCount)}
                          </strong>
                        </span>
                      </div>
                      <div className="text-xs text-slate-300">
                        Lavozim bo‘yicha jami bosqich operatsiyalari:{' '}
                        <strong className="font-mono text-white">
                          {formatNumber(group.totalPositionStageOperationUnits)}
                        </strong>
                      </div>
                    </div>

                    {/* Mandatory Normalization Disclaimer Banner */}
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                      <div>
                        <strong className="text-indigo-300">Me’yorlash qoidasi:</strong>{' '}
                        {group.normalizationDisclaimerUz}
                      </div>
                      <div className="text-slate-400 font-mono text-[10px]">
                        Formula: {group.normalizationFormulaUz} | {group.comparisonRuleUz}
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 text-[11px]">
                            <th className="py-2.5 px-3 font-semibold">Xodim (F.I.Sh / Kod)</th>
                            <th className="py-2.5 px-3 font-semibold">Holati</th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Qayd etilgan kelish kunlari (PRESENT+LATE)
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Bosqich operatsiyalari
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Kelish kuniga o‘rtacha operatsiya
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Yakuniy bosqich miqdori
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Topshiriqlar (Bajarildi / Biriktirildi)
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Qayta ishlash (Rework)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {(group.employees || []).map((emp) => (
                            <tr
                              key={emp.employeeId}
                              className="hover:bg-slate-900/60 transition-colors"
                            >
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-white">{emp.fullName}</div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {emp.employeeCode} • {emp.positionLabelUz}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                {emp.employmentStatus === 'ACTIVE' ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    Faol
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                                    {emp.employmentStatus}
                                  </span>
                                )}
                              </td>
                              <td
                                className="py-2.5 px-3 text-right font-mono text-slate-200"
                                title={emp.recordedArrivalDaysLabelUz}
                              >
                                {formatNumber(emp.recordedArrivalDays)} kun
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                {formatNumber(emp.totalStageOperationUnits)}{' '}
                                <span className="text-[10px] font-normal text-slate-400">
                                  ({formatNumber(emp.outputRecordsCount)} qayd)
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                {emp.avgStageUnitsPerArrivalDay === null ||
                                emp.avgStageUnitsPerArrivalDay === undefined ||
                                Number.isNaN(Number(emp.avgStageUnitsPerArrivalDay)) ? (
                                  <span className="text-[11px] font-sans text-amber-300/90 italic">
                                    Ma’lumot yetarli emas
                                  </span>
                                ) : (
                                  <span className="font-semibold text-indigo-300">
                                    {emp.avgStageUnitsPerArrivalDay}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-emerald-300 font-semibold">
                                {formatNumber(emp.finalStageCompletedQty)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                                {formatNumber(
                                  emp.assignmentMetrics?.assignmentCompletedQtyTotal
                                )}{' '}
                                / {formatNumber(emp.assignmentMetrics?.assignedQtyTotal)}{' '}
                                <span className="text-[10px] text-slate-500">
                                  ({formatNumber(emp.assignmentMetrics?.totalAssignmentsCount)} ta)
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-orange-300">
                                {formatNumber(emp.reworkMetrics?.reworkedQtyTotal)} dona{' '}
                                <span className="text-[10px] text-slate-400">
                                  ({formatNumber(emp.reworkMetrics?.reworkRecordsCount)} ta)
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <ScopeBadge
              filterScope={
                data.appliedFilters?.sectionFilterScopeMatrix?.employeeOutputByPosition
              }
            />
          </div>

          {/* ================================================================
              12. CURRENT ORDER SNAPSHOT (GLOBAL WORKSHOP SNAPSHOT)
          ================================================================ */}
          {currentOrderSnapshot && (
            <div className="p-5 rounded-xl bg-slate-900 border border-amber-500/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-white">
                      {currentOrderSnapshot.labelUz}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Butun sex bo‘yicha joriy holat
                    </span>
                  </div>
                  <p className="text-xs text-amber-200/90 mt-1">
                    {currentOrderSnapshot.snapshotWarningUz}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Jami buyurtmalar</div>
                  <div className="text-xl font-bold font-mono text-white mt-1">
                    {formatNumber(currentOrderSnapshot.totalOrdersCount)}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-950 border border-red-500/30">
                  <div className="text-[11px] text-red-300">Muddati o‘tgan ochiq buyurtmalar</div>
                  <div className="text-xl font-bold font-mono text-red-300 mt-1">
                    {formatNumber(currentOrderSnapshot.overdueOpenOrdersCount)}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Rejalashtirilgan (plannedQty)</div>
                  <div className="text-xl font-bold font-mono text-sky-300 mt-1">
                    {formatNumber(
                      currentOrderSnapshot.orderItemsCumulativeTotals?.plannedQty
                    )}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Jarayonda (inProgressQty)</div>
                  <div className="text-xl font-bold font-mono text-indigo-300 mt-1">
                    {formatNumber(
                      currentOrderSnapshot.orderItemsCumulativeTotals?.inProgressQty
                    )}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Bajarilgan (completedQty)</div>
                  <div className="text-xl font-bold font-mono text-emerald-300 mt-1">
                    {formatNumber(
                      currentOrderSnapshot.orderItemsCumulativeTotals?.completedQty
                    )}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Rad etilgan (rejectedQty)</div>
                  <div className="text-xl font-bold font-mono text-rose-300 mt-1">
                    {formatNumber(
                      currentOrderSnapshot.orderItemsCumulativeTotals?.rejectedQty
                    )}
                  </div>
                </div>
              </div>

              {/* Orders by Status */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                {Object.entries(ORDER_STATUS_LABELS_UZ).map(([stKey, stLabel]) => (
                  <div
                    key={stKey}
                    className="px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between"
                  >
                    <span className="text-slate-400">{stLabel}:</span>
                    <strong className="font-mono text-white">
                      {formatNumber(currentOrderSnapshot.ordersByStatus?.[stKey] || 0)}
                    </strong>
                  </div>
                ))}
              </div>

              <ScopeBadge filterScope={currentOrderSnapshot.filterScope} />
            </div>
          )}

          {/* ================================================================
              13. DETAILED PRODUCTION RECORDS (SERVER-SIDE PAGINATED TABLE)
          ================================================================ */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Batafsil ishlab chiqarish qaydlari (Server-side Pagination)
                </h3>
                <p className="text-xs text-slate-400">
                  Bazadan sahifalab olingan ProductionOutput yozuvlari (Toshkent vaqti bilan)
                </p>
              </div>
              <div className="text-xs font-mono text-slate-300">
                Jami yozuvlar: <strong>{formatNumber(paginatedRecords.totalRecords)}</strong> ta |
                Sahifa: <strong>{paginatedRecords.page}</strong> /{' '}
                <strong>{Math.max(1, paginatedRecords.totalPages)}</strong>
              </div>
            </div>

            {(!paginatedRecords.items || paginatedRecords.items.length === 0) ? (
              <div className="p-8 rounded-lg bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                Tanlangan davr va filtrlar bo‘yicha batafsil ishlab chiqarish yozuvlari topilmadi.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
                      <th className="py-3 px-3.5 font-semibold">Sana</th>
                      <th className="py-3 px-3.5 font-semibold">Vaqt</th>
                      <th className="py-3 px-3.5 font-semibold">Xodim</th>
                      <th className="py-3 px-3.5 font-semibold">Lavozim</th>
                      <th className="py-3 px-3.5 font-semibold">Bosqich</th>
                      <th className="py-3 px-3.5 font-semibold">Model</th>
                      <th className="py-3 px-3.5 font-semibold">O‘lcham</th>
                      <th className="py-3 px-3.5 font-semibold text-right">Bajarilgan miqdor</th>
                      <th className="py-3 px-3.5 font-semibold">Izoh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {paginatedRecords.items.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-3.5 font-mono text-slate-200 whitespace-nowrap">
                          {formatWorkDateUz(row.workDate)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-400 whitespace-nowrap">
                          {row.recordedAtTashkentHHMM || '—'}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="font-semibold text-white">{row.employeeFullName}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {row.employeeCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-300">
                          {row.employeePositionLabelUz}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-white">{row.stageNameUz}</span>
                            {row.isFinalStage && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Yakuniy
                              </span>
                            )}
                            {row.isStageActive === false && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Tarixiy
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-200">
                          {row.modelName || '—'}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-300">
                          {row.sizeSpec || '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono font-bold text-white">
                          {formatNumber(row.completedQty)}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-400 max-w-xs truncate">
                          {row.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Server-Side Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-400">
                Har bir sahifada <strong className="text-white">{paginatedRecords.pageSize}</strong>{' '}
                tadan qayd ko‘rsatilmoqda (jami{' '}
                <strong className="text-white">
                  {formatNumber(paginatedRecords.totalRecords)}
                </strong>{' '}
                ta).
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading || paginatedRecords.page <= 1}
                  onClick={() => handlePageChange(paginatedRecords.page - 1)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Oldingi</span>
                </button>
                <span className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200">
                  {paginatedRecords.page} / {Math.max(1, paginatedRecords.totalPages)}
                </span>
                <button
                  type="button"
                  disabled={
                    loading ||
                    paginatedRecords.totalPages === 0 ||
                    paginatedRecords.page >= paginatedRecords.totalPages
                  }
                  onClick={() => handlePageChange(paginatedRecords.page + 1)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <span>Keyingi</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}