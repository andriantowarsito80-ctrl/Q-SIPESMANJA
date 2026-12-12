export interface SoundAlarmSettings {
  soundEnabled: boolean;
  voiceEnabled: boolean;
  alarmEnabled: boolean;
  warningMinutesBefore: number; // default 10 minutes before deadline
  useEntryTimeAsDeadline: boolean;
  customDeadlineTime: string; // HH:mm WIB if useEntryTimeAsDeadline is false
  lockScannerOnHoliday: boolean; // default true
  volume: number; // 0..1
  speechRate: number; // 0.7..1.3
  voiceURI: string; // empty = auto pick Indonesian voice
}

export const DEFAULT_SOUND_SETTINGS: SoundAlarmSettings = {
  soundEnabled: true,
  voiceEnabled: true,
  alarmEnabled: true,
  warningMinutesBefore: 10,
  useEntryTimeAsDeadline: true,
  customDeadlineTime: '07:00',
  lockScannerOnHoliday: true,
  volume: 0.9,
  speechRate: 1.0,
  voiceURI: '',
};

const STORAGE_KEY = 'sman1mjl_sound_alarm_settings_v1';

export function loadSoundSettings(): SoundAlarmSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SoundAlarmSettings>;
    return {
      ...DEFAULT_SOUND_SETTINGS,
      ...parsed,
      warningMinutesBefore: Math.min(
        60,
        Math.max(1, Number(parsed.warningMinutesBefore) || 10)
      ),
      volume: Math.min(1, Math.max(0.1, Number(parsed.volume) || 0.9)),
      speechRate: Math.min(1.3, Math.max(0.7, Number(parsed.speechRate) || 1.0)),
    };
  } catch {
    return DEFAULT_SOUND_SETTINGS;
  }
}

export function saveSoundSettings(next: SoundAlarmSettings): SoundAlarmSettings {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export type ToneKind =
  | 'success'
  | 'late'
  | 'duplicate'
  | 'error'
  | 'login'
  | 'logout'
  | 'holiday'
  | 'alarm_warning'
  | 'alarm_end';

let activeAudioCtx: AudioContext | null = null;
let speechTimer: number | null = null;

function stopActiveTone(): void {
  if (activeAudioCtx) {
    const prev = activeAudioCtx;
    activeAudioCtx = null;
    prev.close().catch(() => undefined);
  }
}

export function stopAllAudio(): void {
  if (speechTimer !== null) {
    window.clearTimeout(speechTimer);
    speechTimer = null;
  }
  stopActiveTone();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}

export function playTone(kind: ToneKind, volume = 0.9): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    // Prevent overlapping tones
    stopActiveTone();
    const ctx = new AudioCtx();
    activeAudioCtx = ctx;
    const now = ctx.currentTime;
    const vol = Math.min(1, Math.max(0.05, volume));

    const note = (
      freq: number,
      start: number,
      dur: number,
      gainScale = 0.14,
      type: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      const peak = gainScale * vol;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    let closeAfterMs = 900;

    if (kind === 'success') {
      // Bright ascending major chime
      note(784, now, 0.14, 0.14);
      note(1046.5, now + 0.11, 0.22, 0.16);
      note(1318.5, now + 0.22, 0.28, 0.14);
    } else if (kind === 'late') {
      // Distinct two-step amber warning chime
      note(659.25, now, 0.18, 0.15, 'triangle');
      note(523.25, now + 0.2, 0.24, 0.15, 'triangle');
      note(523.25, now + 0.48, 0.22, 0.12, 'triangle');
      closeAfterMs = 1100;
    } else if (kind === 'duplicate') {
      // Soft double low notice
      note(392, now, 0.18, 0.14, 'triangle');
      note(349.23, now + 0.22, 0.22, 0.14, 'triangle');
    } else if (kind === 'error') {
      // Distinct error buzzer
      note(260, now, 0.22, 0.16, 'sawtooth');
      note(196, now + 0.24, 0.32, 0.16, 'sawtooth');
      closeAfterMs = 950;
    } else if (kind === 'login') {
      // Warm welcoming chord arpeggio
      note(523.25, now, 0.18, 0.12);
      note(659.25, now + 0.12, 0.18, 0.12);
      note(783.99, now + 0.24, 0.28, 0.14);
      note(1046.5, now + 0.36, 0.36, 0.12);
      closeAfterMs = 1100;
    } else if (kind === 'logout') {
      // Gentle descending farewell chime
      note(783.99, now, 0.18, 0.12);
      note(659.25, now + 0.14, 0.18, 0.12);
      note(523.25, now + 0.28, 0.3, 0.13);
      closeAfterMs = 950;
    } else if (kind === 'holiday') {
      // Calm institutional bell notice
      note(587.33, now, 0.28, 0.12);
      note(440, now + 0.26, 0.38, 0.12);
      closeAfterMs = 1000;
    } else if (kind === 'alarm_warning') {
      // School bell chime (3 clear pulses before voice reminder)
      note(880, now, 0.22, 0.18, 'triangle');
      note(1108.73, now + 0.24, 0.22, 0.18, 'triangle');
      note(880, now + 0.54, 0.22, 0.18, 'triangle');
      note(1108.73, now + 0.78, 0.26, 0.18, 'triangle');
      closeAfterMs = 1500;
    } else if (kind === 'alarm_end') {
      // Firm school deadline bell (repeated chime)
      note(987.77, now, 0.24, 0.2, 'triangle');
      note(783.99, now + 0.26, 0.24, 0.2, 'triangle');
      note(987.77, now + 0.56, 0.24, 0.2, 'triangle');
      note(783.99, now + 0.82, 0.24, 0.2, 'triangle');
      note(659.25, now + 1.12, 0.42, 0.2, 'triangle');
      closeAfterMs = 1900;
    }

    window.setTimeout(() => {
      if (activeAudioCtx === ctx) {
        activeAudioCtx = null;
        ctx.close().catch(() => undefined);
      }
    }, closeAfterMs);
  } catch {
    // Ignore autoplay restriction errors before user gesture
  }
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

function pickIndonesianVoice(preferredURI?: string): SpeechSynthesisVoice | null {
  const voices = getAvailableVoices();
  if (voices.length === 0) return null;

  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI);
    if (exact) return exact;
  }

  // Prefer native Indonesian human voices (Google Bahasa Indonesia / Microsoft Gadis / Ardi / Damayanti)
  const idVoices = voices.filter(
    (v) =>
      v.lang.toLowerCase().startsWith('id') ||
      v.name.toLowerCase().includes('indonesia')
  );
  if (idVoices.length > 0) {
    const google = idVoices.find((v) => v.name.toLowerCase().includes('google'));
    return google ?? idVoices[0];
  }

  // Fallback to Malay if Indonesian voice is not installed
  const msVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ms'));
  return msVoice ?? null;
}

