import type {
  AttendanceRecord,
  Holiday,
  LeaveAllowance,
  LeaveRequest,
  LeaveType,
  OffsiteRequest,
  OptionalHolidayRequest,
  PublicUser,
  Scope,
  Settings,
  Status,
  WorkMode,
} from "./types";
import { atIST, dayOfWeek, daysBetween, istHHmm, toKey } from "./time";

/** Pure attendance rules. No storage access here. */

export type DayState = Status | "Awaiting" | "Upcoming" | "None";

export interface DayInfo {
  date: string;
  state: DayState;
  record?: AttendanceRecord;
  checkIn?: string;
  checkOut?: string;
  mode?: WorkMode;
  minutes: number | null;
  working: boolean; // checked in today and not yet out
  missingCheckout: boolean;
  late: boolean;
  /** Minutes after office start, when beyond the grace period. 0 otherwise. */
  lateMinutes: number;
  lateExcused: boolean;
  lateReason?: string;
  /** Approved shoot/off-site minutes counted for this day (before the daily cap). */
  offsiteMinutes: number;
  corrected: boolean;
  leave?: LeaveRequest;
  holiday?: Holiday;
}

export interface Rules {
  index: Map<string, AttendanceRecord>;
  leaves: LeaveRequest[];
  holidays: Holiday[];
  settings: Settings;
  trackedFrom: string;
  offsiteRequests: OffsiteRequest[];
  optionalHolidayRequests: OptionalHolidayRequest[];
}

export const attKey = (userId: string, date: string) => `${userId}|${date}`;

export const indexAttendance = (records: AttendanceRecord[]) => {
  const m = new Map<string, AttendanceRecord>();
  for (const r of records) m.set(attKey(r.userId, r.date), r);
  return m;
};

export const rulesFrom = (scope: Scope): Rules => ({
  index: indexAttendance(scope.attendance),
  leaves: scope.leaves,
  holidays: scope.holidays,
  settings: scope.settings,
  trackedFrom: scope.trackedFrom,
  offsiteRequests: scope.offsiteRequests ?? [],
  optionalHolidayRequests: scope.optionalHolidayRequests ?? [],
});

export const hhmmToMinutes = (hhmm: string) =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export const isWeeklyOff = (date: string, s: Settings) =>
  s.weeklyOff.includes(dayOfWeek(date));

/** Mandatory holiday on a date. Optional holidays only apply to people who took them. */
export const holidayOn = (date: string, holidays: Holiday[]) =>
  holidays.find((h) => h.date === date && h.kind !== "optional");

export const optionalHolidayOn = (date: string, holidays: Holiday[]) =>
  holidays.find((h) => h.date === date && h.kind === "optional");

export const approvedOptionalHoliday = (
  userId: string,
  date: string,
  holidays: Holiday[],
  requests: OptionalHolidayRequest[]
) => {
  const h = optionalHolidayOn(date, holidays);
  if (!h) return undefined;
  return requests.some(
    (r) => r.userId === userId && r.date === date && r.holidayId === h.id && r.status === "approved"
  )
    ? h
    : undefined;
};

export const isWorkingDay = (date: string, s: Settings, holidays: Holiday[]) =>
  !isWeeklyOff(date, s) && !holidayOn(date, holidays);

export const countWorkingDays = (
  from: string,
  to: string,
  s: Settings,
  holidays: Holiday[],
  extraOffDates: ReadonlySet<string> = new Set()
) =>
  daysBetween(from, to).filter(
    (d) => isWorkingDay(d, s, holidays) && !extraOffDates.has(d)
  ).length;

export const approvedLeaveOn = (
  userId: string,
  date: string,
  leaves: LeaveRequest[]
) =>
  leaves.find(
    (l) =>
      l.userId === userId &&
      l.status === "approved" &&
      l.from <= date &&
      l.to >= date
  );

