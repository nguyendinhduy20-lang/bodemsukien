import React, { useMemo, useState } from 'react';
import { AlarmClock, Bell, Download, Moon, Sun } from 'lucide-react';
import type { CountdownEvent, ReminderCadence, UserPreferences } from '../types/countdown';
import {
  computeCountdown,
  formatVietnameseDate,
  getReminderScheduleForEvent,
  pad2,
} from '../utils/countdown';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface NotificationSettingsViewProps {
  events: CountdownEvent[];
  preferences: UserPreferences;
  nowMs: number;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onPreviewAlarm: (event: CountdownEvent) => void;
  onShowToast: (msg: string) => void;
}

const CADENCE_OPTIONS: {
  id: ReminderCadence;
  title: string;
  description: string;
}[] = [
  {
    id: 'daily',
    title: 'Hàng ngày trong tháng cuối (Mặc định)',
    description:
      'Khi sự kiện đã vào mốc ≤ 1 tháng, ứng dụng tự động nhắc lại mỗi ngày vào khung giờ đã chọn cho đến đúng ngày diễn ra.',
  },
  {
    id: 'milestones',
    title: 'Theo mốc quan trọng (30 · 14 · 7 · 3 · 1 · 0 ngày)',
    description: 'Chỉ gửi nhắc nhở vào các mốc ngày trọng yếu trong vòng 1 tháng cuối.',
  },
  {
    id: 'weekly',
    title: 'Hàng tuần trong tháng cuối',
    description: 'Nhắc khi vừa vào mốc ≤ 1 tháng, sau đó mỗi 7 ngày, trước 1 ngày và đúng ngày diễn ra.',
  },
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export const NotificationSettingsView: React.FC<NotificationSettingsViewProps> = ({
  events,
  preferences,
  nowMs,
  onUpdatePreferences,
  onPreviewAlarm,
  onShowToast,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const activeUrgentSchedules = useMemo(() => {
    return events
      .filter((e) => e.status === 'active' && e.notifyEnabled)
      .map((event) => {
        const snap = computeCountdown(event, nowMs);
        const schedule = getReminderScheduleForEvent(event, preferences.reminderCadence, nowMs);
        return { event, snap, schedule };
      })
      .sort((a, b) => a.snap.targetEpochMs - b.snap.targetEpochMs);
  }, [events, preferences.reminderCadence, nowMs]);

  const requestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onShowToast('Trình duyệt hiện tại không hỗ trợ Web Notifications.');
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      onShowToast('Đã cấp quyền thông báo trình duyệt.');
    } else if (result === 'denied') {
      onShowToast('Quyền thông báo đang bị chặn trong cài đặt trình duyệt.');
    }
  };

  const sendTestNotification = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onShowToast('Trình duyệt không hỗ trợ Web Notifications.');
      return;
    }
    if (Notification.permission !== 'granted') {
      onShowToast('Vui lòng cấp quyền thông báo trước khi kiểm thử.');
      return;
    }
    new Notification('Mốc — Thông báo kiểm thử', {
      body: 'Hệ thống sẽ tự động nhắc nhở khi sự kiện còn ≤ 1 tháng theo múi giờ của bạn.',
      icon: '/pwa-192x192.png',
    });
    onShowToast('Đã gửi thông báo thử.');
  };

  const triggerAlarmPreview = () => {
    const importantEvent =
      events.find((e) => e.status === 'active' && e.reminderMode === 'important') ??
      events.find((e) => e.status === 'active') ?? {
        id: 'preview-alarm',
        ownerId: 'local',
        title: 'Sự kiện quan trọng (Kiểm thử báo thức)',
        eventDate: new Date(nowMs).toISOString().slice(0, 10),
        eventTime: '07:00',
        timezone: preferences.timezone,
        note: '',
        status: 'active' as const,
        notifyEnabled: true,
        reminderMode: 'important' as const,
        repeatYearly: false,
        backgroundPreset: '',
        sentMilestones: [],
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
    onPreviewAlarm(importantEvent);
  };

  return (
    <section aria-labelledby="notif-settings-heading" className="space-y-12">
      <div className="border-b border-[#E5E5E5] pb-8 dark:border-[#262626]">
        <h1
          id="notif-settings-heading"
          className="text-3xl font-bold tracking-tight text-[#0A0A0A] sm:text-4xl dark:text-[#FAFAFA]"
        >
          Cài đặt thông báo & đồng bộ
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
          Khi sự kiện bước vào mốc ≤ 1 tháng lịch, hệ thống tự động nhắc lại hằng ngày cho đến đúng
          ngày diễn ra. Trạng thái từng ngày đã nhắc được đồng bộ trên Firestore để Web PWA và
          Android không gửi trùng lặp.
        </p>
      </div>

      {/* Core controls grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Left: Cadence & Timezone */}
        <div className="space-y-6 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Thông báo sự kiện ≤ 1 tháng
              </h2>
              <p className="mt-1 text-sm text-[#525252] dark:text-[#A3A3A3]">
                Bật hoặc tắt toàn bộ nhắc nhở tự động cho tài khoản.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.notificationsEnabled}
              aria-label="Bật tắt thông báo tự động"
              onClick={() =>
                void onUpdatePreferences({
                  notificationsEnabled: !preferences.notificationsEnabled,
                })
              }
              className={`inline-flex min-h-[44px] min-w-[76px] shrink-0 items-center justify-center rounded-xl border px-4 text-xs font-semibold transition-colors ${
                preferences.notificationsEnabled
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'border-[#D4D4D4] bg-white text-[#525252] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]'
              }`}
            >
              {preferences.notificationsEnabled ? 'Đang bật' : 'Đang tắt'}
            </button>
          </div>

          <fieldset className="space-y-3 border-t border-[#E5E5E5] pt-6 dark:border-[#262626]">
            <legend className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Tần suất nhắc trong 1 tháng cuối
            </legend>
            {CADENCE_OPTIONS.map((opt) => {
              const selected = preferences.reminderCadence === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                    selected
                      ? 'border-[#0A0A0A] bg-white dark:border-[#FAFAFA] dark:bg-[#0A0A0A]'
                      : 'border-[#E5E5E5] bg-transparent hover:border-[#A3A3A3] dark:border-[#262626] dark:hover:border-[#525252]'
                  }`}
                >
                  <input
                    type="radio"
                    name="reminder-cadence"
                    value={opt.id}
                    checked={selected}
                    onChange={() => void onUpdatePreferences({ reminderCadence: opt.id })}
                    className="mt-1 h-4 w-4 accent-[#991B1B] dark:accent-[#F87171]"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {opt.title}
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                      {opt.description}
                    </span>
                  </div>
                </label>
              );
            })}
          </fieldset>

          <div className="grid grid-cols-1 gap-4 border-t border-[#E5E5E5] pt-6 sm:grid-cols-2 dark:border-[#262626]">
            <div>
              <label
                htmlFor="reminder-hour-select"
                className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Khung giờ nhận thông báo
              </label>
              <select
                id="reminder-hour-select"
                value={preferences.reminderHour}
                onChange={(e) =>
                  void onUpdatePreferences({ reminderHour: Number(e.target.value) })
                }
                className="mt-2 min-h-[44px] w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm tabular-nums text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {pad2(h)}:00 (Giờ địa phương)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Múi giờ đang áp dụng
              </span>
              <p className="mt-2 flex min-h-[44px] items-center rounded-xl border border-[#E5E5E5] bg-white px-3 font-mono text-xs text-[#525252] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]">
                {preferences.timezone}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Web Push, Android Alarm Preview, PWA Install, Theme */}
        <div className="space-y-6 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
          <div>
            <h2 className="text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Quyền thông báo &amp; Kiểm thử báo thức Android
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              Trạng thái trình duyệt:{' '}
              <strong className="text-[#0A0A0A] dark:text-[#FAFAFA]">
                {permission === 'granted'
                  ? 'Đã cấp quyền'
                  : permission === 'denied'
                    ? 'Đang bị chặn'
                    : permission === 'unsupported'
                      ? 'Không hỗ trợ trên trình duyệt này'
                      : 'Chưa cấp quyền'}
              </strong>
              . Với sự kiện chọn chế độ <strong>Quan trọng</strong>, ứng dụng Android sẽ kết nối
              đồng hồ báo thức và đổ chuông liên tục cho đến khi bạn tự tắt.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {permission !== 'granted' && permission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void requestNotificationPermission()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0A0A0A] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  Cấp quyền thông báo
                </button>
              )}
              <button
                type="button"
                onClick={sendTestNotification}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D4D4D4] bg-white px-5 py-2.5 text-sm font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F0F0F0] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C1C]"
              >
                Gửi thông báo thử
              </button>
              <button
                type="button"
                onClick={triggerAlarmPreview}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#991B1B]/40 bg-white px-5 py-2.5 text-sm font-semibold text-[#991B1B] transition-colors hover:bg-[#991B1B]/[0.05] dark:border-[#F87171]/40 dark:bg-[#0A0A0A] dark:text-[#F87171] dark:hover:bg-[#F87171]/10"
              >
                <AlarmClock className="h-4 w-4" aria-hidden="true" />
                Xem thử báo thức (Chế độ quan trọng)
              </button>
            </div>
          </div>

          <div className="border-t border-[#E5E5E5] pt-6 dark:border-[#262626]">
            <h2 className="text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Giao diện tương phản cao (WCAG AAA)
            </h2>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A3A3A3]">
              Chọn chế độ Sáng hoặc Tối đồng bộ trên thiết bị.
            </p>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => void onUpdatePreferences({ theme: 'light' })}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                  preferences.theme === 'light'
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'border-[#D4D4D4] bg-white text-[#525252] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]'
                }`}
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                Chế độ Sáng
              </button>
              <button
                type="button"
                onClick={() => void onUpdatePreferences({ theme: 'dark' })}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                  preferences.theme === 'dark'
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'border-[#D4D4D4] bg-white text-[#525252] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]'
                }`}
              >
                <Moon className="h-4 w-4" aria-hidden="true" />
                Chế độ Tối
              </button>
            </div>
          </div>

          <div className="border-t border-[#E5E5E5] pt-6 dark:border-[#262626]">
            <h2 className="text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Cài đặt Web App (PWA)
            </h2>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A3A3A3]">
              {isInstalled
                ? 'Ứng dụng đang chạy ở chế độ cài đặt độc lập (Standalone PWA).'
                : 'Cài đặt lên màn hình chính để mở nhanh và dùng chế độ ngoại tuyến (Offline-first).'}
            </p>
            {!isInstalled && (
              <div className="mt-4">
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0A0A0A] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Cài đặt ứng dụng Mốc
                  </button>
                ) : isIOS ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide((v) => !v)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D4D4D4] bg-white px-5 py-2.5 text-sm font-semibold text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Hướng dẫn cài trên iOS Safari
                    </button>
                    {showIOSGuide && (
                      <p className="mt-3 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                        1. Nhấn nút Chia sẻ (Share) ở thanh công cụ Safari. 2. Chọn Thêm vào màn hình
                        chính (Add to Home Screen).
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                    Service Worker và Web App Manifest đã sẵn sàng. Khi mở trực tiếp trên trình duyệt
                    Chrome hoặc Edge, chọn biểu tượng Cài đặt trên thanh địa chỉ.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live upcoming reminder schedule */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
          Lịch nhắc dự kiến theo sự kiện hiện có
        </h2>
        {activeUrgentSchedules.length === 0 ? (
          <p className="rounded-3xl border border-[#E5E5E5] p-6 text-sm text-[#525252] dark:border-[#262626] dark:text-[#A3A3A3]">
            Chưa có sự kiện nào đang bật nhắc nhở tự động.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] dark:border-[#262626]">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs font-semibold text-[#525252] dark:border-[#262626] dark:bg-[#141414] dark:text-[#A3A3A3]">
                  <th className="px-4 py-3">Sự kiện</th>
                  <th className="px-4 py-3">Ngày diễn ra</th>
                  <th className="px-4 py-3">Chế độ Android</th>
                  <th className="px-4 py-3">Trạng thái cửa sổ ≤ 1 tháng</th>
                  <th className="px-4 py-3">Các mốc thông báo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
                {activeUrgentSchedules.map(({ event, snap, schedule }) => {
                  const previewItems = schedule.slice(0, 6);
                  return (
                    <tr key={event.id} className="bg-white dark:bg-[#0A0A0A]">
                      <td className="px-4 py-4 font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {event.title}
                      </td>
                      <td className="px-4 py-4 tabular-nums text-[#525252] dark:text-[#A3A3A3]">
                        {formatVietnameseDate(event.eventDate)} · {event.eventTime}
                      </td>
                      <td className="px-4 py-4 text-xs">
                        <span
                          className={
                            event.reminderMode === 'important'
                              ? 'font-semibold text-[#991B1B] dark:text-[#F87171]'
                              : 'text-[#525252] dark:text-[#A3A3A3]'
                          }
                        >
                          {event.reminderMode === 'important'
                            ? 'Báo thức liên tục'
                            : 'Thông báo nổi'}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={
                            snap.isWithinOneMonth
                              ? 'font-semibold text-[#991B1B] dark:text-[#F87171]'
                              : 'text-[#525252] dark:text-[#A3A3A3]'
                          }
                        >
                          {snap.isWithinOneMonth
                            ? `Đang kích hoạt (còn ${snap.calendarDaysRemaining} ngày)`
                            : `Chưa vào mốc (còn ${snap.calendarDaysRemaining} ngày)`}
                        </span>
                      </td>
                      <td className="px-4 py-4 tabular-nums text-xs text-[#525252] dark:text-[#A3A3A3]">
                        {previewItems
                          .map(
                            (m) =>
                              `${m.daysBefore}d (${m.triggerDate.slice(5)}${m.isSent ? ' ✓' : ''})`
                          )
                          .join(' · ')}
                        {schedule.length > 6 ? ` · +${schedule.length - 6} mốc` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
