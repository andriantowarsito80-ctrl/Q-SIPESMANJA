import { useEffect, useRef } from 'react';

interface UseGlobalUsbScannerOptions {
  enabled: boolean;
  onScan: (rawCode: string) => void;
}

/**
 * Listens globally for USB QR/Barcode scanner input (HID keyboard wedge)
 * across all pages without requiring the user to open the Scanner page.
 * Ignores keystrokes when the admin is actively typing inside form inputs.
 */
export function useGlobalUsbScanner({ enabled, onScan }: UseGlobalUsbScannerOptions) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let resetTimer: number | null = null;

    const clearBuffer = () => {
      buffer = '';
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      // Do not intercept normal typing inside form inputs or search boxes
      if (isEditable) return;

      const now = performance.now();
      const elapsed = now - lastKeyTime;

      if (e.key === 'Enter') {
        const payload = buffer.trim();
        clearBuffer();
        if (payload.length >= 4) {
          e.preventDefault();
          onScanRef.current(payload);
        }
        return;
      }

      if (e.key.length !== 1) return;

      // Reset buffer if pause exceeds typical scanner inter-keystroke cadence
      if (buffer.length > 0 && elapsed > 120) {
        buffer = '';
      }

      buffer += e.key;
      lastKeyTime = now;

      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
      }
      resetTimer = window.setTimeout(() => {
        buffer = '';
        resetTimer = null;
      }, 280);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      clearBuffer();
    };
  }, [enabled]);
}

export function playScanBeep(kind: 'success' | 'late' | 'duplicate' | 'error'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (freq: number, start: number, dur: number, gainVal = 0.08, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };

    if (kind === 'success') {
      tone(880, now, 0.12);
      tone(1174.66, now + 0.1, 0.18);
    } else if (kind === 'late') {
      tone(660, now, 0.14);
      tone(587.33, now + 0.15, 0.2);
    } else {
      tone(280, now, 0.22, 0.09, 'triangle');
      tone(220, now + 0.22, 0.22, 0.09, 'triangle');
    }

    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 650);
  } catch {
    // Ignore audio context restrictions before user gesture
  }
}
