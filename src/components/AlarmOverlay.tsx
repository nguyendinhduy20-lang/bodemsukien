import React, { useEffect, useRef } from 'react';
import { AlarmClock, BellOff } from 'lucide-react';
import type { CountdownEvent } from '../types/countdown';
import { formatVietnameseDate } from '../utils/countdown';

interface AlarmOverlayProps {
  event: CountdownEvent | null;
  onDismiss: () => void;
}

/**
 * Full-screen continuous alarm preview mirroring Android's "Important" reminder mode
 * (AlarmManager + FullScreenIntent + looping alarm ringtone until manually dismissed).
 */
export const AlarmOverlay: React.FC<AlarmOverlayProps> = ({ event, onDismiss }) => {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const loopRef = useRef<number | null>(null);

  useEffect(() => {
    if (!event) return;

    const playChimePulse = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const now = ctx.currentTime;
        const notes = [880, 1108.73, 880];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.2);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.2);
          gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.2 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.2 + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.2);
          osc.stop(now + idx * 0.2 + 0.19);
        });
      } catch {
        // Ignore browser autoplay restrictions when audio cannot play
      }
    };

    playChimePulse();
    loopRef.current = window.setInterval(playChimePulse, 2200);

    return () => {
      if (loopRef.current) window.clearInterval(loopRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    };
  }, [event]);

  if (!event) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-overlay-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/96 p-6 text-[#FAFAFA] backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#262626] bg-[#141414] p-8 text-center sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#F87171]/40 bg-[#991B1B]/25 text-[#FCA5A5]">
          <AlarmClock className="h-8 w-8" aria-hidden="true" />
        </div>

        <p className="mt-6 text-xs font-semibold text-[#FCA5A5]">
          Chế độ Quan trọng · Báo thức Android
        </p>

        <h2
          id="alarm-overlay-title"
          className="mt-3 text-2xl font-bold tracking-tight text-[#FAFAFA] sm:text-3xl"
          style={{ textWrap: 'balance' }}
        >
          {event.title}
        </h2>

        <p className="mt-2 tabular-nums text-sm text-[#A3A3A3]">
          {formatVietnameseDate(event.eventDate)} · {event.eventTime || '00:00'}
        </p>

        <p className="mt-4 text-xs leading-relaxed text-[#A3A3A3]">
          Chuông báo thức đang lặp liên tục và chỉ tắt khi bạn chủ động nhấn nút bên dưới.
        </p>

        <button
          type="button"
          onClick={onDismiss}
          autoFocus
          className="mt-8 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FAFAFA] px-6 py-3.5 text-sm font-bold text-[#0A0A0A] transition-opacity hover:opacity-90"
        >
          <BellOff className="h-4 w-4" aria-hidden="true" />
          Tắt báo thức
        </button>
      </div>
    </div>
  );
};
