export type Role = "super_admin" | "admin" | "employee";

export type EmploymentType = "permanent" | "senior" | "probation" | "intern";

export const EMPLOYMENT_TYPES: { id: EmploymentType; label: string }[] = [
  { id: "permanent", label: "Permanent" },
  { id: "senior", label: "Senior staff" },
  { id: "probation", label: "Probation" },
  { id: "intern", label: "Intern" },
];

export interface LeaveAllowance {
  casual: number;
  sick: number;
  paid: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  title: string;
  role: Role;
  active: boolean;
  joinedOn: string; // yyyy-MM-dd
  employmentType?: EmploymentType;
  /** Per-person yearly quota. Missing fields fall back to Settings. */
  leaveAllowanceOverride?: Partial<LeaveAllowance>;
}

/** A user as the UI sees it: never carries the password. */
export type PublicUser = Omit<User, "password">;

export type Status =
  | "Present"
  | "Late"
  | "Half Day"
  | "Absent"
  | "On Leave"
  | "Holiday"
  | "Weekly Off";

export const STATUSES: Status[] = [
  "Present",
  "Late",
  "Half Day",
  "Absent",
  "On Leave",
  "Holiday",
  "Weekly Off",
];

export type WorkMode = "office" | "remote" | "shoot" | "offsite";

export type OffsiteReasonCategory = "wfh" | "shoot" | "other";

export const OFFSITE_REASONS: { id: OffsiteReasonCategory; label: string }[] = [
  { id: "shoot", label: "Shoot" },
  { id: "wfh", label: "Work from home" },
  { id: "other", label: "Other official work" },
];

export const offsiteReasonLabel = (c?: OffsiteReasonCategory) =>
  OFFSITE_REASONS.find((r) => r.id === c)?.label ?? "Off-site work";

export const workModeForReason = (c?: OffsiteReasonCategory): WorkMode =>
  c === "shoot" ? "shoot" : c === "other" ? "offsite" : "remote";

export interface AttendanceRecord {
  id: string;
  userId: string;
  date: string; // yyyy-MM-dd in Asia/Kolkata
  checkIn?: string; // ISO timestamp
  checkOut?: string; // ISO timestamp
  checkInAt?: Coords; // where they were, when known
  checkOutAt?: Coords;
  mode?: WorkMode;
  statusOverride?: Status;
  lateReason?: string;
  lateReasonAt?: string;
  /** Admin removed this late mark; it does not consume the monthly buffer. */
  lateExcused?: boolean;
  corrected?: boolean;
  demo?: boolean;
}

export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface LoginRequest {
  id: string;
  userId: string;
  date: string; // IST day the request belongs to
  createdAt: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  distance?: number;
  /** True when the person could not share location and asked for approval instead. */
  locationUnavailable?: boolean;
  reason: string;
  reasonCategory?: OffsiteReasonCategory;
  status: RequestStatus;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** A shoot / off-site slot during (or instead of part of) a working day. */
export interface OffsiteRequest {
  id: string;
  userId: string;
  date: string; // yyyy-MM-dd IST
  from: string; // HH:mm IST
  to: string; // HH:mm IST
  reasonCategory: OffsiteReasonCategory;
  reason: string;
  status: RequestStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface OptionalHolidayRequest {
  id: string;
  userId: string;
  holidayId: string;
  date: string;
  status: RequestStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export type LeaveType = "casual" | "sick" | "paid" | "unpaid";

export const LEAVE_TYPES: { id: LeaveType; label: string }[] = [
  { id: "casual", label: "Casual" },
  { id: "sick", label: "Sick" },
  { id: "paid", label: "Paid" },
  { id: "unpaid", label: "Unpaid" },
];

export interface LeaveRequest {
  id: string;
  userId: string;
  type: LeaveType;
  from: string;
  to: string;
  halfDay: boolean;
  days: number; // working days only
  reason: string;
  status: RequestStatus;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  demo?: boolean;
}

export type HolidayKind = "mandatory" | "optional";

export interface Holiday {
  id: string;
  date: string;
  name: string;
  kind?: HolidayKind; // missing = mandatory (older saved data)
}

export interface Settings {
  officeLat: number;
  officeLng: number;
  radiusM: number;
  workStart: string; // HH:mm
  workEnd: string;
  lateAfter: string;
  halfDayHours: number;
  weeklyOff: number[]; // 0 = Sunday
  leaveAllowance: LeaveAllowance;
  /** Monthly late-arrival buffer, in minutes (MOM: 180). */
  lateBufferMinutes: number;
  /** Minutes after workStart before an arrival counts as late. Configurable pending client confirmation. */
  lateGraceMinutes: number;
  /** Check-in at/after this IST time is a half day. Configurable pending client confirmation. */
  halfDayAfter: string; // HH:mm
  /** Counted working time is capped at this many minutes per day (MOM: 9 hours). */
  maxWorkMinutes: number;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string;
  targetUserId: string;
  date: string;
  change: string;
  reason: string;
}

export interface DB {
  version: number;
  seededOn: string;
  users: User[];
  attendance: AttendanceRecord[];
  loginRequests: LoginRequest[];
  leaves: LeaveRequest[];
  holidays: Holiday[];
  settings: Settings;
  audit: AuditEntry[];
  offsiteRequests: OffsiteRequest[];
  optionalHolidayRequests: OptionalHolidayRequest[];
}

/** What one signed-in person is allowed to read. Built by the data layer. */
export interface Scope {
  me: PublicUser;
  /** First day attendance was recorded. Nobody is absent before it. */
  trackedFrom: string;
  users: PublicUser[];
  attendance: AttendanceRecord[];
  loginRequests: LoginRequest[];
  leaves: LeaveRequest[];
  holidays: Holiday[];
  settings: Settings;
  audit: AuditEntry[];
  offsiteRequests: OffsiteRequest[];
  optionalHolidayRequests: OptionalHolidayRequest[];
}

export interface Coords {
  lat: number;
  lng: number;
  accuracy: number;
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  employee: "Employee",
};

/** The founder runs the app but does not check in, so no attendance is kept for them. */
export const keepsAttendance = (u: { role: Role }) => u.role !== "super_admin";

export const isAdminRole = (r: Role) => r === "admin" || r === "super_admin";
