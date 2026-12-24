import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayDetail = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string; path?: string };
        if (parsed.error) {
          displayDetail = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Not a JSON-formatted Firestore error
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-white px-6 py-12 text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
          <div className="w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-[#F7F7F7] p-8 dark:border-[#262626] dark:bg-[#141414]">
            <h1 className="text-xl font-bold tracking-tight">Không thể tải dữ liệu đồng bộ</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
              Ứng dụng gặp sự cố khi kết nối dữ liệu. Vui lòng thử tải lại trang hoặc đăng nhập lại.
            </p>
            <p className="mt-4 font-mono text-xs text-[#991B1B] dark:text-[#F87171] break-words">
              {displayDetail}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0A0A0A] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-85 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
