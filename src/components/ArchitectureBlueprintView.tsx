import React, { useMemo, useState } from 'react';
import {
  addOneCalendarMonth,
  calendarDaysBetween,
  formatCalendarDateISO,
  getReminderScheduleForEvent,
  isLeapYear,
  isWithinOneCalendarMonth,
  parseCalendarDate,
} from '../utils/countdown';
import type { CountdownEvent, ReminderCadence } from '../types/countdown';

type ProjectTreeTab = 'web' | 'android' | 'functions';

const EDGE_CASE_PRESETS: { label: string; current: string; target: string }[] = [
  { label: 'Tháng 2 thường (31/01 → 28/02/2026)', current: '2026-01-31', target: '2026-02-28' },
  { label: 'Năm nhuận (31/01 → 29/02/2028)', current: '2028-01-31', target: '2028-02-29' },
  { label: 'Vượt ngưỡng 1 ngày (31/01 → 01/03/2026)', current: '2026-01-31', target: '2026-03-01' },
  { label: 'Tháng 31 → 30 ngày (31/03 → 30/04/2026)', current: '2026-03-31', target: '2026-04-30' },
];

const PROJECT_TREES: Record<ProjectTreeTab, string> = {
  web: `web-app/
├── public/
│   ├── icon.svg
│   ├── pwa-192x192.png
│   ├── pwa-512x512.png
│   ├── pwa-maskable-512x512.png
│   └── firebase-messaging-sw.js      # Background Web Push handler
├── src/
│   ├── firebase.ts                   # Auth + Offline-first persistentLocalCache
│   ├── types/countdown.ts            # Shared DTOs & validation constants
│   ├── utils/
│   │   ├── countdown.ts              # Calendar-month, leap-year & scheduler math
│   │   ├── countdown.test.ts         # Deterministic node:test unit suite
│   │   ├── userIsolation.ts          # UID-scoped storage & owner-only guard
│   │   └── userIsolation.test.ts     # Cross-user isolation unit suite
│   ├── hooks/
│   │   ├── useCountdownStore.ts      # Auth-gated onSnapshot + sign-out wipe
│   │   └── usePWAInstall.ts          # beforeinstallprompt + online status
│   ├── components/
│   │   ├── TopBar.tsx
│   │   ├── PrivateAuthGate.tsx       # Khóa truy cập sự kiện riêng tư theo UID
│   │   ├── CountdownCard.tsx
│   │   ├── EventModal.tsx
│   │   ├── AlarmOverlay.tsx
│   │   ├── NotificationSettingsView.tsx
│   │   └── ArchitectureBlueprintView.tsx
│   └── App.tsx
├── firebase-blueprint.json
├── firestore.rules
└── vite.config.ts                    # VitePWA + Workbox precaching`,
  android: `android-app/
├── app/src/main/java/com/moc/countdown/
│   ├── MocApplication.kt             # Hilt + Firestore offline persistence
│   ├── data/
│   │   ├── auth/
│   │   │   └── SessionManager.kt     # Sign-out wipe: clearPersistence + cancel alarms
│   │   ├── model/
│   │   │   ├── CountdownEventDto.kt  # Maps Firestore /users/{uid}/events (incl. reminderMode)
│   │   │   └── UserPreferencesDto.kt
│   │   ├── repository/
│   │   │   └── EventRepositoryImpl.kt# callbackFlow wrapping addSnapshotListener
│   │   └── fcm/
│   │       ├── MocMessagingService.kt# FCM payload router (gentle vs important)
│   │       └── AlarmScheduler.kt     # AlarmClock intent + AlarmManager.setAlarmClock
│   ├── domain/
│   │   ├── CountdownCalculator.kt    # java.time.LocalDate.plusMonths(1) parity
│   │   └── ReminderPolicy.kt
│   ├── ui/
│   │   ├── theme/
│   │   │   ├── Color.kt              # WCAG AAA Monochrome + #991B1B / #F87171
│   │   │   └── Type.kt               # Plus Jakarta Sans + fontFeatureSettings="tnum"
│   │   ├── alarm/
│   │   │   └── AlarmRingActivity.kt  # FullScreenIntent + looping TYPE_ALARM until dismissed
│   │   ├── events/
│   │   │   ├── EventListScreen.kt    # LazyColumn (24dp soft rounded cards) + FAB
│   │   │   └── EventBottomSheet.kt   # Chọn chế độ nhắc: Nhẹ nhàng / Quan trọng
│   │   ├── settings/
│   │   │   └── NotificationSettingsScreen.kt
│   │   └── widget/
│   │       └── CountdownGlanceWidget.kt # Jetpack Glance Home Screen Widget
│   └── MainActivity.kt
└── build.gradle.kts                  # Compose BOM, Firebase BOM, Hilt, Glance`,
  functions: `firebase-backend/
├── firestore.rules                   # Zero-Trust owner-only rules + strict schema
├── firestore.indexes.json            # Composite index: (notifyEnabled, status, eventDate)
└── functions/src/
    ├── index.ts                      # Exports scheduled & auth trigger functions
    ├── scheduler/
    │   └── dispatchEventReminders.ts # Cloud Scheduler hourly cron (0 * * * *)
    ├── domain/
    │   └── calendarMonth.ts          # Shared exact <= 1 month & leap-year check
    ├── messaging/
    │   └── sendMulticastPush.ts      # FCM (Android) + Web Push (VAPID) fan-out
    └── cleanup/
        └── pruneStaleTokens.ts       # Removes unregistered FCM/Push tokens`,
};

