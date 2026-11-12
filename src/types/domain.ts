// ============================================================================
// FILE: src/types/domain.ts
// Domain Types, RBAC Matrix, and Replaceable AI Provider Interface
// ============================================================================
import { UserRole, AttendanceStatus } from '@prisma/client';

export type PermissionAction =
  | 'attendance:read'
  | 'attendance:write'
  | 'attendance:confirm_absence'
  | 'employee:read_basic'
  | 'employee:read_sensitive'
  | 'employee:write'
  | 'employee:deactivate'
  | 'alerts:read'
  | 'alerts:resolve'
  | 'production:read'
  | 'production:write'
  | 'inventory:write'
  | 'reports:read'
  | 'reports:export'
  | 'settings:manage'
  | 'ai:query'
  | 'ai:confirm_action';

export const ROLE_PERMISSIONS: Record<UserRole, readonly PermissionAction[]> = {
  PLATFORM_ADMIN: [
    'attendance:read',
    'attendance:write',
    'attendance:confirm_absence',
    'employee:read_basic',
    'employee:read_sensitive',
    'employee:write',
    'employee:deactivate',
    'alerts:read',
    'alerts:resolve',
    'production:read',
    'production:write',
    'inventory:write',
    'reports:read',
    'reports:export',
    'settings:manage',
    'ai:query',
    'ai:confirm_action',
  ],
  WORKSHOP_OWNER: [
    'attendance:read',
    'attendance:write',
    'attendance:confirm_absence',
    'employee:read_basic',
    'employee:read_sensitive',
    'employee:write',
    'employee:deactivate',
    'alerts:read',
    'alerts:resolve',
    'production:read',
    'production:write',
    'inventory:write',
    'reports:read',
    'reports:export',
    'settings:manage',
    'ai:query',
    'ai:confirm_action',
  ],
  SUPERVISOR: [
    'attendance:read',
    'attendance:write',
    'attendance:confirm_absence',
    'employee:read_basic',
    'employee:read_sensitive',
    'alerts:read',
    'alerts:resolve',
    'production:read',
    'production:write',
    'reports:read',
    'reports:export',
    'ai:query',
    'ai:confirm_action',
  ],
  EMPLOYEE: ['attendance:read', 'employee:read_basic', 'production:read'],
};

export function hasPermission(role: UserRole, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export interface EvaluatedAttendanceResult {
  finalStatus: AttendanceStatus;
  lateMinutes: number;
  isIncomplete: boolean;
  requiresAbsenceConfirmation: boolean;
}
