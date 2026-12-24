export type ReminderCadence = 'daily' | 'milestones' | 'weekly';

export type EventStatus = 'active' | 'completed' | 'archived';

export type ThemePreference = 'light' | 'dark';

export type FilterTab = 'upcoming' | 'urgent' | 'past';

export type AppSection = 'events' | 'notifications' | 'architecture';

export type EventBackgroundPreset =
  | ''
  | 'architectural'
  | 'horizon'
  | 'botanical'
  | 'nocturne'
  | 'custom';

export type EventReminderMode = 'gentle' | 'important';

export interface CountdownEvent {
  id: string;
  ownerId: string;
  title: string;
  eventDate: string; // YYYY-MM-DD
  eventTime: string; // HH:mm (default 00:00)
  timezone: string; // IANA timezone, e.g. Asia/Ho_Chi_Minh
  note: string;
  status: EventStatus;
  notifyEnabled: boolean;
  reminderMode: EventReminderMode;
  repeatYearly: boolean;
  backgroundPreset: EventBackgroundPreset;
  sentMilestones: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface EventFormValues {
  title: string;
  eventDate: string;
  eventTime: string;
  note: string;
  notifyEnabled: boolean;
  reminderMode: EventReminderMode;
  repeatYearly: boolean;
  backgroundPreset: EventBackgroundPreset;
  customBackgroundDataUrl?: string;
}

export interface UserPreferences {
  timezone: string;
  reminderCadence: ReminderCadence;
  reminderHour: number; // 0..23
  notificationsEnabled: boolean;
  theme: ThemePreference;
}

export interface CalendarDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export type CountdownState = 'urgent' | 'upcoming' | 'today' | 'past';

export interface CountdownSnapshot {
  state: CountdownState;
  isWithinOneMonth: boolean;
  isUnderSevenDays: boolean;
  isPast: boolean;
  calendarDaysRemaining: number;
  totalRemainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  targetEpochMs: number;
}

export interface ScheduledReminder {
  eventId: string;
  eventTitle: string;
  milestoneKey: string;
  label: string;
  triggerDate: string; // YYYY-MM-DD
  daysBefore: number;
  isSent: boolean;
  isToday: boolean;
}
