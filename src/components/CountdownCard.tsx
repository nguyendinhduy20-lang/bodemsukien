import React, { useEffect, useState } from 'react';
import { Archive, Check, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { CountdownEvent, CountdownSnapshot, EventStatus } from '../types/countdown';
import { resolveEventBackground } from '../utils/backgrounds';
import { formatVietnameseDate, pad2 } from '../utils/countdown';

interface CountdownCardProps {
  event: CountdownEvent;
  snapshot: CountdownSnapshot;
  customBackgrounds: Record<string, string>;
  isFeatured?: boolean;
  onEdit: (event: CountdownEvent) => void;
  onChangeStatus: (eventId: string, status: EventStatus) => void;
  onDelete: (eventId: string) => void;
}

export const CountdownCard: React.FC<CountdownCardProps> = ({
  event,
  snapshot,
  customBackgrounds,
  isFeatured = false,
  onEdit,
  onChangeStatus,
  onDelete,
}) => {
  const isDone = event.status === 'completed' || event.status === 'archived';
  const isUrgentActive = !isDone && (snapshot.state === 'urgent' || snapshot.state === 'today');
  const resolvedBg = resolveEventBackground(event.backgroundPreset, event.id, customBackgrounds);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedBg?.src]);

  const hasPhotoSurface = Boolean(resolvedBg);

  const statusText = isDone
    ? event.status === 'archived'
      ? 'Đã lưu trữ'
      : 'Đã hoàn thành'
    : snapshot.state === 'today'
      ? 'Diễn ra hôm nay'
      : snapshot.state === 'urgent'
        ? 'Trong vòng 1 tháng'
        : snapshot.state === 'past'
          ? 'Đã qua mốc'
          : 'Sắp tới';

  // High-contrast WCAG AAA text tokens tailored for solid surface vs measured dark scrim photo surface
  const primaryTextClass = hasPhotoSurface
    ? 'text-[#FAFAFA]'
    : 'text-[#0A0A0A] dark:text-[#FAFAFA]';
  const secondaryTextClass = hasPhotoSurface
    ? 'text-[#E5E5E5]'
    : 'text-[#525252] dark:text-[#A3A3A3]';
  const dividerDotClass = hasPhotoSurface
    ? 'text-[#A3A3A3]'
    : 'text-[#A3A3A3] dark:text-[#525252]';
  const accentTextClass = hasPhotoSurface
    ? 'text-[#FCA5A5]'
    : 'text-[#991B1B] dark:text-[#F87171]';
  const borderClass = hasPhotoSurface
    ? isUrgentActive
      ? 'border-[#FCA5A5]/45'
      : 'border-[#262626]'
    : isUrgentActive
      ? 'border-[#991B1B]/35 bg-[#FFFFFF] dark:border-[#F87171]/35 dark:bg-[#141414]'
      : 'border-[#E5E5E5] bg-[#F7F7F7] dark:border-[#262626] dark:bg-[#141414]';
  const footerBorderClass = hasPhotoSurface
    ? 'border-white/20'
    : 'border-[#E5E5E5] dark:border-[#262626]';
  const actionBtnClass = hasPhotoSurface
    ? 'text-[#E5E5E5] hover:text-white'
    : 'text-[#525252] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]';
  const deleteBtnClass = hasPhotoSurface
    ? 'text-[#E5E5E5] hover:text-[#FCA5A5]'
    : 'text-[#525252] hover:text-[#991B1B] dark:text-[#A3A3A3] dark:hover:text-[#F87171]';

  return (
    <article
      data-testid="countdown-card"
      data-urgency={isUrgentActive ? 'within-1-month' : 'normal'}
      data-has-background={hasPhotoSurface ? 'true' : 'false'}
      data-reminder-mode={event.reminderMode}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border shadow-[0_2px_18px_-6px_rgba(0,0,0,0.07)] transition-colors dark:shadow-none ${borderClass} ${
        isFeatured ? 'p-7 sm:p-10' : 'p-6 sm:p-8'
      } ${isDone ? 'opacity-80' : ''}`}
      style={
        hasPhotoSurface && resolvedBg
          ? { backgroundImage: resolvedBg.fallbackGradient }
          : undefined
      }
    >
      {/* Optional personalized background photo + measured WCAG AAA dark scrim */}
      {hasPhotoSurface && resolvedBg && (
        <>
          {!imgFailed && (
            <img
              src={resolvedBg.src}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/88 via-black/68 to-black/52"
          />
        </>
      )}

      <div className="relative z-10">
        {/* Unboxed metadata row (zero pills!) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
          <div className="flex flex-wrap items-center gap-2">
            <span className={isUrgentActive ? `font-semibold ${accentTextClass}` : secondaryTextClass}>
              {statusText}
            </span>
            <span aria-hidden="true" className={dividerDotClass}>
              ·
            </span>
            <span className={`tabular-nums ${secondaryTextClass}`}>
              {formatVietnameseDate(event.eventDate)}
            </span>
            {event.eventTime && event.eventTime !== '00:00' && (
              <>
                <span aria-hidden="true" className={dividerDotClass}>
                  ·
                </span>
                <span className={`tabular-nums ${secondaryTextClass}`}>{event.eventTime}</span>
              </>
            )}
            {event.repeatYearly && (
              <>
                <span aria-hidden="true" className={dividerDotClass}>
                  ·
                </span>
                <span className={secondaryTextClass}>Lặp hằng năm</span>
              </>
            )}
            {!isDone && event.notifyEnabled && (
              <>
                <span aria-hidden="true" className={dividerDotClass}>
                  ·
                </span>
                <span
                  className={
                    event.reminderMode === 'important'
                      ? `font-semibold ${accentTextClass}`
                      : secondaryTextClass
                  }
                >
                  {event.reminderMode === 'important' ? 'Báo thức quan trọng' : 'Thông báo nổi'}
                </span>
              </>
            )}
          </div>

          {!isDone && event.notifyEnabled && snapshot.isWithinOneMonth && (
            <span className={`text-xs font-medium ${accentTextClass}`}>Nhắc hằng ngày</span>
          )}
        </div>

        {/* Dominant typographic countdown numeral */}
        <div className={isFeatured ? 'mt-6 sm:mt-8' : 'mt-5'}>
          {snapshot.isUnderSevenDays && !isDone ? (
            <div
              aria-label={`Còn ${snapshot.days} ngày ${snapshot.hours} giờ ${snapshot.minutes} phút ${snapshot.seconds} giây`}
              className={`tabular-nums font-bold tracking-tight ${
                isUrgentActive ? accentTextClass : primaryTextClass
              }`}
            >
              <div
                className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 ${
                  isFeatured ? 'text-4xl sm:text-6xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                <span>
                  {pad2(snapshot.days)}
                  <span className={`ml-1.5 text-base font-medium sm:text-lg ${secondaryTextClass}`}>
                    ngày
                  </span>
                </span>
                <span aria-hidden="true" className={dividerDotClass}>
                  :
                </span>
                <span>
                  {pad2(snapshot.hours)}
                  <span className={`ml-1.5 text-base font-medium sm:text-lg ${secondaryTextClass}`}>
                    giờ
                  </span>
                </span>
                <span aria-hidden="true" className={dividerDotClass}>
                  :
                </span>
                <span>
                  {pad2(snapshot.minutes)}
                  <span className={`ml-1.5 text-base font-medium sm:text-lg ${secondaryTextClass}`}>
                    phút
                  </span>
                </span>
                <span aria-hidden="true" className={dividerDotClass}>
                  :
                </span>
                <span>
                  {pad2(snapshot.seconds)}
                  <span className={`ml-1.5 text-base font-medium sm:text-lg ${secondaryTextClass}`}>
                    giây
                  </span>
                </span>
              </div>
            </div>
          ) : snapshot.state === 'today' && !isDone ? (
            <div
              className={`font-bold tracking-tight ${
                isFeatured ? 'text-5xl sm:text-7xl' : 'text-4xl sm:text-5xl'
              } ${accentTextClass}`}
            >
              Hôm nay
            </div>
          ) : snapshot.isPast ? (
            <div className="flex items-baseline gap-3 tabular-nums">
              <span
                className={`font-bold tracking-tight ${secondaryTextClass} ${
                  isFeatured ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
                }`}
              >
                {Math.max(1, Math.abs(snapshot.calendarDaysRemaining))}
              </span>
              <span className={`text-lg font-medium ${secondaryTextClass}`}>ngày trước</span>
            </div>
          ) : (
            <div className="flex items-baseline gap-3 tabular-nums">
              <span
                className={`font-bold tracking-tight ${
                  isFeatured ? 'text-5xl sm:text-7xl' : 'text-4xl sm:text-6xl'
                } ${isUrgentActive ? accentTextClass : primaryTextClass}`}
              >
                {snapshot.calendarDaysRemaining}
              </span>
              <span className={`text-lg font-medium sm:text-xl ${secondaryTextClass}`}>
                ngày còn lại
              </span>
            </div>
          )}
        </div>

        {/* Event title and optional short note */}
        <h2
          className={`mt-4 font-semibold tracking-tight ${primaryTextClass} ${
            isFeatured ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
          }`}
          style={{ textWrap: 'balance' }}
        >
          {event.title}
        </h2>

        {event.note && (
          <p className={`mt-2 max-w-2xl text-sm leading-relaxed ${secondaryTextClass}`}>
            {event.note}
          </p>
        )}
      </div>

      {/* Action footer separated by subtle hairline divider */}
      <div
        className={`relative z-10 mt-6 flex items-center justify-between border-t pt-4 ${footerBorderClass}`}
      >
        <span className={`text-xs tabular-nums ${secondaryTextClass}`}>
          {event.sentMilestones.length > 0
            ? `Đã nhắc ${event.sentMilestones.length} ngày`
            : event.notifyEnabled
              ? 'Nhắc hằng ngày khi ≤ 1 tháng'
              : 'Đã tắt thông báo'}
        </span>

        <div className="flex items-center gap-1">
          {event.status !== 'archived' && (
            <button
              type="button"
              onClick={() => onEdit(event)}
              aria-label={`Chỉnh sửa ${event.title}`}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${actionBtnClass}`}
              title="Chỉnh sửa"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {event.status === 'active' && (
            <button
              type="button"
              onClick={() => onChangeStatus(event.id, 'completed')}
              aria-label={
                event.repeatYearly
                  ? `Đánh dấu hoàn thành và tạo lại cho năm tới ${event.title}`
                  : `Đánh dấu hoàn thành ${event.title}`
              }
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${actionBtnClass}`}
              title={
                event.repeatYearly
                  ? 'Hoàn thành & tự động tạo lại cho năm tới'
                  : 'Đánh dấu hoàn thành'
              }
            >
              <Check className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {event.status === 'completed' && (
            <>
              <button
                type="button"
                onClick={() => onChangeStatus(event.id, 'active')}
                aria-label={`Khôi phục ${event.title}`}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${actionBtnClass}`}
                title="Khôi phục"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onChangeStatus(event.id, 'archived')}
                aria-label={`Lưu trữ cố định ${event.title}`}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${actionBtnClass}`}
                title="Lưu trữ"
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onDelete(event.id)}
            aria-label={`Xóa ${event.title}`}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${deleteBtnClass}`}
            title="Xóa sự kiện"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
};
