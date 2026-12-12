import type { QrCardOrientation, QrCardTheme, SchoolSettings, Student } from '../types';
import { QR_CARD_THEMES } from '../utils/qrAndExcel';

interface StudentQrCardProps {
  student: Student;
  settings: SchoolSettings;
  logoUrl: string;
  qrDataUrl?: string;
  orientation: QrCardOrientation;
  theme: QrCardTheme;
  /** When true, applies exact physical mm print sizing classes */
  forPrint?: boolean;
  className?: string;
}

export function StudentQrCard({
  student,
  settings,
  logoUrl,
  qrDataUrl,
  orientation,
  theme,
  forPrint = false,
  className = '',
}: StudentQrCardProps) {
  const palette = QR_CARD_THEMES[theme];
  const isPortrait = orientation === 'portrait';

  const sizeClass = forPrint
    ? isPortrait
      ? 'ktp-card-portrait-print'
      : 'ktp-card-landscape-print'
    : isPortrait
      ? 'ktp-card-portrait w-[212px]'
      : 'ktp-card-landscape w-[336px]';

  if (isPortrait) {
    return (
      <div
        className={`relative bg-white border border-slate-300 overflow-hidden select-none flex flex-col justify-between ${sizeClass} ${className}`}
      >
        {/* Crisp Vector Geometric Backdrop matching KTP reference */}
        <svg
          aria-hidden="true"
          viewBox="0 0 539.8 856"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Subtle diamond facet */}
          <polygon points="270,0 540,385 270,770 0,385" fill="#F8FAFC" />
          {/* Left bold chevron triangle */}
          <polygon points="0,245 112,368 0,491" fill={palette.primary} />
          <polygon points="0,245 112,368 0,368" fill={palette.dark} fillOpacity="0.22" />
          {/* Bottom-right diagonal corner ribbon */}
          <polygon points="540,572 540,856 228,856" fill={palette.primary} />
        </svg>

        {/* Top Header */}
        <div className="relative z-10 px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-1.5 border-b border-slate-200/90 mx-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-white border border-slate-200 p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
              <img
                src={logoUrl}
                alt={`Logo ${settings.schoolName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0 leading-none">
              <p className="font-display font-extrabold text-[8.5px] tracking-tight text-[#111318] truncate">
                Q-SIPESMANJA
              </p>
              <p className="text-[5.2px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
                Kartu Absensi Siswa
              </p>
            </div>
          </div>
          <div className="text-right shrink-0 leading-none">
            <p
              className="font-display font-extrabold text-[7.5px] tracking-tight"
              style={{ color: palette.primary }}
            >
              SMAN 1
            </p>
            <p className="text-[5.5px] font-bold text-[#111318] tracking-wide mt-0.5">
              MAJALAYA
            </p>
          </div>
        </div>

        {/* Center Identity + QR Code */}
        <div className="relative z-10 px-3 flex flex-col items-center text-center">
          <p className="font-display font-extrabold text-[10px] leading-tight text-[#111318] uppercase line-clamp-2 min-h-[24px] flex items-center justify-center px-1">
            {student.name}
          </p>
          <p className="font-mono tabular-nums text-[7px] font-semibold text-slate-600 mt-0.5">
            NIS : {student.nis}
          </p>
          <p
            className="font-display font-bold text-[7.5px] tracking-wide uppercase mt-0.5"
            style={{ color: palette.badgeText }}
          >
            KELAS {student.className}
          </p>

          {/* Crisp QR Plate */}
          <div className="mt-2 w-[112px] h-[112px] rounded-xl bg-white border border-slate-200 p-1.5 shadow-2xs flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code ${student.name}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-[8px] text-slate-400">Memuat…</span>
            )}
          </div>

          <p className="mt-1 font-mono text-[5.5px] font-semibold text-slate-600 tracking-tight break-all">
            {student.qrCode}
          </p>
        </div>

        {/* Bottom Info + Corner Steps */}
        <div className="relative z-10 px-3 pb-2.5 pt-1 flex items-end justify-between gap-1">
          <div className="text-left leading-tight max-w-[58%]">
            <p className="font-display font-extrabold text-[6px] text-[#111318] uppercase tracking-tight">
              Satu Kartu Untuk Absensi
            </p>
            <p className="text-[5.3px] font-medium text-slate-600 truncate mt-0.5">
              {settings.schoolName}
            </p>
            <p className="text-[5px] text-slate-500 truncate">{settings.regency}</p>
            <p className="font-mono text-[4.8px] text-slate-500 mt-0.5">
              NPSN {settings.npsn} · TP {settings.academicYear}
            </p>
          </div>
          <div className="text-right leading-tight text-white shrink-0 pr-0.5">
            <p className="text-[4.8px] font-bold uppercase tracking-wider opacity-95">
              Cara Absen
            </p>
            <p className="text-[4.6px] font-medium opacity-90 mt-0.5">1. Siapkan Kartu</p>
            <p className="text-[4.6px] font-medium opacity-90">2. Scan QR Code</p>
            <p className="text-[4.6px] font-medium opacity-90">3. Selesai</p>
          </div>
        </div>
      </div>
    );
  }

  // LANDSCAPE (85.6 mm × 53.98 mm)
  return (
    <div
      className={`relative bg-white border border-slate-300 overflow-hidden select-none flex items-stretch ${sizeClass} ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 856 539.8"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <polygon points="428,0 856,245 428,490 0,245" fill="#F8FAFC" />
        {/* Top-left wedge */}
        <polygon points="0,0 102,0 0,178" fill={palette.primary} />
        {/* Bottom-right diagonal corner ribbon */}
        <polygon points="856,300 856,540 576,540" fill={palette.primary} />
      </svg>

      {/* Left Info Column */}
      <div className="relative z-10 flex-1 pl-4 pr-2 py-3 flex flex-col justify-between min-w-0">
        {/* Header */}
        <div className="flex items-center gap-2 pb-2 border-b border-slate-200/90">
          <div className="w-8 h-8 rounded-full bg-white border border-slate-200 p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={logoUrl}
              alt={`Logo ${settings.schoolName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <div className="min-w-0 leading-tight">
            <p
              className="text-[6px] font-extrabold uppercase tracking-wider"
              style={{ color: palette.primary }}
            >
              Q-SIPESMANJA · Kartu Absensi Siswa
            </p>
            <p className="font-display font-extrabold text-[9.5px] text-[#111318] uppercase truncate">
              {settings.schoolName}
            </p>
            <p className="text-[6px] text-slate-500 truncate">
              {settings.regency} · NPSN {settings.npsn}
            </p>
          </div>
        </div>

        {/* Student Details */}
        <div className="my-auto py-1 space-y-1.5">
          <div>
            <p className="text-[5.3px] font-bold uppercase tracking-wider text-slate-400">
              Nama Siswa
            </p>
            <p className="font-display font-extrabold text-[11px] leading-tight text-[#111318] uppercase line-clamp-2">
              {student.name}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-[5px] font-bold uppercase tracking-wider text-slate-400">
                Nomor Induk Siswa
              </p>
              <p className="font-mono tabular-nums text-[9px] font-bold text-[#111318]">
                {student.nis}
              </p>
            </div>
            <div>
              <p className="text-[5px] font-bold uppercase tracking-wider text-slate-400">
                Kelas
              </p>
              <p
                className="font-display text-[9px] font-extrabold uppercase truncate"
                style={{ color: palette.badgeText }}
              >
                {student.className}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="leading-tight">
          <p className="font-mono text-[5.5px] font-semibold text-slate-600">
            TP {settings.academicYear} · Semester {settings.semester}
          </p>
          <p className="text-[5px] text-slate-500">
            Tempelkan QR Code ke scanner saat masuk sekolah.
          </p>
        </div>
      </div>

      {/* Right QR Column */}
      <div className="relative z-10 w-[122px] shrink-0 pr-3.5 pl-1 py-3 flex flex-col items-center justify-center">
        <div className="w-[100px] h-[100px] rounded-xl bg-white border border-slate-200 p-1.5 shadow-2xs flex items-center justify-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code ${student.name}`}
              className="w-full h-full object-contain"
            />
          ) : (
            <span className="text-[8px] text-slate-400">Memuat…</span>
          )}
        </div>
        <p className="mt-1.5 font-mono text-[5.2px] font-bold text-white drop-shadow-xs bg-black/25 px-1.5 py-0.5 rounded truncate max-w-full">
          {student.qrCode}
        </p>
      </div>
    </div>
  );
}