export function speakIndonesian(
  text: string,
  settings: SoundAlarmSettings,
  delayMs = 260
): void {
  if (!settings.soundEnabled || !settings.voiceEnabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  if (speechTimer !== null) {
    window.clearTimeout(speechTimer);
    speechTimer = null;
  }

  try {
    // Immediately cancel any previous utterance so voices never overlap
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }

  speechTimer = window.setTimeout(() => {
    speechTimer = null;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      utterance.volume = Math.min(1, Math.max(0.1, settings.volume));
      utterance.rate = Math.min(1.3, Math.max(0.7, settings.speechRate));
      utterance.pitch = 1.0;

      const voice = pickIndonesianVoice(settings.voiceURI);
      if (voice) {
        utterance.voice = voice;
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore synthesis playback failures
    }
  }, delayMs);
}

function triggerNotificationAudio(
  tone: ToneKind,
  speechText: string,
  settings: SoundAlarmSettings,
  speechDelayMs = 320
): void {
  if (!settings.soundEnabled) return;
  playTone(tone, settings.volume);
  speakIndonesian(speechText, settings, speechDelayMs);
}

export function announceScanSuccess(
  studentName: string,
  className: string,
  settings: SoundAlarmSettings
): void {
  triggerNotificationAudio(
    'success',
    `Absensi berhasil. ${studentName}, kelas ${className}, hadir tepat waktu. Terima kasih.`,
    settings,
    340
  );
}

export function announceScanLate(
  studentName: string,
  className: string,
  lateMinutes: number,
  settings: SoundAlarmSettings
): void {
  triggerNotificationAudio(
    'late',
    `Perhatian. ${studentName}, kelas ${className}, tercatat datang terlambat ${lateMinutes} menit. Harap lebih disiplin.`,
    settings,
    500
  );
}

export function announceScanDuplicate(
  studentName: string,
  settings: SoundAlarmSettings
): void {
  triggerNotificationAudio(
    'duplicate',
    `Absensi gagal. ${studentName} sudah melakukan absensi hari ini.`,
    settings,
    380
  );
}

export function announceScanError(settings: SoundAlarmSettings): void {
  triggerNotificationAudio(
    'error',
    'Absensi gagal. Kartu QR Code tidak terdaftar di sistem. Silakan hubungi admin.',
    settings,
    450
  );
}

export function announceHolidayBlocked(
  reason: string,
  settings: SoundAlarmSettings
): void {
  triggerNotificationAudio(
    'holiday',
    `Perhatian. Hari ini adalah hari libur, ${reason}. Tidak ada absensi siswa.`,
    settings,
    460
  );
}

export function announceLoginSuccess(
  displayName: string,
  settings: SoundAlarmSettings
): void {
  const shortName = displayName.trim() || 'Admin';
  triggerNotificationAudio(
    'login',
    `Login berhasil. Selamat datang ${shortName} di sistem absensi SMA Negeri 1 Majalaya.`,
    settings,
    520
  );
}

export function announceLogout(settings: SoundAlarmSettings): void {
  triggerNotificationAudio(
    'logout',
    'Anda telah keluar dari sistem absensi. Sampai jumpa.',
    settings,
    360
  );
}

export function announceAlarmWarning(
  minutesLeft: number,
  deadlineTime: string,
  settings: SoundAlarmSettings
): void {
  const spokenTime = deadlineTime.replace(':', ' lewat ');
  triggerNotificationAudio(
    'alarm_warning',
    `Peringatan batas waktu absensi. Waktu absensi akan berakhir dalam ${minutesLeft} menit lagi, pada pukul ${spokenTime} waktu Indonesia barat. Bagi siswa yang belum melakukan scan QR Code, harap segera melakukan absensi.`,
    settings,
    1050
  );
}

export function announceAlarmEnded(
  deadlineTime: string,
  settings: SoundAlarmSettings
): void {
  const spokenTime = deadlineTime.replace(':', ' lewat ');
  triggerNotificationAudio(
    'alarm_end',
    `Perhatian. Waktu absensi tepat waktu telah berakhir pada pukul ${spokenTime} waktu Indonesia barat. Pemindaian setelah ini akan dicatat sebagai datang terlambat.`,
    settings,
    1450
  );
}
