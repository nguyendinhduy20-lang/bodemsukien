import type {
  CalendarDate,
  CountdownEvent,
  CountdownSnapshot,
  EventFormValues,
  ReminderCadence,
  ScheduledReminder,
} from '../types/countdown';

// Validation constants synchronized verbatim with firebase-blueprint.json
export const EVENT_TITLE_MAX_LENGTH = 120;
export const EVENT_NOTE_MAX_LENGTH = 300;
export const EVENT_TIMEZONE_MAX_LENGTH = 64;
export const EVENT_DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const EVENT_TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const MAX_SENT_MILESTONES = 35;

export const DEFAULT_MILESTONE_DAYS = [30, 14, 7, 3, 1, 0] as const;

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.length <= EVENT_TIMEZONE_MAX_LENGTH ? tz : 'Asia/Ho_Chi_Minh';
  } catch {
    return 'Asia/Ho_Chi_Minh';
  }
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseCalendarDate(dateStr: string): CalendarDate | null {
  if (!EVENT_DATE_REGEX.test(dateStr)) return null;
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function formatCalendarDateISO(date: CalendarDate): string {
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month).padStart(2, '0');
  const d = String(date.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function compareCalendarDates(a: CalendarDate, b: CalendarDate): number {
  if (a.year !== b.year) return a.year < b.year ? -1 : 1;
  if (a.month !== b.month) return a.month < b.month ? -1 : 1;
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return 0;
}

export function addCalendarDays(date: CalendarDate, deltaDays: number): CalendarDate {
  const utc = Date.UTC(date.year, date.month - 1, date.day + deltaDays);
  const next = new Date(utc);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export function calendarDaysBetween(from: CalendarDate, to: CalendarDate): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Adds exactly 1 calendar month with month-end clamping for 28/29/30/31-day months
 * and leap years (e.g., 2026-01-31 -> 2026-02-28; 2028-01-31 -> 2028-02-29).
 */
export function addOneCalendarMonth(date: CalendarDate): CalendarDate {
  const nextMonth = date.month === 12 ? 1 : date.month + 1;
  const nextYear = date.month === 12 ? date.year + 1 : date.year;
  const maxDay = getDaysInMonth(nextYear, nextMonth);
  return {
    year: nextYear,
    month: nextMonth,
    day: Math.min(date.day, maxDay),
  };
}

/**
 * Subtracts 1 calendar month with month-end clamping to compute when an event
 * first enters the <= 1 calendar month reminder window.
 */
export function subtractOneCalendarMonth(date: CalendarDate): CalendarDate {
  const prevMonth = date.month === 1 ? 12 : date.month - 1;
  const prevYear = date.month === 1 ? date.year - 1 : date.year;
  const maxDay = getDaysInMonth(prevYear, prevMonth);
  return {
    year: prevYear,
    month: prevMonth,
    day: Math.min(date.day, maxDay),
  };
}

/**
 * Adds 1 calendar year with leap-day clamping (e.g., 2028-02-29 -> 2029-02-28).
 */
export function addOneCalendarYear(date: CalendarDate): CalendarDate {
  const nextYear = date.year + 1;
  const maxDay = getDaysInMonth(nextYear, date.month);
  return {
    year: nextYear,
    month: date.month,
    day: Math.min(date.day, maxDay),
  };
}

/**
 * Creates the next yearly occurrence when a recurring event is marked completed.
 */
export function createNextYearlyOccurrence(
  completedEvent: CountdownEvent,
  nextId: string,
  nowMs: number
): CountdownEvent {
  const parsed = parseCalendarDate(completedEvent.eventDate);
  const nextDateStr = parsed
    ? formatCalendarDateISO(addOneCalendarYear(parsed))
    : completedEvent.eventDate;

  return {
    ...completedEvent,
    id: nextId,
    eventDate: nextDateStr,
    status: 'active',
    sentMilestones: [],
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

/**
 * Exact check for: 0 <= (eventDate - currentDate) <= 1 calendar month.
 * Accurately handles 28, 29 (leap year), 30, and 31-day months.
 */
export function isWithinOneCalendarMonth(
  currentDate: CalendarDate,
  eventDate: CalendarDate
): boolean {
  if (compareCalendarDates(eventDate, currentDate) < 0) {
    return false;
  }
  const threshold = addOneCalendarMonth(currentDate);
  return compareCalendarDates(eventDate, threshold) <= 0;
}

/**
 * Extracts local calendar date in a specific IANA timezone.
 */
export function getCalendarDateInTimeZone(nowMs: number, timeZone: string): CalendarDate {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(new Date(nowMs));
    const year = Number(parts.find((p) => p.type === 'year')?.value ?? '1970');
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
    return { year, month, day };
  } catch {
    const d = new Date(nowMs);
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }
}

/**
 * Converts a local calendar date + HH:mm in a target IANA timezone into a UTC epoch ms.
 * Handles DST offsets cleanly via iterative Intl offset lookup.
 */
export function zonedDateTimeToEpochMs(
  dateStr: string,
  timeStr: string,
  timeZone: string
): number {
  const parsed = parseCalendarDate(dateStr);
  if (!parsed) return Date.now();
  const safeTime = EVENT_TIME_REGEX.test(timeStr) ? timeStr : '00:00';
  const [hour, minute] = safeTime.split(':').map(Number);

  const utcGuess = Date.UTC(parsed.year, parsed.month - 1, parsed.day, hour, minute, 0, 0);

  try {
    const getPartsInTz = (epochMs: number) => {
      const dtf = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
      const parts = dtf.formatToParts(new Date(epochMs));
      const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
      return Date.UTC(
        read('year'),
        read('month') - 1,
        read('day'),
        read('hour') === 24 ? 0 : read('hour'),
        read('minute'),
        read('second')
      );
    };

    const firstPass = utcGuess - (getPartsInTz(utcGuess) - utcGuess);
    const secondPass = utcGuess - (getPartsInTz(firstPass) - firstPass);
    return secondPass;
  } catch {
    return new Date(parsed.year, parsed.month - 1, parsed.day, hour, minute, 0, 0).getTime();
  }
}

export function computeCountdown(event: CountdownEvent, nowMs: number): CountdownSnapshot {
  const tz = event.timezone || getBrowserTimeZone();
  const today = getCalendarDateInTimeZone(nowMs, tz);
  const parsedEventDate = parseCalendarDate(event.eventDate) ?? today;
  const targetEpochMs = zonedDateTimeToEpochMs(event.eventDate, event.eventTime || '00:00', tz);
  const diffMs = targetEpochMs - nowMs;
  const calDays = calendarDaysBetween(today, parsedEventDate);
  const withinOneMonth = isWithinOneCalendarMonth(today, parsedEventDate);

  if (diffMs <= 0) {
    const absMs = Math.abs(diffMs);
    const elapsedDays = Math.floor(absMs / 86_400_000);
    const isSameCalendarDay = calDays === 0;
    return {
      state: isSameCalendarDay ? 'today' : 'past',
      isWithinOneMonth: isSameCalendarDay,
      isUnderSevenDays: false,
      isPast: !isSameCalendarDay,
      calendarDaysRemaining: calDays,
      totalRemainingMs: diffMs,
      days: elapsedDays,
      hours: Math.floor((absMs % 86_400_000) / 3_600_000),
      minutes: Math.floor((absMs % 3_600_000) / 60_000),
      seconds: Math.floor((absMs % 60_000) / 1000),
      targetEpochMs,
    };
  }

  const days = Math.floor(diffMs / 86_400_000);
  const hours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diffMs % 3_600_000) / 60_000);
  const seconds = Math.floor((diffMs % 60_000) / 1000);
  const isUnderSevenDays = diffMs < 7 * 86_400_000;

  return {
    state: withinOneMonth ? 'urgent' : 'upcoming',
    isWithinOneMonth: withinOneMonth,
    isUnderSevenDays,
    isPast: false,
    calendarDaysRemaining: calDays,
    totalRemainingMs: diffMs,
    days,
    hours,
    minutes,
    seconds,
    targetEpochMs,
  };
}

/**
 * Generates the reminder schedule for an event strictly within the <= 1 calendar month window.
 */
export function getReminderScheduleForEvent(
  event: CountdownEvent,
  cadence: ReminderCadence,
  nowMs: number
): ScheduledReminder[] {
  const tz = event.timezone || getBrowserTimeZone();
  const today = getCalendarDateInTimeZone(nowMs, tz);
  const todayIso = formatCalendarDateISO(today);
  const eventDate = parseCalendarDate(event.eventDate);
  if (!eventDate) return [];

  const windowStart = subtractOneCalendarMonth(eventDate);
  const windowLengthDays = Math.max(0, calendarDaysBetween(windowStart, eventDate));

  const dayOffsets = new Set<number>();

  if (cadence === 'milestones') {
    // Always notify on exact entry into the <= 1 calendar month window (handles 28/29/30/31-day months)
    dayOffsets.add(windowLengthDays);
    for (const d of DEFAULT_MILESTONE_DAYS) {
      if (d <= windowLengthDays) {
        dayOffsets.add(d);
      }
    }
  } else if (cadence === 'weekly') {
    dayOffsets.add(windowLengthDays);
    for (let d = 21; d >= 7; d -= 7) {
      if (d <= windowLengthDays) dayOffsets.add(d);
    }
    if (1 <= windowLengthDays) dayOffsets.add(1);
    dayOffsets.add(0);
  } else {
    // Daily cadence strictly within <= 1 calendar month
    for (let d = windowLengthDays; d >= 0; d--) {
      dayOffsets.add(d);
    }
  }

  const sortedOffsets = Array.from(dayOffsets).sort((a, b) => b - a);
  const sentSet = new Set(event.sentMilestones);

  return sortedOffsets.map((daysBefore) => {
    const triggerCal = addCalendarDays(eventDate, -daysBefore);
    const triggerDate = formatCalendarDateISO(triggerCal);
    const milestoneKey =
      cadence === 'daily'
        ? `D_${daysBefore}`
        : daysBefore === windowLengthDays && daysBefore !== 30
          ? `M_ENTRY_${daysBefore}`
          : `D_${daysBefore}`;
    const label =
      daysBefore === 0
        ? 'Đúng ngày diễn ra'
        : cadence === 'daily'
          ? daysBefore === windowLengthDays
            ? `Bắt đầu nhắc hằng ngày (còn ${daysBefore} ngày)`
            : `Nhắc hằng ngày · còn ${daysBefore} ngày`
          : daysBefore === windowLengthDays
            ? `Vừa vào mốc ≤ 1 tháng (còn ${daysBefore} ngày)`
            : `Còn ${daysBefore} ngày`;

    return {
      eventId: event.id,
      eventTitle: event.title,
      milestoneKey,
      label,
      triggerDate,
      daysBefore,
      isSent: sentSet.has(milestoneKey),
      isToday: triggerDate === todayIso,
    };
  });
}

/**
 * Returns notifications due right now for active events within <= 1 calendar month
 * whose milestoneKey has not yet been dispatched.
 */
export function getDueReminders(
  events: CountdownEvent[],
  cadence: ReminderCadence,
  nowMs: number
): ScheduledReminder[] {
  const due: ScheduledReminder[] = [];

  for (const event of events) {
    if (event.status !== 'active' || !event.notifyEnabled) continue;
    const tz = event.timezone || getBrowserTimeZone();
    const today = getCalendarDateInTimeZone(nowMs, tz);
    const eventDate = parseCalendarDate(event.eventDate);
    if (!eventDate) continue;
    if (!isWithinOneCalendarMonth(today, eventDate)) continue;

    const schedule = getReminderScheduleForEvent(event, cadence, nowMs);
    for (const item of schedule) {
      if (item.isToday && !item.isSent) {
        due.push(item);
      }
    }
  }

  return due;
}

export function sortEventsNearestFirst(
  events: CountdownEvent[],
  nowMs: number
): CountdownEvent[] {
  return [...events].sort((a, b) => {
    const snapA = computeCountdown(a, nowMs);
    const snapB = computeCountdown(b, nowMs);
    // Upcoming & today events come before past events, sorted nearest first
    if (!snapA.isPast && snapB.isPast) return -1;
    if (snapA.isPast && !snapB.isPast) return 1;
    if (!snapA.isPast && !snapB.isPast) {
      return snapA.targetEpochMs - snapB.targetEpochMs;
    }
    // Past events sorted most recent first
    return snapB.targetEpochMs - snapA.targetEpochMs;
  });
}

export function formatVietnameseDate(dateStr: string): string {
  const parsed = parseCalendarDate(dateStr);
  if (!parsed) return dateStr;
  return `${String(parsed.day).padStart(2, '0')} Thg ${parsed.month}, ${parsed.year}`;
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export interface EventValidationResult {
  valid: boolean;
  errors: {
    title?: string;
    eventDate?: string;
    eventTime?: string;
    note?: string;
  };
}

export function validateEventInput(values: EventFormValues): EventValidationResult {
  const errors: EventValidationResult['errors'] = {};
  const title = values.title.trim();
  const note = values.note.trim();
  const time = values.eventTime.trim() || '00:00';

  if (!title) {
    errors.title = 'Vui lòng nhập tên sự kiện.';
  } else if (title.length > EVENT_TITLE_MAX_LENGTH) {
    errors.title = `Tên sự kiện tối đa ${EVENT_TITLE_MAX_LENGTH} ký tự.`;
  }

  if (!values.eventDate.trim()) {
    errors.eventDate = 'Vui lòng chọn ngày diễn ra.';
  } else if (!parseCalendarDate(values.eventDate.trim())) {
    errors.eventDate = 'Ngày không hợp lệ (định dạng YYYY-MM-DD).';
  }

  if (!EVENT_TIME_REGEX.test(time)) {
    errors.eventTime = 'Giờ không hợp lệ (định dạng HH:mm).';
  }

  if (note.length > EVENT_NOTE_MAX_LENGTH) {
    errors.note = `Ghi chú tối đa ${EVENT_NOTE_MAX_LENGTH} ký tự.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function sanitizeEventInput(values: EventFormValues): EventFormValues {
  const allowedPresets = new Set([
    '',
    'architectural',
    'horizon',
    'botanical',
    'nocturne',
    'custom',
  ]);
  return {
    title: values.title.trim().slice(0, EVENT_TITLE_MAX_LENGTH),
    eventDate: values.eventDate.trim(),
    eventTime: EVENT_TIME_REGEX.test(values.eventTime.trim())
      ? values.eventTime.trim()
      : '00:00',
    note: values.note.trim().slice(0, EVENT_NOTE_MAX_LENGTH),
    notifyEnabled: Boolean(values.notifyEnabled),
    reminderMode: values.reminderMode === 'important' ? 'important' : 'gentle',
    repeatYearly: Boolean(values.repeatYearly),
    backgroundPreset: allowedPresets.has(values.backgroundPreset)
      ? values.backgroundPreset
      : '',
    customBackgroundDataUrl: values.customBackgroundDataUrl,
  };
}

/**
 * Generates deterministic sample countdown events relative to nowMs
 * so all visual states (< 7 days live, <= 1 month urgent, > 1 month upcoming, past/completed)
 * plus yearly repeat and personalized backgrounds are immediately visible on first load.
 */
export function createSeedEvents(nowMs: number, timeZone: string): CountdownEvent[] {
  const today = getCalendarDateInTimeZone(nowMs, timeZone);

  const inFourDays = formatCalendarDateISO(addCalendarDays(today, 4));
  const inEighteenDays = formatCalendarDateISO(addCalendarDays(today, 18));
  const inSixtyFiveDays = formatCalendarDateISO(addCalendarDays(today, 65));
  const fiveDaysAgo = formatCalendarDateISO(addCalendarDays(today, -5));

  return [
    {
      id: 'seed-launch-v2',
      ownerId: 'local',
      title: 'Ra mắt ứng dụng Mốc phiên bản 2.0',
      eventDate: inFourDays,
      eventTime: '09:00',
      timezone: timeZone,
      note: 'Phát hành đồng bộ Web PWA và bản dựng Android Jetpack Compose.',
      status: 'active',
      notifyEnabled: true,
      reminderMode: 'important',
      repeatYearly: false,
      backgroundPreset: 'nocturne',
      sentMilestones: ['D_7', 'D_6', 'D_5'],
      createdAtMs: nowMs - 86_400_000 * 10,
      updatedAtMs: nowMs - 3_600_000,
    },
    {
      id: 'seed-design-review',
      ownerId: 'local',
      title: 'Kỷ niệm thành lập studio thiết kế',
      eventDate: inEighteenDays,
      eventTime: '18:30',
      timezone: timeZone,
      note: 'Tự động tạo lại cho năm tiếp theo ngay khi sự kiện hoàn thành.',
      status: 'active',
      notifyEnabled: true,
      reminderMode: 'gentle',
      repeatYearly: true,
      backgroundPreset: '',
      sentMilestones: ['D_20', 'D_19'],
      createdAtMs: nowMs - 86_400_000 * 8,
      updatedAtMs: nowMs - 7_200_000,
    },
    {
      id: 'seed-marathon',
      ownerId: 'local',
      title: 'Giải chạy Marathon Đà Lạt 42km',
      eventDate: inSixtyFiveDays,
      eventTime: '04:30',
      timezone: timeZone,
      note: 'Nhận Race Kit tại quảng trường Lâm Viên vào chiều hôm trước.',
      status: 'active',
      notifyEnabled: true,
      reminderMode: 'important',
      repeatYearly: true,
      backgroundPreset: 'horizon',
      sentMilestones: [],
      createdAtMs: nowMs - 86_400_000 * 5,
      updatedAtMs: nowMs - 86_400_000,
    },
    {
      id: 'seed-past-demo',
      ownerId: 'local',
      title: 'Tổng kết quý IV và bảo vệ thiết kế',
      eventDate: fiveDaysAgo,
      eventTime: '14:00',
      timezone: timeZone,
      note: 'Đã hoàn thành và lưu trữ tài liệu thiết kế hệ thống.',
      status: 'completed',
      notifyEnabled: false,
      reminderMode: 'gentle',
      repeatYearly: false,
      backgroundPreset: '',
      sentMilestones: ['D_3', 'D_2', 'D_1', 'D_0'],
      createdAtMs: nowMs - 86_400_000 * 40,
      updatedAtMs: nowMs - 86_400_000 * 5,
    },
  ];
}
