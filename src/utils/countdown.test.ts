import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOneCalendarMonth,
  addOneCalendarYear,
  computeCountdown,
  createNextYearlyOccurrence,
  getDueReminders,
  getReminderScheduleForEvent,
  isLeapYear,
  isWithinOneCalendarMonth,
  parseCalendarDate,
  sortEventsNearestFirst,
  validateEventInput,
} from './countdown';
import type { CountdownEvent } from '../types/countdown';

test('leap year detection handles century and 400-year rules', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2026), false);
  assert.equal(isLeapYear(2028), true);
  assert.equal(isLeapYear(2100), false);
  assert.equal(isLeapYear(2000), true);
});

test('addOneCalendarMonth clamps Jan 31 to Feb 28 in non-leap year and Feb 29 in leap year', () => {
  assert.deepEqual(addOneCalendarMonth({ year: 2026, month: 1, day: 31 }), {
    year: 2026,
    month: 2,
    day: 28,
  });
  assert.deepEqual(addOneCalendarMonth({ year: 2028, month: 1, day: 31 }), {
    year: 2028,
    month: 2,
    day: 29,
  });
  assert.deepEqual(addOneCalendarMonth({ year: 2026, month: 3, day: 31 }), {
    year: 2026,
    month: 4,
    day: 30,
  });
  assert.deepEqual(addOneCalendarMonth({ year: 2026, month: 12, day: 23 }), {
    year: 2027,
    month: 1,
    day: 23,
  });
});

test('addOneCalendarYear advances year accurately and clamps Feb 29 to Feb 28 in non-leap year', () => {
  assert.deepEqual(addOneCalendarYear({ year: 2026, month: 12, day: 25 }), {
    year: 2027,
    month: 12,
    day: 25,
  });
  assert.deepEqual(addOneCalendarYear({ year: 2028, month: 2, day: 29 }), {
    year: 2029,
    month: 2,
    day: 28,
  });
});

test('createNextYearlyOccurrence resets status and sentMilestones while keeping repeatYearly and background', () => {
  const nowMs = Date.UTC(2026, 11, 23, 2, 0, 0);
  const completed: CountdownEvent = {
    id: 'evt-1',
    ownerId: 'u1',
    title: 'Kỷ niệm ngày cưới',
    eventDate: '2028-02-29',
    eventTime: '19:00',
    timezone: 'Asia/Ho_Chi_Minh',
    note: 'Đặt bàn trước 1 tuần',
    status: 'completed',
    notifyEnabled: true,
    reminderMode: 'important',
    repeatYearly: true,
    backgroundPreset: 'botanical',
    sentMilestones: ['D_2', 'D_1', 'D_0'],
    createdAtMs: nowMs - 1000,
    updatedAtMs: nowMs - 500,
  };

  const next = createNextYearlyOccurrence(completed, 'evt-2', nowMs);
  assert.equal(next.id, 'evt-2');
  assert.equal(next.eventDate, '2029-02-28');
  assert.equal(next.status, 'active');
  assert.equal(next.reminderMode, 'important');
  assert.equal(next.repeatYearly, true);
  assert.equal(next.backgroundPreset, 'botanical');
  assert.deepEqual(next.sentMilestones, []);
});

test('isWithinOneCalendarMonth enforces exact <= 1 calendar month boundary across leap years', () => {
  const jan31NonLeap = parseCalendarDate('2026-01-31')!;
  assert.equal(isWithinOneCalendarMonth(jan31NonLeap, parseCalendarDate('2026-02-28')!), true);
  assert.equal(isWithinOneCalendarMonth(jan31NonLeap, parseCalendarDate('2026-03-01')!), false);

  const jan31Leap = parseCalendarDate('2028-01-31')!;
  assert.equal(isWithinOneCalendarMonth(jan31Leap, parseCalendarDate('2028-02-29')!), true);
  assert.equal(isWithinOneCalendarMonth(jan31Leap, parseCalendarDate('2028-03-01')!), false);

  assert.equal(isWithinOneCalendarMonth(jan31Leap, parseCalendarDate('2028-01-30')!), false);
  assert.equal(isWithinOneCalendarMonth(jan31Leap, parseCalendarDate('2028-01-31')!), true);
});

