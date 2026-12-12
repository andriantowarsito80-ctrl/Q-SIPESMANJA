import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CalendarOff,
  CheckCircle2,
  Clock,
  Keyboard,
  Lock,
  RefreshCw,
  ShieldBan,
  AlertCircle,
} from 'lucide-react';
import type {
  AttendanceRecord,
  ScanFeedback,
  ScanSource,
  SchoolSettings,
  Student,
} from '../types';
import { computeScanStatus, type HolidayLockInfo } from '../utils/timeWib';

interface ScannerPageProps {
  settings: SchoolSettings;
  students: Student[];
  todayAttendance: AttendanceRecord[];
  lastFeedback: ScanFeedback | null;
  holidayLock: HolidayLockInfo;
  onProcessScan: (rawCode: string, source: ScanSource) => Promise<void>;
}

const READER_ELEMENT_ID = 'sman1-qr-camera-reader';

export function ScannerPage({
  settings,
  students,
  todayAttendance,
  lastFeedback,
  holidayLock,
  onProcessScan,
}: ScannerPageProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const onProcessScanRef = useRef(onProcessScan);
  onProcessScanRef.current = onProcessScan;

  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Manual / USB input field for quick testing or fallback scan
  const [manualCode, setManualCode] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  const stopCamera = async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        inst.clear();
      } catch {
        // Ignore cleanup errors when camera is already released
      }
    }
    setCameraActive(false);
  };

  const startCamera = async (mode: 'environment' | 'user') => {
    setCameraError(null);
    setStartingCamera(true);
    await stopCamera();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          'Browser tidak mendukung akses kamera atau halaman tidak dijalankan melalui HTTPS.'
        );
      }

      const instance = new Html5Qrcode(READER_ELEMENT_ID, { verbose: false });
      scannerRef.current = instance;

      await instance.start(
        { facingMode: mode },
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          aspectRatio: 4 / 3,
        },
        (decodedText) => {
          const now = Date.now();
          const trimmed = decodedText.trim();
          // Cooldown 2.8s for same QR frame to prevent rapid duplicate calls
          if (
            trimmed === lastDecodedRef.current.code &&
            now - lastDecodedRef.current.at < 2800
          ) {
            return;
          }
          lastDecodedRef.current = { code: trimmed, at: now };
          void onProcessScanRef.current(trimmed, 'camera');
        },
        () => {
          // Per-frame scan miss — intentionally quiet
        }
      );

      setCameraActive(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setCameraError(
          'Izin akses kamera ditolak. Izinkan penggunaan kamera pada pengaturan browser lalu coba lagi.'
        );
      } else if (msg.toLowerCase().includes('notfound') || msg.toLowerCase().includes('device')) {
        setCameraError(
          'Kamera tidak ditemukan pada perangkat ini. Anda tetap dapat menggunakan scanner QR USB.'
        );
      } else {
        setCameraError(`Gagal mengaktifkan kamera: ${msg}`);
      }
      await stopCamera();
    } finally {
      setStartingCamera(false);
    }
  };

  useEffect(() => {
    if (holidayLock.isLocked && cameraActive) {
      void stopCamera();
    }
  }, [holidayLock.isLocked, cameraActive]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleToggleFacing = async () => {
    if (holidayLock.isLocked) return;
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      await startCamera(next);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    setManualBusy(true);
    try {
      await onProcessScan(code, 'usb');
      setManualCode('');
    } finally {
      setManualBusy(false);
    }
  };

  const recentScans = [...todayAttendance]
    .sort((a, b) => (b.scannedAtMs || 0) - (a.scannedAtMs || 0))
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Scanner Absensi QR Code
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Jam masuk acuan: {settings.entryTime} WIB · Absensi ganda pada tanggal yang sama
            otomatis ditolak
          </p>
        </div>
      </div>

      {holidayLock.isLocked && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 flex items-start gap-3.5 text-rose-900"
        >
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <CalendarOff className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              Scanner Dikunci — Hari Libur, Tidak Ada Absensi Siswa
            </p>
            <p className="text-xs text-rose-800 leading-relaxed">
              Hari ini tercatat sebagai hari libur:{' '}
              <strong>{holidayLock.reason}</strong>. Pemindaian melalui kamera maupun
              scanner QR USB dinonaktifkan secara otomatis dan akan aktif kembali ketika
              hari masuk sekolah dimulai.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Camera Viewport */}
        <section className="lg:col-span-7 bento-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pemindai Kamera Perangkat
              </h2>
              <p className="text-xs text-slate-500">
                {holidayLock.isLocked
                  ? `Terkunci (${holidayLock.reason})`
                  : `Kamera aktif: ${facingMode === 'environment' ? 'Belakang' : 'Depan'}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleFacing}
                disabled={startingCamera || holidayLock.isLocked}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-full whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {facingMode === 'environment' ? 'Ganti ke Depan' : 'Ganti ke Belakang'}
              </button>

              {cameraActive && !holidayLock.isLocked ? (
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-full whitespace-nowrap cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Matikan Kamera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  disabled={startingCamera || holidayLock.isLocked}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-full whitespace-nowrap cursor-pointer"
                >
                  {holidayLock.isLocked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  {holidayLock.isLocked
                    ? 'Scanner Terkunci'
                    : startingCamera
                    ? 'Meminta Izin…'
                    : 'Aktifkan Kamera'}
                </button>
              )}
            </div>
          </div>

          {cameraError && !holidayLock.isLocked && (
            <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-xl p-3 leading-relaxed">
              {cameraError}
            </div>
          )}

          <div className="relative bg-slate-950 rounded-2xl overflow-hidden min-h-[320px] flex items-center justify-center">
            <div id={READER_ELEMENT_ID} className="w-full" />
            {holidayLock.isLocked ? (
              <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center p-6 text-center text-slate-200 space-y-2.5">
                <div className="w-14 h-14 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center">
                  <Lock className="w-7 h-7" />
                </div>
                <p className="text-base font-bold text-white">
                  Hari Libur — Tidak Ada Absensi Siswa
                </p>
                <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                  {holidayLock.reason}. Kamera dan scanner QR USB dikunci otomatis.
                  Untuk kegiatan masuk khusus di hari libur, admin dapat membuka kunci di
                  menu Pengaturan.
                </p>
              </div>
            ) : (
              !cameraActive &&
              !startingCamera && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300 space-y-2">
                  <Camera className="w-10 h-10 text-slate-500" />
                  <p className="text-sm font-medium text-white">Kamera belum aktif</p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Klik &ldquo;Aktifkan Kamera&rdquo; lalu arahkan kartu QR Code siswa ke
                    kotak pemindaian.
                  </p>
                </div>
              )
            )}
          </div>

          {/* USB Scanner & Manual Input */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-start gap-2.5">
              <Keyboard className="w-4 h-4 text-navy-900 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-600 leading-relaxed">
                {holidayLock.isLocked ? (
                  <span>
                    <strong className="text-rose-700">
                      Scanner QR USB Global Terkunci:
                    </strong>{' '}
                    Pemindaian kartu di seluruh halaman diblokir selama hari libur (
                    {holidayLock.reason}).
                  </span>
                ) : (
                  <span>
                    <strong className="text-slate-900">
                      Dukungan Scanner QR USB Global Aktif:
                    </strong>{' '}
                    Anda dapat langsung memindai kartu menggunakan scanner USB di halaman
                    mana pun tanpa perlu mengklik kolom input. Gunakan kolom di bawah jika
                    ingin memasukkan kode QR / NIS secara manual atau menguji pemindaian.
                  </span>
                )}
              </div>
            </div>

            <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={manualCode}
                disabled={holidayLock.isLocked}
                onChange={(e) => setManualCode(e.target.value)}
                list="scanner-student-codes"
                placeholder={
                  holidayLock.isLocked
                    ? 'Libur — tidak ada absensi siswa hari ini'
                    : 'Scan kode QR atau ketik NIS siswa lalu tekan Enter…'
                }
                className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-400 focus:border-navy-800 focus:outline-none"
              />
              <datalist id="scanner-student-codes">
                {students.slice(0, 100).map((s) => (
                  <option key={s.id} value={s.qrCode}>
                    {s.nis} — {s.name} ({s.className})
                  </option>
                ))}
              </datalist>
              <button
                type="submit"
                disabled={holidayLock.isLocked || manualBusy || !manualCode.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-full whitespace-nowrap cursor-pointer"
              >
                {holidayLock.isLocked
                  ? 'Terkunci'
                  : manualBusy
                  ? 'Memproses…'
                  : 'Catat Absen'}
              </button>
            </form>
          </div>
        </section>

        {/* Right: Latest Confirmation & Recent Scans */}
        <div className="lg:col-span-5 space-y-5">
          {/* Confirmation Result Card */}
          <section className="bento-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Konfirmasi Pemindaian Terakhir
            </h2>

            {!lastFeedback ? (
              <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-md">
                Menunggu pemindaian kartu QR siswa…
              </p>
            ) : (
              <div
                className={`rounded-md border p-4 space-y-2 ${
                  lastFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50'
                    : lastFeedback.type === 'late'
                    ? 'border-amber-200 bg-amber-50'
                    : lastFeedback.type === 'duplicate'
                    ? 'border-slate-300 bg-slate-50'
                    : 'border-red-200 bg-red-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  {lastFeedback.type === 'success' && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                  )}
                  {lastFeedback.type === 'late' && (
                    <Clock className="w-5 h-5 text-amber-700" />
                  )}
                  {lastFeedback.type === 'duplicate' && (
                    <ShieldBan className="w-5 h-5 text-slate-700" />
                  )}
                  {lastFeedback.type === 'error' && (
                    <AlertCircle className="w-5 h-5 text-red-700" />
                  )}
                  <span className="text-sm font-bold text-slate-900">
                    {lastFeedback.title}
                  </span>
                </div>
                {lastFeedback.studentName && (
                  <p className="text-base font-bold text-slate-900">
                    {lastFeedback.studentName}
                  </p>
                )}
                <p className="text-xs text-slate-700 leading-relaxed">
                  {lastFeedback.message}
                </p>
                {(lastFeedback.nis || lastFeedback.timeWib) && (
                  <p className="text-xs font-mono tabular-nums text-slate-600 pt-1">
                    {[
                      lastFeedback.nis ? `NIS ${lastFeedback.nis}` : null,
                      lastFeedback.className ? `Kelas ${lastFeedback.className}` : null,
                      lastFeedback.timeWib ? `${lastFeedback.timeWib} WIB` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Latest 8 scans today */}
          <section className="bento-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Scan Terbaru Hari Ini
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {todayAttendance.length} total
              </span>
            </div>

            {recentScans.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Belum ada siswa yang scan hari ini.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentScans.map((rec) => {
                  const calc = computeScanStatus(rec.timeWib, settings.entryTime);
                  return (
                    <li
                      key={rec.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {rec.studentName}
                        </p>
                        <p className="text-slate-500 font-mono tabular-nums">
                          {rec.nis} · {rec.className}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold text-slate-800">
                          {rec.timeWib}
                        </p>
                        <p
                          className={`font-semibold ${
                            calc.isLate ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {calc.isLate ? `DT (+${calc.lateMinutes}m)` : 'H · Tepat'}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