export function dayInfo(
  userId: string,
  date: string,
  rules: Rules,
  joinedOn?: string,
  now: number = Date.now()
): DayInfo {
  const { settings, holidays, leaves, index } = rules;
  const today = toKey(now);
  const record = index.get(attKey(userId, date));
  const holiday =
    holidayOn(date, holidays) ??
    approvedOptionalHoliday(userId, date, holidays, rules.optionalHolidayRequests);
  const off = isWeeklyOff(date, settings);
  const leave =
    !holiday && !off ? approvedLeaveOn(userId, date, leaves) : undefined;

  const info: DayInfo = {
    date,
    state: "None",
    record,
    checkIn: record?.checkIn,
    checkOut: record?.checkOut,
    mode: record?.mode,
    minutes: null,
    working: false,
    missingCheckout: false,
    late: false,
    lateMinutes: 0,
    lateExcused: !!record?.lateExcused,
    lateReason: record?.lateReason,
    offsiteMinutes: 0,
    corrected: !!record?.corrected,
    leave,
    holiday,
  };

  if (joinedOn && date < joinedOn) return info;
  // No attendance was kept yet, so a day without an entry is unknown, not absent.
  if (date < rules.trackedFrom && !record && !leave) return info;

  const approvedOffsite = rules.offsiteRequests.filter(
    (r) => r.userId === userId && r.date === date && r.status === "approved"
  );
  info.offsiteMinutes = approvedOffsite.reduce(
    (n, r) => n + Math.max(0, hhmmToMinutes(r.to) - hhmmToMinutes(r.from)),
    0
  );

  if (record?.checkIn) {
    const start = new Date(record.checkIn).getTime();
    const afterStart =
      (start - new Date(atIST(date, settings.workStart)).getTime()) / 60000;
    const grace = settings.lateGraceMinutes ?? 0;
    info.lateMinutes = afterStart > grace ? Math.round(afterStart) : 0;
    info.late = info.lateMinutes > 0 && !record.lateExcused;

    // Counted time is the union of the office span and approved off-site
    // slots, so a mid-day shoot is neither lost nor double-counted.
    const intervals: [number, number][] = [];
    let end: number | null = null;
    if (record.checkOut) end = new Date(record.checkOut).getTime();
    else if (date === today) {
      info.working = true;
      end = now;
    } else info.missingCheckout = true;

    if (end != null && end > start) intervals.push([start, end]);
    for (const r of approvedOffsite) {
      const a = new Date(atIST(date, r.from)).getTime();
      let b = new Date(atIST(date, r.to)).getTime();
      if (date === today && !record.checkOut) b = Math.min(b, now);
      if (b > a) intervals.push([a, b]);
    }
    if (intervals.length) {
      intervals.sort((x, y) => x[0] - y[0]);
      let total = 0;
      let [curA, curB] = intervals[0];
      for (const [a, b] of intervals.slice(1)) {
        if (a <= curB) curB = Math.max(curB, b);
        else {
          total += curB - curA;
          [curA, curB] = [a, b];
        }
      }
      total += curB - curA;
      const cap = settings.maxWorkMinutes ?? 9 * 60;
      info.minutes = Math.min(cap, Math.max(0, total / 60000));
    }
  }

  if (record?.statusOverride) {
    info.state = record.statusOverride;
  } else if (record?.checkIn) {
    const short =
      !!record.checkOut && (info.minutes ?? 0) / 60 < settings.halfDayHours;
    const afterCutoff =
      !!settings.halfDayAfter && istHHmm(record.checkIn) >= settings.halfDayAfter;
    info.state =
      short || leave?.halfDay || afterCutoff
        ? "Half Day"
        : info.late
          ? "Late"
          : "Present";
  } else if (leave) {
    info.state = "On Leave";
  } else if (holiday) {
    info.state = "Holiday";
  } else if (off) {
    info.state = "Weekly Off";
  } else if (date > today) {
    info.state = "Upcoming";
  } else if (date === today) {
    // Never mark today absent before office hours end.
    info.state =
      now > new Date(atIST(today, settings.workEnd)).getTime()
        ? "Absent"
        : "Awaiting";
  } else {
    info.state = "Absent";
  }
  return info;
}

export interface Summary {
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  onLeave: number;
  remote: number;
  missingCheckout: number;
  lateMinutes: number;
  offsiteMinutes: number;
  minutes: number;
  daysWithHours: number;
}