test('computeCountdown identifies < 7 days detailed countdown, <= 1 month urgent, and > 1 month upcoming', () => {
  const nowMs = Date.UTC(2026, 11, 23, 2, 0, 0);

  const under7: CountdownEvent = {
    id: 'e1',
    ownerId: 'u1',
    title: 'Event 3 days',
    eventDate: '2026-12-26',
    eventTime: '14:30',
    timezone: 'Asia/Ho_Chi_Minh',
    note: '',
    status: 'active',
    notifyEnabled: true,
    reminderMode: 'gentle',
    repeatYearly: false,
    backgroundPreset: '',
    sentMilestones: [],
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
  const snapUnder7 = computeCountdown(under7, nowMs);
  assert.equal(snapUnder7.state, 'urgent');
  assert.equal(snapUnder7.isWithinOneMonth, true);
  assert.equal(snapUnder7.isUnderSevenDays, true);
  assert.equal(snapUnder7.days, 3);
  assert.equal(snapUnder7.hours, 5);
  assert.equal(snapUnder7.minutes, 30);

  const farFuture: CountdownEvent = {
    ...under7,
    id: 'e2',
    eventDate: '2027-03-10',
    eventTime: '00:00',
  };
  const snapFar = computeCountdown(farFuture, nowMs);
  assert.equal(snapFar.state, 'upcoming');
  assert.equal(snapFar.isWithinOneMonth, false);
  assert.equal(snapFar.isUnderSevenDays, false);
});

test('daily reminder scheduler emits every single day from <= 1 month until D-0 and deduplicates', () => {
  const nowMs = Date.UTC(2028, 1, 24, 2, 0, 0); // 2028-02-24 (5 days before leap day 2028-02-29)
  const event: CountdownEvent = {
    id: 'leap-evt',
    ownerId: 'u1',
    title: 'Ngày nhuận',
    eventDate: '2028-02-29',
    eventTime: '09:00',
    timezone: 'Asia/Ho_Chi_Minh',
    note: '',
    status: 'active',
    notifyEnabled: true,
    reminderMode: 'important',
    repeatYearly: true,
    backgroundPreset: 'horizon',
    sentMilestones: ['D_6'],
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  const dailySchedule = getReminderScheduleForEvent(event, 'daily', nowMs);
  // 2028-01-29 to 2028-02-29 inclusive = 32 daily notifications (daysBefore 31..0)
  assert.equal(dailySchedule.length, 32);
  assert.equal(dailySchedule[0].daysBefore, 31);
  assert.equal(dailySchedule[dailySchedule.length - 1].daysBefore, 0);

  const due = getDueReminders([event], 'daily', nowMs);
  assert.equal(due.length, 1);
  assert.equal(due[0].milestoneKey, 'D_5');

  const dueAfterSent = getDueReminders(
    [{ ...event, sentMilestones: ['D_6', 'D_5'] }],
    'daily',
    nowMs
  );
  assert.equal(dueAfterSent.length, 0);
});

test('sortEventsNearestFirst orders upcoming events nearest first and past events after', () => {
  const nowMs = Date.UTC(2026, 11, 23, 2, 0, 0);
  const base: CountdownEvent = {
    id: 'x',
    ownerId: 'u',
    title: 'T',
    eventDate: '2027-01-10',
    eventTime: '00:00',
    timezone: 'UTC',
    note: '',
    status: 'active',
    notifyEnabled: true,
    reminderMode: 'gentle',
    repeatYearly: false,
    backgroundPreset: '',
    sentMilestones: [],
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  const sorted = sortEventsNearestFirst(
    [
      { ...base, id: 'far', eventDate: '2027-05-01' },
      { ...base, id: 'past', eventDate: '2026-11-01' },
      { ...base, id: 'near', eventDate: '2026-12-25' },
    ],
    nowMs
  );

  assert.deepEqual(
    sorted.map((e) => e.id),
    ['near', 'far', 'past']
  );
});

test('validateEventInput rejects missing required fields and oversized inputs', () => {
  const empty = validateEventInput({
    title: '   ',
    eventDate: '',
    eventTime: '00:00',
    note: '',
    notifyEnabled: true,
    reminderMode: 'gentle',
    repeatYearly: false,
    backgroundPreset: '',
  });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.title);
  assert.ok(empty.errors.eventDate);

  const oversized = validateEventInput({
    title: 'A'.repeat(121),
    eventDate: '2026-02-29',
    eventTime: '25:99',
    note: 'B'.repeat(301),
    notifyEnabled: true,
    reminderMode: 'important',
    repeatYearly: false,
    backgroundPreset: '',
  });
  assert.equal(oversized.valid, false);
  assert.ok(oversized.errors.title);
  assert.ok(oversized.errors.eventDate);
  assert.ok(oversized.errors.eventTime);
  assert.ok(oversized.errors.note);

  const valid = validateEventInput({
    title: 'Sinh nhật công ty',
    eventDate: '2028-02-29',
    eventTime: '09:30',
    note: 'Tổ chức tại văn phòng',
    notifyEnabled: true,
    reminderMode: 'important',
    repeatYearly: true,
    backgroundPreset: 'architectural',
  });
  assert.equal(valid.valid, true);
});
