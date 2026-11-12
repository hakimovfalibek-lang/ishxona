import LambertiAnalyticsPanel from './LambertiAnalyticsPanel.jsx';
import LambertiProductionAnalyticsPanel from './LambertiProductionAnalyticsPanel.jsx';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Bell,
  FileBarChart,
  Settings,
  Search,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Edit3,
  Download,
  RotateCcw,
  Menu,
  X,
  ChevronRight,
  UserCheck,
  LogOut,
  Check,
  Info,
  SlidersHorizontal,
  ArrowUpRight,
  Calendar,
  Briefcase,
  ShieldAlert,
  HelpCircle,
  Server,
  Wifi,
  WifiOff,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
  Database,
  Factory
} from 'lucide-react';

// ============================================================================
// 1. INTEGRATED FRONTEND SDK & API CONTRACT MAPPERS (Phase 1.2 / 1.3 Contract)
// Single-File Mandate: Implemented directly inside LambertiOS.jsx because
// Canvas executes a single self-contained React module.
// ============================================================================

const POSITION_TO_UZBEK = {
  SUPERVISOR: 'Sex nazoratchisi',
  CUTTER: 'Bichuvchi',
  TAILOR: 'Tikuvchi',
  PRESSER: 'Dazmolchi',
  QUALITY_QC: 'Sifat nazoratchisi',
  HELPER: 'Yordamchi',
};

const UZBEK_TO_POSITION = {
  'Sex nazoratchisi': 'SUPERVISOR',
  Bichuvchi: 'CUTTER',
  Tikuvchi: 'TAILOR',
  Dazmolchi: 'PRESSER',
  'Sifat nazoratchisi': 'QUALITY_QC',
  Yordamchi: 'HELPER',
};

const ATTENDANCE_STATUS_TO_UZBEK = {
  UNRECORDED: 'Belgilanmagan',
  PRESENT: 'Kelgan',
  LATE: 'Kechikkan',
  CONFIRMED_ABSENT: 'Kelmagan',
  ON_APPROVED_LEAVE: 'Ruxsatda',
  SCHEDULED_DAY_OFF: 'Dam olish kuni',
};

const UZBEK_TO_ATTENDANCE_STATUS = {
  Belgilanmagan: 'UNRECORDED',
  Kelgan: 'PRESENT',
  Kechikkan: 'LATE',
  Kelmagan: 'CONFIRMED_ABSENT',
  Ruxsatda: 'ON_APPROVED_LEAVE',
  'Dam olish kuni': 'SCHEDULED_DAY_OFF',
};

const ALERT_TYPE_TO_UZBEK = {
  MISSING_CHECK_IN: 'Kelganligi belgilanmagan',
  MISSING_CHECK_OUT: 'Ketish vaqti belgilanmagan',
  ATTENDANCE_NEEDS_CHECK: 'Davomat yozuvi tekshirilishi kerak',
};

const ALERT_PRIORITY_TO_UZBEK = {
  CRITICAL: 'Yuqori',
  HIGH: 'Yuqori',
  MEDIUM: 'O‘rta',
  LOW: 'Past',
};

function isoToTashkentHHMM(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function tashkentHHMMToIso(workDate, hhmm) {
  return `${workDate}T${hhmm}:00.000+05:00`;
}

class LambertiApiError extends Error {
  constructor(statusCode, errorCode, messageUz) {
    super(messageUz);
    this.name = 'LambertiApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.messageUz = messageUz;
  }
}

/**
 * Typed HTTP Client for Phase 1.2 / 1.3 Fastify Backend.
 * SECURITY RULE: Uses credentials: 'include' (HttpOnly session cookie) and
 * stores CSRF token strictly in RAM (never in localStorage/sessionStorage).
 */
class LambertiApiClient {
  constructor(baseUrl = 'http://localhost:4000', onUnauthorized = null) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.csrfTokenInMemory = null;
    this.onUnauthorized = onUnauthorized;
  }

  setBaseUrl(url) {
    this.baseUrl = (url || 'http://localhost:4000').trim().replace(/\/+$/, '');
  }

  getBaseUrl() {
    return this.baseUrl;
  }

  clearCsrfToken() {
    this.csrfTokenInMemory = null;
  }

  async checkReady() {
    return this.request('GET', '/api/v1/ready');
  }

  async login(username, password) {
    const res = await this.request('POST', '/api/v1/auth/login', { username, password });
    this.csrfTokenInMemory = res.csrfToken || null;
    return res;
  }

  async logout() {
    try {
      return await this.request('POST', '/api/v1/auth/logout', {});
    } finally {
      this.csrfTokenInMemory = null;
    }
  }

  async refreshSession() {
    const res = await this.request('POST', '/api/v1/auth/refresh', {});
    this.csrfTokenInMemory = res.csrfToken || null;
    return res;
  }

  async getMe() {
    return this.request('GET', '/api/v1/auth/me');
  }

  async listWorkSchedules() {
    return this.request('GET', '/api/v1/employees/schedules');
  }

  async listEmployees() {
    return this.request('GET', '/api/v1/employees?page=1&pageSize=100');
  }

  async createEmployee(payload) {
    return this.request('POST', '/api/v1/employees', payload);
  }

  async updateEmployee(employeeId, payload) {
    return this.request('PATCH', `/api/v1/employees/${encodeURIComponent(employeeId)}`, payload);
  }

  async deactivateEmployee(employeeId, payload) {
    return this.request(
      'POST',
      `/api/v1/employees/${encodeURIComponent(employeeId)}/deactivate`,
      payload
    );
  }

  async getDailyAttendance(workDate) {
    const qs = new URLSearchParams({ workDate });
    return this.request('GET', `/api/v1/attendance?${qs.toString()}`);
  }

  async recordArrival(employeeId, payload) {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/arrival`,
      payload
    );
  }

  async recordDeparture(employeeId, payload) {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/departure`,
      payload
    );
  }

  async confirmAbsence(employeeId, payload) {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/confirm-absence`,
      payload
    );
  }

  async correctAttendance(employeeId, payload) {
    return this.request(
      'PATCH',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}`,
      payload
    );
  }

  async listAlerts() {
    return this.request('GET', '/api/v1/alerts?page=1&pageSize=100');
  }

  async resolveAlert(alertId, resolutionNote) {
    return this.request(
      'POST',
      `/api/v1/alerts/${encodeURIComponent(alertId)}/resolve`,
      { resolutionNote }
    );
  }

  async request(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const isMutation = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method.toUpperCase());
    if (isMutation && this.csrfTokenInMemory) {
      headers['X-CSRF-Token'] = this.csrfTokenInMemory;
    }

    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new LambertiApiError(
        0,
        'NETWORK_UNAVAILABLE',
        `Server (${this.baseUrl}) bilan aloqa o‘rnatib bo‘lmadi. Server ishlayotganini va ulanish sozlamalarini tekshiring.`
      );
    }

    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : null;

    if (!response.ok) {
      const isAuthBootstrapPath =
        path === '/api/v1/auth/login' || path === '/api/v1/auth/refresh';
      if (response.status === 401 && this.onUnauthorized && !isAuthBootstrapPath) {
        this.onUnauthorized(payload?.messageUz || 'Sessiya muddati tugadi. Qayta tizimga kiring.');
      }
      throw new LambertiApiError(
        response.status,
        payload?.errorCode || 'HTTP_ERROR',
        payload?.messageUz || `Server xatoligi (${response.status})`
      );
    }

    return payload;
  }
}

// ============================================================================
// 2. INITIAL DEMO DATA (100% PRESERVED FROM ORIGINAL PROTOTYPE)
// ============================================================================
const TODAY = '2026-10-24'; // Shanba, 24-oktabr, 2026-yil
const YESTERDAY = '2026-10-23'; // Juma
const TWO_DAYS_AGO = '2026-10-22'; // Payshanba

const INITIAL_SETTINGS = {
  workshopName: 'Lamberti',
  adminName: 'Administrator',
  adminRole: 'Nazoratchi',
  workStartTime: '08:30',
  workEndTime: '18:00',
  gracePeriodMinutes: 15,
  missingCheckInAlertTime: '09:15',
  missingCheckOutAlertTime: '18:30',
};

const POSITIONS = [
  'Sex nazoratchisi',
  'Bichuvchi',
  'Tikuvchi',
  'Dazmolchi',
  'Sifat nazoratchisi',
  'Yordamchi'
];