const COLOR_TOKENS = [
  {
    token: 'Canvas (60%)',
    lightHex: '#FFFFFF',
    darkHex: '#0A0A0A',
    contrast: 'Nền chính',
  },
  {
    token: 'Surface (30%)',
    lightHex: '#F7F7F7',
    darkHex: '#141414',
    contrast: 'Delta ≤ 4%',
  },
  {
    token: 'Border Hairline',
    lightHex: '#E5E5E5',
    darkHex: '#262626',
    contrast: '1px cấu trúc',
  },
  {
    token: 'Primary Text / Số đếm',
    lightHex: '#0A0A0A',
    darkHex: '#FAFAFA',
    contrast: '19.9:1 / 19.0:1 (AAA)',
  },
  {
    token: 'Secondary Text',
    lightHex: '#525252',
    darkHex: '#A3A3A3',
    contrast: '7.8:1 / 8.0:1 (AAA)',
  },
  {
    token: 'Accent duy nhất (≤ 1 tháng)',
    lightHex: '#991B1B',
    darkHex: '#F87171',
    contrast: '8.25:1 / 7.52:1 (AAA)',
  },
];

const ROADMAP_PHASES = [
  {
    phase: 'Giai đoạn 1 · MVP Core (Tuần 1–2)',
    goal: 'Khởi chạy Web PWA + Firestore đồng bộ thời gian thực',
    items: [
      'Thiết lập Firebase Auth (Google Sign-In), Firestore Persistent Local Cache và bộ quy tắc bảo mật firestore.rules.',
      'Xây dựng thuật toán đếm ngược lịch dương (xử lý năm nhuận, tháng 28–31 ngày, múi giờ IANA) kèm unit test 100%.',
      'Hoàn thiện giao diện tối giản trên Web PWA: Danh sách sự kiện, Modal tạo/sửa nhanh 2 bước, Light/Dark WCAG AAA, tabular-nums.',
    ],
  },
  {
    phase: 'Giai đoạn 2 · Android Native (Tuần 3–4)',
    goal: 'Đồng bộ hai chiều tức thì với ứng dụng Android',
    items: [
      'Khởi tạo dự án Kotlin + Jetpack Compose với Material 3 tùy biến theo đúng bảng mã màu và Type Scale của Web.',
      'Tích hợp Firestore Android SDK (bật LocalCacheSettings offline-first) lắng nghe cùng collection /users/{uid}/events.',
      'Bổ sung thao tác vuốt một tay (Swipe-to-complete), Bottom Sheet thêm sự kiện nhanh và đăng nhập Google Credential Manager.',
    ],
  },
  {
    phase: 'Giai đoạn 3 · Hệ thống thông báo tự động (Tuần 5)',
    goal: 'Gửi nhắc nhở đúng mốc ≤ 1 tháng, không trùng lặp khi tắt app',
    items: [
      'Triển khai Cloud Functions v2 chạy mỗi giờ (Cloud Scheduler) lọc người dùng theo khung giờ địa phương và múi giờ IANA.',
      'Áp dụng giao dịch nguyên tử (Firestore Transaction) ghi sentMilestones trước khi gửi đa nền tảng qua FCM & Web Push.',
      'Tự động dọn token thiết bị hết hạn và đồng bộ trạng thái đã gửi giữa Android và Web.',
    ],
  },
  {
    phase: 'Giai đoạn 4 · Hoàn thiện & Tối ưu (Tuần 6)',
    goal: 'Đóng gói phát hành và tiện ích mở rộng',
    items: [
      'Phát triển Jetpack Glance Home Screen Widget trên Android hiển thị sự kiện gần nhất bằng phông chữ lớn.',
      'Kiểm định Lighthouse PWA (100/100 Installability & Accessibility WCAG AAA), đo hiệu năng và phát hành Production.',
    ],
  },
];

