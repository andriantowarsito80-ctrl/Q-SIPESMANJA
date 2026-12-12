import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  Holiday,
  HomeroomOverride,
  QrCardOrientation,
  QrCardTheme,
  SchoolSettings,
  Student,
} from '../types';
import {
  computeScanStatus,
  formatMonthLabel,
  getMonthCalendarDays,
} from './timeWib';

export const QR_CARD_THEMES: Record<
  QrCardTheme,
  { label: string; primary: string; dark: string; soft: string; badgeText: string }
> = {
  crimson: {
    label: 'Merah',
    primary: '#E11D2E',
    dark: '#B91C1C',
    soft: '#FEF2F2',
    badgeText: '#991B1B',
  },
  navy: {
    label: 'Navy Sekolah',
    primary: '#0F2A4A',
    dark: '#091A30',
    soft: '#EFF6FF',
    badgeText: '#0F2A4A',
  },
  violet: {
    label: 'Ungu Elegan',
    primary: '#6D5CE7',
    dark: '#5242CC',
    soft: '#F5F3FF',
    badgeText: '#4C1D95',
  },
  emerald: {
    label: 'Hijau Zamrud',
    primary: '#059669',
    dark: '#047857',
    soft: '#ECFDF5',
    badgeText: '#065F46',
  },
};

export interface QrCardDownloadOptions {
  orientation?: QrCardOrientation;
  theme?: QrCardTheme;
}

export function sanitizeStudentId(nis: string): string {
  const cleaned = nis.trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  return cleaned.slice(0, 60);
}