const INITIAL_EMPLOYEES = [
  { id: 'emp-1', fullName: 'Rustamov Sardor', position: 'Bichuvchi', phone: '+998 90 123 45 67', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2023-03-15' },
  { id: 'emp-2', fullName: 'Karimova Dilnoza', position: 'Tikuvchi', phone: '+998 90 234 56 78', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2023-05-10' },
  { id: 'emp-3', fullName: 'Aliyev Javohir', position: 'Tikuvchi', phone: '+998 93 345 67 89', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2024-01-20' },
  { id: 'emp-4', fullName: 'Tursunov Bekzod', position: 'Dazmolchi', phone: '+998 94 456 78 90', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2023-11-02' },
  { id: 'emp-5', fullName: 'Nematova Nilufar', position: 'Tikuvchi', phone: '+998 97 567 89 01', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2024-02-14' },
  { id: 'emp-6', fullName: 'Qodirov Jamshid', position: 'Bichuvchi', phone: '+998 99 678 90 12', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2022-09-01' },
  { id: 'emp-7', fullName: 'Yusupova Madina', position: 'Tikuvchi', phone: '+998 90 789 01 23', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2024-04-05' },
  { id: 'emp-8', fullName: 'Xolmatov Aziz', position: 'Yordamchi', phone: '+998 91 890 12 34', status: 'Faol', schedule: 'Du–Ju, 08:30–18:00', dayOff: 'Shanba', hiredDate: '2024-06-12' },
  { id: 'emp-9', fullName: 'Saidova Gulnora', position: 'Sex nazoratchisi', phone: '+998 93 901 23 45', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2021-08-19' },
  { id: 'emp-10', fullName: 'Mirzayev Otabek', position: 'Dazmolchi', phone: '+998 90 012 34 56', status: 'Faol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2023-07-22' },
  { id: 'emp-11', fullName: 'Abdurahmonov Farhod', position: 'Yordamchi', phone: '+998 94 112 23 34', status: 'Nofaol', schedule: 'Du–Sha, 08:30–18:00', dayOff: 'Yakshanba', hiredDate: '2023-01-10' },
];

const INITIAL_ATTENDANCE = {
  [TODAY]: {
    'emp-1': { status: 'Kelgan', checkIn: '08:22', checkOut: '', note: 'Kostyum matolarini bichishda' },
    'emp-2': { status: 'Kelgan', checkIn: '08:25', checkOut: '', note: '' },
    'emp-3': { status: 'Kechikkan', checkIn: '08:54', checkOut: '', note: 'Tirbandlik sababli kechikdi' },
    'emp-4': { status: 'Belgilanmagan', checkIn: '', checkOut: '', note: '' },
    'emp-5': { status: 'Belgilanmagan', checkIn: '', checkOut: '', note: '' },
    'emp-6': { status: 'Kelgan', checkIn: '08:15', checkOut: '17:55', note: 'Buyurtmani tugatib ketdi' },
    'emp-7': { status: 'Ruxsatda', checkIn: '', checkOut: '', note: 'Oilaviy sabab bilan 1 kunga javob olgan' },
    'emp-8': { status: 'Dam olish kuni', checkIn: '', checkOut: '', note: 'Jadval bo‘yicha shanba dam olish kuni' },
    'emp-9': { status: 'Kelgan', checkIn: '08:05', checkOut: '', note: 'Smena boshlig‘i' },
    'emp-10': { status: 'Kechikkan', checkIn: '09:05', checkOut: '', note: 'Ogohlantirildi' },
  },
  [YESTERDAY]: {
    'emp-1': { status: 'Kelgan', checkIn: '08:20', checkOut: '18:05', note: '' },
    'emp-2': { status: 'Kelgan', checkIn: '08:28', checkOut: '18:02', note: '' },
    'emp-3': { status: 'Kelgan', checkIn: '08:30', checkOut: '', note: 'Ketish vaqti yozilmay qolgan' },
    'emp-4': { status: 'Kelgan', checkIn: '08:19', checkOut: '18:10', note: '' },
    'emp-5': { status: 'Kechikkan', checkIn: '08:50', checkOut: '18:15', note: '' },
    'emp-6': { status: 'Kelgan', checkIn: '08:22', checkOut: '18:00', note: '' },
    'emp-7': { status: 'Kelgan', checkIn: '08:29', checkOut: '18:04', note: '' },
    'emp-8': { status: 'Kelmagan', checkIn: '', checkOut: '', note: 'Nazoratchi tomonidan tasdiqlangan' },
    'emp-9': { status: 'Kelgan', checkIn: '08:00', checkOut: '18:30', note: '' },
    'emp-10': { status: 'Kelgan', checkIn: '08:25', checkOut: '', note: 'Kechki smena yakunida belgilanmagan' },
  },
  [TWO_DAYS_AGO]: {
    'emp-1': { status: 'Kelgan', checkIn: '08:24', checkOut: '18:00', note: '' },
    'emp-2': { status: 'Kelgan', checkIn: '08:21', checkOut: '18:00', note: '' },
    'emp-3': { status: 'Kelgan', checkIn: '08:29', checkOut: '18:05', note: '' },
    'emp-4': { status: 'Kelgan', checkIn: '08:25', checkOut: '18:00', note: '' },
    'emp-5': { status: 'Kelgan', checkIn: '08:18', checkOut: '18:02', note: '' },
    'emp-6': { status: 'Kechikkan', checkIn: '08:48', checkOut: '18:10', note: '' },
    'emp-7': { status: 'Kelgan', checkIn: '08:26', checkOut: '18:01', note: '' },
    'emp-8': { status: 'Kelgan', checkIn: '08:20', checkOut: '18:00', note: '' },
    'emp-9': { status: 'Kelgan', checkIn: '08:10', checkOut: '18:20', note: '' },
    'emp-10': { status: 'Kelgan', checkIn: '08:27', checkOut: '18:00', note: '' },
  }
};

const INITIAL_ACTIVITY_LOG = [
  { id: 'act-1', time: '09:05', text: 'Mirzayev Otabek kechikib keldi (09:05)', type: 'warning' },
  { id: 'act-2', time: '08:54', text: 'Aliyev Javohir kechikib keldi (08:54)', type: 'warning' },
  { id: 'act-3', time: '08:25', text: 'Karimova Dilnoza ishga keldi', type: 'success' },
  { id: 'act-4', time: '08:22', text: 'Rustamov Sardor ishga keldi', type: 'success' },
  { id: 'act-5', time: '08:05', text: 'Saidova Gulnora smenani ochdi', type: 'info' },
];

// --- HELPER FUNCTIONS ---
const formatUzbekDate = (dateStr) => {
  const dates = {
    '2026-10-24': '2026-yil 24-oktabr, Shanba',
    '2026-10-23': '2026-yil 23-oktabr, Juma',
    '2026-10-22': '2026-yil 22-oktabr, Payshanba',
  };
  return dates[dateStr] || dateStr;
};

const formatShortUzbekDate = (dateStr) => {
  const dates = {
    '2026-10-24': '24-oktabr (Bugun)',
    '2026-10-23': '23-oktabr (Kecha)',
    '2026-10-22': '22-oktabr',
  };
  return dates[dateStr] || dateStr;
};

const timeToMinutes = (timeStr) => {
  if (!timeStr) return 0;
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
};

export default function LambertiOS() {
  // ==========================================================================
  // OPERATING MODE & LIVE API CONNECTION STATE (Phase 2.0 Hybrid Architecture)
  // ==========================================================================
  // 'demo' = Demo rejimi (local state, fictional data, no login required)
  // 'live' = Haqiqiy tizim (Fastify + PostgreSQL API, requires login & readiness)
  const [operatingMode, setOperatingMode] = useState('demo');
  const [apiBaseUrl, setApiBaseUrl] = useState('http://localhost:4000');

  // Connection verification states: 'unchecked' | 'checking' | 'ready' | 'unreachable'
  const [apiConnectionState, setApiConnectionState] = useState('unchecked');
  const [apiConnectionError, setApiConnectionError] = useState('');

  // Live authentication state (Never stored in localStorage!)
  const [liveUser, setLiveUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Live API Data Stores (Strictly isolated from Demo Stores!)
  const [liveEmployees, setLiveEmployees] = useState([]);
  const [liveAttendance, setLiveAttendance] = useState({});
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [liveSchedules, setLiveSchedules] = useState([]);
  const [liveActivityLog, setLiveActivityLog] = useState([]);
  const [liveDataLoading, setLiveDataLoading] = useState(false);
  const [liveMutationLoading, setLiveMutationLoading] = useState(false);
  const [liveOperationalError, setLiveOperationalError] = useState('');

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Demo Core Data State (Preserved 100% intact)
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [demoEmployees, setDemoEmployees] = useState(INITIAL_EMPLOYEES);
  const [demoAttendance, setDemoAttendance] = useState(INITIAL_ATTENDANCE);
  const [demoActivityLog, setDemoActivityLog] = useState(INITIAL_ACTIVITY_LOG);
  const [demoManuallyResolvedAlerts, setDemoManuallyResolvedAlerts] = useState([]);
  const [liveManuallyResolvedAlerts, setLiveManuallyResolvedAlerts] = useState([]);

  // Page specific states
  const [selectedDate, setSelectedDate] = useState(TODAY);
  const [globalSearch, setGlobalSearch] = useState('');

  // Attendance Filter & Edit Modal
  const [attStatusFilter, setAttStatusFilter] = useState('Barchasi');
  const [attPositionFilter, setAttPositionFilter] = useState('Barchasi');
  const [editingAttendance, setEditingAttendance] = useState(null);

  // Employee Filter & Modal
  const [empSearch, setEmpSearch] = useState('');
  const [empPositionFilter, setEmpPositionFilter] = useState('Barchasi');
  const [empStatusFilter, setEmpStatusFilter] = useState('Faol');
  const [employeeModal, setEmployeeModal] = useState(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(null);
  const [deactivateReason, setDeactivateReason] = useState('Xodim nofaol holatga o‘tkazildi');

  // Alerts Filter
  const [alertFilter, setAlertFilter] = useState('dolzarb');

  // Reports State
  const [reportPeriod, setReportPeriod] = useState('today');

  // Settings Reset Confirmation
  const [confirmResetModal, setConfirmResetModal] = useState(false);

  // Toast helper
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  // Instantiate API Client ref
  const apiClientRef = useRef(null);
  if (!apiClientRef.current) {
    apiClientRef.current = new LambertiApiClient(apiBaseUrl, (expiredMessage) => {
      setLiveUser(null);
      setLoginError(expiredMessage || 'Sessiya muddati tugadi. Iltimos, qayta tizimga kiring.');
      showToast('Sessiya muddati tugadi. Qayta tizimga kiring.', 'error');
    });
  }

  const addActivity = useCallback((text, type = 'info', targetMode = operatingMode) => {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const entry = { id: `act-${Date.now()}-${Math.random()}`, time: `${hours}:${mins}`, text, type };
    if (targetMode === 'live') {
      setLiveActivityLog(prev => [entry, ...prev.slice(0, 14)]);
    } else {
      setDemoActivityLog(prev => [entry, ...prev.slice(0, 14)]);
    }
  }, [operatingMode]);

  // ==========================================================================
  // LIVE API DATA SYNCHRONIZATION & PROBING
  // ==========================================================================
  const loadLiveWorkspaceData = useCallback(async () => {
    const client = apiClientRef.current;
    setLiveDataLoading(true);
    setLiveOperationalError('');
    try {
      const [empRes, schedRes, attToday, attYesterday, attTwoDaysAgo, alertsRes] = await Promise.all([
        client.listEmployees(),
        client.listWorkSchedules().catch(() => ({ items: [] })),
        client.getDailyAttendance(TODAY),
        client.getDailyAttendance(YESTERDAY),
        client.getDailyAttendance(TWO_DAYS_AGO),
        client.listAlerts(),
      ]);

      const mappedEmployees = (empRes.items || []).map(dto => ({
        id: dto.id,
        employeeCode: dto.employeeCode,
        fullName: dto.fullName,
        position: POSITION_TO_UZBEK[dto.position] || 'Tikuvchi',
        phone: dto.phone || '+998 90 —',
        status: dto.employmentStatus === 'INACTIVE' ? 'Nofaol' : 'Faol',
        schedule: dto.workSchedule
          ? `${dto.workSchedule.startTime}–${dto.workSchedule.endTime} (${dto.workSchedule.name})`
          : 'Du–Sha, 08:30–18:00',
        dayOff: dto.workSchedule?.name?.includes('Du–Ju') ? 'Shanba' : 'Yakshanba',
        hiredDate: dto.hiredDate,
        workScheduleId: dto.workSchedule?.id,
      }));

      const mapDailyItems = (items = []) => {
        const dayMap = {};
        items.forEach(item => {
          dayMap[item.employeeId] = {
            status: ATTENDANCE_STATUS_TO_UZBEK[item.effectiveStatus] || 'Belgilanmagan',
            checkIn: isoToTashkentHHMM(item.checkInAt),
            checkOut: isoToTashkentHHMM(item.checkOutAt),
            note: item.note || '',
          };
        });
        return dayMap;
      };

      const mappedAlerts = (alertsRes.items || []).map(a => ({
        id: a.id,
        employeeId: a.employee?.id || null,
        employeeName: a.employee?.fullName || 'Xodim',
        position: a.employee?.position ? (POSITION_TO_UZBEK[a.employee.position] || a.employee.position) : 'Ustaxona',
        date: a.workDate,
        time: settings.missingCheckInAlertTime,
        type: ALERT_TYPE_TO_UZBEK[a.type] || a.titleUz || 'Ogohlantirish',
        explanation: a.explanationUz,
        priority: ALERT_PRIORITY_TO_UZBEK[a.priority] || 'Yuqori',
        resolved: a.resolutionStatus !== 'OPEN',
      }));

      setLiveEmployees(mappedEmployees);
      setLiveSchedules(schedRes.items || []);
      setLiveAttendance({
        [TODAY]: mapDailyItems(attToday.items),
        [YESTERDAY]: mapDailyItems(attYesterday.items),
        [TWO_DAYS_AGO]: mapDailyItems(attTwoDaysAgo.items),
      });
      setLiveAlerts(mappedAlerts);
    } catch (err) {
      const msg = err instanceof LambertiApiError
        ? err.messageUz
        : 'Serverdan ma’lumotlarni yuklashda xatolik yuz berdi.';
      setLiveOperationalError(msg);
      showToast(msg, 'error');
    } finally {
      setLiveDataLoading(false);
    }
  }, [settings.missingCheckInAlertTime, showToast]);

  const switchToLiveModeAndProbe = useCallback(async (customUrl) => {
    const targetUrl = typeof customUrl === 'string' ? customUrl : apiBaseUrl;
    const client = apiClientRef.current;
    client.setBaseUrl(targetUrl);

    setOperatingMode('live');
    setApiConnectionState('checking');
    setApiConnectionError('');
    setLoginError('');
    setLiveOperationalError('');

    try {
      await client.checkReady();
      setApiConnectionState('ready');
    } catch (err) {
      setApiConnectionState('unreachable');
      setApiConnectionError(
        err instanceof LambertiApiError
          ? err.messageUz
          : `Server (${client.getBaseUrl()}) javob bermadi.`
      );
      return;
    }

    // Check if an active HttpOnly cookie session already exists and rotate/restore in-memory CSRF token
    try {
      const refreshed = await client.refreshSession();
      setLiveUser(refreshed.user);
      addActivity(`${refreshed.user.fullName} tizimga ulandi (Haqiqiy tizim)`, 'info', 'live');
      await loadLiveWorkspaceData();
    } catch {
      // 401/403 means no active session yet; show Login form without false session-expired toast
      setLiveUser(null);
    }
  }, [apiBaseUrl, addActivity, loadLiveWorkspaceData]);

  const switchToDemoMode = () => {
    setOperatingMode('demo');
    setLiveOperationalError('');
    setLoginError('');
    showToast('Demo rejimiga o‘tildi. Ma’lumotlar namoyish xotirasidan olinmoqda.', 'info');
  };

  const handleLiveLoginSubmit = async (e) => {
    e.preventDefault();
    const username = loginForm.username.trim();
    const password = loginForm.password;

    if (username.length < 2) {
      setLoginError('Foydalanuvchi nomi kamida 2 ta belgidan iborat bo‘lishi shart.');
      return;
    }
    if (password.length < 6) {
      setLoginError('Parol kamida 6 ta belgidan iborat bo‘lishi shart.');
      return;
    }

    setLoginLoading(true);
    setLoginError('');
    try {
      const client = apiClientRef.current;
      await client.checkReady();
      setApiConnectionState('ready');

      const res = await client.login(username, password);
      setLiveUser(res.user);
      setLoginForm({ username: '', password: '' });
      addActivity(`${res.user.fullName} (${res.user.displayRole}) tizimga kirdi`, 'success', 'live');
      showToast(`Xush kelibsiz, ${res.user.fullName}!`, 'success');
      await loadLiveWorkspaceData();
    } catch (err) {
      if (err instanceof LambertiApiError && err.statusCode === 0) {
        setApiConnectionState('unreachable');
        setApiConnectionError(err.messageUz);
      } else {
        setLoginError(
          err instanceof LambertiApiError
            ? err.messageUz
            : 'Foydalanuvchi nomi yoki parolni tekshirishda xatolik yuz berdi.'
        );
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLiveLogout = async () => {
    setProfileMenuOpen(false);
    try {
      await apiClientRef.current.logout();
    } catch {
      // Ignore network errors on logout and clear local session state
    }
    setLiveUser(null);
    setLiveEmployees([]);
    setLiveAttendance({});
    setLiveAlerts([]);
    setLiveManuallyResolvedAlerts([]);
    showToast('Tizimdan muvaffaqiyatli chiqildi', 'info');
  };

  // ==========================================================================
  // UNIFIED DATA SOURCE ABSTRACTION (UI reads from active source seamlessly)
  // ==========================================================================
  const employees = operatingMode === 'live' ? liveEmployees : demoEmployees;
  const attendance = operatingMode === 'live' ? liveAttendance : demoAttendance;
  const activityLog = operatingMode === 'live' ? liveActivityLog : demoActivityLog;
  const manuallyResolvedAlerts =
    operatingMode === 'live' ? liveManuallyResolvedAlerts : demoManuallyResolvedAlerts;

  const currentAdminName = operatingMode === 'live' && liveUser
    ? liveUser.fullName
    : settings.adminName;
  const currentAdminRole = operatingMode === 'live' && liveUser
    ? liveUser.displayRole
    : settings.adminRole;
  const canManageEmployeesInCurrentMode =
    operatingMode === 'demo' ||
    Boolean(liveUser?.permissions?.includes('employee:write'));

  // Active employees list
  const activeEmployees = useMemo(() => {
    return employees.filter(e => e.status === 'Faol');
  }, [employees]);

  // Ensure every active employee has an attendance entry object for a given date
  const getAttendanceForDate = useCallback((dateStr) => {
    const dayRecords = attendance[dateStr] || {};
    return activeEmployees.map(emp => {
      const existing = dayRecords[emp.id] || {
        status: emp.dayOff === 'Shanba' && dateStr === TODAY ? 'Dam olish kuni' : 'Belgilanmagan',
        checkIn: '',
        checkOut: '',
        note: ''
      };
      const isPastDay = dateStr !== TODAY;
      const isIncomplete = (existing.status === 'Kelgan' || existing.status === 'Kechikkan') && existing.checkIn && !existing.checkOut && isPastDay;
      const isMissingTodayCheckout = (existing.status === 'Kelgan' || existing.status === 'Kechikkan') && existing.checkIn && !existing.checkOut && dateStr === TODAY;

      return {
        employee: emp,
        date: dateStr,
        ...existing,
        isIncomplete,
        isMissingTodayCheckout
      };
    });
  }, [attendance, activeEmployees]);

  // --- DERIVED ALERTS (SINGLE SOURCE OF TRUTH PER MODE) ---
  const allAlerts = useMemo(() => {
    const list = [];
    const seenKeys = new Set();

    // In Live Mode, include persisted backend alerts first
    if (operatingMode === 'live') {
      liveAlerts.forEach(a => {
        const key = `${a.type}-${a.date}-${a.employeeId}`;
        seenKeys.add(key);
        list.push(a);
      });
    }

    // Evaluate real-time attendance rules for Today & Yesterday
    const todayList = getAttendanceForDate(TODAY);
    todayList.forEach(item => {
      if (item.status === 'Belgilanmagan') {
        const alertId = `alert-missing-in-${TODAY}-${item.employee.id}`;
        const key = `Kelganligi belgilanmagan-${TODAY}-${item.employee.id}`;
        if (!seenKeys.has(key)) {
          const isManualResolved = manuallyResolvedAlerts.includes(alertId);
          list.push({
            id: alertId,
            isDerived: true,
            employeeId: item.employee.id,
            employeeName: item.employee.fullName,
            position: item.employee.position,
            date: TODAY,
            time: settings.missingCheckInAlertTime,
            type: 'Kelganligi belgilanmagan',
            explanation: `Soat ${settings.missingCheckInAlertTime} holatiga ko‘ra xodimning kelganligi qayd etilmagan. Sababini aniqlang yoki davomatni belgilang.`,
            priority: 'Yuqori',
            resolved: isManualResolved,
          });
        }
      }

      if (item.status === 'Kechikkan') {
        const alertId = `alert-late-${TODAY}-${item.employee.id}`;
        const key = `Davomat yozuvi tekshirilishi kerak-${TODAY}-${item.employee.id}`;
        if (!seenKeys.has(key)) {
          const isManualResolved = manuallyResolvedAlerts.includes(alertId);
          list.push({
            id: alertId,
            isDerived: true,
            employeeId: item.employee.id,
            employeeName: item.employee.fullName,
            position: item.employee.position,
            date: TODAY,
            time: item.checkIn,
            type: 'Davomat yozuvi tekshirilishi kerak',
            explanation: `Xodim ishga belgilangan me’yordan (${settings.workStartTime}) kechikib, soat ${item.checkIn} da kelgan.`,
            priority: 'O‘rta',
            resolved: isManualResolved,
          });
        }
      }
    });

    const yesterdayList = getAttendanceForDate(YESTERDAY);
    yesterdayList.forEach(item => {
      if ((item.status === 'Kelgan' || item.status === 'Kechikkan') && item.checkIn && !item.checkOut) {
        const alertId = `alert-missing-out-${YESTERDAY}-${item.employee.id}`;
        const key = `Ketish vaqti belgilanmagan-${YESTERDAY}-${item.employee.id}`;
        if (!seenKeys.has(key)) {
          const isManualResolved = manuallyResolvedAlerts.includes(alertId);
          list.push({
            id: alertId,
            isDerived: true,
            employeeId: item.employee.id,
            employeeName: item.employee.fullName,
            position: item.employee.position,
            date: YESTERDAY,
            time: settings.missingCheckOutAlertTime,
            type: 'Ketish vaqti belgilanmagan',
            explanation: `Kecha (${formatShortUzbekDate(YESTERDAY)}) xodim soat ${item.checkIn} da kelgan, ammo ishdan ketish vaqti kiritilmagan (chala yozuv).`,
            priority: 'Yuqori',
            resolved: isManualResolved,
          });
        }
      }
      if (item.status === 'Belgilanmagan') {
        const alertId = `alert-missing-in-${YESTERDAY}-${item.employee.id}`;
        const key = `Kelganligi belgilanmagan-${YESTERDAY}-${item.employee.id}`;
        if (!seenKeys.has(key)) {
          const isManualResolved = manuallyResolvedAlerts.includes(alertId);
          list.push({
            id: alertId,
            isDerived: true,
            employeeId: item.employee.id,
            employeeName: item.employee.fullName,
            position: item.employee.position,
            date: YESTERDAY,
            time: settings.missingCheckInAlertTime,
            type: 'Kelganligi belgilanmagan',
            explanation: `Kecha uchun davomat holati ochiq qolgan. Xodim kelganini yoki kelmaganini tasdiqlang.`,
            priority: 'Yuqori',
            resolved: isManualResolved,
          });
        }
      }
    });

    return list;
  }, [operatingMode, liveAlerts, getAttendanceForDate, manuallyResolvedAlerts, settings]);

  const unresolvedAlertsCount = useMemo(() => {
    return allAlerts.filter(a => !a.resolved).length;
  }, [allAlerts]);

  // --- TODAY'S DASHBOARD METRICS ---
  const todayRecords = useMemo(() => getAttendanceForDate(TODAY), [getAttendanceForDate]);

  const dashboardMetrics = useMemo(() => {
    const totalActive = activeEmployees.length;
    const arrived = todayRecords.filter(r => r.status === 'Kelgan' || r.status === 'Kechikkan').length;
    const late = todayRecords.filter(r => r.status === 'Kechikkan').length;
    const unrecordedToday = todayRecords.filter(r => r.status === 'Belgilanmagan').length;
    const yesterdayIncomplete = getAttendanceForDate(YESTERDAY).filter(r => r.isIncomplete || r.status === 'Belgilanmagan').length;
    const needsCheck = unrecordedToday + yesterdayIncomplete;

    return {
      totalActive,
      arrived,
      late,
      needsCheck,
      unrecordedToday,
      yesterdayIncomplete
    };
  }, [todayRecords, activeEmployees, getAttendanceForDate]);

  // ==========================================================================
  // ATTENDANCE ACTIONS (Dual-Mode: Demo Local State vs. Live Backend API)
  // CRITICAL RULE: Never silently fall back to demo data if a Live API call fails!
  // ==========================================================================
  const updateDemoAttendanceRecord = (dateStr, empId, newRecord, logMessage) => {
    setDemoAttendance(prev => ({
      ...prev,
      [dateStr]: {
        ...(prev[dateStr] || {}),
        [empId]: newRecord
      }
    }));
    if (logMessage) {
      addActivity(logMessage, 'success', 'demo');
      showToast(logMessage, 'success');
    }
  };

  const handleQuickMarkPresent = async (emp, dateStr) => {
    const currentRecord = (attendance[dateStr] && attendance[dateStr][emp.id]) || {};
    const defaultCheckIn = currentRecord.checkIn || settings.workStartTime;

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        await apiClientRef.current.recordArrival(emp.id, {
          workDate: dateStr,
          checkInAt: tashkentHHMMToIso(dateStr, defaultCheckIn),
          note: currentRecord.note || 'O‘z vaqtida keldi',
        });
        await loadLiveWorkspaceData();
        const msg = `${emp.fullName} — "Kelgan" (${defaultCheckIn}) server bazasiga saqlandi`;
        addActivity(msg, 'success', 'live');
        showToast(msg, 'success');
      } catch (err) {
        showToast(err.messageUz || 'Serverga yozishda xatolik yuz berdi', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    updateDemoAttendanceRecord(
      dateStr,
      emp.id,
      {
        status: 'Kelgan',
        checkIn: defaultCheckIn,
        checkOut: currentRecord.checkOut || '',
        note: currentRecord.note || ''
      },
      `${emp.fullName} — "Kelgan" (${defaultCheckIn}) deb belgilandi`
    );
  };

  const handleQuickMarkLate = async (emp, dateStr) => {
    const currentRecord = (attendance[dateStr] && attendance[dateStr][emp.id]) || {};
    const startMins = timeToMinutes(settings.workStartTime) + Number(settings.gracePeriodMinutes) + 5;
    const h = String(Math.floor(startMins / 60)).padStart(2, '0');
    const m = String(startMins % 60).padStart(2, '0');
    const lateTime = currentRecord.checkIn || `${h}:${m}`;

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        await apiClientRef.current.recordArrival(emp.id, {
          workDate: dateStr,
          checkInAt: tashkentHHMMToIso(dateStr, lateTime),
          note: currentRecord.note || 'Kechikib keldi',
        });
        await loadLiveWorkspaceData();
        const msg = `${emp.fullName} — "Kechikkan" (${lateTime}) server bazasiga saqlandi`;
        addActivity(msg, 'warning', 'live');
        showToast(msg, 'success');
      } catch (err) {
        showToast(err.messageUz || 'Serverga yozishda xatolik yuz berdi', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    updateDemoAttendanceRecord(
      dateStr,
      emp.id,
      {
        status: 'Kechikkan',
        checkIn: lateTime,
        checkOut: currentRecord.checkOut || '',
        note: currentRecord.note || 'Kechikib keldi'
      },
      `${emp.fullName} — "Kechikkan" (${lateTime}) deb belgilandi`
    );
  };

  const handleQuickCheckOut = async (emp, dateStr) => {
    const currentRecord = (attendance[dateStr] && attendance[dateStr][emp.id]) || {};
    if (!currentRecord.checkIn) {
      showToast('Avval kelish vaqtini kiriting', 'error');
      return;
    }
    const outTime = settings.workEndTime;

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        await apiClientRef.current.recordDeparture(emp.id, {
          workDate: dateStr,
          checkOutAt: tashkentHHMMToIso(dateStr, outTime),
          note: currentRecord.note || undefined,
        });
        await loadLiveWorkspaceData();
        const msg = `${emp.fullName} uchun ketish vaqti (${outTime}) server bazasiga saqlandi`;
        addActivity(msg, 'success', 'live');
        showToast(msg, 'success');
      } catch (err) {
        showToast(err.messageUz || 'Ketish vaqtini saqlashda xatolik yuz berdi', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    updateDemoAttendanceRecord(
      dateStr,
      emp.id,
      {
        ...currentRecord,
        checkOut: outTime
      },
      `${emp.fullName} uchun ketish vaqti (${outTime}) qayd etildi`
    );
  };

  const openEditAttendanceModal = (emp, dateStr) => {
    const existing = (attendance[dateStr] && attendance[dateStr][emp.id]) || {
      status: emp.dayOff === 'Shanba' && dateStr === TODAY ? 'Dam olish kuni' : 'Belgilanmagan',
      checkIn: '',
      checkOut: '',
      note: ''
    };
    setEditingAttendance({
      employee: emp,
      date: dateStr,
      status: existing.status,
      checkIn: existing.checkIn || '',
      checkOut: existing.checkOut || '',
      note: existing.note || '',
      confirmAbsence: existing.status === 'Kelmagan'
    });
  };

  const saveEditedAttendance = async (e) => {
    e.preventDefault();
    if (!editingAttendance) return;

    const { employee, date, status, checkIn, checkOut, note, confirmAbsence } = editingAttendance;

    if (status === 'Kelmagan' && !confirmAbsence) {
      showToast('Xodim kelmaganini tasdiqlash bayroqchasini belgilang', 'error');
      return;
    }

    if ((status === 'Kelgan' || status === 'Kechikkan') && !checkIn) {
      showToast('Kelgan yoki kechikkan xodim uchun kelish vaqtini kiriting', 'error');
      return;
    }

    if (checkIn && checkOut && timeToMinutes(checkOut) <= timeToMinutes(checkIn)) {
      showToast('Ketish vaqti kelish vaqtidan keyin bo‘lishi shart', 'error');
      return;
    }

    let finalStatus = status;
    const graceLimit = timeToMinutes(settings.workStartTime) + Number(settings.gracePeriodMinutes);
    if (status === 'Kelgan' && checkIn && timeToMinutes(checkIn) > graceLimit) {
      finalStatus = 'Kechikkan';
    }

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        const targetBackendStatus = UZBEK_TO_ATTENDANCE_STATUS[finalStatus];
        if (targetBackendStatus === 'CONFIRMED_ABSENT') {
          await apiClientRef.current.confirmAbsence(employee.id, {
            workDate: date,
            confirmAbsence: Boolean(confirmAbsence),
            absenceReason: note.trim() || 'Nazoratchi tomonidan tasdiqlangan kelmaslik',
            note: note.trim() || undefined,
          });
        } else {
          await apiClientRef.current.correctAttendance(employee.id, {
            workDate: date,
            targetStatus: targetBackendStatus,
            checkInAt:
              (finalStatus === 'Kelgan' || finalStatus === 'Kechikkan') && checkIn
                ? tashkentHHMMToIso(date, checkIn)
                : null,
            checkOutAt:
              (finalStatus === 'Kelgan' || finalStatus === 'Kechikkan') && checkOut
                ? tashkentHHMMToIso(date, checkOut)
                : null,
            confirmAbsence: Boolean(confirmAbsence),
            correctionReason: note.trim() || 'Nazoratchi tomonidan davomat tahrirlandi',
            note: note.trim() || undefined,
          });
        }
        await loadLiveWorkspaceData();
        const msg = `${employee.fullName} davomat yozuvi serverda yangilandi (${finalStatus})`;
        addActivity(msg, 'success', 'live');
        showToast(msg, 'success');
        setEditingAttendance(null);
      } catch (err) {
        showToast(err.messageUz || 'Davomatni serverda saqlashda xatolik yuz berdi', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    updateDemoAttendanceRecord(
      date,
      employee.id,
      {
        status: finalStatus,
        checkIn: (finalStatus === 'Kelgan' || finalStatus === 'Kechikkan') ? checkIn : '',
        checkOut: (finalStatus === 'Kelgan' || finalStatus === 'Kechikkan') ? checkOut : '',
        note: note.trim()
      },
      `${employee.fullName} davomat yozuvi yangilandi (${finalStatus})`
    );
    setEditingAttendance(null);
  };

  // ==========================================================================
  // EMPLOYEE ACTIONS (Dual-Mode)
  // ==========================================================================
  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    const form = employeeModal.data;
    if (!form.fullName.trim()) {
      showToast('Xodimning ism-sharifini kiriting', 'error');
      return;
    }

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        const backendPosition = UZBEK_TO_POSITION[form.position] || 'TAILOR';
        if (employeeModal.mode === 'add') {
          const randomCode = form.employeeCode?.trim() || `LMB-${String(Math.floor(100 + Math.random() * 900))}`;
          const res = await apiClientRef.current.createEmployee({
            employeeCode: randomCode,
            fullName: form.fullName.trim(),
            position: backendPosition,
            phone: form.phone.trim() || null,
            workScheduleId: form.workScheduleId || liveSchedules[0]?.id || undefined,
            hiredDate: TODAY,
          });
          await loadLiveWorkspaceData();
          addActivity(`Yangi xodim qo‘shildi: ${form.fullName.trim()}`, 'success', 'live');
          showToast(res.messageUz || `${form.fullName.trim()} bazaga qo‘shildi`, 'success');
        } else {
          const res = await apiClientRef.current.updateEmployee(form.id, {
            fullName: form.fullName.trim(),
            position: backendPosition,
            phone: form.phone.trim() || null,
            employmentStatus: form.status === 'Faol' ? 'ACTIVE' : undefined,
          });
          await loadLiveWorkspaceData();
          addActivity(`${form.fullName.trim()} ma’lumotlari yangilandi`, 'info', 'live');
          showToast(res.messageUz || 'Xodim ma’lumotlari saqlandi', 'success');
        }
        setEmployeeModal(null);
      } catch (err) {
        showToast(err.messageUz || 'Xodimni serverga saqlashda xatolik yuz berdi', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    if (employeeModal.mode === 'add') {
      const newEmp = {
        id: `emp-${Date.now()}`,
        fullName: form.fullName.trim(),
        position: form.position,
        phone: form.phone.trim() || '+998 90 000 00 00',
        status: form.status,
        schedule: form.schedule.trim() || 'Du–Sha, 08:30–18:00',
        dayOff: form.dayOff || 'Yakshanba',
        hiredDate: TODAY
      };
      setDemoEmployees(prev => [newEmp, ...prev]);
      addActivity(`Yangi xodim qo‘shildi: ${newEmp.fullName} (${newEmp.position})`, 'success', 'demo');
      showToast(`${newEmp.fullName} ro‘yxatga qo‘shildi`, 'success');
    } else {
      setDemoEmployees(prev => prev.map(emp => emp.id === form.id ? { ...emp, ...form } : emp));
      addActivity(`${form.fullName} ma’lumotlari tahrirlandi`, 'info', 'demo');
      showToast(`${form.fullName} ma’lumotlari saqlandi`, 'success');
    }
    setEmployeeModal(null);
  };

  const handleToggleEmployeeActive = async (emp) => {
    if (emp.status === 'Faol') {
      setDeactivateReason('Xodim nofaol holatga o‘tkazildi');
      setConfirmDeactivate(emp);
    } else {
      if (operatingMode === 'live') {
        setLiveMutationLoading(true);
        try {
          await apiClientRef.current.updateEmployee(emp.id, { employmentStatus: 'ACTIVE' });
          await loadLiveWorkspaceData();
          showToast(`${emp.fullName} faol holatga qaytarildi`, 'success');
        } catch (err) {
          showToast(err.messageUz || 'Xodimni faollashtirishda xatolik', 'error');
        } finally {
          setLiveMutationLoading(false);
        }
        return;
      }
      setDemoEmployees(prev => prev.map(item => item.id === emp.id ? { ...item, status: 'Faol' } : item));
      addActivity(`${emp.fullName} faol holatga qaytarildi`, 'info', 'demo');
      showToast(`${emp.fullName} faol xodimlar qatoriga qaytarildi`, 'success');
    }
  };

  const confirmDeactivateEmployee = async () => {
    if (!confirmDeactivate) return;

    if (operatingMode === 'live') {
      setLiveMutationLoading(true);
      try {
        const res = await apiClientRef.current.deactivateEmployee(confirmDeactivate.id, {
          terminatedDate: TODAY,
          reason: deactivateReason.trim() || 'Nofaol holatga o‘tkazildi',
        });
        await loadLiveWorkspaceData();
        addActivity(`${confirmDeactivate.fullName} nofaol holatga o‘tkazildi`, 'warning', 'live');
        showToast(res.messageUz || `${confirmDeactivate.fullName} nofaol holatga o‘tkazildi`, 'success');
        setConfirmDeactivate(null);
      } catch (err) {
        showToast(err.messageUz || 'Nofaol holatga o‘tkazishda xatolik', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }

    setDemoEmployees(prev => prev.map(item => item.id === confirmDeactivate.id ? { ...item, status: 'Nofaol' } : item));
    addActivity(`${confirmDeactivate.fullName} nofaol holatga o‘tkazildi (tarix saqlanadi)`, 'warning', 'demo');
    showToast(`${confirmDeactivate.fullName} nofaol holatga o‘tkazildi`, 'success');
    setConfirmDeactivate(null);
  };

  const handleResolveAlertAction = async (alert) => {
    if (operatingMode === 'live' && !alert.isDerived) {
      setLiveMutationLoading(true);
      try {
        await apiClientRef.current.resolveAlert(
          alert.id,
          'Nazoratchi tomonidan ko‘rib chiqildi'
        );
        await loadLiveWorkspaceData();
        showToast('Ogohlantirish server bazasida hal qilindi deb belgilandi', 'success');
      } catch (err) {
        showToast(err.messageUz || 'Ogohlantirishni yopishda xatolik', 'error');
      } finally {
        setLiveMutationLoading(false);
      }
      return;
    }
    if (operatingMode === 'live') {
      setLiveManuallyResolvedAlerts(prev => [...prev, alert.id]);
    } else {
      setDemoManuallyResolvedAlerts(prev => [...prev, alert.id]);
    }
    showToast('Ogohlantirish ko‘rib chiqildi deb belgilandi');
  };

  // --- DEMO RESET ---
  const handleResetDemo = () => {
    setSettings(INITIAL_SETTINGS);
    setDemoEmployees(INITIAL_EMPLOYEES);
    setDemoAttendance(INITIAL_ATTENDANCE);
    setDemoActivityLog(INITIAL_ACTIVITY_LOG);
    setDemoManuallyResolvedAlerts([]);
    setSelectedDate(TODAY);
    setConfirmResetModal(false);
    showToast('Barcha demo ma’lumotlar dastlabki holatga tiklandi', 'success');
  };

  // --- EXPORT CSV ---
  const handleExportCSV = (rows, periodLabel) => {
    const headers = ['Sana', 'Xodim F.I.Sh.', 'Lavozimi', 'Davomat holati', 'Kelish vaqti', 'Ketish vaqti', 'Izoh'];
    const csvRows = [
      headers.join(','),
      ...rows.map(r => [
        r.date,
        `"${r.employee.fullName}"`,
        `"${r.employee.position}"`,
        `"${r.status}"`,
        r.checkIn || '—',
        r.checkOut || '—',
        `"${(r.note || '').replace(/"/g, '""')}"`
      ].join(','))
    ];
    const csvString = '\uFEFF' + csvRows.join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `lamberti-davomat-hisoboti-${periodLabel}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Hisobot CSV formatida yuklab olindi', 'success');
  };

  // --- STATUS BADGE COMPONENT ---
  const renderStatusBadge = (record) => {
    const { status, isIncomplete, isMissingTodayCheckout } = record;

    if (status === 'Belgilanmagan') {
      return (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/80">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Belgilanmagan — tekshirish kerak</span>
        </div>
      );
    }

    if (status === 'Kelgan') {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Kelgan</span>
          </span>
          {isIncomplete && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-100 text-amber-900">
              Ketish vaqti yo‘q
            </span>
          )}
          {isMissingTodayCheckout && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-stone-100 text-stone-600">
              Ish joyida
            </span>
          )}
        </div>
      );
    }

    if (status === 'Kechikkan') {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 text-amber-900 border border-amber-300/80">
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Kechikkan</span>
          </span>
          {isIncomplete && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">
              Ketish vaqti yo‘q
            </span>
          )}
        </div>
      );
    }

    if (status === 'Kelmagan') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-800 border border-red-200/80">
          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          <span>Kelmagan (Tasdiqlangan)</span>
        </span>
      );
    }

    if (status === 'Ruxsatda') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200/80">
          <Briefcase className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span>Ruxsatda</span>
        </span>
      );
    }

    if (status === 'Dam olish kuni') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-stone-100 text-stone-600 border border-stone-200">
          <Calendar className="w-3.5 h-3.5 text-stone-500 shrink-0" />
          <span>Dam olish kuni</span>
        </span>
      );
    }

    return null;
  };

  const canViewReportsInCurrentMode =
    operatingMode === 'demo' ||
    !liveUser?.permissions ||
    Boolean(liveUser?.permissions?.includes('reports:read'));

  // --- NAVIGATION ITEMS ---
  const navItems = [
    { id: 'dashboard', label: 'Bosh sahifa', icon: LayoutDashboard },
    { id: 'employees', label: 'Xodimlar', icon: Users, badge: activeEmployees.length },
    { id: 'attendance', label: 'Davomat', icon: CalendarCheck },
    { id: 'alerts', label: 'Ogohlantirishlar', icon: Bell, badge: unresolvedAlertsCount, alertBadge: true },
    { id: 'reports', label: 'Hisobotlar', icon: FileBarChart },
    ...(canViewReportsInCurrentMode
      ? [{ id: 'production-analytics', label: 'Ishlab chiqarish tahlili', icon: Factory }]
      : []),
    { id: 'settings', label: 'Sozlamalar', icon: Settings },
  ];

  const pageTitles = {
    dashboard: 'Bosh sahifa',
    employees: 'Xodimlar boshqaruvi',
    attendance: 'Kunlik davomat nazorati',
    alerts: 'Ogohlantirishlar markazi',
    reports: 'Davomat hisobotlari',
    'production-analytics': 'Ishlab chiqarish tahlili',
    settings: 'Tizim sozlamalari',
  };

  // ==========================================================================
  // DEDICATED LOGIN & CONNECTION GATE FOR LIVE API MODE
  // ==========================================================================
  if (operatingMode === 'live' && !liveUser) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] text-[#1C1D1B] flex flex-col justify-between p-4 sm:p-6 font-sans antialiased">
        {/* Top Bar with Mode Switcher */}
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-[#1B4332] flex items-center justify-center text-white font-bold text-sm">
              L
            </div>
            <div>
              <div className="text-sm font-bold tracking-[0.14em] text-stone-900">LAMBERTI OS</div>
              <div className="text-xs text-stone-500">Haqiqiy tizimga ulanish oynasi</div>
            </div>
          </div>

          <button
            onClick={switchToDemoMode}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-stone-800 hover:bg-stone-100 border border-stone-300 shadow-sm transition-colors flex items-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Demo rejimiga qaytish</span>
          </button>
        </div>

        {/* Center Login & Server Readiness Card */}
        <div className="max-w-md w-full mx-auto bg-white rounded-2xl border border-stone-200/90 shadow-sm overflow-hidden my-6">
          <div className="bg-[#161816] text-white px-6 py-5 border-b border-stone-800">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/50">
                <Server className="w-3 h-3" />
                Haqiqiy tizim
              </span>
              {apiConnectionState === 'checking' && (
                <span className="text-xs text-amber-300 flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Tekshirilmoqda...
                </span>
              )}
              {apiConnectionState === 'ready' && (
                <span className="text-xs text-emerald-400 flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5" />
                  Server tayyor
                </span>
              )}
              {apiConnectionState === 'unreachable' && (
                <span className="text-xs text-red-400 flex items-center gap-1">
                  <WifiOff className="w-3.5 h-3.5" />
                  Aloqa yo‘q
                </span>
              )}
            </div>
            <h1 className="text-lg font-semibold mt-3">Tizimga kirish</h1>
            <p className="text-xs text-stone-400 mt-0.5">
              Lamberti tikuvchilik ustaxonasi boshqaruv serveri
            </p>
          </div>

          <div className="p-6 space-y-5">
            {/* Configurable Backend Base URL */}
            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600">
                Server manzili (API URL)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="http://localhost:4000"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
                <button
                  type="button"
                  onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
                  disabled={apiConnectionState === 'checking'}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-200 hover:bg-stone-300 text-stone-800 transition-colors shrink-0 disabled:opacity-50"
                >
                  Tekshirish
                </button>
              </div>
            </div>

            {/* Connection Failure Alert */}
            {apiConnectionState === 'unreachable' && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-2.5 text-xs text-red-900">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold text-red-950">
                      Server bilan bog‘lanib bo‘lmadi
                    </div>
                    <p className="leading-relaxed text-red-800">{apiConnectionError}</p>
                    <p className="text-[11px] text-red-700 pt-1">
                      Ma’lumotlar yo‘qolmasligi uchun tizim avtomatik tarzda soxta demo ma’lumotlarga o‘tib ketmaydi. Serverni yoqing yoki Demo rejimiga qayting.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
                    className="px-3 py-1.5 rounded-lg font-semibold bg-red-700 text-white hover:bg-red-800 transition-colors"
                  >
                    Qayta urinib ko‘rish
                  </button>
                  <button
                    type="button"
                    onClick={switchToDemoMode}
                    className="px-3 py-1.5 rounded-lg font-semibold bg-white text-stone-800 border border-stone-300 hover:bg-stone-100 transition-colors"
                  >
                    Demo rejimida ishlash
                  </button>
                </div>
              </div>
            )}

            {/* Login Error Alert */}
            {loginError && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleLiveLoginSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="lamberti-login-username"
                  className="block text-xs font-semibold text-stone-700 mb-1.5"
                >
                  Foydalanuvchi nomi
                </label>
                <input
                  id="lamberti-login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginForm.username}
                  onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                  placeholder="Masalan: administrator"
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              <div>
                <label
                  htmlFor="lamberti-login-password"
                  className="block text-xs font-semibold text-stone-700 mb-1.5"
                >
                  Parol
                </label>
                <div className="relative">
                  <input
                    id="lamberti-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    placeholder="Parolni kiriting"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                    aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading || apiConnectionState === 'checking'}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-[#1B4332] text-white hover:bg-[#143325] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loginLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Tekshirilmoqda...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Tizimga kirish</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-3 border-t border-stone-200/80 text-[11px] text-stone-500 leading-relaxed space-y-1">
              <div>
                <strong>Xavfsizlik eslatmasi:</strong> Sessiya kaliti faqat himoyalangan{' '}
                <code className="bg-stone-100 px-1 py-0.5 rounded">HttpOnly</code> cookie orqali, CSRF tokeni esa faqat tezkor xotirada saqlanadi.
              </div>
            </div>
          </div>
        </div>

        <div className="text-center text-xs text-stone-400 py-2">
          LAMBERTI OS • Toshkent vaqti (Asia/Tashkent, UTC+5)
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1C1D1B] flex flex-col md:flex-row font-sans antialiased selection:bg-[#1B4332] selection:text-white">
      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border bg-[#1C1D1B] text-white border-stone-700 transition-all duration-200 max-w-md">
          {toast.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-stone-400 hover:text-white"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SIDEBAR NAVIGATION (DESKTOP) */}
      <aside className="hidden md:flex md:w-64 lg:w-68 flex-col bg-[#161816] text-stone-200 border-r border-stone-800 shrink-0 select-none">
        {/* Brand Header */}
        <div className="h-16 px-6 flex items-center justify-between border-b border-stone-800/80">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-[#1B4332] flex items-center justify-center text-white font-semibold tracking-wider text-sm border border-emerald-700/40">
              L
            </div>
            <div>
              <div className="text-sm font-bold tracking-[0.14em] text-white">LAMBERTI OS</div>
              <div className="text-[11px] text-stone-400">{settings.workshopName} tikuv ustaxonasi</div>
            </div>
          </div>
        </div>

        {/* Operating Mode Switcher Box inside Sidebar */}
        <div className="mx-3 mt-4 p-2.5 rounded-lg bg-stone-900 border border-stone-800 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              Ishlash rejimi
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                operatingMode === 'live'
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                  : 'bg-amber-950/80 text-amber-300 border border-amber-700/40'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  operatingMode === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {operatingMode === 'live' ? 'Haqiqiy tizim' : 'Demo rejimi'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 bg-stone-950 p-1 rounded-md">
            <button
              type="button"
              onClick={switchToDemoMode}
              className={`py-1.5 px-2 rounded text-xs font-medium transition-colors ${
                operatingMode === 'demo'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Demo rejimi
            </button>
            <button
              type="button"
              onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
              className={`py-1.5 px-2 rounded text-xs font-medium transition-colors ${
                operatingMode === 'live'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Haqiqiy tizim
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Ishchi bo‘limlar
          </div>
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1B4332] text-white shadow-sm'
                    : 'text-stone-400 hover:bg-stone-800/70 hover:text-stone-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-300' : 'text-stone-400'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full font-semibold ${
                      item.alertBadge
                        ? isActive
                          ? 'bg-amber-400 text-stone-950'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : isActive
                        ? 'bg-emerald-800 text-emerald-100'
                        : 'bg-stone-800 text-stone-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Workshop Schedule Quick Info */}
        <div className="mx-3 mb-4 p-3.5 rounded-lg bg-stone-900/90 border border-stone-800 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-stone-400">
            <span>Ish vaqti:</span>
            <span className="font-medium text-stone-200">{settings.workStartTime} – {settings.workEndTime}</span>
          </div>
          <div className="flex items-center justify-between text-stone-400">
            <span>Kechikish me’yori:</span>
            <span className="font-medium text-stone-200">{settings.gracePeriodMinutes} daqiqa</span>
          </div>
          <div className="flex items-center justify-between text-stone-400">
            <span>Hudud vaqti:</span>
            <span className="font-medium text-stone-300">Toshkent (UTC+5)</span>
          </div>
        </div>

        {/* Bottom Profile */}
        <div className="p-4 border-t border-stone-800/80 bg-[#121412]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-stone-800 border border-stone-700 flex items-center justify-center text-xs font-semibold text-emerald-400">
              AD
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-white truncate">{currentAdminName}</div>
              <div className="text-xs text-stone-400 truncate">{currentAdminRole} • {settings.workshopName}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* MOBILE NAVIGATION DRAWER */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[#161816] text-stone-100 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded bg-[#1B4332] flex items-center justify-center text-white font-bold text-xs">
                  L
                </div>
                <span className="font-bold tracking-[0.14em] text-sm text-white">LAMBERTI OS</span>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-stone-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 border-b border-stone-800">
              <div className="grid grid-cols-2 gap-1 bg-stone-900 p-1 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    switchToDemoMode();
                    setMobileMenuOpen(false);
                  }}
                  className={`py-1.5 px-2 rounded text-xs font-medium ${
                    operatingMode === 'demo' ? 'bg-[#1B4332] text-white' : 'text-stone-400'
                  }`}
                >
                  Demo rejimi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    switchToLiveModeAndProbe(apiBaseUrl);
                  }}
                  className={`py-1.5 px-2 rounded text-xs font-medium ${
                    operatingMode === 'live' ? 'bg-[#1B4332] text-white' : 'text-stone-400'
                  }`}
                >
                  Haqiqiy tizim
                </button>
              </div>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map(item => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-3 rounded-lg text-sm font-medium ${
                      isActive ? 'bg-[#1B4332] text-white' : 'text-stone-400 hover:bg-stone-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </div>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="px-2 py-0.5 text-xs rounded-full bg-stone-800 text-stone-200">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-stone-800">
              <div className="text-sm font-medium text-white">{currentAdminName}</div>
              <div className="text-xs text-stone-400">{currentAdminRole} • {settings.workshopName}</div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP HEADER */}
        <header className="h-16 bg-white border-b border-stone-200/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg text-stone-600 hover:bg-stone-100"
              aria-label="Menyuni ochish"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base sm:text-lg font-semibold text-stone-900 leading-tight">
                  {pageTitles[activeTab]}
                </h1>
                {/* Restrained Operating Mode Badge */}
                {operatingMode === 'demo' ? (
                  <span
                    onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
                    title="Haqiqiy tizimga ulanish uchun bosing"
                    className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300/80 hover:bg-amber-100 transition-colors"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                    <span>Demo rejimi</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-900 border border-emerald-300/80">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    <span>Haqiqiy tizim</span>
                    {apiConnectionState === 'ready' && (
                      <span className="text-[10px] text-emerald-700 font-normal hidden sm:inline">
                        • Server ulangan
                      </span>
                    )}
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 hidden sm:block">
                {formatUzbekDate(TODAY)} • {settings.workshopName} erkaklar kiyimi ustaxonasi
              </p>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {operatingMode === 'live' && (
              <button
                type="button"
                onClick={loadLiveWorkspaceData}
                disabled={liveDataLoading || liveMutationLoading}
                className="p-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
                title="Serverdan ma’lumotlarni yangilash"
              >
                <RefreshCw className={`w-4 h-4 ${liveDataLoading ? 'animate-spin text-[#1B4332]' : ''}`} />
              </button>
            )}

            {/* Quick Search Input */}
            <div className="relative hidden lg:block w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (activeTab !== 'dashboard' && activeTab !== 'attendance' && activeTab !== 'employees') {
                    setActiveTab('attendance');
                  }
                }}
                placeholder="Xodim ismi bo‘yicha qidiruv..."
                className="w-full pl-9 pr-7 py-1.5 text-sm bg-stone-100/80 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1B4332]"
              />
              {globalSearch && (
                <button
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Notification Button */}
            <button
              onClick={() => setActiveTab('alerts')}
              className="relative p-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100 transition-colors"
              title="Ogohlantirishlar markazi"
            >
              <Bell className="w-4 h-4" />
              {unresolvedAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unresolvedAlertsCount}
                </span>
              )}
            </button>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-[#1B4332] text-white text-xs font-semibold flex items-center justify-center">
                  AD
                </div>
                <div className="text-left hidden sm:block">
                  <div className="text-xs font-semibold text-stone-900 leading-none">{currentAdminName}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5 leading-none">{currentAdminRole}</div>
                </div>
              </button>

              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-lg shadow-lg border border-stone-200 py-1.5 z-20 text-sm">
                    <div className="px-3.5 py-2 border-b border-stone-100">
                      <div className="font-semibold text-stone-900">{currentAdminName}</div>
                      <div className="text-xs text-stone-500">{currentAdminRole} • {settings.workshopName}</div>
                      <div className="mt-1 text-[11px] font-medium text-[#1B4332]">
                        Rejim: {operatingMode === 'live' ? 'Haqiqiy tizim' : 'Demo rejimi'}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveTab('settings');
                      }}
                      className="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 flex items-center gap-2"
                    >
                      <Settings className="w-4 h-4 text-stone-500" />
                      <span>Ustaxona va server sozlamalari</span>
                    </button>
                    {operatingMode === 'demo' ? (
                      <>
                        <button
                          onClick={() => {
                            setProfileMenuOpen(false);
                            switchToLiveModeAndProbe(apiBaseUrl);
                          }}
                          className="w-full px-3.5 py-2 text-left text-[#1B4332] hover:bg-emerald-50 font-medium flex items-center gap-2"
                        >
                          <Server className="w-4 h-4" />
                          <span>Haqiqiy tizimga ulanish</span>
                        </button>
                        <button
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setConfirmResetModal(true);
                          }}
                          className="w-full px-3.5 py-2 text-left text-amber-700 hover:bg-amber-50 flex items-center gap-2"
                        >
                          <RotateCcw className="w-4 h-4 text-amber-600" />
                          <span>Demo ma’lumotlarini tiklash</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            setProfileMenuOpen(false);
                            switchToDemoMode();
                          }}
                          className="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 flex items-center gap-2"
                        >
                          <Database className="w-4 h-4 text-stone-500" />
                          <span>Demo rejimiga o‘tish</span>
                        </button>
                        <button
                          onClick={handleLiveLogout}
                          className="w-full px-3.5 py-2 text-left text-red-700 hover:bg-red-50 flex items-center gap-2"
                        >
                          <LogOut className="w-4 h-4 text-red-600" />
                          <span>Tizimdan chiqish</span>
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* MODE CONTEXT & ERROR BANNERS */}
        <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-[1440px] w-full mx-auto space-y-3">
          {operatingMode === 'demo' && (
            <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <strong>Demo rejimi faol:</strong> Kiritilgan o‘zgarishlar faqat joriy brauzer namoyish xotirasida saqlanadi va ishlab chiqarish ma’lumotlar bazasiga yozilmaydi.
                </span>
              </div>
              <button
                type="button"
                onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
                className="font-semibold text-[#1B4332] hover:underline shrink-0 self-start sm:self-auto"
              >
                Haqiqiy tizimga o‘tish →
              </button>
            </div>
          )}

          {operatingMode === 'live' && liveOperationalError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-900">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Server bilan aloqa xatoligi: </span>
                  <span>{liveOperationalError}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={loadLiveWorkspaceData}
                  className="px-3 py-1 rounded bg-red-700 text-white font-medium hover:bg-red-800"
                >
                  Qayta yuklash
                </button>
                <button
                  type="button"
                  onClick={switchToDemoMode}
                  className="px-3 py-1 rounded bg-white text-stone-800 border border-stone-300 font-medium hover:bg-stone-100"
                >
                  Demo rejimi
                </button>
              </div>
            </div>
          )}
        </div>

        {/* PAGE CONTENT */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* ==========================================
              1. DASHBOARD VIEW
          ========================================== */}
          {activeTab === 'dashboard' && (
            <>
              {/* Top Greeting & Quick Actions Bar */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1B4332] bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 rounded-md mb-2">
                    <span>Smena faol: {settings.workStartTime} – {settings.workEndTime}</span>
                  </div>
                  <h2 className="text-xl font-semibold text-stone-900">
                    Xayrli kun, {currentAdminName}. Bugungi ish kuni nazorati.
                  </h2>
                  <p className="text-sm text-stone-600 mt-0.5">
                    {settings.workshopName} ustaxonasida bugun {dashboardMetrics.totalActive} nafar faol xodimdan{' '}
                    <span className="font-semibold text-stone-900">{dashboardMetrics.arrived} nafari</span> ishga kelgan.{' '}
                    {dashboardMetrics.unrecordedToday > 0 ? (
                      <span className="text-amber-800 font-medium">
                        {dashboardMetrics.unrecordedToday} nafar xodimning davomat holati hali belgilanmagan.
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-medium">Barcha xodimlar davomati belgilangan.</span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    onClick={() => setActiveTab('attendance')}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium bg-[#1B4332] text-white hover:bg-[#143325] transition-colors flex items-center gap-2"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    <span>Davomatni boshqarish</span>
                  </button>
                  <button
                    onClick={() => {
                      if (!canManageEmployeesInCurrentMode) {
                        showToast('Yangi xodim qo‘shish faqat Ustaxona rahbari uchun ruxsat etilgan', 'error');
                        return;
                      }
                      setEmployeeModal({
                        mode: 'add',
                        data: {
                          fullName: '',
                          position: 'Tikuvchi',
                          phone: '+998 90 ',
                          status: 'Faol',
                          schedule: 'Du–Sha, 08:30–18:00',
                          dayOff: 'Yakshanba'
                        }
                      });
                    }}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium bg-stone-100 text-stone-800 hover:bg-stone-200/80 border border-stone-200 transition-colors flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Yangi xodim</span>
                  </button>
                </div>
              </div>

              {/* 4 Key Metrics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl border border-stone-200/90 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-stone-500">Jami xodimlar</span>
                    <div className="p-2 rounded-lg bg-stone-100 text-stone-700">
                      <Users className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-2xl font-bold text-stone-900">{dashboardMetrics.totalActive}</span>
                    <span className="text-xs text-stone-500">
                      Faol ro‘yxatda ({employees.length - dashboardMetrics.totalActive} nofaol)
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-stone-200/90 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-stone-500">Kelganlar</span>
                    <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
                      <UserCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-2xl font-bold text-emerald-800">{dashboardMetrics.arrived}</span>
                    <span className="text-xs text-stone-500">
                      Bugun ishda ({Math.round((dashboardMetrics.arrived / Math.max(1, dashboardMetrics.totalActive)) * 100)}%)
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-stone-200/90 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-stone-500">Kechikkanlar</span>
                    <div className="p-2 rounded-lg bg-amber-50 text-amber-700">
                      <Clock className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-2xl font-bold text-amber-800">{dashboardMetrics.late}</span>
                    <span className="text-xs text-stone-500">
                      Me’yor: {settings.workStartTime} (+{settings.gracePeriodMinutes} daq)
                    </span>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab('alerts')}
                  className="bg-white rounded-xl border border-amber-300/90 p-4 flex flex-col justify-between cursor-pointer hover:border-amber-400 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-900">Tekshirish kerak</span>
                    <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="text-2xl font-bold text-amber-900">{dashboardMetrics.needsCheck}</span>
                    <span className="text-xs font-medium text-amber-800 underline flex items-center gap-0.5">
                      <span>Ko‘rib chiqish</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>

              {/* Main Grid: Today's Attendance Table (Left 2 cols) + E'tibor talab qiladi & Activity (Right 1 col) */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
                {/* Attendance Table */}
                <div className="xl:col-span-2 bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                  <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-stone-900">Bugungi davomat jadvali</h3>
                      <p className="text-xs text-stone-500">
                        24-oktabr holatiga barcha faol ustaxona xodimlari
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveTab('attendance')}
                        className="text-xs font-medium text-[#1B4332] hover:underline flex items-center gap-1"
                      >
                        <span>Barcha kunlar va filtrlar</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-4">Xodim</th>
                          <th className="py-3 px-4">Holati</th>
                          <th className="py-3 px-3">Kelish</th>
                          <th className="py-3 px-3">Ketish</th>
                          <th className="py-3 px-4 text-right">Tezkor amal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200/70 text-sm">
                        {todayRecords
                          .filter(r =>
                            !globalSearch.trim() ||
                            r.employee.fullName.toLowerCase().includes(globalSearch.toLowerCase()) ||
                            r.employee.position.toLowerCase().includes(globalSearch.toLowerCase())
                          )
                          .map(row => (
                            <tr key={row.employee.id} className="hover:bg-stone-50/70 transition-colors">
                              <td className="py-3 px-4">
                                <div className="font-medium text-stone-900">{row.employee.fullName}</div>
                                <div className="text-xs text-stone-500">{row.employee.position}</div>
                              </td>
                              <td className="py-3 px-4">
                                {renderStatusBadge(row)}
                                {row.note && (
                                  <div className="text-[11px] text-stone-500 mt-1 max-w-xs truncate">
                                    Izoh: {row.note}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-stone-800">
                                {row.checkIn || '—'}
                              </td>
                              <td className="py-3 px-3 font-mono text-xs text-stone-800">
                                {row.checkOut || '—'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {row.status === 'Belgilanmagan' && (
                                    <>
                                      <button
                                        disabled={liveMutationLoading}
                                        onClick={() => handleQuickMarkPresent(row.employee, TODAY)}
                                        className="px-2.5 py-1 rounded text-xs font-medium bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                                        title="O‘z vaqtida keldi deb belgilash"
                                      >
                                        Keldi
                                      </button>
                                      <button
                                        disabled={liveMutationLoading}
                                        onClick={() => handleQuickMarkLate(row.employee, TODAY)}
                                        className="px-2.5 py-1 rounded text-xs font-medium bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors disabled:opacity-50"
                                        title="Kechikib keldi deb belgilash"
                                      >
                                        Kechikdi
                                      </button>
                                    </>
                                  )}
                                  {(row.status === 'Kelgan' || row.status === 'Kechikkan') && !row.checkOut && (
                                    <button
                                      disabled={liveMutationLoading}
                                      onClick={() => handleQuickCheckOut(row.employee, TODAY)}
                                      className="px-2.5 py-1 rounded text-xs font-medium bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200 transition-colors disabled:opacity-50"
                                    >
                                      Ketdi ({settings.workEndTime})
                                    </button>
                                  )}
                                  <button
                                    onClick={() => openEditAttendanceModal(row.employee, TODAY)}
                                    className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100 border border-transparent hover:border-stone-200"
                                    title="Yozuvni tahrirlash yoki sabab kiritish"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right Side Column: E'tibor talab qiladi + Kunlik faollik */}
                <div className="space-y-6">
                  {/* E'tibor talab qiladi Panel */}
                  <div className="bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                    <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-amber-50/40">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-700" />
                        <h3 className="text-sm font-semibold text-stone-900">E’tibor talab qiladi</h3>
                      </div>
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-900">
                        {unresolvedAlertsCount} ta holat
                      </span>
                    </div>

                    <div className="divide-y divide-stone-200/70">
                      {allAlerts.filter(a => !a.resolved).length === 0 ? (
                        <div className="p-6 text-center">
                          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                          <div className="text-sm font-medium text-stone-900">Barcha masalalar hal qilingan</div>
                          <p className="text-xs text-stone-500 mt-1">
                            Hozirda tekshirilishi kerak bo‘lgan chala yozuvlar yo‘q.
                          </p>
                        </div>
                      ) : (
                        allAlerts
                          .filter(a => !a.resolved)
                          .slice(0, 5)
                          .map(alert => {
                            const emp = employees.find(e => e.id === alert.employeeId);
                            return (
                              <div key={alert.id} className="p-4 hover:bg-stone-50/60 transition-colors space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded">
                                      {alert.type}
                                    </span>
                                    <div className="text-sm font-semibold text-stone-900 mt-1.5">
                                      {alert.employeeName}{' '}
                                      <span className="text-xs font-normal text-stone-500">({alert.position})</span>
                                    </div>
                                  </div>
                                  <span className="text-[11px] text-stone-500 shrink-0">
                                    {formatShortUzbekDate(alert.date)}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-600 leading-relaxed">{alert.explanation}</p>
                                <div className="pt-1 flex items-center gap-2">
                                  {emp && (
                                    <button
                                      onClick={() => openEditAttendanceModal(emp, alert.date)}
                                      className="text-xs font-medium px-2.5 py-1 rounded bg-[#1B4332] text-white hover:bg-[#143325] transition-colors"
                                    >
                                      Yozuvni tekshirish
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleResolveAlertAction(alert)}
                                    className="text-xs font-medium px-2.5 py-1 rounded text-stone-600 hover:bg-stone-100 border border-stone-200"
                                  >
                                    Hal qilindi
                                  </button>
                                </div>
                              </div>
                            );
                          })
                      )}
                    </div>

                    {allAlerts.filter(a => !a.resolved).length > 0 && (
                      <div className="px-4 py-3 bg-stone-50 border-t border-stone-200 text-center">
                        <button
                          onClick={() => setActiveTab('alerts')}
                          className="text-xs font-semibold text-[#1B4332] hover:underline"
                        >
                          Barcha ogohlantirishlarni ochish ({unresolvedAlertsCount})
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Daily Activity Log */}
                  <div className="bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-stone-900">Kunlik faollik jurnali</h3>
                      <span className="text-[11px] text-stone-400">Jonli yangilanadi</span>
                    </div>
                    <div className="p-4 space-y-3 max-h-72 overflow-y-auto">
                      {activityLog.length === 0 ? (
                        <div className="text-xs text-stone-400 text-center py-4">
                          Joriy sessiyada hali amallar qayd etilmadi.
                        </div>
                      ) : (
                        activityLog.map(item => (
                          <div key={item.id} className="flex items-start gap-3 text-xs">
                            <span className="font-mono text-stone-400 shrink-0 mt-0.5">{item.time}</span>
                            <div className="flex-1 text-stone-700">{item.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ==========================================
              2. EMPLOYEES MANAGEMENT VIEW
          ========================================== */}
          {activeTab === 'employees' && (
            <div className="space-y-5">
              {/* Top Controls */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">Ustaxona xodimlari ro‘yxati</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Jami {employees.length} ta yozuv ({activeEmployees.length} ta faol, {employees.length - activeEmployees.length} ta nofaol). Nofaol xodimlarning avvalgi davomat tarixi saqlab qolinadi.
                  </p>
                </div>
                <button
                  onClick={() => {
                    if (!canManageEmployeesInCurrentMode) {
                      showToast('Yangi xodim qo‘shish faqat Ustaxona rahbari uchun ruxsat etilgan', 'error');
                      return;
                    }
                    setEmployeeModal({
                      mode: 'add',
                      data: {
                        fullName: '',
                        position: 'Tikuvchi',
                        phone: '+998 90 ',
                        status: 'Faol',
                        schedule: 'Du–Sha, 08:30–18:00',
                        dayOff: 'Yakshanba'
                      }
                    });
                  }}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-[#1B4332] text-white hover:bg-[#143325] transition-colors flex items-center gap-2 self-start lg:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Xodim qo‘shish</span>
                </button>
              </div>

              {/* Search and Filters */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Ism-sharif yoki telefon orqali qidirish..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1B4332]"
                  />
                </div>

                <div>
                  <select
                    value={empPositionFilter}
                    onChange={(e) => setEmpPositionFilter(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1B4332]"
                  >
                    <option value="Barchasi">Barcha lavozimlar</option>
                    {POSITIONS.map(pos => (
                      <option key={pos} value={pos}>{pos}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <select
                    value={empStatusFilter}
                    onChange={(e) => setEmpStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1B4332]"
                  >
                    <option value="Barchasi">Barcha holatlar (Faol va Nofaol)</option>
                    <option value="Faol">Faol xodimlar</option>
                    <option value="Nofaol">Nofaol (bo‘shagan) xodimlar</option>
                  </select>
                </div>
              </div>

              {/* Employees Table */}
              <div className="bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        <th className="py-3.5 px-4">F.I.Sh. va telefon</th>
                        <th className="py-3.5 px-4">Lavozimi</th>
                        <th className="py-3.5 px-4">Ish jadvali</th>
                        <th className="py-3.5 px-4">Dam olish kuni</th>
                        <th className="py-3.5 px-4">Holati</th>
                        <th className="py-3.5 px-4 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200/70 text-sm">
                      {employees
                        .filter(emp => {
                          const matchesSearch =
                            !empSearch.trim() ||
                            emp.fullName.toLowerCase().includes(empSearch.toLowerCase()) ||
                            emp.phone.includes(empSearch);
                          const matchesPos = empPositionFilter === 'Barchasi' || emp.position === empPositionFilter;
                          const matchesStatus = empStatusFilter === 'Barchasi' || emp.status === empStatusFilter;
                          return matchesSearch && matchesPos && matchesStatus;
                        })
                        .map(emp => (
                          <tr key={emp.id} className="hover:bg-stone-50/70 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-stone-900">{emp.fullName}</div>
                              <div className="text-xs text-stone-500">{emp.phone}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-stone-100 text-stone-800">
                                {emp.position}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-stone-700">{emp.schedule}</td>
                            <td className="py-3.5 px-4 text-xs text-stone-700">{emp.dayOff}</td>
                            <td className="py-3.5 px-4">
                              {emp.status === 'Faol' ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                  Faol
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-600 border border-stone-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-stone-400" />
                                  Nofaol
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-2">
                              <button
                                onClick={() => {
                                  if (!canManageEmployeesInCurrentMode) {
                                    showToast('Xodimni tahrirlash faqat Ustaxona rahbari uchun ruxsat etilgan', 'error');
                                    return;
                                  }
                                  setEmployeeModal({ mode: 'edit', data: { ...emp } });
                                }}
                                className="px-2.5 py-1 rounded text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200"
                              >
                                Tahrirlash
                              </button>
                              <button
                                onClick={() => {
                                  if (!canManageEmployeesInCurrentMode) {
                                    showToast('Xodim holatini o‘zgartirish faqat Ustaxona rahbari uchun ruxsat etilgan', 'error');
                                    return;
                                  }
                                  handleToggleEmployeeActive(emp);
                                }}
                                className={`px-2.5 py-1 rounded text-xs font-medium border ${
                                  emp.status === 'Faol'
                                    ? 'text-amber-800 bg-amber-50/70 hover:bg-amber-100 border-amber-200'
                                    : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                }`}
                              >
                                {emp.status === 'Faol' ? 'Nofaol qilish' : 'Faollashtirish'}
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              3. ATTENDANCE MANAGEMENT VIEW
          ========================================== */}
          {activeTab === 'attendance' && (
            <div className="space-y-5">
              {/* Business Rule Banner */}
              <div className="bg-stone-900 text-stone-100 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Info className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm leading-relaxed">
                    <span className="font-semibold text-white">Muhim qoida:</span> Davomat kiritilmaganligi xodimning ishga kelmaganini bildirmaydi (u <span className="text-amber-300 font-medium">«Belgilanmagan — tekshirish kerak»</span> deb ko‘rsatiladi). Xodim haqiqatan kelmagan bo‘lsa, buni faqat Nazoratchi tasdiqlaydi.
                  </div>
                </div>
              </div>

              {/* Date selector & Filters */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 mr-1">Sana:</span>
                  {[TODAY, YESTERDAY, TWO_DAYS_AGO].map(d => (
                    <button
                      key={d}
                      onClick={() => setSelectedDate(d)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selectedDate === d
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {formatShortUzbekDate(d)}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={attStatusFilter}
                    onChange={(e) => setAttStatusFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs font-medium bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  >
                    <option value="Barchasi">Barcha davomat holatlari</option>
                    <option value="Belgilanmagan">Belgilanmagan — tekshirish kerak</option>
                    <option value="Kelgan">Kelgan</option>
                    <option value="Kechikkan">Kechikkan</option>
                    <option value="Kelmagan">Kelmagan (Tasdiqlangan)</option>
                    <option value="Ruxsatda">Ruxsatda</option>
                    <option value="Dam olish kuni">Dam olish kuni</option>
                    <option value="Chala">Ketish vaqti belgilanmagan</option>
                  </select>

                  <select
                    value={attPositionFilter}
                    onChange={(e) => setAttPositionFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs font-medium bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  >
                    <option value="Barchasi">Barcha lavozimlar</option>
                    {POSITIONS.map(pos => (
                      <option key={pos} value={pos}>{pos}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Attendance Table */}
              <div className="bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between bg-stone-50/50">
                  <div className="text-sm font-semibold text-stone-900">
                    {formatUzbekDate(selectedDate)} uchun davomat varaqasi
                  </div>
                  <div className="text-xs text-stone-500">
                    Ish vaqti: {settings.workStartTime} – {settings.workEndTime}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        <th className="py-3.5 px-4">Xodim</th>
                        <th className="py-3.5 px-4">Lavozimi</th>
                        <th className="py-3.5 px-4">Davomat holati</th>
                        <th className="py-3.5 px-3">Kelish vaqti</th>
                        <th className="py-3.5 px-3">Ketish vaqti</th>
                        <th className="py-3.5 px-4">Izoh</th>
                        <th className="py-3.5 px-4 text-right">Boshqaruv amallari</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200/70 text-sm">
                      {getAttendanceForDate(selectedDate)
                        .filter(r => {
                          if (attPositionFilter !== 'Barchasi' && r.employee.position !== attPositionFilter) return false;
                          if (attStatusFilter === 'Chala') return r.isIncomplete || r.isMissingTodayCheckout;
                          if (attStatusFilter !== 'Barchasi' && r.status !== attStatusFilter) return false;
                          if (
                            globalSearch.trim() &&
                            !r.employee.fullName.toLowerCase().includes(globalSearch.toLowerCase())
                          ) {
                            return false;
                          }
                          return true;
                        })
                        .map(row => (
                          <tr key={row.employee.id} className="hover:bg-stone-50/70 transition-colors">
                            <td className="py-3.5 px-4 font-medium text-stone-900">{row.employee.fullName}</td>
                            <td className="py-3.5 px-4 text-xs text-stone-600">{row.employee.position}</td>
                            <td className="py-3.5 px-4">{renderStatusBadge(row)}</td>
                            <td className="py-3.5 px-3 font-mono text-xs text-stone-800">{row.checkIn || '—'}</td>
                            <td className="py-3.5 px-3 font-mono text-xs text-stone-800">{row.checkOut || '—'}</td>
                            <td className="py-3.5 px-4 text-xs text-stone-500 max-w-[200px] truncate">
                              {row.note || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  disabled={liveMutationLoading}
                                  onClick={() => handleQuickMarkPresent(row.employee, selectedDate)}
                                  className="px-2.5 py-1 rounded text-xs font-medium bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50"
                                >
                                  Kelgan
                                </button>
                                <button
                                  disabled={liveMutationLoading}
                                  onClick={() => handleQuickMarkLate(row.employee, selectedDate)}
                                  className="px-2.5 py-1 rounded text-xs font-medium bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 disabled:opacity-50"
                                >
                                  Kechikkan
                                </button>
                                {(row.status === 'Kelgan' || row.status === 'Kechikkan') && !row.checkOut && (
                                  <button
                                    disabled={liveMutationLoading}
                                    onClick={() => handleQuickCheckOut(row.employee, selectedDate)}
                                    className="px-2.5 py-1 rounded text-xs font-medium bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200 disabled:opacity-50"
                                  >
                                    Ketishni yozish
                                  </button>
                                )}
                                <button
                                  onClick={() => openEditAttendanceModal(row.employee, selectedDate)}
                                  className="px-2.5 py-1 rounded text-xs font-medium bg-white text-stone-800 hover:bg-stone-100 border border-stone-300 flex items-center gap-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Tahrirlash</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              4. SMART ALERT CENTER VIEW
          ========================================== */}
          {activeTab === 'alerts' && (
            <div className="space-y-5">
              {/* Top Info Banner */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">Aqlli ogohlantirishlar markazi</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Ogohlantirishlar davomat qoidalari asosida avtomatik shakllanadi. Ruxsatdagi yoki dam olish kunidagi xodimlar uchun noto‘g‘ri ogohlantirish chiqarilmaydi.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {[
                    { id: 'dolzarb', label: `Hal qilinmagan (${unresolvedAlertsCount})` },
                    { id: 'hal_qilingan', label: 'Ko‘rib chiqilgan' },
                    { id: 'barchasi', label: 'Barchasi' }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setAlertFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        alertFilter === tab.id
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Alerts List */}
              <div className="space-y-3">
                {allAlerts
                  .filter(a => {
                    if (alertFilter === 'dolzarb') return !a.resolved;
                    if (alertFilter === 'hal_qilingan') return a.resolved;
                    return true;
                  })
                  .map(alert => {
                    const emp = employees.find(e => e.id === alert.employeeId);
                    return (
                      <div
                        key={alert.id}
                        className={`bg-white rounded-xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                          alert.resolved ? 'border-stone-200 opacity-75' : 'border-amber-300/90'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-semibold ${
                                alert.priority === 'Yuqori'
                                  ? 'bg-red-50 text-red-800 border border-red-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              Muhimlik: {alert.priority}
                            </span>
                            <span className="text-xs font-semibold text-stone-800 bg-stone-100 px-2.5 py-0.5 rounded">
                              {alert.type}
                            </span>
                            <span className="text-xs text-stone-500">
                              Sana: {formatShortUzbekDate(alert.date)} • Soat {alert.time}
                            </span>
                            {alert.resolved && (
                              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                Ko‘rib chiqilgan
                              </span>
                            )}
                          </div>
                          <div className="text-base font-semibold text-stone-900">
                            {alert.employeeName}{' '}
                            <span className="text-sm font-normal text-stone-500">— {alert.position}</span>
                          </div>
                          <p className="text-sm text-stone-600">{alert.explanation}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {emp && (
                            <button
                              onClick={() => openEditAttendanceModal(emp, alert.date)}
                              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1B4332] text-white hover:bg-[#143325] transition-colors"
                            >
                              Yozuvni ochish va tuzatish
                            </button>
                          )}
                          {!alert.resolved && (
                            <button
                              onClick={() => handleResolveAlertAction(alert)}
                              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200 transition-colors"
                            >
                              Hal qilindi deb belgilash
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                {allAlerts.filter(a => {
                  if (alertFilter === 'dolzarb') return !a.resolved;
                  if (alertFilter === 'hal_qilingan') return a.resolved;
                  return true;
                }).length === 0 && (
                  <div className="bg-white rounded-xl border border-stone-200 p-10 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
                    <h3 className="text-base font-semibold text-stone-900">Ogohlantirishlar mavjud emas</h3>
                    <p className="text-xs text-stone-500 mt-1">
                      Tanlangan filtr bo‘yicha tekshirilishi kerak bo‘lgan davomat muammolari topilmadi.
                    </p>
                  </div>
                )}
              </div>

              <div className="text-xs text-stone-500 bg-stone-100 border border-stone-200 rounded-lg p-3.5">
                Eslatma: Ushbu ogohlantirishlar faqat LAMBERTI OS ichki tizimida shakllanadi. Tashqi SMS yoki Telegram xabarlar ushbu bosqichda yuborilmaydi.
              </div>
            </div>
          )}

          {/* ==========================================
              5. REPORTS VIEW
          ========================================== */}
          {activeTab === 'reports' && (() => {
            const datesToInclude =
              reportPeriod === 'today'
                ? [TODAY]
                : reportPeriod === 'yesterday'
                ? [YESTERDAY]
                : [TODAY, YESTERDAY, TWO_DAYS_AGO];

            const reportRows = datesToInclude.flatMap(d => getAttendanceForDate(d));

            const summary = {
              totalScheduled: reportRows.filter(r => r.status !== 'Dam olish kuni').length,
              present: reportRows.filter(r => r.status === 'Kelgan' || r.status === 'Kechikkan').length,
              late: reportRows.filter(r => r.status === 'Kechikkan').length,
              confirmedAbsent: reportRows.filter(r => r.status === 'Kelmagan').length,
              onLeave: reportRows.filter(r => r.status === 'Ruxsatda').length,
              incompleteOrUnrecorded: reportRows.filter(
                r => r.status === 'Belgilanmagan' || r.isIncomplete || r.isMissingTodayCheckout
              ).length,
            };

            return(
              <div className="space-y-5">
              <LambertiAnalyticsPanel operatingMode={operatingMode} apiBaseUrl={apiBaseUrl} />
                {/* Filter and Export Bar */}
                <div className="bg-white rounded-xl border border-stone-200/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-stone-900">Davomat hisoboti va tahlili</h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Tanlangan davr uchun ({operatingMode === 'live' ? 'Haqiqiy tizim' : 'Demo rejimi'}) davomat ko‘rsatkichlari
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1">
                      {[
                        { id: 'today', label: 'Bugun (24-oktabr)' },
                        { id: 'yesterday', label: 'Kecha (23-oktabr)' },
                        { id: 'last3days', label: 'Oxirgi 3 kun (22–24-okt)' },
                      ].map(p => (
                        <button
                          key={p.id}
                          onClick={() => setReportPeriod(p.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                            reportPeriod === p.id
                              ? 'bg-[#1B4332] text-white shadow-sm'
                              : 'text-stone-700 hover:text-stone-900'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={() => handleExportCSV(reportRows, reportPeriod)}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 transition-colors flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV yuklab olish</span>
                    </button>
                  </div>
                </div>

                {/* 6 Summary Metric Boxes */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Rejadagi smenalar</div>
                    <div className="text-xl font-bold text-stone-900 mt-1">{summary.totalScheduled}</div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Jami kelganlar</div>
                    <div className="text-xl font-bold text-emerald-800 mt-1">{summary.present}</div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Kechikkanlar</div>
                    <div className="text-xl font-bold text-amber-800 mt-1">{summary.late}</div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Kelmagan (Tasdiqlangan)</div>
                    <div className="text-xl font-bold text-red-700 mt-1">{summary.confirmedAbsent}</div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Ruxsatda</div>
                    <div className="text-xl font-bold text-sky-800 mt-1">{summary.onLeave}</div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-stone-200/90">
                    <div className="text-[11px] font-medium text-stone-500">Chala / Belgilanmagan</div>
                    <div className="text-xl font-bold text-amber-900 mt-1">{summary.incompleteOrUnrecorded}</div>
                  </div>
                </div>

                {/* Detailed Report Table */}
                <div className="bg-white rounded-xl border border-stone-200/90 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-stone-900">Batafsil davomat jadvali</h3>
                    <span className="text-xs text-stone-500">Jami {reportRows.length} ta qator</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-4">Sana</th>
                          <th className="py-3 px-4">Xodim</th>
                          <th className="py-3 px-4">Lavozimi</th>
                          <th className="py-3 px-4">Holati</th>
                          <th className="py-3 px-3">Kelish</th>
                          <th className="py-3 px-3">Ketish</th>
                          <th className="py-3 px-4">Izoh</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200/70 text-sm">
                        {reportRows.map((row, idx) => (
                          <tr key={`${row.date}-${row.employee.id}-${idx}`} className="hover:bg-stone-50/70">
                            <td className="py-3 px-4 text-xs text-stone-600">{formatShortUzbekDate(row.date)}</td>
                            <td className="py-3 px-4 font-medium text-stone-900">{row.employee.fullName}</td>
                            <td className="py-3 px-4 text-xs text-stone-600">{row.employee.position}</td>
                            <td className="py-3 px-4">{renderStatusBadge(row)}</td>
                            <td className="py-3 px-3 font-mono text-xs">{row.checkIn || '—'}</td>
                            <td className="py-3 px-3 font-mono text-xs">{row.checkOut || '—'}</td>
                            <td className="py-3 px-4 text-xs text-stone-500">{row.note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ==========================================
              5B. PRODUCTION ANALYTICS VIEW
          ========================================== */}
          {activeTab === 'production-analytics' && (
            <LambertiProductionAnalyticsPanel
              operatingMode={operatingMode}
              apiBaseUrl={apiBaseUrl}
              liveUser={liveUser}
              knownEmployees={operatingMode === 'live' ? liveEmployees : []}
              onSwitchToLiveMode={() => switchToLiveModeAndProbe(apiBaseUrl)}
            />
          )}

          {/* ==========================================
              6. SETTINGS VIEW
          ========================================== */}
          {activeTab === 'settings' && (
            <div className="max-w-3xl space-y-6">
              {/* Hybrid Mode & Backend Connection Settings Card */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-6 space-y-4">
                <div className="border-b border-stone-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-stone-900">
                      Ishlash rejimi va server ulanishi
                    </h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      «Demo rejimi» va «Haqiqiy tizim» o‘rtasida almashish
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                      operatingMode === 'live'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border border-amber-200'
                    }`}
                  >
                    {operatingMode === 'live' ? 'Haqiqiy tizim' : 'Demo rejimi'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Server manzili (API URL)
                    </label>
                    <input
                      type="url"
                      value={apiBaseUrl}
                      onChange={(e) => setApiBaseUrl(e.target.value)}
                      placeholder="http://localhost:4000"
                      className="w-full px-3.5 py-2 text-sm font-mono border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => switchToLiveModeAndProbe(apiBaseUrl)}
                      className="w-full px-4 py-2 rounded-lg text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#143325] transition-colors"
                    >
                      Haqiqiy tizimga ulanish
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200/90 p-6 space-y-5">
                <div className="border-b border-stone-200 pb-4">
                  <h2 className="text-base font-semibold text-stone-900">Ustaxona va ish vaqti sozlamalari</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Bu yerdagi o‘zgarishlar davomat holati va kechikish hisob-kitoblariga darhol ta’sir qiladi.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Ustaxona nomi
                    </label>
                    <input
                      type="text"
                      value={settings.workshopName}
                      onChange={(e) => setSettings({ ...settings, workshopName: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Mas’ul profil va roli (o‘zgarmas)
                    </label>
                    <input
                      type="text"
                      disabled
                      value={`${currentAdminName} — ${currentAdminRole}`}
                      className="w-full px-3.5 py-2 text-sm bg-stone-100 text-stone-500 border border-stone-200 rounded-lg cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Ish boshlanish vaqti
                    </label>
                    <input
                      type="time"
                      value={settings.workStartTime}
                      onChange={(e) => setSettings({ ...settings, workStartTime: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Ish tugash vaqti
                    </label>
                    <input
                      type="time"
                      value={settings.workEndTime}
                      onChange={(e) => setSettings({ ...settings, workEndTime: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Kechikish uchun ruxsat etilgan me’yor (daqiqa)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={settings.gracePeriodMinutes}
                      onChange={(e) => setSettings({ ...settings, gracePeriodMinutes: Number(e.target.value) })}
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Kelmaganlik haqida eslatma vaqti (simulyatsiya)
                    </label>
                    <input
                      type="time"
                      value={settings.missingCheckInAlertTime}
                      onChange={(e) => setSettings({ ...settings, missingCheckInAlertTime: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-stone-100">
                  <span className="text-xs text-stone-500">
                    Vaqt mintaqasi: Asia/Tashkent (O‘zbekiston, UTC+5)
                  </span>
                  <button
                    onClick={() => showToast('Ustaxona sozlamalari muvaffaqiyatli saqlandi')}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-[#1B4332] text-white hover:bg-[#143325] transition-colors"
                  >
                    Sozlamalarni saqlash
                  </button>
                </div>
              </div>

              {/* Demo Information & Reset Card */}
              <div className="bg-white rounded-xl border border-stone-200/90 p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">Demo rejimi va ma’lumotlarni tiklash</h3>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                    Demo rejimida barcha o‘zgarishlar joriy brauzer xotirasida ishlaydi. Haqiqiy tizim rejimida esa barcha o‘zgarishlar asosiy server va ma’lumotlar bazasiga yuboriladi.
                  </p>
                </div>
                <div className="pt-1">
                  <button
                    onClick={() => setConfirmResetModal(true)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 transition-colors inline-flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Demo ma’lumotlarini tiklash</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ==========================================
          MODAL: EDIT ATTENDANCE RECORD
      ========================================== */}
      {editingAttendance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-stone-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">Davomat yozuvini tahrirlash</h3>
                <p className="text-xs text-stone-500">
                  {editingAttendance.employee.fullName} • {formatShortUzbekDate(editingAttendance.date)}
                </p>
              </div>
              <button
                onClick={() => setEditingAttendance(null)}
                className="p-1 text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={saveEditedAttendance} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Davomat holati
                </label>
                <select
                  value={editingAttendance.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setEditingAttendance(prev => ({
                      ...prev,
                      status: nextStatus,
                      checkIn:
                        nextStatus === 'Kelgan' && !prev.checkIn
                          ? settings.workStartTime
                          : nextStatus === 'Kechikkan' && !prev.checkIn
                          ? '08:50'
                          : prev.checkIn,
                      confirmAbsence: nextStatus === 'Kelmagan' ? prev.confirmAbsence : false
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                >
                  <option value="Belgilanmagan">Belgilanmagan — tekshirish kerak</option>
                  <option value="Kelgan">Kelgan</option>
                  <option value="Kechikkan">Kechikkan</option>
                  <option value="Kelmagan">Kelmagan (Tasdiqlash talab etiladi)</option>
                  <option value="Ruxsatda">Ruxsatda (Kelishilgan javob)</option>
                  <option value="Dam olish kuni">Dam olish kuni</option>
                </select>
              </div>

              {(editingAttendance.status === 'Kelgan' || editingAttendance.status === 'Kechikkan') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Kelish vaqti *
                    </label>
                    <input
                      type="time"
                      required
                      value={editingAttendance.checkIn}
                      onChange={(e) => setEditingAttendance({ ...editingAttendance, checkIn: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                      Ketish vaqti
                    </label>
                    <input
                      type="time"
                      value={editingAttendance.checkOut}
                      onChange={(e) => setEditingAttendance({ ...editingAttendance, checkOut: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>
              )}

              {editingAttendance.status === 'Kelmagan' && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-2">
                  <div className="text-xs text-red-900 font-medium">
                    Diqqat: Xodim haqiqatan ham ishga kelmaganini faqat Nazoratchi tasdiqlashi mumkin.
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-red-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingAttendance.confirmAbsence}
                      onChange={(e) =>
                        setEditingAttendance({ ...editingAttendance, confirmAbsence: e.target.checked })
                      }
                      className="rounded border-red-300 text-[#1B4332] focus:ring-0"
                    />
                    <span>Xodim bugun ishga kelmaganini tasdiqlayman</span>
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Izoh yoki sabab
                </label>
                <input
                  type="text"
                  value={editingAttendance.note}
                  onChange={(e) => setEditingAttendance({ ...editingAttendance, note: e.target.value })}
                  placeholder="Masalan: Shifokor ko‘rigida, tirbandlik va h.k."
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setEditingAttendance(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={liveMutationLoading}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#1B4332] text-white hover:bg-[#143325] disabled:opacity-50"
                >
                  {liveMutationLoading ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==========================================
          MODAL: ADD / EDIT EMPLOYEE
      ========================================== */}
      {employeeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-stone-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <h3 className="text-sm font-semibold text-stone-900">
                {employeeModal.mode === 'add' ? 'Yangi xodim qo‘shish' : 'Xodim ma’lumotlarini tahrirlash'}
              </h3>
              <button
                onClick={() => setEmployeeModal(null)}
                className="p-1 text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Familiya va ism *
                </label>
                <input
                  type="text"
                  required
                  value={employeeModal.data.fullName}
                  onChange={(e) =>
                    setEmployeeModal({
                      ...employeeModal,
                      data: { ...employeeModal.data, fullName: e.target.value }
                    })
                  }
                  placeholder="Masalan: Usmonov Sherzod"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Lavozimi
                  </label>
                  <select
                    value={employeeModal.data.position}
                    onChange={(e) =>
                      setEmployeeModal({
                        ...employeeModal,
                        data: { ...employeeModal.data, position: e.target.value }
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  >
                    {POSITIONS.map(pos => (
                      <option key={pos} value={pos}>{pos}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Holati
                  </label>
                  <select
                    value={employeeModal.data.status}
                    onChange={(e) =>
                      setEmployeeModal({
                        ...employeeModal,
                        data: { ...employeeModal.data, status: e.target.value }
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  >
                    <option value="Faol">Faol</option>
                    <option value="Nofaol">Nofaol</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Telefon raqami
                </label>
                <input
                  type="text"
                  value={employeeModal.data.phone}
                  onChange={(e) =>
                    setEmployeeModal({
                      ...employeeModal,
                      data: { ...employeeModal.data, phone: e.target.value }
                    })
                  }
                  placeholder="+998 90 123 45 67"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Ish jadvali
                  </label>
                  <input
                    type="text"
                    value={employeeModal.data.schedule}
                    onChange={(e) =>
                      setEmployeeModal({
                        ...employeeModal,
                        data: { ...employeeModal.data, schedule: e.target.value }
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Dam olish kuni
                  </label>
                  <select
                    value={employeeModal.data.dayOff}
                    onChange={(e) =>
                      setEmployeeModal({
                        ...employeeModal,
                        data: { ...employeeModal.data, dayOff: e.target.value }
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                  >
                    <option value="Yakshanba">Yakshanba</option>
                    <option value="Shanba">Shanba</option>
                    <option value="Juma">Juma</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setEmployeeModal(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={liveMutationLoading}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#1B4332] text-white hover:bg-[#143325] disabled:opacity-50"
                >
                  {liveMutationLoading ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==========================================
          MODAL: CONFIRM DEACTIVATE EMPLOYEE
      ========================================== */}
      {confirmDeactivate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-stone-200 shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-amber-100 text-amber-800">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-stone-900">Xodimni nofaol holatga o‘tkazish</h3>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Siz <strong>{confirmDeactivate.fullName}</strong>ni nofaol holatga o‘tkazmoqchimisiz? Xodimning avvalgi davomat tarixi o‘chib ketmaydi, faqat bugungi faol ro‘yxatdan chiqariladi.
            </p>
            {operatingMode === 'live' && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Nofaol holatga o‘tkazish sababi *
                </label>
                <input
                  type="text"
                  required
                  value={deactivateReason}
                  onChange={(e) => setDeactivateReason(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmDeactivate(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200"
              >
                Bekor qilish
              </button>
              <button
                disabled={liveMutationLoading}
                onClick={confirmDeactivateEmployee}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
              >
                Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          MODAL: CONFIRM DEMO RESET
      ========================================== */}
      {confirmResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-stone-200 shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-amber-100 text-amber-800">
                <RotateCcw className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-stone-900">Demo ma’lumotlarini tiklash</h3>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Barcha kiritilgan davomat o‘zgarishlari, yangi qo‘shilgan xodimlar va sozlamalar dastlabki namoyish holatiga qaytariladi. Davom etasizmi?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmResetModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleResetDemo}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#1B4332] text-white hover:bg-[#143325]"
              >
                Ha, tiklash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}