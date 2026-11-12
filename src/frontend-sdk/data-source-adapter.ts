// ============================================================================
// FILE: src/frontend-sdk/data-source-adapter.ts
// Hybrid Data Source Adapter (Live Fastify Backend <-> Demo Fallback)
// ============================================================================
import { LambertiApiClient, LambertiApiError } from './lamberti-api-client.js';
import {
  ATTENDANCE_STATUS_TO_UZBEK,
  POSITION_TO_UZBEK,
  UZBEK_TO_ATTENDANCE_STATUS,
  UZBEK_TO_POSITION,
  DailyAttendanceItemDto,
  EmployeeDto,
  isoToTashkentHHMM,
  tashkentHHMMToIso,
  UiUzbekAttendanceStatus,
} from './api-types.js';

export type ConnectionMode = 'checking' | 'live_authenticated' | 'live_login_required' | 'demo_fallback';

export interface UiEmployeeShape {
  id: string;
  employeeCode?: string;
  fullName: string;
  position: string;
  phone: string;
  status: 'Faol' | 'Nofaol';
  schedule: string;
  dayOff: string;
  hiredDate: string;
  workScheduleId?: string;
}

export interface UiAttendanceRecordShape {
  status: UiUzbekAttendanceStatus;
  checkIn: string;
  checkOut: string;
  note: string;
}

export function mapBackendEmployeeToUi(dto: EmployeeDto): UiEmployeeShape {
  return {
    id: dto.id,
    employeeCode: dto.employeeCode,
    fullName: dto.fullName,
    position: POSITION_TO_UZBEK[dto.position] ?? 'Tikuvchi',
    phone: dto.phone ?? '+998 90 —',
    status: dto.employmentStatus === 'INACTIVE' ? 'Nofaol' : 'Faol',
    schedule: `${dto.workSchedule.startTime}–${dto.workSchedule.endTime} (${dto.workSchedule.name})`,
    dayOff: dto.workSchedule.name.includes('Du–Ju') ? 'Shanba' : 'Yakshanba',
    hiredDate: dto.hiredDate,
    workScheduleId: dto.workSchedule.id,
  };
}

export function mapBackendAttendanceItemsToUiDateMap(
  items: DailyAttendanceItemDto[]
): Record<string, UiAttendanceRecordShape> {
  const map: Record<string, UiAttendanceRecordShape> = {};
  for (const item of items) {
    map[item.employeeId] = {
      status: ATTENDANCE_STATUS_TO_UZBEK[item.effectiveStatus] ?? 'Belgilanmagan',
      checkIn: isoToTashkentHHMM(item.checkInAt),
      checkOut: isoToTashkentHHMM(item.checkOutAt),
      note: item.note ?? '',
    };
  }
  return map;
}

export class LambertiDataSourceAdapter {
  constructor(private readonly apiClient: LambertiApiClient) {}

  async probeBackendAndSession(): Promise<{
    mode: ConnectionMode;
    user?: { fullName: string; displayRole: string; role: string };
  }> {
    try {
      await this.apiClient.checkReady();
    } catch {
      return { mode: 'demo_fallback' };
    }

    try {
      const refreshed = await this.apiClient.refreshSession();
      return {
        mode: 'live_authenticated',
        user: {
          fullName: refreshed.user.fullName,
          displayRole: refreshed.user.displayRole,
          role: refreshed.user.role,
        },
      };
    } catch (err) {
      if (err instanceof LambertiApiError && (err.statusCode === 401 || err.statusCode === 403)) {
        return { mode: 'live_login_required' };
      }
      return { mode: 'demo_fallback' };
    }
  }

  async saveUiAttendanceChange(params: {
    employeeId: string;
    workDate: string;
    uiStatus: UiUzbekAttendanceStatus;
    checkInHHMM: string;
    checkOutHHMM: string;
    confirmAbsence: boolean;
    note: string;
  }) {
    const targetStatus = UZBEK_TO_ATTENDANCE_STATUS[params.uiStatus];

    if (targetStatus === 'CONFIRMED_ABSENT') {
      return this.apiClient.confirmAbsence(params.employeeId, {
        workDate: params.workDate,
        confirmAbsence: params.confirmAbsence,
        absenceReason: params.note.trim() || 'Nazoratchi tomonidan tasdiqlangan kelmaslik',
        note: params.note.trim(),
      });
    }

    return this.apiClient.correctAttendance(params.employeeId, {
      workDate: params.workDate,
      targetStatus,
      checkInAt: params.checkInHHMM
        ? tashkentHHMMToIso(params.workDate, params.checkInHHMM)
        : null,
      checkOutAt: params.checkOutHHMM
        ? tashkentHHMMToIso(params.workDate, params.checkOutHHMM)
        : null,
      confirmAbsence: params.confirmAbsence,
      correctionReason: params.note.trim() || 'Nazoratchi tomonidan davomat yangilandi',
      note: params.note.trim(),
    });
  }

  async createEmployeeFromUi(form: {
    fullName: string;
    position: string;
    phone: string;
    workScheduleId?: string;
    hiredDate: string;
  }) {
    const randomCode = `LMB-${String(Math.floor(100 + Math.random() * 900))}`;
    return this.apiClient.createEmployee({
      employeeCode: randomCode,
      fullName: form.fullName,
      position: UZBEK_TO_POSITION[form.position] ?? 'TAILOR',
      phone: form.phone,
      workScheduleId: form.workScheduleId,
      hiredDate: form.hiredDate,
    });
  }
}
