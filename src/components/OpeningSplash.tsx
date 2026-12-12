import { useCallback, useEffect, useRef, useState } from 'react';
import { SkipForward, Volume2, VolumeX } from 'lucide-react';
import { DEFAULT_LOGO_URL, OPENING_VIDEO_URL } from '../utils/mediaStorage';

interface OpeningSplashProps {
  onFinish: () => void;
}

export function OpeningSplash({ onFinish }: OpeningSplashProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);
  const [exiting, setExiting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onFinish();
    }, 380);
  }, [onFinish]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let active = true;
    // Try playing with audio first; if blocked by browser autoplay policy, fall back cleanly to muted autoplay.
    video.muted = false;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!active || !videoRef.current) return;
        videoRef.current.muted = true;
        setIsMuted(true);
        void videoRef.current.play().catch(() => {
          // If playback still cannot start automatically, exit gracefully after a brief moment
          window.setTimeout(() => {
            if (active) finishIntro();
          }, 1200);
        });
      });
    }

    // Safety ceiling timer so user is never stuck if video stalls
    const maxTimeout = window.setTimeout(() => {
      if (active) finishIntro();
    }, 18000);

    return () => {
      active = false;
      window.clearTimeout(maxTimeout);
    };
  }, [finishIntro]);

  const handleToggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && video.paused) {
      void video.play().catch(() => {});
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !video.duration || Number.isNaN(video.duration)) return;
    setProgress(Math.min(100, Math.round((video.currentTime / video.duration) * 100)));
  };

  return (
    <div
      role="dialog"
      aria-label="Opening Aplikasi Q-SIPESMANJA"
      className={`fixed inset-0 z-[100] bg-[#040a1c] flex flex-col items-center justify-center p-4 sm:p-8 overflow-hidden transition-opacity duration-350 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle radial glow framing the video */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.28)_0%,rgba(234,179,8,0.08)_38%,rgba(4,10,28,0.96)_76%)]"
      />

      {/* Video Frame */}
      <div className="relative z-10 w-full max-w-[540px] flex flex-col items-center gap-5">
        <div className="relative w-full rounded-3xl overflow-hidden border border-white/15 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
          <video
            ref={videoRef}
            src={OPENING_VIDEO_URL}
            poster={DEFAULT_LOGO_URL}
            autoPlay
            playsInline
            preload="auto"
            onTimeUpdate={handleTimeUpdate}
            onEnded={finishIntro}
            onError={finishIntro}
            className="w-full max-h-[72vh] object-contain mx-auto block"
          />

          {/* Bottom progress bar */}
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-yellow-300 transition-[width] duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Brand Subtitle & Controls */}
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
          <div className="text-center sm:text-left">
            <p className="font-display text-sm sm:text-base font-bold tracking-wide text-white">
              Q-SIPESMANJA
            </p>
            <p className="text-[11px] sm:text-xs text-slate-300">
              QR Absensi Peserta Didik · SMA Negeri 1 Majalaya Karawang
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white backdrop-blur-xs transition-colors cursor-pointer"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-amber-300" />
                  <span>Aktifkan Suara</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Suara Aktif</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={finishIntro}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#facc15] hover:bg-[#eab308] text-[#111318] text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <span>Lewati Intro</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