export const ArchitectureBlueprintView: React.FC = () => {
  const [simCurrent, setSimCurrent] = useState('2026-01-31');
  const [simTarget, setSimTarget] = useState('2026-02-28');
  const [simCadence, setSimCadence] = useState<ReminderCadence>('daily');
  const [treeTab, setTreeTab] = useState<ProjectTreeTab>('web');

  const simulation = useMemo(() => {
    const cur = parseCalendarDate(simCurrent);
    const tgt = parseCalendarDate(simTarget);
    if (!cur || !tgt) return null;

    const threshold = addOneCalendarMonth(cur);
    const within = isWithinOneCalendarMonth(cur, tgt);
    const daysDiff = calendarDaysBetween(cur, tgt);

    const mockEvent: CountdownEvent = {
      id: 'sim',
      ownerId: 'sim',
      title: 'Sự kiện mô phỏng',
      eventDate: simTarget,
      eventTime: '09:00',
      timezone: 'Asia/Ho_Chi_Minh',
      note: '',
      status: 'active',
      notifyEnabled: true,
      reminderMode: 'important',
      repeatYearly: false,
      backgroundPreset: '',
      sentMilestones: [],
      createdAtMs: 0,
      updatedAtMs: 0,
    };

    const nowMs = Date.UTC(cur.year, cur.month - 1, cur.day, 2, 0, 0);
    const schedule = getReminderScheduleForEvent(mockEvent, simCadence, nowMs);

    return {
      cur,
      tgt,
      thresholdIso: formatCalendarDateISO(threshold),
      within,
      daysDiff,
      curLeap: isLeapYear(cur.year),
      tgtLeap: isLeapYear(tgt.year),
      schedule,
    };
  }, [simCurrent, simTarget, simCadence]);

  return (
    <section aria-labelledby="arch-heading" className="space-y-16">
      {/* Header */}
      <div className="border-b border-[#E5E5E5] pb-8 dark:border-[#262626]">
        <h1
          id="arch-heading"
          className="text-3xl font-bold tracking-tight text-[#0A0A0A] sm:text-4xl dark:text-[#FAFAFA]"
          style={{ textWrap: 'balance' }}
        >
          Kiến trúc hệ thống & Đặc tả thiết kế
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
          Bản thiết kế hoàn chỉnh cho hệ sinh thái Đếm ngược sự kiện đồng bộ thời gian thực giữa Web
          PWA và Android, bao gồm mô hình dữ liệu Firestore, UI Spec chuẩn WCAG AAA, thuật toán mốc
          1 tháng lịch và lộ trình triển khai.
        </p>
      </div>

      {/* 01. Kiến trúc kỹ thuật & Mô hình dữ liệu */}
      <div className="space-y-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            01. Kiến trúc kỹ thuật & Mô hình dữ liệu
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
            Lựa chọn tối ưu: <strong>React + Vite PWA</strong> (Web),{' '}
            <strong>Kotlin + Jetpack Compose</strong> (Android), và{' '}
            <strong>Firebase (Firestore + Auth + Cloud Functions v2 + FCM)</strong> làm trung tâm
            đồng bộ hai chiều offline-first.
          </p>
        </div>

        {/* Android decision comparison */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-3xl border border-[#0A0A0A] bg-white p-6 dark:border-[#FAFAFA] dark:bg-[#141414]">
            <p className="text-xs font-semibold text-[#991B1B] dark:text-[#F87171]">
              Phương án được chọn · Android Native
            </p>
            <h3 className="mt-2 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Kotlin + Jetpack Compose
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              <li>• Hỗ trợ trực tiếp <code>AlarmClock.ACTION_SET_ALARM</code>, <code>AlarmManager.setAlarmClock</code> và <code>FullScreenIntent</code> cho chế độ báo thức quan trọng.</li>
              <li>• Kích thước APK nhỏ (~6–8 MB), khởi động tức thì, Jetpack Glance Widget và tối ưu pin với WorkManager.</li>
              <li>• Tích hợp nguyên bản Notification Channels (thông báo nổi), FCM priority và font tabular-nums (<code>tnum</code>).</li>
            </ul>
          </div>

          <div className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 dark:border-[#262626] dark:bg-[#141414]">
            <p className="text-xs font-medium text-[#525252] dark:text-[#A3A3A3]">
              Phương án thay thế · Cross-platform
            </p>
            <h3 className="mt-2 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Flutter (chỉ chọn khi mở rộng sang iOS)
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              <li>• Ưu điểm dùng chung codebase nếu sau này phát hành thêm iOS App Store.</li>
              <li>• Nhược điểm: tăng dung lượng gói (~20 MB), cần viết cầu nối native cho đồng hồ báo thức, Android Widget và kênh thông báo sâu.</li>
              <li>• Vì phạm vi tập trung Web + Android, React PWA + Kotlin Compose đạt trải nghiệm tối ưu nhất.</li>
            </ul>
          </div>
        </div>

        {/* Data Sync Flow Diagram (Clean Inline SVG) */}
        <div className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
          <h3 className="text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Sơ đồ luồng đồng bộ thời gian thực & Offline-First
          </h3>
          <div className="mt-6 overflow-x-auto">
            <svg
              viewBox="0 0 920 260"
              role="img"
              aria-label="Sơ đồ đồng bộ dữ liệu hai chiều giữa Web PWA, Android App, Cloud Firestore và Cloud Functions FCM"
              className="w-full min-w-[680px] text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              {/* Web Client */}
              <rect
                x="16"
                y="24"
                width="210"
                height="96"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <text x="32" y="54" fill="currentColor" fontSize="14" fontWeight="700">
                Web App (React PWA)
              </text>
              <text x="32" y="76" fill="currentColor" opacity="0.7" fontSize="11">
                IndexedDB Local Cache
              </text>
              <text x="32" y="96" fill="currentColor" opacity="0.7" fontSize="11">
                Service Worker + Web Push
              </text>

              {/* Android Client */}
              <rect
                x="16"
                y="148"
                width="210"
                height="96"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <text x="32" y="178" fill="currentColor" fontSize="14" fontWeight="700">
                Android (Kotlin Compose)
              </text>
              <text x="32" y="200" fill="currentColor" opacity="0.7" fontSize="11">
                SQLite Offline Persistence
              </text>
              <text x="32" y="220" fill="currentColor" opacity="0.7" fontSize="11">
                FCM + Glance Widget
              </text>

              {/* Bidirectional sync arrows to Firestore */}
              <line x1="226" y1="72" x2="344" y2="112" stroke="currentColor" strokeWidth="1.5" />
              <line x1="226" y1="196" x2="344" y2="156" stroke="currentColor" strokeWidth="1.5" />
              <text x="234" y="64" fill="currentColor" opacity="0.7" fontSize="10">
                onSnapshot / Write Queue
              </text>
              <text x="234" y="214" fill="currentColor" opacity="0.7" fontSize="10">
                SnapshotListener / Offline Sync
              </text>

              {/* Cloud Firestore Center */}
              <rect
                x="348"
                y="64"
                width="224"
                height="136"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              <text x="366" y="96" fill="currentColor" fontSize="15" fontWeight="700">
                Cloud Firestore + Auth
              </text>
              <text x="366" y="120" fill="currentColor" opacity="0.75" fontSize="11">
                /users/&#123;uid&#125; (prefs &amp; TZ)
              </text>
              <text x="366" y="140" fill="currentColor" opacity="0.75" fontSize="11">
                /users/&#123;uid&#125;/events/&#123;id&#125;
              </text>
              <text x="366" y="160" fill="currentColor" opacity="0.75" fontSize="11">
                /users/&#123;uid&#125;/devices/&#123;id&#125;
              </text>
              <text
                x="366"
                y="182"
                fill="currentColor"
                fontSize="11"
                fontWeight="600"
                className="text-[#991B1B] dark:text-[#F87171]"
              >
                Zero-Trust Owner Rules
              </text>

              {/* Arrow to Cloud Functions */}
              <line x1="572" y1="132" x2="668" y2="132" stroke="currentColor" strokeWidth="1.5" />
              <text x="580" y="122" fill="currentColor" opacity="0.7" fontSize="10">
                Hourly Cron
              </text>

              {/* Cloud Functions + FCM */}
              <rect
                x="672"
                y="64"
                width="232"
                height="136"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="text-[#991B1B] dark:text-[#F87171]"
              />
              <text x="690" y="96" fill="currentColor" fontSize="14" fontWeight="700">
                Cloud Functions v2 + FCM
              </text>
              <text x="690" y="120" fill="currentColor" opacity="0.75" fontSize="11">
                1. Lọc sự kiện ≤ 1 tháng lịch
              </text>
              <text x="690" y="140" fill="currentColor" opacity="0.75" fontSize="11">
                2. Kiểm tra sentMilestones
              </text>
              <text x="690" y="160" fill="currentColor" opacity="0.75" fontSize="11">
                3. Transaction đánh dấu đã gửi
              </text>
              <text x="690" y="180" fill="currentColor" opacity="0.75" fontSize="11">
                4. Đẩy FCM (Android) + Web Push
              </text>
            </svg>
          </div>
        </div>

        {/* Firestore Schema Table */}
        <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] dark:border-[#262626]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs font-semibold text-[#525252] dark:border-[#262626] dark:bg-[#141414] dark:text-[#A3A3A3]">
                <th className="px-4 py-3">Collection Path</th>
                <th className="px-4 py-3">Trường dữ liệu chính</th>
                <th className="px-4 py-3">Mục đích đồng bộ & thông báo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              <tr className="bg-white dark:bg-[#0A0A0A]">
                <td className="px-4 py-4 font-mono text-xs font-medium">/users/&#123;uid&#125;</td>
                <td className="px-4 py-4 font-mono text-xs text-[#525252] dark:text-[#A3A3A3]">
                  userId, timezone, reminderCadence, reminderHour, notificationsEnabled, theme,
                  createdAt, updatedAt
                </td>
                <td className="px-4 py-4 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                  Lưu múi giờ IANA và tần suất nhắc để Cloud Functions tính giờ gửi chính xác theo
                  từng người dùng.
                </td>
              </tr>
              <tr className="bg-white dark:bg-[#0A0A0A]">
                <td className="px-4 py-4 font-mono text-xs font-medium">
                  /users/&#123;uid&#125;/events/&#123;eventId&#125;
                </td>
                <td className="px-4 py-4 font-mono text-xs text-[#525252] dark:text-[#A3A3A3]">
                  ownerId, title (≤120), eventDate (YYYY-MM-DD), eventTime (HH:mm), timezone, note
                  (≤300), status, notifyEnabled, reminderMode (gentle | important), repeatYearly,
                  backgroundPreset, sentMilestones[] (≤35)
                </td>
                <td className="px-4 py-4 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                  Nguồn dữ liệu duy nhất cho Web và Android. Trường <code>reminderMode</code> quyết
                  định trên Android sẽ đặt báo thức đổ chuông liên tục (<code>important</code>) hay
                  thông báo nổi nhẹ nhàng (<code>gentle</code>); khi hoàn thành sự kiện có{' '}
                  <code>repeatYearly: true</code>, batch tự động tạo sự kiện cho năm kế tiếp.
                </td>
              </tr>
              <tr className="bg-white dark:bg-[#0A0A0A]">
                <td className="px-4 py-4 font-mono text-xs font-medium">
                  /users/&#123;uid&#125;/devices/&#123;deviceId&#125;
                </td>
                <td className="px-4 py-4 font-mono text-xs text-[#525252] dark:text-[#A3A3A3]">
                  ownerId, platform (web | android), token, timezone, createdAt, updatedAt
                </td>
                <td className="px-4 py-4 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                  Đăng ký FCM token (Android) và Web Push subscription để gửi thông báo nền ngay cả
                  khi đã đóng ứng dụng.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* End-to-End Per-User Privacy & Isolation Architecture (Web + Android) */}
        <div className="space-y-4 rounded-3xl border border-[#0A0A0A]/20 bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#FAFAFA]/20 dark:bg-[#141414]">
          <div>
            <p className="text-xs font-semibold text-[#991B1B] dark:text-[#F87171]">
              Cách ly dữ liệu riêng tư theo từng tài khoản (Web &amp; Android)
            </p>
            <h3 className="mt-1 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Người khác hoàn toàn không thể xem sự kiện của bạn
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                1. Khóa hai lớp tại Firestore
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                Mọi thao tác <code>get</code>, <code>list</code>, <code>create</code>,{' '}
                <code>update</code>, <code>delete</code> đều bắt buộc{' '}
                <code>request.auth.uid == userId</code>, <code>email_verified == true</code> và{' '}
                <code>resource.data.ownerId == request.auth.uid</code>. Truy vấn xuyên người dùng
                (<code>collectionGroup</code>) bị chặn mặc định.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                2. Cách ly tuyệt đối trên Web
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                Không hiển thị dữ liệu khi chưa đăng nhập. Ảnh nền cá nhân và cài đặt cục bộ tách
                riêng theo khóa <code>UID</code>; khi đăng xuất hoặc đổi tài khoản, bộ nhớ sự kiện
                được xóa trắng ngay lập tức.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5E5E5] bg-white p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                3. Xóa sạch cache trên Android
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                Khi đổi tài khoản trên điện thoại Android, <code>SessionManager.kt</code> gọi{' '}
                <code>firestore.terminate()</code> + <code>clearPersistence()</code>, hủy toàn bộ{' '}
                <code>AlarmManager</code> và làm trống Glance Widget của người trước.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E5E5] bg-[#0A0A0A] p-4 text-[#FAFAFA] dark:border-[#262626]">
            <p className="text-xs font-semibold text-[#A3A3A3]">
              Android Kotlin · SessionManager.kt (Đăng xuất &amp; xóa sạch dữ liệu ngoại tuyến của người cũ)
            </p>
            <pre className="mt-3 overflow-x-auto font-mono text-xs leading-relaxed text-[#E5E5E5]">
{`suspend fun signOutAndWipeLocalUser(context: Context, auth: FirebaseAuth, db: FirebaseFirestore) {
  val previousUid = auth.currentUser?.uid
  if (previousUid != null) {
    // 1. Gỡ FCM token thiết bị khỏi /users/{previousUid}/devices để không nhận nhầm thông báo
    deviceRepository.unregisterCurrentDevice(previousUid)
    // 2. Hủy mọi lịch báo thức AlarmManager & làm trống Home Screen Glance Widget
    alarmScheduler.cancelAllForUser(context, previousUid)
    CountdownGlanceWidget().clearState(context)
  }
  // 3. Đăng xuất và xóa sạch bộ nhớ đệm SQLite ngoại tuyến của Firestore trên thiết bị
  auth.signOut()
  db.terminate().await()
  db.clearPersistence().await()
}`}
            </pre>
          </div>
        </div>
      </div>

      {/* 02. Thiết kế giao diện (UI Spec & Wireframe) */}
      <div className="space-y-8 border-t border-[#E5E5E5] pt-12 dark:border-[#262626]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            02. Thiết kế giao diện (UI Spec & Wireframe)
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
            Tối giản tuyệt đối, không dùng badge/pill thừa, hệ lưới bước 8px, chữ số đơn cách{' '}
            <code>tabular-nums</code> và bảng màu đơn sắc đạt tương phản chuẩn WCAG AAA (≥ 7:1).
          </p>
        </div>

        {/* Type Scale & Color Tokens */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="space-y-5 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
            <h3 className="text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Hệ thống Typography (Plus Jakarta Sans)
            </h3>
            <div className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              <div className="py-4">
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Display Countdown · 56–72px / Bold 700 · tabular-nums
                </p>
                <p className="mt-1 tabular-nums text-5xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
                  18 ngày
                </p>
              </div>
              <div className="py-4">
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Live Sub-7d Timer · 32–48px / Bold 700 · tabular-nums
                </p>
                <p className="mt-1 tabular-nums text-3xl font-bold tracking-tight text-[#991B1B] dark:text-[#F87171]">
                  04 : 05 : 24 : 09
                </p>
              </div>
              <div className="py-4">
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Event Title · 20–24px / SemiBold 600 · balance
                </p>
                <p className="mt-1 text-xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Ra mắt ứng dụng Mốc phiên bản 2.0
                </p>
              </div>
              <div className="py-4">
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Khung viền &amp; Khoảng cách · bo tròn mềm mại 24px (rounded-3xl) · gap 24px
                </p>
                <p className="mt-1 text-sm text-[#525252] dark:text-[#A3A3A3]">
                  Trong vòng 1 tháng · 27 Thg 12, 2026 · 09:00 · Báo thức quan trọng
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
            <h3 className="text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Bảng màu WCAG AAA (Light / Dark)
            </h3>
            <div className="divide-y divide-[#E5E5E5] dark:divide-[#262626]">
              {COLOR_TOKENS.map((c) => (
                <div
                  key={c.token}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">{c.token}</p>
                    <p className="text-[#525252] dark:text-[#A3A3A3]">{c.contrast}</p>
                  </div>
                  <div className="flex items-center gap-4 font-mono">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-4 w-4 rounded-md border border-[#D4D4D4]"
                        style={{ backgroundColor: c.lightHex }}
                      />
                      {c.lightHex}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-4 w-4 rounded-md border border-[#404040]"
                        style={{ backgroundColor: c.darkHex }}
                      />
                      {c.darkHex}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Web vs Android Wireframes */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-3xl border border-[#E5E5E5] bg-white p-6 lg:col-span-2 dark:border-[#262626] dark:bg-[#0A0A0A]">
            <p className="text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]">
              Wireframe Web App (Desktop 1440px · Lưới 2 cột + Thẻ bo tròn mềm mại)
            </p>
            <div className="mt-4 space-y-3 rounded-2xl border border-[#E5E5E5] p-4 font-mono text-xs text-[#525252] dark:border-[#262626] dark:text-[#A3A3A3]">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2 dark:border-[#262626]">
                <span className="font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">Mốc</span>
                <span>Sự kiện · Thông báo · Kiến trúc</span>
                <span>[Đăng nhập]</span>
              </div>
              <div className="rounded-2xl border border-[#991B1B]/50 p-3 dark:border-[#F87171]/50">
                <p className="text-[#991B1B] dark:text-[#F87171]">
                  Trong vòng 1 tháng · Báo thức quan trọng · 04 ngày : 05 giờ : 24 phút
                </p>
                <p className="mt-1 font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Thẻ sự kiện gần nhất (Full-width Hero Card)
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-[#E5E5E5] p-3 dark:border-[#262626]">
                  <p className="font-bold text-[#991B1B] dark:text-[#F87171]">18 ngày</p>
                  <p className="mt-1">Thẻ ≤ 1 tháng (Màu nhấn)</p>
                </div>
                <div className="rounded-2xl border border-[#E5E5E5] p-3 dark:border-[#262626]">
                  <p className="font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">65 ngày</p>
                  <p className="mt-1">Thẻ sự kiện xa (Đơn sắc)</p>
                </div>
              </div>
              <div className="flex justify-end">
                <span className="rounded-full bg-[#0A0A0A] px-3 py-1 text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]">
                  + FAB
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#0A0A0A]">
            <p className="text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]">
              Wireframe Android (390dp · Một tay)
            </p>
            <div className="mx-auto mt-4 max-w-[240px] space-y-3 rounded-3xl border border-[#E5E5E5] p-4 font-mono text-xs text-[#525252] dark:border-[#262626] dark:text-[#A3A3A3]">
              <div className="flex justify-between border-b border-[#E5E5E5] pb-2 dark:border-[#262626]">
                <span className="font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">Mốc</span>
                <span>Cài đặt</span>
              </div>
              <div className="rounded-2xl border border-[#991B1B]/50 p-2.5 dark:border-[#F87171]/50">
                <p className="font-bold text-[#991B1B] dark:text-[#F87171]">04d : 05h : 24m</p>
                <p className="mt-1 truncate">Ra mắt v2.0 · Báo thức</p>
              </div>
              <div className="rounded-2xl border border-[#E5E5E5] p-2.5 dark:border-[#262626]">
                <p className="font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">65 ngày</p>
                <p className="mt-1 truncate">Marathon · Thông báo nổi</p>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span>Vùng ngón cái →</span>
                <span className="rounded-full bg-[#0A0A0A] px-2.5 py-1 text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]">
                  +
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 03. Thuật toán & Logic thông báo <= 1 tháng */}
      <div className="space-y-8 border-t border-[#E5E5E5] pt-12 dark:border-[#262626]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            03. Thuật toán & Logic thông báo ≤ 1 tháng
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
            Sử dụng phép cộng <strong>1 tháng lịch có giới hạn cuối tháng (month-end clamping)</strong>{' '}
            thay vì cộng cố định 30 ngày. Nhờ đó <code>31/01 → 28/02</code> (năm thường) và{' '}
            <code>31/01 → 29/02</code> (năm nhuận) đều được đánh giá chính xác tuyệt đối.
          </p>
        </div>

        {/* Interactive Simulator */}
        <div className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 sm:p-8 dark:border-[#262626] dark:bg-[#141414]">
          <h3 className="text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Trình mô phỏng kiểm thử điều kiện ≤ 1 tháng & Năm nhuận
          </h3>

          <div className="mt-4 flex flex-wrap gap-2">
            {EDGE_CASE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSimCurrent(preset.current);
                  setSimTarget(preset.target);
                }}
                className="min-h-[38px] rounded-xl border border-[#D4D4D4] bg-white px-3 py-1.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:bg-[#EFEFEF] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C1C]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="sim-current-date"
                className="block text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]"
              >
                Ngày hiện tại (giả lập)
              </label>
              <input
                id="sim-current-date"
                type="date"
                value={simCurrent}
                onChange={(e) => setSimCurrent(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm tabular-nums text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
            </div>

            <div>
              <label
                htmlFor="sim-target-date"
                className="block text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]"
              >
                Ngày sự kiện
              </label>
              <input
                id="sim-target-date"
                type="date"
                value={simTarget}
                onChange={(e) => setSimTarget(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm tabular-nums text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
            </div>

            <div>
              <label
                htmlFor="sim-cadence"
                className="block text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]"
              >
                Chế độ lịch nhắc
              </label>
              <select
                id="sim-cadence"
                value={simCadence}
                onChange={(e) => setSimCadence(e.target.value as ReminderCadence)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D4D4] bg-white px-3 text-sm text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                <option value="daily">Hàng ngày trong ≤ 1 tháng (Mặc định)</option>
                <option value="milestones">Mốc thông minh (30/14/7/3/1/0)</option>
                <option value="weekly">Hàng tuần</option>
              </select>
            </div>
          </div>

          {simulation && (
            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#E5E5E5] pt-6 sm:grid-cols-3 dark:border-[#262626]">
              <div>
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Ngưỡng +1 tháng lịch
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {simulation.thresholdIso}
                </p>
                <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Năm sự kiện: {simulation.tgtLeap ? 'Năm nhuận (Thg 2 có 29 ngày)' : 'Năm thường (28 ngày)'}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Khoảng cách thực tế
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {simulation.daysDiff} ngày
                </p>
                <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Tổng số mốc sẽ gửi: {simulation.schedule.length} lần
                </p>
              </div>

              <div>
                <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Kết quả kích hoạt thông báo
                </p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    simulation.within
                      ? 'text-[#991B1B] dark:text-[#F87171]'
                      : 'text-[#525252] dark:text-[#A3A3A3]'
                  }`}
                >
                  {simulation.within ? 'Kích hoạt (≤ 1 tháng)' : 'Chưa kích hoạt'}
                </p>
                <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A3A3A3]">
                  Mốc đầu tiên: {simulation.schedule[0]?.triggerDate ?? '—'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Android Reminder Modes: Important Alarm vs Gentle Heads-up */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-3xl border border-[#991B1B]/40 bg-white p-6 dark:border-[#F87171]/40 dark:bg-[#141414]">
            <p className="text-xs font-semibold text-[#991B1B] dark:text-[#F87171]">
              Chế độ Quan trọng (reminderMode: &quot;important&quot;)
            </p>
            <h3 className="mt-2 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Kết nối Báo thức Android · Đổ chuông đến khi tắt
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              <li>• Ghi trực tiếp vào ứng dụng Đồng hồ hệ thống qua <code>AlarmClock.ACTION_SET_ALARM</code> (quyền <code>SET_ALARM</code>) hoặc đặt lịch chính xác bằng <code>AlarmManager.setAlarmClock()</code>.</li>
              <li>• Khi đến giờ nhắc, mở màn hình khóa bằng <code>FullScreenIntent</code> (<code>AlarmRingActivity</code>), phát âm thanh <code>RingtoneManager.TYPE_ALARM</code> lặp liên tục (<code>isLooping = true</code>) kèm rung cho đến khi người dùng bấm <strong>Tắt báo thức</strong>.</li>
            </ul>
          </div>

          <div className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 dark:border-[#262626] dark:bg-[#141414]">
            <p className="text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]">
              Chế độ Nhẹ nhàng (reminderMode: &quot;gentle&quot;)
            </p>
            <h3 className="mt-2 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Thông báo nổi (Heads-up Notification)
            </h3>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              <li>• Đẩy qua kênh <code>NotificationChannel(&quot;moc_gentle&quot;, IMPORTANCE_HIGH)</code> hiển thị thẻ nổi gọn ở cạnh trên màn hình.</li>
              <li>• Tự thu gọn vào thanh trạng thái sau vài giây, không làm gián đoạn tác vụ đang mở và tuân thủ chế độ Không làm phiền (DND).</li>
            </ul>
          </div>
        </div>

        {/* Kotlin Android AlarmScheduler Snippet */}
        <div className="rounded-3xl border border-[#E5E5E5] bg-[#0A0A0A] p-6 text-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-xs font-semibold text-[#A3A3A3]">
            Android Kotlin · AlarmScheduler.kt (Chế độ Quan trọng vs Nhẹ nhàng)
          </p>
          <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-[#E5E5E5]">
{`fun scheduleEventReminder(context: Context, event: CountdownEventDto, triggerAtMillis: Long) {
  if (event.reminderMode == "important") {
    // 1. Tạo báo thức gốc trong ứng dụng Đồng hồ Android (tùy chọn mở hệ thống)
    val clockIntent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
      putExtra(AlarmClock.EXTRA_HOUR, event.hour)
      putExtra(AlarmClock.EXTRA_MINUTES, event.minute)
      putExtra(AlarmClock.EXTRA_MESSAGE, "Mốc: \${event.title}")
      putExtra(AlarmClock.EXTRA_SKIP_UI, true)
    }
    // 2. Đồng thời đặt AlarmManager.setAlarmClock -> mở AlarmRingActivity (FullScreenIntent)
    //    phát RingtoneManager.TYPE_ALARM với isLooping = true cho tới khi user nhấn Tắt
    val alarmManager = context.getSystemService(AlarmManager::class.java)
    alarmManager.setAlarmClock(
      AlarmManager.AlarmClockInfo(triggerAtMillis, showIntent(context, event.id)),
      ringBroadcastPendingIntent(context, event)
    )
  } else {
    // Chế độ nhẹ nhàng: đăng thông báo nổi (Heads-up NotificationChannel IMPORTANCE_HIGH)
    showHeadsUpNotification(context, channelId = "moc_gentle", event = event)
  }
}`}
          </pre>
        </div>

        {/* Server Cron Pseudocode */}
        <div className="rounded-3xl border border-[#E5E5E5] bg-[#0A0A0A] p-6 text-[#FAFAFA] dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-xs font-semibold text-[#A3A3A3]">
            Cloud Functions v2 · Lịch chạy nền mỗi giờ (0 * * * * UTC) &amp; Chống trùng lặp
          </p>
          <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-[#E5E5E5]">
{`export const dispatchEventReminders = onSchedule('0 * * * *', async () => {
  const nowUtc = Date.now();
  // 1. Chỉ truy vấn người dùng có giờ địa phương hiện tại == reminderHour
  const usersSnap = await db.collection('users').where('notificationsEnabled', '==', true).get();

  for (const userDoc of usersSnap.docs) {
    const { timezone, reminderHour, reminderCadence } = userDoc.data();
    if (getLocalHour(nowUtc, timezone) !== reminderHour) continue;

    const today = getCalendarDateInTimeZone(nowUtc, timezone);
    const eventsSnap = await userDoc.ref
      .collection('events')
      .where('status', '==', 'active')
      .where('notifyEnabled', '==', true)
      .get();

    for (const evtDoc of eventsSnap.docs) {
      const evt = evtDoc.data();
      if (!isWithinOneCalendarMonth(today, parseCalendarDate(evt.eventDate))) continue;

      const dueMilestone = findTodayUnsentMilestone(evt, reminderCadence, today);
      if (!dueMilestone) continue;

      // 2. Transaction đảm bảo không bao giờ gửi trùng giữa nhiều instance
      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(evtDoc.ref);
        const sent: string[] = fresh.data()?.sentMilestones ?? [];
        if (sent.includes(dueMilestone.key)) return false;
        tx.update(evtDoc.ref, {
          sentMilestones: [...sent, dueMilestone.key].slice(-35),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      // 3. Payload FCM mang theo reminderMode ('important' | 'gentle') để Android định tuyến
      if (claimed) await sendMulticastToUserDevices(userDoc.id, evt, dueMilestone);
    }
  }
});`}
          </pre>
        </div>
      </div>

      {/* 04. Cấu trúc thư mục dự án */}
      <div className="space-y-6 border-t border-[#E5E5E5] pt-12 dark:border-[#262626]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            04. Cấu trúc thư mục dự án
          </h2>
          <p className="mt-2 text-sm text-[#525252] dark:text-[#A3A3A3]">
            Tách biệt rõ lớp domain logic thuần (dễ kiểm thử) với tầng giao diện và tầng đồng bộ
            Firebase.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chọn cấu trúc thư mục">
          {(
            [
              { id: 'web', label: 'Web App (React PWA)' },
              { id: 'android', label: 'Android (Kotlin Compose)' },
              { id: 'functions', label: 'Backend (Cloud Functions)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={treeTab === tab.id}
              onClick={() => setTreeTab(tab.id)}
              className={`min-h-[42px] whitespace-nowrap rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                treeTab === tab.id
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'border-[#E5E5E5] bg-white text-[#525252] hover:text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <pre className="overflow-x-auto rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 font-mono text-xs leading-relaxed text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]">
          {PROJECT_TREES[treeTab]}
        </pre>
      </div>

      {/* 05. Kế hoạch triển khai */}
      <div className="space-y-6 border-t border-[#E5E5E5] pt-12 dark:border-[#262626]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            05. Kế hoạch triển khai (MVP → Hoàn thiện)
          </h2>
          <p className="mt-2 text-sm text-[#525252] dark:text-[#A3A3A3]">
            Lộ trình 6 tuần từ bản MVP đồng bộ Web PWA cho đến ứng dụng Android hoàn chỉnh và hệ
            thống thông báo đẩy tự động.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {ROADMAP_PHASES.map((p) => (
            <div
              key={p.phase}
              className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <p className="text-xs font-semibold text-[#991B1B] dark:text-[#F87171]">{p.phase}</p>
              <h3 className="mt-2 text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                {p.goal}
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                {p.items.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
