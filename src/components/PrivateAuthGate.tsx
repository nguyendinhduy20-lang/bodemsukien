import React from 'react';
import { Lock, LogIn, ShieldCheck, Smartphone } from 'lucide-react';
import type { AppSection } from '../types/countdown';

interface PrivateAuthGateProps {
  section: Extract<AppSection, 'events' | 'notifications'>;
  authError: string | null;
  onSignIn: () => void;
}

export const PrivateAuthGate: React.FC<PrivateAuthGateProps> = ({
  section,
  authError,
  onSignIn,
}) => {
  const isNotifications = section === 'notifications';

  return (
    <section
      aria-labelledby="private-gate-heading"
      data-testid="private-auth-gate"
      className="mx-auto max-w-2xl py-6 sm:py-12"
    >
      <div className="rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-7 shadow-[0_2px_18px_-6px_rgba(0,0,0,0.06)] sm:p-10 dark:border-[#262626] dark:bg-[#141414] dark:shadow-none">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white text-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>

        <p className="mt-6 text-xs font-semibold text-[#991B1B] dark:text-[#F87171]">
          Không gian riêng tư theo từng tài khoản
        </p>

        <h1
          id="private-gate-heading"
          className="mt-2 text-2xl font-bold tracking-tight text-[#0A0A0A] sm:text-3xl dark:text-[#FAFAFA]"
          style={{ textWrap: 'balance' }}
        >
          {isNotifications
            ? 'Đăng nhập để quản lý lịch nhắc cá nhân'
            : 'Đăng nhập để xem các mốc sự kiện của riêng bạn'}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[#525252] sm:text-base dark:text-[#A3A3A3]">
          Mọi sự kiện đếm ngược, hình nền cá nhân hóa và chế độ báo thức đều được cô lập theo từng
          tài khoản trên cả Web và ứng dụng Android. Người dùng khác không thể xem hoặc truy cập dữ
          liệu của bạn.
        </p>

        {authError && (
          <div
            role="alert"
            className="mt-5 rounded-2xl border border-[#991B1B]/40 bg-white px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/40 dark:bg-[#0A0A0A] dark:text-[#F87171]"
          >
            {authError}
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#0A0A0A] px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-85 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Đăng nhập bằng Google
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[#E5E5E5] pt-6 sm:grid-cols-2 dark:border-[#262626]">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0A0A0A] dark:text-[#FAFAFA]"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Cô lập hai lớp trên máy chủ
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                Dữ liệu lưu theo đường dẫn riêng từng UID và xác thực quyền sở hữu trên mọi thao tác
                đọc, ghi và liệt kê.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Smartphone
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0A0A0A] dark:text-[#FAFAFA]"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Đồng bộ riêng Web &amp; Android
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
                Chỉ các thiết bị đăng nhập cùng tài khoản mới thấy sự kiện; khi đăng xuất, toàn bộ
                phiên hiển thị sẽ được xóa ngay lập tức.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
