// ============================================================================
// FILE: src/frontend-sdk/api-types.ts
// Complete Frontend-to-Backend DTO Contracts & Uzbek UI Label Mappers
// ============================================================================

export type BackendUserRole =
  | 'PLATFORM_ADMIN'
  | 'WORKSHOP_OWNER'
  | 'SUPERVISOR'
  | 'EMPLOYEE';

export type BackendWorkshopPosition =
  | 'SUPERVISOR'
  | 'CUTTER'
  | 'TAILOR'
  | 'PRESSER'
  | 'QUALITY_QC'
  | 'HELPER';

export type BackendEmploymentStatus = 'ACTIVE' | 'ON_LEAVE' | 'INACTIVE';

export type BackendAttendanceStatus =
  | 'UNRECORDED'
  | 'PRESENT'
  | 'LATE'
  | 'CONFIRMED_ABSENT'
  | 'ON_APPROVED_LEAVE'
  | 'SCHEDULED_DAY_OFF';

export type BackendAlertPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type BackendAlertResolutionStatus = 'OPEN' | 'RESOLVED' | 'AUTO_RESOLVED';

export type UiUzbekAttendanceStatus =
  | 'Belgilanmagan'
  | 'Kelgan'
  | 'Kechikkan'
  | 'Kelmagan'
  | 'Ruxsatda'
  | 'Dam olish kuni';

export type UiUzbekPosition =
  | 'Sex nazoratchisi'
  | 'Bichuvchi'
  | 'Tikuvchi'
  | 'Dazmolchi'
  | 'Sifat nazoratchisi'
  | 'Yordamchi';

export interface AuthenticatedUserDto {
  userId: string;
  username: string;
  fullName: string;
  displayRole: string;
  role: BackendUserRole;
  employeeId: string | null;
  permissions: string[];
}

export interface LoginResponseDto {
  user: AuthenticatedUserDto;
  csrfToken: string;
  expiresAt: string;
}

export interface WorkScheduleDto {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  gracePeriodMinutes: number;
  isDefault: boolean;
}

export interface EmployeeDto {
  id: string;
  employeeCode: string;
  fullName: string;
  position: BackendWorkshopPosition;
  phone: string | null;
  employmentStatus: BackendEmploymentStatus;
  hiredDate: string;
  terminatedDate: string | null;
  notes: string | null;
  workSchedule: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    gracePeriodMinutes: number;
  };
}

export interface DailyAttendanceItemDto {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  workDate: string;
  effectiveStatus: BackendAttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  lateMinutes: number;
  isIncomplete: boolean;
  isScheduledDayOff: boolean;
  hasApprovedLeave: boolean;
  requiresAttention: boolean;
  note: string | null;
  persistedRecordId: string | null;
}

export interface PersistedAttendanceRecordDto {
  id: string;
  employeeId: string;
  workDate: string;
  status: BackendAttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  lateMinutes: number;
  isIncomplete: boolean;
  absenceConfirmedById: string | null;
  absenceConfirmedAt: string | null;
  absenceReason: string | null;
  note: string | null;
}

export interface AlertItemDto {
  id: string;
  dedupeKey: string;
  type: string;
  priority: BackendAlertPriority;
  resolutionStatus: BackendAlertResolutionStatus;
  workDate: string;
  titleUz: string;
  explanationUz: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    position: BackendWorkshopPosition;
  } | null;
  attendanceRecordId: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface DailyAttendanceSummaryDto {
  workDate: string;
  totalActiveEmployees: number;
  scheduledWorkingEmployees: number;
  presentOnTimeCount: number;
  lateCount: number;
  totalArrivedCount: number;
  confirmedAbsentCount: number;
  onApprovedLeaveCount: number;
  scheduledDayOffCount: number;
  unrecordedCount: number;
  incompleteRecordCount: number;
}

export const POSITION_TO_UZBEK: Record<BackendWorkshopPosition, UiUzbekPosition> = {
  SUPERVISOR: 'Sex nazoratchisi',
  CUTTER: 'Bichuvchi',
  TAILOR: 'Tikuvchi',
  PRESSER: 'Dazmolchi',
  QUALITY_QC: 'Sifat nazoratchisi',
  HELPER: 'Yordamchi',
};

export const UZBEK_TO_POSITION: Record<string, BackendWorkshopPosition> = {
  'Sex nazoratchisi': 'SUPERVISOR',
  Bichuvchi: 'CUTTER',
  Tikuvchi: 'TAILOR',
  Dazmolchi: 'PRESSER',
  'Sifat nazoratchisi': 'QUALITY_QC',
  Yordamchi: 'HELPER',
};

export const ATTENDANCE_STATUS_TO_UZBEK: Record<
  BackendAttendanceStatus,
  UiUzbekAttendanceStatus
> = {
  UNRECORDED: 'Belgilanmagan',
  PRESENT: 'Kelgan',
  LATE: 'Kechikkan',
  CONFIRMED_ABSENT: 'Kelmagan',
  ON_APPROVED_LEAVE: 'Ruxsatda',
  SCHEDULED_DAY_OFF: 'Dam olish kuni',
};

export const UZBEK_TO_ATTENDANCE_STATUS: Record<
  UiUzbekAttendanceStatus,
  BackendAttendanceStatus
> = {
  Belgilanmagan: 'UNRECORDED',
  Kelgan: 'PRESENT',
  Kechikkan: 'LATE',
  Kelmagan: 'CONFIRMED_ABSENT',
  Ruxsatda: 'ON_APPROVED_LEAVE',
  'Dam olish kuni': 'SCHEDULED_DAY_OFF',
};

export function isoToTashkentHHMM(isoString: string | null | undefined): string {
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

export function tashkentHHMMToIso(workDate: string, hhmm: string): string {
  return `${workDate}T${hhmm}:00.000+05:00`;
}
