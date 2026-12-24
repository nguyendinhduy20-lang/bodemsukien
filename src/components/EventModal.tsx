import React, { useEffect, useRef, useState } from 'react';
import { AlarmClock, Bell, ImagePlus, X } from 'lucide-react';
import type { CountdownEvent, EventFormValues, EventReminderMode } from '../types/countdown';
import { BACKGROUND_PRESETS, compressImageFileToDataUrl } from '../utils/backgrounds';
import {
  EVENT_NOTE_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
  validateEventInput,
} from '../utils/countdown';

interface EventModalProps {
  isOpen: boolean;
  editingEvent: CountdownEvent | null;
  customBackgrounds: Record<string, string>;
  onClose: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
}

const EMPTY_FORM: EventFormValues = {
  title: '',
  eventDate: '',
  eventTime: '00:00',
  note: '',
  notifyEnabled: true,
  reminderMode: 'gentle',
  repeatYearly: false,
  backgroundPreset: '',
  customBackgroundDataUrl: undefined,
};

export const EventModal: React.FC<EventModalProps> = ({
  isOpen,
  editingEvent,
  customBackgrounds,
  onClose,
  onSubmit,
}) => {
  const [values, setValues] = useState<EventFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<{
    title?: string;
    eventDate?: string;
    eventTime?: string;
    note?: string;
    background?: string;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingEvent) {
      setValues({
        title: editingEvent.title,
        eventDate: editingEvent.eventDate,
        eventTime: editingEvent.eventTime || '00:00',
        note: editingEvent.note || '',
        notifyEnabled: editingEvent.notifyEnabled,
        reminderMode: editingEvent.reminderMode || 'gentle',
        repeatYearly: Boolean(editingEvent.repeatYearly),
        backgroundPreset: editingEvent.backgroundPreset || '',
        customBackgroundDataUrl: customBackgrounds[editingEvent.id],
      });
    } else {
      setValues(EMPTY_FORM);
    }
    setErrors({});
  }, [isOpen, editingEvent, customBackgrounds]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setValues((prev) => ({
        ...prev,
        backgroundPreset: 'custom',
        customBackgroundDataUrl: compressed,
      }));
      setErrors((prev) => ({ ...prev, background: undefined }));
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        background: err instanceof Error ? err.message : 'Không thể tải hình nền.',
      }));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateEventInput(values);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setIsSubmitting(true);
    try {
      await onSubmit(values);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-modal-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#E5E5E5] bg-white p-6 shadow-2xl sm:rounded-3xl sm:p-8 dark:border-[#262626] dark:bg-[#141414]"
      >
        <div className="flex items-center justify-between">
          <h2
            id="event-modal-title"
            className="text-xl font-bold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]"
          >
            {editingEvent ? 'Chỉnh sửa sự kiện' : 'Thêm sự kiện mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#525252] transition-colors hover:bg-[#F7F7F7] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:bg-[#1F1F1F] dark:hover:text-[#FAFAFA]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="event-title-input"
              className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              Tên sự kiện <span className="text-[#991B1B] dark:text-[#F87171]">*</span>
            </label>
            <input
              id="event-title-input"
              type="text"
              value={values.title}
              maxLength={EVENT_TITLE_MAX_LENGTH}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, title: e.target.value }));
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="Ví dụ: Sinh nhật mẹ, Ra mắt sản phẩm"
              autoFocus
              className="mt-2 block min-h-[46px] w-full rounded-xl border border-[#D4D4D4] bg-white px-4 py-2.5 text-base text-[#0A0A0A] placeholder:text-[#737373] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#737373]"
            />
            {errors.title && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#991B1B] dark:text-[#F87171]">
                {errors.title}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="event-date-input"
                className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Ngày diễn ra <span className="text-[#991B1B] dark:text-[#F87171]">*</span>
              </label>
              <input
                id="event-date-input"
                type="date"
                value={values.eventDate}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, eventDate: e.target.value }));
                  if (errors.eventDate) setErrors((prev) => ({ ...prev, eventDate: undefined }));
                }}
                className="mt-2 block min-h-[46px] w-full rounded-xl border border-[#D4D4D4] bg-white px-4 py-2.5 text-base tabular-nums text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
              {errors.eventDate && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#991B1B] dark:text-[#F87171]">
                  {errors.eventDate}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="event-time-input"
                className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Giờ diễn ra (tùy chọn)
              </label>
              <input
                id="event-time-input"
                type="time"
                value={values.eventTime}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, eventTime: e.target.value || '00:00' }));
                  if (errors.eventTime) setErrors((prev) => ({ ...prev, eventTime: undefined }));
                }}
                className="mt-2 block min-h-[46px] w-full rounded-xl border border-[#D4D4D4] bg-white px-4 py-2.5 text-base tabular-nums text-[#0A0A0A] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
              />
              {errors.eventTime && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#991B1B] dark:text-[#F87171]">
                  {errors.eventTime}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="event-note-input"
              className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              Ghi chú ngắn (tùy chọn)
            </label>
            <textarea
              id="event-note-input"
              rows={2}
              value={values.note}
              maxLength={EVENT_NOTE_MAX_LENGTH}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, note: e.target.value }));
                if (errors.note) setErrors((prev) => ({ ...prev, note: undefined }));
              }}
              placeholder="Thông tin cần chuẩn bị trước ngày diễn ra"
              className="mt-2 block w-full resize-none rounded-xl border border-[#D4D4D4] bg-white px-4 py-2.5 text-sm text-[#0A0A0A] placeholder:text-[#737373] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#737373]"
            />
            {errors.note && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#991B1B] dark:text-[#F87171]">
                {errors.note}
              </p>
            )}
          </div>

          {/* Personalized card background picker */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="block text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Hình nền ô sự kiện (tùy chọn)
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#0A0A0A] underline underline-offset-4 transition-opacity hover:opacity-75 dark:text-[#FAFAFA]"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                Tải ảnh từ máy
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileSelect(e)}
                aria-label="Tải ảnh nền tùy chỉnh cho sự kiện"
                className="hidden"
              />
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
              <button
                type="button"
                onClick={() =>
                  setValues((prev) => ({
                    ...prev,
                    backgroundPreset: '',
                    customBackgroundDataUrl: undefined,
                  }))
                }
                aria-pressed={values.backgroundPreset === ''}
                className={`flex h-14 flex-col items-center justify-center rounded-xl border text-[11px] font-semibold transition-colors ${
                  values.backgroundPreset === ''
                    ? 'border-2 border-[#0A0A0A] bg-[#F7F7F7] text-[#0A0A0A] dark:border-[#FAFAFA] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]'
                    : 'border-[#D4D4D4] bg-white text-[#525252] hover:border-[#737373] dark:border-[#404040] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]'
                }`}
              >
                Mặc định
              </button>

              {BACKGROUND_PRESETS.map((preset) => {
                const isSelected = values.backgroundPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setValues((prev) => ({
                        ...prev,
                        backgroundPreset: preset.id,
                      }))
                    }
                    aria-label={`Chọn hình nền ${preset.label}`}
                    aria-pressed={isSelected}
                    className={`relative h-14 overflow-hidden rounded-xl border text-left transition-opacity ${
                      isSelected
                        ? 'border-2 border-[#0A0A0A] dark:border-[#FAFAFA]'
                        : 'border-[#D4D4D4] opacity-85 hover:opacity-100 dark:border-[#404040]'
                    }`}
                    style={{ backgroundImage: preset.fallbackGradient }}
                  >
                    <img
                      src={preset.src}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white truncate">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {values.backgroundPreset === 'custom' && values.customBackgroundDataUrl && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[#E5E5E5] p-2.5 dark:border-[#262626]">
                <div className="flex items-center gap-3">
                  <img
                    src={values.customBackgroundDataUrl}
                    alt="Xem trước ảnh nền đã tải lên"
                    className="h-10 w-16 rounded-lg object-cover"
                  />
                  <span className="text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Đang dùng ảnh cá nhân
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setValues((prev) => ({
                      ...prev,
                      backgroundPreset: '',
                      customBackgroundDataUrl: undefined,
                    }))
                  }
                  className="min-h-[36px] px-2 text-xs font-semibold text-[#991B1B] hover:underline dark:text-[#F87171]"
                >
                  Gỡ ảnh
                </button>
              </div>
            )}

            {errors.background && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#991B1B] dark:text-[#F87171]">
                {errors.background}
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-[#E5E5E5] pt-4 dark:border-[#262626]">
            <label className="flex min-h-[40px] cursor-pointer items-center gap-3 text-sm text-[#0A0A0A] dark:text-[#FAFAFA]">
              <input
                type="checkbox"
                checked={values.notifyEnabled}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, notifyEnabled: e.target.checked }))
                }
                className="h-4 w-4 accent-[#991B1B] dark:accent-[#F87171]"
              />
              <span>Nhắc lại hằng ngày khi sự kiện còn ≤ 1 tháng cho đến ngày diễn ra</span>
            </label>

            {values.notifyEnabled && (
              <fieldset className="space-y-2.5 pt-1">
                <legend className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Chế độ nhắc trên Android
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: 'gentle' as EventReminderMode,
                        title: 'Chế độ nhẹ nhàng',
                        description: 'Hiển thị thông báo nổi gọn gàng, không làm gián đoạn.',
                        Icon: Bell,
                      },
                      {
                        id: 'important' as EventReminderMode,
                        title: 'Chế độ quan trọng',
                        description:
                          'Truy cập ứng dụng Báo thức, đổ chuông liên tục cho đến khi bạn tự tắt.',
                        Icon: AlarmClock,
                      },
                    ] as const
                  ).map(({ id, title, description, Icon }) => {
                    const selected = values.reminderMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setValues((prev) => ({ ...prev, reminderMode: id }))}
                        className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-colors ${
                          selected
                            ? id === 'important'
                              ? 'border-2 border-[#991B1B] bg-[#991B1B]/[0.04] dark:border-[#F87171] dark:bg-[#F87171]/[0.07]'
                              : 'border-2 border-[#0A0A0A] bg-[#F7F7F7] dark:border-[#FAFAFA] dark:bg-[#0A0A0A]'
                            : 'border-[#D4D4D4] bg-white hover:border-[#737373] dark:border-[#404040] dark:bg-[#0A0A0A] dark:hover:border-[#737373]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon
                            className={`h-4 w-4 ${
                              selected && id === 'important'
                                ? 'text-[#991B1B] dark:text-[#F87171]'
                                : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                            }`}
                            aria-hidden="true"
                          />
                          <span
                            className={`text-sm font-semibold ${
                              selected && id === 'important'
                                ? 'text-[#991B1B] dark:text-[#F87171]'
                                : 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                            }`}
                          >
                            {title}
                          </span>
                        </div>
                        <span className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                          {description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <label className="flex min-h-[40px] cursor-pointer items-center gap-3 text-sm text-[#0A0A0A] dark:text-[#FAFAFA]">
              <input
                type="checkbox"
                checked={values.repeatYearly}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, repeatYearly: e.target.checked }))
                }
                className="h-4 w-4 accent-[#991B1B] dark:accent-[#F87171]"
              />
              <span>Tự động tạo lại sự kiện này hằng năm khi đã hoàn thành</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E5E5E5] pt-5 dark:border-[#262626]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-[#D4D4D4] px-5 py-2.5 text-sm font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F7F7F7] dark:border-[#404040] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C1C]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] rounded-xl bg-[#0A0A0A] px-6 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              {isSubmitting ? 'Đang lưu...' : editingEvent ? 'Lưu thay đổi' : 'Tạo sự kiện'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
