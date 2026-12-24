import { useEffect, useMemo, useState } from 'react';
import { Moon, Plus, Sun, UploadCloud } from 'lucide-react';
import { AlarmOverlay } from './components/AlarmOverlay';
import { ArchitectureBlueprintView } from './components/ArchitectureBlueprintView';
import { CountdownCard } from './components/CountdownCard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventModal } from './components/EventModal';
import { NotificationSettingsView } from './components/NotificationSettingsView';
import { PrivateAuthGate } from './components/PrivateAuthGate';
import { TopBar } from './components/TopBar';
import { useCountdownStore } from './hooks/useCountdownStore';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type { AppSection, CountdownEvent, FilterTab } from './types/countdown';
import { computeCountdown, sortEventsNearestFirst } from './utils/countdown';
import { getAccountDisplayName } from './utils/userIsolation';

function CountdownAppShell() {
  const {
    user,
    authReady,
    isSyncing,
    authError,
    events,
    preferences,
    customBackgrounds,
    localMigrationCount,
    toastMessage,
    signInWithGoogle,
    signOutUser,
    migrateLocalEventsToCloud,
    discardLegacyLocalEvents,
    seedCloudDemoEvents,
    createEvent,
    updateEvent,
    setEventStatus,
    deleteEvent,
    updatePreferences,
    showToast,
  } = useCountdownStore();

  const isOnline = useOnlineStatus();
  const [activeSection, setActiveSection] = useState<AppSection>('events');
  const [filterTab, setFilterTab] = useState<FilterTab>('upcoming');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CountdownEvent | null>(null);
  const [activeAlarmEvent, setActiveAlarmEvent] = useState<CountdownEvent | null>(null);

  const computedEvents = useMemo(() => {
    const sorted = sortEventsNearestFirst(events, nowMs);
    return sorted.map((event) => ({
      event,
      snapshot: computeCountdown(event, nowMs),
    }));
  }, [events, nowMs]);

  const hasSubSevenDayEvent = useMemo(
    () =>
      computedEvents.some(
        ({ event, snapshot }) => event.status === 'active' && snapshot.isUnderSevenDays
      ),
    [computedEvents]
  );

  // Tick every 1 second when a < 7 day countdown is live; otherwise every 30s to save battery
  useEffect(() => {
    const intervalMs = hasSubSevenDayEvent ? 1000 : 30_000;
    const timer = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [hasSubSevenDayEvent]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let urgent = 0;
    let past = 0;
    for (const { event, snapshot } of computedEvents) {
      if (event.status !== 'active' || snapshot.isPast) {
        past++;
      } else {
        upcoming++;
        if (snapshot.isWithinOneMonth) urgent++;
      }
    }
    return { upcoming, urgent, past };
  }, [computedEvents]);

  const filteredItems = useMemo(() => {
    return computedEvents.filter(({ event, snapshot }) => {
      if (filterTab === 'past') {
        return event.status !== 'active' || snapshot.isPast;
      }
      if (filterTab === 'urgent') {
        return event.status === 'active' && !snapshot.isPast && snapshot.isWithinOneMonth;
      }
      return event.status === 'active' && !snapshot.isPast;
    });
  }, [computedEvents, filterTab]);

  const openCreateModal = () => {
    if (!user) return;
    setEditingEvent(null);
    setIsModalOpen(true);
  };

  const openEditModal = (event: CountdownEvent) => {
    if (!user) return;
    setEditingEvent(event);
    setIsModalOpen(true);
  };

  // Close open modals/overlays immediately if the user signs out
  useEffect(() => {
    if (!user) {
      setIsModalOpen(false);
      setEditingEvent(null);
      setActiveAlarmEvent(null);
    }
  }, [user]);

  const toggleTheme = () => {
    const nextTheme = preferences.theme === 'dark' ? 'light' : 'dark';
    void updatePreferences({ theme: nextTheme });
  };

  const featuredItem =
    filterTab !== 'past' && filteredItems.length > 0 ? filteredItems[0] : null;
  const gridItems = featuredItem ? filteredItems.slice(1) : filteredItems;

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
      <TopBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        user={user}
        onSignIn={() => void signInWithGoogle()}
        onSignOut={() => void signOutUser()}
      />

      {!isOnline && (
        <div
          role="status"
          className="border-b border-[#991B1B]/30 bg-[#991B1B] px-4 py-2 text-center text-xs font-medium text-white dark:bg-[#7F1D1D]"
        >
          Chế độ ngoại tuyến — Mọi thay đổi đang được lưu cục bộ và sẽ tự đồng bộ khi có mạng.
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-8 sm:px-8 sm:pt-12">
        {authError && (user || activeSection === 'architecture') && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-[#991B1B]/40 bg-[#F7F7F7] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/40 dark:bg-[#141414] dark:text-[#F87171]"
          >
            {authError}
          </div>
        )}

        {activeSection === 'events' && (
          !authReady ? (
            <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2" aria-busy="true">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-56 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-8 dark:border-[#262626] dark:bg-[#141414]"
                >
                  <div className="h-3 w-36 rounded-md bg-[#E5E5E5] dark:bg-[#262626]" />
                  <div className="mt-8 h-12 w-48 rounded-lg bg-[#E5E5E5] dark:bg-[#262626]" />
                  <div className="mt-5 h-5 w-64 rounded-md bg-[#E5E5E5] dark:bg-[#262626]" />
                </div>
              ))}
            </div>
          ) : !user ? (
            <div className="space-y-6">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    preferences.theme === 'dark'
                      ? 'Chuyển sang chế độ Sáng'
                      : 'Chuyển sang chế độ Tối'
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F7F7F7] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:bg-[#1F1F1F]"
                >
                  {preferences.theme === 'dark' ? (
                    <>
                      <Sun className="h-4 w-4" aria-hidden="true" />
                      Chế độ Sáng
                    </>
                  ) : (
                    <>
                      <Moon className="h-4 w-4" aria-hidden="true" />
                      Chế độ Tối
                    </>
                  )}
                </button>
              </div>
              <PrivateAuthGate
                section="events"
                authError={authError}
                onSignIn={() => void signInWithGoogle()}
              />
            </div>
          ) : (
          <section aria-labelledby="events-heading">
            {/* Compact header + workspace filter bar */}
            <div className="flex flex-col gap-6 border-b border-[#E5E5E5] pb-8 dark:border-[#262626]">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1
                    id="events-heading"
                    className="text-3xl font-bold tracking-tight text-[#0A0A0A] sm:text-4xl dark:text-[#FAFAFA]"
                  >
                    Sự kiện của {getAccountDisplayName(user.displayName, user.email)}
                  </h1>
                  <p className="mt-2 text-sm text-[#525252] dark:text-[#A3A3A3]">
                    Riêng tư · Chỉ tài khoản{' '}
                    <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {user.email || 'của bạn'}
                    </span>{' '}
                    mới xem và đồng bộ thời gian thực giữa Web &amp; Android
                  </p>
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    preferences.theme === 'dark'
                      ? 'Chuyển sang chế độ Sáng'
                      : 'Chuyển sang chế độ Tối'
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F7F7F7] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:bg-[#1F1F1F]"
                >
                  {preferences.theme === 'dark' ? (
                    <>
                      <Sun className="h-4 w-4" aria-hidden="true" />
                      Chế độ Sáng
                    </>
                  ) : (
                    <>
                      <Moon className="h-4 w-4" aria-hidden="true" />
                      Chế độ Tối
                    </>
                  )}
                </button>
              </div>

              {/* Filter tabs (interactive functional controls) */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div
                  role="tablist"
                  aria-label="Lọc danh sách sự kiện"
                  className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-[#F7F7F7] p-1 dark:border-[#262626] dark:bg-[#141414]"
                >
                  {(
                    [
                      { id: 'upcoming', label: 'Sắp tới', count: counts.upcoming },
                      { id: 'urgent', label: 'Trong 1 tháng', count: counts.urgent },
                      { id: 'past', label: 'Lưu trữ', count: counts.past },
                    ] as const
                  ).map((tab) => {
                    const active = filterTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilterTab(tab.id)}
                        className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors sm:px-3.5 ${
                          active
                            ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                            : 'text-[#525252] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                        }`}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    );
                  })}
                </div>

                {localMigrationCount > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void migrateLocalEventsToCloud()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#0A0A0A] px-3.5 py-1.5 text-xs font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F7F7F7] dark:border-[#FAFAFA] dark:text-[#FAFAFA] dark:hover:bg-[#141414]"
                    >
                      <UploadCloud className="h-4 w-4" aria-hidden="true" />
                      Chuyển {localMigrationCount} sự kiện cũ vào tài khoản riêng
                    </button>
                    <button
                      type="button"
                      onClick={discardLegacyLocalEvents}
                      className="min-h-[40px] px-2.5 text-xs font-medium text-[#525252] hover:text-[#991B1B] dark:text-[#A3A3A3] dark:hover:text-[#F87171]"
                    >
                      Xóa tạm cũ
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Event list */}
            {isSyncing ? (
              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-56 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-8 dark:border-[#262626] dark:bg-[#141414]"
                  >
                    <div className="h-3 w-36 rounded-md bg-[#E5E5E5] dark:bg-[#262626]" />
                    <div className="mt-8 h-12 w-48 rounded-lg bg-[#E5E5E5] dark:bg-[#262626]" />
                    <div className="mt-5 h-5 w-64 rounded-md bg-[#E5E5E5] dark:bg-[#262626]" />
                  </div>
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="mt-10 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] px-6 py-16 text-center dark:border-[#262626] dark:bg-[#141414]">
                <h2 className="text-xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {filterTab === 'past'
                    ? 'Chưa có sự kiện đã qua hoặc lưu trữ'
                    : filterTab === 'urgent'
                      ? 'Không có sự kiện nào trong vòng 1 tháng tới'
                      : 'Chưa có sự kiện đếm ngược nào'}
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-[#525252] dark:text-[#A3A3A3]">
                  Thêm một mốc quan trọng để theo dõi thời gian còn lại theo thời gian thực và nhận
                  nhắc nhở tự động khi gần đến ngày.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0A0A0A] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Thêm sự kiện đầu tiên
                  </button>
                  {user && events.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void seedCloudDemoEvents()}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-[#D4D4D4] bg-white px-5 py-2.5 text-sm font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F0F0F0] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C1C]"
                    >
                      Tạo 4 sự kiện mẫu
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-8 space-y-6">
                {featuredItem && (
                  <CountdownCard
                    event={featuredItem.event}
                    snapshot={featuredItem.snapshot}
                    customBackgrounds={customBackgrounds}
                    isFeatured
                    onEdit={openEditModal}
                    onChangeStatus={(id, status) => void setEventStatus(id, status)}
                    onDelete={(id) => void deleteEvent(id)}
                  />
                )}

                {gridItems.length > 0 && (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {gridItems.map(({ event, snapshot }) => (
                      <CountdownCard
                        key={event.id}
                        event={event}
                        snapshot={snapshot}
                        customBackgrounds={customBackgrounds}
                        onEdit={openEditModal}
                        onChangeStatus={(id, status) => void setEventStatus(id, status)}
                        onDelete={(id) => void deleteEvent(id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
          )
        )}

        {activeSection === 'notifications' && (
          !authReady ? (
            <div className="h-56 rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-8 dark:border-[#262626] dark:bg-[#141414]" />
          ) : !user ? (
            <PrivateAuthGate
              section="notifications"
              authError={authError}
              onSignIn={() => void signInWithGoogle()}
            />
          ) : (
            <NotificationSettingsView
              events={events}
              preferences={preferences}
              nowMs={nowMs}
              onUpdatePreferences={updatePreferences}
              onPreviewAlarm={setActiveAlarmEvent}
              onShowToast={showToast}
            />
          )
        )}

        {activeSection === 'architecture' && <ArchitectureBlueprintView />}
      </main>

      {/* Single Floating Action Button (+) for instant private event creation when signed in */}
      {user && activeSection === 'events' && (
        <button
          type="button"
          onClick={openCreateModal}
          aria-label="Thêm sự kiện mới"
          className="fixed bottom-6 right-6 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#0A0A0A] text-white shadow-lg transition-transform hover:scale-105 active:scale-95 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* Minimal Add / Edit Modal */}
      <EventModal
        isOpen={isModalOpen}
        editingEvent={editingEvent}
        customBackgrounds={customBackgrounds}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEvent(null);
        }}
        onSubmit={async (values) => {
          if (editingEvent) {
            await updateEvent(editingEvent.id, values);
          } else {
            await createEvent(values);
          }
        }}
      />

      {/* Full-screen continuous alarm preview (Android Important mode) */}
      <AlarmOverlay event={activeAlarmEvent} onDismiss={() => setActiveAlarmEvent(null)} />

      {/* Quiet feedback toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#262626] bg-[#0A0A0A] px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-[#D4D4D4] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CountdownAppShell />
    </ErrorBoundary>
  );
}
