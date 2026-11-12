// ============================================================================
// FILE: src/frontend-sdk/lamberti-api-client.ts
// Complete Typed HTTP Client Verified Against Fastify v1 Route Contracts
// ============================================================================
import {
  AuthenticatedUserDto,
  DailyAttendanceItemDto,
  DailyAttendanceSummaryDto,
  EmployeeDto,
  LoginResponseDto,
  WorkScheduleDto,
  PersistedAttendanceRecordDto,
  AlertItemDto,
  BackendAttendanceStatus,
  BackendWorkshopPosition,
  BackendEmploymentStatus,
  BackendAlertResolutionStatus,
} from './api-types.js';

export class LambertiApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string,
    public readonly messageUz: string
  ) {
    super(messageUz);
    this.name = 'LambertiApiError';
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  onUnauthorized?: () => void;
}

export class LambertiApiClient {
  private baseUrl: string;
  private csrfTokenInMemory: string | null = null;
  private readonly onUnauthorized?: () => void;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://localhost:4000').replace(/\/+$/, '');
    this.onUnauthorized = options.onUnauthorized;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = (url || 'http://localhost:4000').trim().replace(/\/+$/, '');
  }

  public hasCsrfToken(): boolean {
    return Boolean(this.csrfTokenInMemory);
  }

  public setCsrfToken(token: string | null): void {
    this.csrfTokenInMemory = token;
  }

  async checkHealth(): Promise<{ status: string; service: string; timezone: string }> {
    return this.request('GET', '/api/v1/health');
  }

  async checkReady(): Promise<{ status: string; database: string }> {
    return this.request('GET', '/api/v1/ready');
  }

  async login(username: string, password: string): Promise<LoginResponseDto> {
    const response = await this.request<LoginResponseDto>('POST', '/api/v1/auth/login', {
      username,
      password,
    });
    this.csrfTokenInMemory = response.csrfToken;
    return response;
  }

  async logout(): Promise<{ messageUz: string }> {
    try {
      return await this.request<{ messageUz: string }>('POST', '/api/v1/auth/logout', {});
    } finally {
      this.csrfTokenInMemory = null;
    }
  }

  async getMe(): Promise<{ user: AuthenticatedUserDto }> {
    return this.request('GET', '/api/v1/auth/me');
  }

  async refreshSession(): Promise<LoginResponseDto> {
    const response = await this.request<LoginResponseDto>('POST', '/api/v1/auth/refresh', {});
    this.csrfTokenInMemory = response.csrfToken;
    return response;
  }

  async listWorkSchedules(): Promise<{ items: WorkScheduleDto[] }> {
    return this.request('GET', '/api/v1/employees/schedules');
  }

  async listEmployees(params?: {
    search?: string;
    position?: BackendWorkshopPosition;
    status?: BackendEmploymentStatus;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: EmployeeDto[]; total: number; page: number; pageSize: number }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.position) qs.set('position', params.position);
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request('GET', `/api/v1/employees${suffix}`);
  }

  async getEmployeeById(employeeId: string): Promise<{ employee: EmployeeDto }> {
    return this.request('GET', `/api/v1/employees/${encodeURIComponent(employeeId)}`);
  }

  async createEmployee(payload: {
    employeeCode: string;
    fullName: string;
    position: BackendWorkshopPosition;
    phone?: string | null;
    workScheduleId?: string;
    hiredDate: string;
    notes?: string | null;
  }): Promise<{ messageUz: string; employee: EmployeeDto }> {
    return this.request('POST', '/api/v1/employees', payload);
  }

  async updateEmployee(
    employeeId: string,
    payload: Partial<{
      fullName: string;
      position: BackendWorkshopPosition;
      phone: string | null;
      workScheduleId: string;
      employmentStatus: 'ACTIVE' | 'ON_LEAVE';
      notes: string | null;
    }>
  ): Promise<{ messageUz: string; employee: EmployeeDto }> {
    return this.request('PATCH', `/api/v1/employees/${encodeURIComponent(employeeId)}`, payload);
  }

  async deactivateEmployee(
    employeeId: string,
    payload: { terminatedDate?: string; reason: string }
  ): Promise<{ messageUz: string; employee: EmployeeDto }> {
    return this.request(
      'POST',
      `/api/v1/employees/${encodeURIComponent(employeeId)}/deactivate`,
      payload
    );
  }

  async getDailyAttendance(
    workDate: string,
    employeeId?: string
  ): Promise<{ workDate: string; items: DailyAttendanceItemDto[] }> {
    const qs = new URLSearchParams({ workDate });
    if (employeeId) qs.set('employeeId', employeeId);
    return this.request('GET', `/api/v1/attendance?${qs.toString()}`);
  }

  async recordArrival(
    employeeId: string,
    payload: { workDate: string; checkInAt: string; note?: string }
  ): Promise<{ messageUz: string; record: PersistedAttendanceRecordDto }> {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/arrival`,
      payload
    );
  }

  async recordDeparture(
    employeeId: string,
    payload: { workDate: string; checkOutAt: string; note?: string }
  ): Promise<{ messageUz: string; record: PersistedAttendanceRecordDto }> {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/departure`,
      payload
    );
  }

  async confirmAbsence(
    employeeId: string,
    payload: {
      workDate: string;
      confirmAbsence: boolean;
      absenceReason: string;
      note?: string;
    }
  ): Promise<{ messageUz: string; record: PersistedAttendanceRecordDto }> {
    return this.request(
      'POST',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}/confirm-absence`,
      payload
    );
  }

  async correctAttendance(
    employeeId: string,
    payload: {
      workDate: string;
      targetStatus: BackendAttendanceStatus;
      checkInAt?: string | null;
      checkOutAt?: string | null;
      confirmAbsence?: boolean;
      correctionReason: string;
      note?: string;
    }
  ): Promise<{ messageUz: string; record: PersistedAttendanceRecordDto }> {
    return this.request(
      'PATCH',
      `/api/v1/attendance/${encodeURIComponent(employeeId)}`,
      payload
    );
  }

  async listAlerts(params?: {
    resolutionStatus?: BackendAlertResolutionStatus;
    workDate?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: AlertItemDto[]; total: number; page: number; pageSize: number }> {
    const qs = new URLSearchParams();
    if (params?.resolutionStatus) qs.set('resolutionStatus', params.resolutionStatus);
    if (params?.workDate) qs.set('workDate', params.workDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request('GET', `/api/v1/alerts${suffix}`);
  }

  async resolveAlert(
    alertId: string,
    resolutionNote: string
  ): Promise<{
    messageUz: string;
    alert: {
      id: string;
      resolutionStatus: BackendAlertResolutionStatus;
      resolvedAt: string | null;
      resolutionNote: string | null;
    };
  }> {
    return this.request('POST', `/api/v1/alerts/${encodeURIComponent(alertId)}/resolve`, {
      resolutionNote,
    });
  }

  async getDailyAttendanceSummary(
    workDate: string
  ): Promise<{ summary: DailyAttendanceSummaryDto }> {
    return this.request(
      'GET',
      `/api/v1/reports/attendance/daily?workDate=${encodeURIComponent(workDate)}`
    );
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const isMutation = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method.toUpperCase());
    if (isMutation && this.csrfTokenInMemory) {
      headers['X-CSRF-Token'] = this.csrfTokenInMemory;
    }

    let response: Response;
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
        'Server bilan aloqa o‘rnatib bo‘lmadi. Tarmoq yoki server holatini tekshiring.'
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    const payload = contentType.includes('application/json')
      ? await response.json()
      : null;

    if (!response.ok) {
      const isAuthBootstrapPath =
        path === '/api/v1/auth/login' || path === '/api/v1/auth/refresh';
      if (response.status === 401 && this.onUnauthorized && !isAuthBootstrapPath) {
        this.onUnauthorized();
      }
      throw new LambertiApiError(
        response.status,
        payload?.errorCode ?? 'HTTP_ERROR',
        payload?.messageUz ?? 'So‘rovni bajarishda xatolik yuz berdi'
      );
    }

    return payload as T;
  }
}