export function generateUniqueQrCode(nis: string): string {
  const cleanNis = nis.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 20);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const randomValues = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomValues);
    for (let i = 0; i < 6; i++) {
      suffix += chars[randomValues[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `SMAN1MJL-${cleanNis}-${suffix}`;
}

export async function generateQrDataUrl(payload: string, width = 320): Promise<string> {
  return QRCode.toDataURL(payload, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111318',
      light: '#FFFFFF',
    },
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCenteredLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    if (lines.length < maxLines) {
      lines.push(current);
    } else {
      lines[maxLines - 1] = `${lines[maxLines - 1]} ${current}`;
    }
  }

  return lines.map((line, i) => {
    if (i === maxLines - 1 && ctx.measureText(line).width > maxWidth) {
      let trimmed = line;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      return `${trimmed}…`;
    }
    return line;
  });
}

/**
 * Generates an exact 300-DPI ISO/IEC 7810 ID-1 (KTP / CR80) PNG card:
 * - Portrait:  53.98 mm × 85.60 mm → 638 × 1011 px
 * - Landscape: 85.60 mm × 53.98 mm → 1011 × 638 px
 * Corner radius: 3.18 mm → 38 px at 300 DPI.
 */
export async function downloadStudentQrCardPng(
  student: Student,
  settings: SchoolSettings,
  logoSrc: string,
  options: QrCardDownloadOptions = {}
): Promise<void> {
  const orientation: QrCardOrientation = options.orientation ?? 'portrait';
  const themeKey: QrCardTheme = options.theme ?? 'crimson';
  const palette = QR_CARD_THEMES[themeKey];

  const isPortrait = orientation === 'portrait';
  const width = isPortrait ? 638 : 1011;
  const height = isPortrait ? 1011 : 638;
  const cornerRadius = 38;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clip rounded CR80 card shape
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, width, height, cornerRadius);
  ctx.clip();

  // Base crisp white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle geometric diamond pattern backdrop
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(width * 0.5, 0);
  ctx.lineTo(width, height * 0.45);
  ctx.lineTo(width * 0.5, height * 0.9);
  ctx.lineTo(0, height * 0.45);
  ctx.closePath();
  ctx.fill();

  let logoImg: HTMLImageElement | null = null;
  try {
    logoImg = await loadImage(logoSrc);
  } catch {
    logoImg = null;
  }

  const qrUrl = await generateQrDataUrl(student.qrCode, 460);
  const qrImg = await loadImage(qrUrl);

  if (isPortrait) {
    // Left bold chevron triangle (inspired by reference vertical ID card)
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.moveTo(0, 290);
    ctx.lineTo(132, 435);
    ctx.lineTo(0, 580);
    ctx.closePath();
    ctx.fill();

    // Subtle secondary facet on left triangle
    ctx.fillStyle = palette.dark;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(0, 290);
    ctx.lineTo(132, 435);
    ctx.lineTo(0, 435);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Bottom-right diagonal corner ribbon
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.moveTo(width, 675);
    ctx.lineTo(width, height);
    ctx.lineTo(270, height);
    ctx.closePath();
    ctx.fill();

    // Header row: Logo + SIABSEN + School Identity
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(82, 92, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(logoImg, 44, 54, 76, 76);
      ctx.restore();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#111318';
    ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Q-SIPESMANJA', 134, 85);

    ctx.fillStyle = '#475569';
    ctx.font = '600 14px "Public Sans", sans-serif';
    ctx.fillText('KARTU ABSENSI DIGITAL SISWA', 134, 108);

    // Top-right compact school badge
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.primary;
    ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('SMAN 1', width - 40, 86);
    ctx.fillStyle = '#111318';
    ctx.font = '700 13px "Public Sans", sans-serif';
    ctx.fillText('MAJALAYA', width - 40, 105);

    // Hairline divider
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(40, 148, width - 80, 2);

    // Centered student name (uppercase bold)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111318';
    ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
    const nameLines = wrapCenteredLines(ctx, student.name.toUpperCase(), width - 90, 2);
    const nameStartY = nameLines.length === 1 ? 216 : 202;
    nameLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, nameStartY + idx * 36);
    });

    // NIS & Kelas
    const nisY = nameLines.length === 1 ? 256 : 276;
    ctx.fillStyle = '#334155';
    ctx.font = '600 21px "JetBrains Mono", monospace';
    ctx.fillText(`NIS : ${student.nis}`, width / 2, nisY);

    ctx.fillStyle = palette.badgeText;
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`KELAS ${student.className.toUpperCase()}`, width / 2, nisY + 34);

    // Crisp white QR plate + high contrast QR
    const qrSize = 336;
    const qrX = (width - qrSize) / 2;
    const qrY = 358;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 20);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    // QR Code text
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(student.qrCode, width / 2, 742);

    // Tagline & School Info (left-aligned cleanly avoiding bottom-right triangle)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111318';
    ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('SATU KARTU UNTUK ABSENSI', 40, 816);

    ctx.fillStyle = '#475569';
    ctx.font = '500 15px "Public Sans", sans-serif';
    ctx.fillText(settings.schoolName, 40, 844);
    ctx.fillText(settings.regency, 40, 866);
    ctx.fillStyle = '#64748B';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(`NPSN ${settings.npsn}`, 40, 892);
    ctx.fillText(`TP ${settings.academicYear}`, 40, 914);

    // Micro caption inside bottom-right accent triangle
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 14px "Public Sans", sans-serif';
    ctx.fillText('CARA ABSEN:', width - 34, 888);
    ctx.font = '600 13px "Public Sans", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('1. Siapkan Kartu', width - 34, 914);
    ctx.fillText('2. Scan QR Code', width - 34, 936);
    ctx.fillText('3. Selesai', width - 34, 958);
  } else {
    // LANDSCAPE: 85.6 mm × 53.98 mm (1011 × 638 px)
    // Top-left geometric accent wedge
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(120, 0);
    ctx.lineTo(0, 210);
    ctx.closePath();
    ctx.fill();

    // Bottom-right diagonal corner ribbon
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.moveTo(width, 355);
    ctx.lineTo(width, height);
    ctx.lineTo(680, height);
    ctx.closePath();
    ctx.fill();

    // Left column: school header + student details
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(106, 114, 46, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(logoImg, 64, 72, 84, 84);
      ctx.restore();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.primary;
    ctx.font = '800 17px "Public Sans", sans-serif';
    ctx.fillText('Q-SIPESMANJA · KARTU ABSENSI SISWA', 172, 92);

    ctx.fillStyle = '#111318';
    ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(settings.schoolName.toUpperCase().slice(0, 28), 172, 126);

    ctx.fillStyle = '#475569';
    ctx.font = '500 17px "Public Sans", sans-serif';
    ctx.fillText(`${settings.regency} · NPSN ${settings.npsn}`, 172, 152);

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(60, 192, 520, 2);

    // Student Name
    ctx.fillStyle = '#64748B';
    ctx.font = '700 15px "Public Sans", sans-serif';
    ctx.fillText('NAMA SISWA', 60, 246);

    ctx.fillStyle = '#111318';
    ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
    const nameLines = wrapCenteredLines(ctx, student.name.toUpperCase(), 515, 2);
    nameLines.forEach((line, idx) => {
      ctx.fillText(line, 60, 294 + idx * 44);
    });

    const metaY = nameLines.length === 1 ? 378 : 418;
    ctx.fillStyle = '#64748B';
    ctx.font = '700 14px "Public Sans", sans-serif';
    ctx.fillText('NOMOR INDUK SISWA', 60, metaY);
    ctx.fillText('KELAS', 340, metaY);

    ctx.fillStyle = '#111318';
    ctx.font = '700 27px "JetBrains Mono", monospace';
    ctx.fillText(student.nis, 60, metaY + 34);
    ctx.fillStyle = palette.badgeText;
    ctx.font = '800 27px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(student.className.toUpperCase(), 340, metaY + 34);

    // Bottom info strip
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(`TP ${settings.academicYear} · Semester ${settings.semester}`, 60, 562);
    ctx.fillStyle = '#64748B';
    ctx.font = '500 15px "Public Sans", sans-serif';
    ctx.fillText('Tempelkan QR Code ke scanner saat masuk sekolah.', 60, 588);

    // Right column: QR Code plate
    const qrSize = 310;
    const qrX = width - qrSize - 76;
    const qrY = 128;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 22);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#111318';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(student.qrCode, qrX + qrSize / 2, qrY + qrSize + 44);
  }

  ctx.restore();

  // Crisp outer hairline border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 1.5, 1.5, width - 3, height - 3, cornerRadius);
  ctx.stroke();

  const link = document.createElement('a');
  const safeName = student.name.replace(/[^a-zA-Z0-9]/g, '_');
  const suffix = isPortrait ? 'KTP_54x86mm' : 'KTP_86x54mm';
  link.download = `Kartu_QR_${student.nis}_${safeName}_${suffix}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function downloadStudentExcelTemplate(): void {
  const sampleRows = [
    { NIS: '262710001', NAMA: 'Aditya Pratama Putra', KELAS: 'X-1' },
    { NIS: '262710002', NAMA: 'Bunga Citra Lestari', KELAS: 'X-1' },
    { NIS: '262710003', NAMA: 'Dimas Arya Nugraha', KELAS: 'XI-IPA-1' },
    { NIS: '262710004', NAMA: 'Nadia Putri Ramadhani', KELAS: 'XII-IPS-1' },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 16 }, { wch: 32 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Siswa');
  XLSX.writeFile(wb, 'Template_Import_Siswa_SMAN1_Majalaya.xlsx');
}

export interface ParsedStudentRow {
  rowNumber: number;
  nis: string;
  name: string;
  className: string;
  error?: string;
}

export async function parseStudentExcelFile(file: File): Promise<ParsedStudentRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel tidak memiliki sheet data.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRows.length === 0) {
    throw new Error('File Excel kosong. Pastikan header kolom adalah NIS, NAMA, dan KELAS.');
  }

  const seenNis = new Set<string>();
  const results: ParsedStudentRow[] = [];

  rawRows.forEach((row, idx) => {
    const normalized: Record<string, string> = {};
    Object.keys(row).forEach((key) => {
      normalized[key.trim().toUpperCase().replace(/\s+/g, '_')] = String(row[key] ?? '').trim();
    });

    const nis = normalized['NIS'] || normalized['NO_INDUK'] || normalized['NISN'] || '';
    const name =
      normalized['NAMA'] ||
      normalized['NAMA_SISWA'] ||
      normalized['NAMA_LENGKAP'] ||
      normalized['NAME'] ||
      '';
    const className = normalized['KELAS'] || normalized['ROMBEL'] || normalized['CLASS'] || '';

    let error: string | undefined;
    if (!nis || nis.length < 2 || nis.length > 30) {
      error = 'NIS wajib 2–30 karakter';
    } else if (!/^[a-zA-Z0-9._\-]+$/.test(nis)) {
      error = 'NIS hanya boleh huruf, angka, titik, strip, atau underscore';
    } else if (seenNis.has(nis.toLowerCase())) {
      error = 'NIS duplikat di dalam file Excel';
    } else if (!name || name.length < 2 || name.length > 120) {
      error = 'Nama wajib 2–120 karakter';
    } else if (!className || className.length > 40) {
      error = 'Kelas wajib 1–40 karakter';
    }

    if (nis) seenNis.add(nis.toLowerCase());
    results.push({
      rowNumber: idx + 2,
      nis,
      name,
      className,
      error,
    });
  });

  return results;
}

export function exportLiveReportExcel(
  records: AttendanceRecord[],
  settings: SchoolSettings,
  dateLabel: string
): void {
  const rows = records.map((r, i) => {
    const calc = computeScanStatus(r.timeWib, settings.entryTime);
    return {
      No: i + 1,
      NIS: r.nis,
      'Nama Siswa': r.studentName,
      Kelas: r.className,
      Tanggal: r.dateWib,
      'Waktu Scan (WIB)': r.timeWib,
      'Jam Masuk': settings.entryTime,
      Status: calc.label,
      'Terlambat (Menit)': calc.lateMinutes,
      Sumber: r.source === 'usb' ? 'Scanner USB' : r.source === 'camera' ? 'Kamera' : 'Simulasi',
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 30 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Live_Report');
  XLSX.writeFile(wb, `Live_Report_Absensi_${dateLabel.replace(/\s+/g, '_')}.xlsx`);
}

export function exportScannerRecapExcel(
  students: Student[],
  attendanceMap: Map<string, AttendanceRecord>,
  year: number,
  month: number,
  holidays: Holiday[],
  todayDateWib: string,
  settings: SchoolSettings,
  classFilter: string
): void {
  const days = getMonthCalendarDays(year, month, holidays, todayDateWib);
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;

  const header1 = [
    'REKAP KEHADIRAN SISWA (PEMINDAIAN QR CODE)',
    '',
    '',
    `${settings.schoolName} — ${formatMonthLabel(monthKey)} (Jam Masuk: ${settings.entryTime} WIB)`,
  ];
  const headerDays = [
    'No',
    'NIS',
    'Nama Siswa',
    'Kelas',
    ...days.map((d) => `${d.dayShort} ${d.day}`),
    'H',
    'DT',
    'TA',
  ];

  const dataRows = students.map((s, idx) => {
    let totalH = 0;
    let totalDT = 0;
    let totalTA = 0;

    const cells = days.map((d) => {
      if (d.isOffDay) return 'L';
      const rec = attendanceMap.get(`${d.dateStr}__${s.id}`);
      if (rec) {
        const calc = computeScanStatus(rec.timeWib, settings.entryTime);
        if (calc.code === 'H') totalH++;
        else totalDT++;
        return calc.code;
      }
      if (d.isFuture) return '-';
      totalTA++;
      return 'TA';
    });

    return [idx + 1, s.nis, s.name, s.className, ...cells, totalH, totalDT, totalTA];
  });

  const ws = XLSX.utils.aoa_to_sheet([header1, [], headerDays, ...dataRows]);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 28 },
    { wch: 12 },
    ...days.map(() => ({ wch: 6 })),
    { wch: 6 },
    { wch: 6 },
    { wch: 6 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Scanner');
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  XLSX.writeFile(wb, `Rekap_Scanner_${monthKey}_${suffix}.xlsx`);
}

export function exportHomeroomRecapExcel(
  students: Student[],
  attendanceMap: Map<string, AttendanceRecord>,
  overrideMap: Map<string, HomeroomOverride>,
  year: number,
  month: number,
  holidays: Holiday[],
  todayDateWib: string,
  settings: SchoolSettings,
  classFilter: string
): void {
  const days = getMonthCalendarDays(year, month, holidays, todayDateWib);
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;

  const header1 = [
    'REKAP ADMINISTRASI KEHADIRAN WALI KELAS',
    '',
    '',
    `${settings.schoolName} — ${formatMonthLabel(monthKey)}`,
  ];
  const headerDays = [
    'No',
    'NIS',
    'Nama Siswa',
    'Kelas',
    ...days.map((d) => `${d.dayShort} ${d.day}`),
    'H',
    'DT',
    'S',
    'I',
    'A',
    'TA',
  ];

  const dataRows = students.map((s, idx) => {
    let totalH = 0;
    let totalDT = 0;
    let totalS = 0;
    let totalI = 0;
    let totalA = 0;
    let totalTA = 0;

    const cells = days.map((d) => {
      if (d.isOffDay) return 'L';
      const key = `${d.dateStr}__${s.id}`;
      const rec = attendanceMap.get(key);
      if (rec) {
        const calc = computeScanStatus(rec.timeWib, settings.entryTime);
        if (calc.code === 'H') totalH++;
        else totalDT++;
        return calc.code;
      }
      const ov = overrideMap.get(key);
      if (ov) {
        if (ov.status === 'H') totalH++;
        else if (ov.status === 'S') totalS++;
        else if (ov.status === 'I') totalI++;
        else if (ov.status === 'A') totalA++;
        return ov.status;
      }
      if (d.isFuture) return '-';
      totalTA++;
      return 'TA';
    });

    return [
      idx + 1,
      s.nis,
      s.name,
      s.className,
      ...cells,
      totalH,
      totalDT,
      totalS,
      totalI,
      totalA,
      totalTA,
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([header1, [], headerDays, ...dataRows]);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 28 },
    { wch: 12 },
    ...days.map(() => ({ wch: 6 })),
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Wali_Kelas');
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  XLSX.writeFile(wb, `Rekap_Wali_Kelas_${monthKey}_${suffix}.xlsx`);
}

export interface DisciplineRowExport {
  nis: string;
  name: string;
  className: string;
  lateCount: number;
  totalLateMinutes: number;
  statusLabel: string;
}

export function exportDisciplineExcel(
  rows: DisciplineRowExport[],
  monthKey: string,
  entryTime: string
): void {
  const sheetRows = rows.map((r, i) => ({
    No: i + 1,
    NIS: r.nis,
    'Nama Siswa': r.name,
    Kelas: r.className,
    'Jam Masuk Acuan': entryTime,
    'Jumlah Terlambat (Hari)': r.lateCount,
    'Total Menit Terlambat': r.totalLateMinutes,
    'Status Kedisiplinan': r.statusLabel,
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 30 },
    { wch: 12 },
    { wch: 16 },
    { wch: 22 },
    { wch: 22 },
    { wch: 24 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kedisiplinan');
  XLSX.writeFile(wb, `Laporan_Kedisiplinan_${monthKey}.xlsx`);
}

export interface ManualAttendanceExportRow {
  nis: string;
  name: string;
  className: string;
  statusCode: 'TA' | 'H' | 'S' | 'I' | 'A';
  statusLabel: string;
  note: string;
}

export function exportManualAttendanceExcel(
  rows: ManualAttendanceExportRow[],
  settings: SchoolSettings,
  dateStr: string,
  classFilter: string
): void {
  const sheetRows = rows.map((r, i) => ({
    No: i + 1,
    NIS: r.nis,
    'Nama Siswa': r.name,
    Kelas: r.className,
    Tanggal: dateStr,
    Kode: r.statusCode,
    'Status Kehadiran': r.statusLabel,
    Keterangan: r.note || '-',
    Sekolah: settings.schoolName,
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 30 },
    { wch: 12 },
    { wch: 12 },
    { wch: 8 },
    { wch: 24 },
    { wch: 32 },
    { wch: 24 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Absen_Manual');
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  XLSX.writeFile(wb, `Absen_Manual_${dateStr}_${suffix}.xlsx`);
}

