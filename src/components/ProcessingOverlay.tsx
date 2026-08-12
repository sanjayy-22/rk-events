import React, { useEffect, useState } from 'react';

interface ProcessingOverlayProps {
  isVisible: boolean;
  progress: number; // 0-100
  statusText?: string;
  phase?: 'uploading' | 'processing' | 'encoding' | 'complete' | 'error';
  errorMessage?: string;
}

const PHASES = [
  { key: 'uploading', label: 'Upload', icon: '⬆' },
  { key: 'processing', label: 'Speed Ramp', icon: '⚡' },
  { key: 'encoding', label: 'Encoding', icon: '🎬' },
  { key: 'complete', label: 'Complete', icon: '✓' },
] as const;

function getPhaseIndex(phase: string): number {
  return PHASES.findIndex((p) => p.key === phase);
}

export const ProcessingOverlay: React.FC<ProcessingOverlayProps> = ({
  isVisible,
  progress,
  statusText,
  phase = 'uploading',
  errorMessage,
}) => {
  const [displayProgress, setDisplayProgress] = useState(0);
  const [showContent, setShowContent] = useState(false);

  // Smooth progress animation
  useEffect(() => {
    if (!isVisible) {
      setDisplayProgress(0);
      return;
    }
    const timer = setTimeout(() => {
      setDisplayProgress(progress);
    }, 50);
    return () => clearTimeout(timer);
  }, [progress, isVisible]);

  // Entry animation
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => setShowContent(true), 100);
      return () => clearTimeout(timer);
    } else {
      setShowContent(false);
    }
  }, [isVisible]);

  if (!isVisible) return null;

  const currentPhaseIdx = getPhaseIndex(phase);
  const radius = 72;
  const stroke = 6;
  const normalizedRadius = radius - stroke;
  const circumference = normalizedRadius * 2 * Math.PI;
  const strokeDashoffset = circumference - (displayProgress / 100) * circumference;

  const isError = phase === 'error';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backdropFilter: 'blur(18px) saturate(1.4)',
        WebkitBackdropFilter: 'blur(18px) saturate(1.4)',
        backgroundColor: 'rgba(9, 9, 11, 0.78)',
        transition: 'opacity 0.4s cubic-bezier(.4,0,.2,1)',
        opacity: showContent ? 1 : 0,
      }}
    >
      {/* Animated background gradient orbs */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: 420,
            height: 420,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(139,92,246,0.18) 0%, transparent 70%)',
            top: '15%',
            left: '20%',
            animation: 'processingOrb1 6s ease-in-out infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 360,
            height: 360,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(59,130,246,0.15) 0%, transparent 70%)',
            bottom: '10%',
            right: '15%',
            animation: 'processingOrb2 8s ease-in-out infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 280,
            height: 280,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(236,72,153,0.12) 0%, transparent 70%)',
            top: '50%',
            left: '60%',
            animation: 'processingOrb3 7s ease-in-out infinite',
          }}
        />
      </div>

      {/* Main card */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 32,
          padding: '48px 56px',
          borderRadius: 24,
          background: 'linear-gradient(135deg, rgba(24,24,27,0.92) 0%, rgba(39,39,42,0.88) 100%)',
          border: '1px solid rgba(113,113,122,0.25)',
          boxShadow: '0 32px 64px -12px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.04) inset',
          transform: showContent ? 'translateY(0) scale(1)' : 'translateY(24px) scale(0.96)',
          opacity: showContent ? 1 : 0,
          transition: 'all 0.5s cubic-bezier(.4,0,.2,1)',
          maxWidth: 480,
          width: '90vw',
        }}
      >
        {/* Progress ring */}
        <div style={{ position: 'relative', width: radius * 2, height: radius * 2 }}>
          <svg width={radius * 2} height={radius * 2} style={{ transform: 'rotate(-90deg)' }}>
            {/* Background track */}
            <circle
              stroke="rgba(113,113,122,0.2)"
              fill="transparent"
              strokeWidth={stroke}
              r={normalizedRadius}
              cx={radius}
              cy={radius}
            />
            {/* Progress arc */}
            <circle
              stroke={isError ? '#ef4444' : 'url(#progressGradient)'}
              fill="transparent"
              strokeWidth={stroke}
              strokeLinecap="round"
              r={normalizedRadius}
              cx={radius}
              cy={radius}
              style={{
                strokeDasharray: circumference,
                strokeDashoffset: strokeDashoffset,
                transition: 'stroke-dashoffset 0.6s cubic-bezier(.4,0,.2,1)',
                filter: isError ? 'drop-shadow(0 0 8px rgba(239,68,68,0.5))' : 'drop-shadow(0 0 8px rgba(139,92,246,0.5))',
              }}
            />
            <defs>
              <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" />
                <stop offset="50%" stopColor="#6366f1" />
                <stop offset="100%" stopColor="#3b82f6" />
              </linearGradient>
            </defs>
          </svg>
          {/* Percentage text */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                fontSize: 36,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                background: isError
                  ? 'linear-gradient(135deg, #ef4444, #f87171)'
                  : 'linear-gradient(135deg, #c4b5fd, #818cf8)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                lineHeight: 1,
              }}
            >
              {isError ? '!' : `${Math.round(displayProgress)}`}
            </span>
            {!isError && (
              <span style={{ fontSize: 12, color: 'rgba(161,161,170,0.8)', fontWeight: 500, marginTop: 2 }}>
                percent
              </span>
            )}
          </div>
          {/* Outer glow ring pulse */}
          {!isError && phase !== 'complete' && (
            <div
              style={{
                position: 'absolute',
                inset: -4,
                borderRadius: '50%',
                border: '2px solid rgba(139,92,246,0.15)',
                animation: 'ringPulse 2s ease-in-out infinite',
              }}
            />
          )}
        </div>

        {/* Status text */}
        <div style={{ textAlign: 'center' }}>
          <p
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: isError ? '#fca5a5' : '#e4e4e7',
              margin: '0 0 6px 0',
              letterSpacing: '-0.01em',
            }}
          >
            {isError ? 'Processing Failed' : statusText || 'Applying speed ramp effects…'}
          </p>
          {isError && errorMessage && (
            <p style={{ fontSize: 13, color: '#fca5a5', margin: 0, opacity: 0.8, maxWidth: 340 }}>
              {errorMessage}
            </p>
          )}
          {!isError && (
            <p
              style={{
                fontSize: 13,
                color: 'rgba(161,161,170,0.7)',
                margin: 0,
                animation: phase !== 'complete' ? 'textPulse 2s ease-in-out infinite' : 'none',
              }}
            >
              {phase === 'complete'
                ? 'Your video is ready!'
                : 'FFmpeg is processing your video with speed ramp effects'}
            </p>
          )}
        </div>

        {/* Phase timeline */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 0,
            width: '100%',
            maxWidth: 360,
          }}
        >
          {PHASES.map((p, idx) => {
            const isActive = idx === currentPhaseIdx;
            const isDone = idx < currentPhaseIdx || phase === 'complete';
            const isFuture = idx > currentPhaseIdx && phase !== 'complete';

            return (
              <React.Fragment key={p.key}>
                {idx > 0 && (
                  <div
                    style={{
                      flex: 1,
                      height: 2,
                      background: isDone
                        ? 'linear-gradient(90deg, #8b5cf6, #6366f1)'
                        : 'rgba(113,113,122,0.2)',
                      borderRadius: 1,
                      transition: 'background 0.4s ease',
                    }}
                  />
                )}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    minWidth: 56,
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 14,
                      fontWeight: 600,
                      background: isDone
                        ? 'linear-gradient(135deg, #8b5cf6, #6366f1)'
                        : isActive
                        ? 'rgba(139,92,246,0.2)'
                        : 'rgba(39,39,42,0.8)',
                      border: isActive
                        ? '2px solid rgba(139,92,246,0.6)'
                        : isDone
                        ? '2px solid transparent'
                        : '2px solid rgba(113,113,122,0.2)',
                      color: isDone || isActive ? '#e4e4e7' : 'rgba(113,113,122,0.5)',
                      transition: 'all 0.4s ease',
                      animation: isActive ? 'phaseNodePulse 1.5s ease-in-out infinite' : 'none',
                      boxShadow: isDone ? '0 0 12px rgba(139,92,246,0.3)' : 'none',
                    }}
                  >
                    {isDone ? '✓' : p.icon}
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: isActive || isDone ? 600 : 400,
                      color: isDone
                        ? '#a78bfa'
                        : isActive
                        ? '#c4b5fd'
                        : 'rgba(113,113,122,0.5)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      transition: 'color 0.3s ease',
                    }}
                  >
                    {p.label}
                  </span>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Keyframe animations */}
      <style>{`
        @keyframes processingOrb1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(40px, -30px) scale(1.1); }
          66% { transform: translate(-20px, 20px) scale(0.95); }
        }
        @keyframes processingOrb2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(-30px, 25px) scale(1.05); }
          66% { transform: translate(25px, -15px) scale(0.98); }
        }
        @keyframes processingOrb3 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-35px, -25px) scale(1.08); }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.5; }
          50% { transform: scale(1.06); opacity: 1; }
        }
        @keyframes textPulse {
          0%, 100% { opacity: 0.7; }
          50% { opacity: 1; }
        }
        @keyframes phaseNodePulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(139,92,246,0.4); }
          50% { box-shadow: 0 0 0 6px rgba(139,92,246,0.1); }
        }
      `}</style>
    </div>
  );
};