export function summarize(days: DayInfo[]): Summary {
  const s: Summary = {
    present: 0,
    late: 0,
    halfDay: 0,
    absent: 0,
    onLeave: 0,
    remote: 0,
    missingCheckout: 0,
    lateMinutes: 0,
    offsiteMinutes: 0,
    minutes: 0,
    daysWithHours: 0,
  };
  for (const d of days) {
    if (d.state === "Present") s.present++;
    else if (d.state === "Late") s.late++;
    else if (d.state === "Half Day") s.halfDay++;
    else if (d.state === "Absent") s.absent++;
    else if (d.state === "On Leave") s.onLeave++;
    if (d.checkIn && d.mode !== "office" && d.mode) s.remote++;
    if (!d.lateExcused) s.lateMinutes += d.lateMinutes;
    s.offsiteMinutes += d.offsiteMinutes;
    if (d.missingCheckout) s.missingCheckout++;
    if (d.checkIn && d.checkOut && d.minutes != null) {
      s.minutes += d.minutes;
      s.daysWithHours++;
    }
  }
  return s;
}

export interface Balance {
  type: Exclude<LeaveType, "unpaid">;
  label: string;
  allowance: number;
  used: number;
  pending: number;
  remaining: number;
}

/** Yearly quota for one person: their override, else the company default.
 * Interns and probation staff get no paid leave unless an override says so. */
export function allowanceForUser(
  user: Pick<PublicUser, "employmentType" | "leaveAllowanceOverride"> | undefined,
  settings: Settings
): LeaveAllowance {
  const base = { ...settings.leaveAllowance };
  if (
    (user?.employmentType === "intern" || user?.employmentType === "probation") &&
    user.leaveAllowanceOverride?.paid == null
  )
    base.paid = 0;
  return { ...base, ...(user?.leaveAllowanceOverride ?? {}) };
}

/** Balances are derived: approving a leave lowers one, cancelling restores it. */
export function leaveBalances(
  userId: string,
  year: number,
  leaves: LeaveRequest[],
  settings: Settings,
  user?: Pick<PublicUser, "employmentType" | "leaveAllowanceOverride">
): Balance[] {
  const allowance = allowanceForUser(user, settings);
  const mine = leaves.filter(
    (l) => l.userId === userId && Number(l.from.slice(0, 4)) === year
  );
  const sum = (type: LeaveType, status: string) =>
    mine
      .filter((l) => l.type === type && l.status === status)
      .reduce((n, l) => n + l.days, 0);
  return (
    [
      ["casual", "Casual"],
      ["sick", "Sick"],
      ["paid", "Paid"],
    ] as const
  ).map(([type, label]) => {
    const used = sum(type, "approved");
    return {
      type,
      label,
      allowance: allowance[type],
      used,
      pending: sum(type, "pending"),
      remaining: allowance[type] - used,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Monthly late buffer                                                 */
/* ------------------------------------------------------------------ */

export interface LateBufferDay {
  date: string;
  lateMinutes: number;
  /** Minutes charged to the buffer (0 when excused or within grace). */
  counted: number;
  cumulative: number;
  remainingAfter: number;
  excess: number;
  reasonRequired: boolean;
  reason?: string;
  excused: boolean;
}

export interface LateBuffer {
  month: string; // yyyy-MM
  allowance: number;
  used: number;
  remaining: number;
  excess: number;
  days: LateBufferDay[];
}

/** Chronological buffer use for one person in one IST month. */
export function lateBufferForMonth(
  userId: string,
  month: string,
  rules: Rules,
  joinedOn?: string,
  now: number = Date.now()
): LateBuffer {
  const allowance = rules.settings.lateBufferMinutes ?? 180;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  let cumulative = 0;
  const days: LateBufferDay[] = [];
  for (let d = 1; d <= last; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const info = dayInfo(userId, date, rules, joinedOn, now);
    if (!info.checkIn || info.lateMinutes <= 0) continue;
    const counted = info.lateExcused ? 0 : info.lateMinutes;
    const before = cumulative;
    cumulative += counted;
    days.push({
      date,
      lateMinutes: info.lateMinutes,
      counted,
      cumulative,
      remainingAfter: Math.max(0, allowance - cumulative),
      excess: Math.max(0, cumulative - allowance),
      reasonRequired: counted > 0 && before + counted > allowance,
      reason: info.lateReason,
      excused: info.lateExcused,
    });
  }
  return {
    month,
    allowance,
    used: Math.min(allowance, cumulative),
    remaining: Math.max(0, allowance - cumulative),
    excess: Math.max(0, cumulative - allowance),
    days,
  };
}
