import { useState } from 'react';

export type OrbState = 'connecting' | 'listening' | 'speaking' | 'paused' | 'needs_tap' | 'error';

interface OrbAvatarProps {
  state: OrbState;
  audioLevel?: number;
  size?: 'sm' | 'hero';
  onClick?: () => void;
  ariaLabel?: string;
}

export function OrbAvatar({
  state,
  audioLevel = 0,
  size = 'hero',
  onClick,
  ariaLabel,
}: OrbAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const clamped = Math.max(0, Math.min(1, audioLevel));
  const dynamicScale =
    size === 'hero'
      ? state === 'speaking'
        ? 1.03 + clamped * 0.16
        : state === 'listening'
          ? 1 + clamped * 0.12
          : state === 'connecting'
            ? 0.98
            : 0.94
      : 1;

  const haloOpacity =
    state === 'speaking'
      ? 0.65 + clamped * 0.3
      : state === 'listening'
        ? 0.42 + clamped * 0.35
        : state === 'connecting'
          ? 0.38
          : 0.22;

  const dims =
    size === 'sm' ? 'w-8 h-8' : 'w-60 h-60 sm:w-72 sm:h-72 md:w-80 md:h-80';

  const ambientClass =
    state === 'connecting'
      ? 'orb-thinking'
      : state === 'paused' || state === 'needs_tap' || state === 'error'
        ? ''
        : 'orb-idle';

  const inner = (
    <div
      className={`relative ${dims} flex items-center justify-center rounded-full select-none`}
    >
      {/* Reactive aura directly matching the violet-magenta-cyan orb */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-full blur-3xl transition-transform duration-150 ease-out"
        style={{
          opacity: haloOpacity,
          transform: `scale(${0.92 + clamped * 0.25})`,
          background:
            state === 'speaking'
              ? 'radial-gradient(circle, rgba(217,70,239,0.42) 0%, rgba(124,58,237,0.28) 48%, rgba(5,6,9,0) 74%)'
              : 'radial-gradient(circle, rgba(139,92,246,0.38) 0%, rgba(56,189,248,0.18) 52%, rgba(5,6,9,0) 74%)',
        }}
      />

      <div
        className={`relative z-10 w-full h-full transition-transform duration-100 ease-out ${ambientClass}`}
        style={{
          transform: `scale(${dynamicScale.toFixed(3)})`,
          opacity: state === 'paused' ? 0.55 : 1,
        }}
      >
        {!imgError ? (
          <img
            src="/assets/aistudio/image_5862bc12.png"
            alt="D:\AI Voice Manager Orb"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-contain rounded-full mix-blend-screen"
          />
        ) : (
          <div
            className="w-full h-full rounded-full"
            style={{
              background:
                'radial-gradient(circle at 38% 35%, #f5d0fe 0%, #c084fc 35%, #6366f1 70%, #050609 100%)',
            }}
          />
        )}
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel || 'Toggle live voice'}
        className="relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 cursor-pointer"
      >
        {inner}
      </button>
    );
  }

  return inner;
}
