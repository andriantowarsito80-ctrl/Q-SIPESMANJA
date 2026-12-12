import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType,
} from 'docx';
import type {
  AttendanceRecord,
  Holiday,
  HomeroomOverride,
  SchoolSettings,
  Student,
} from '../types';
import {
  computeScanStatus,
  formatIndonesianDate,
  formatMinutesReadable,
  formatMonthLabel,
  getMonthCalendarDays,
  getWibSnapshot,
} from './timeWib';
import type { DisciplineRowExport, ManualAttendanceExportRow } from './qrAndExcel';

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
} as const;

const HEADER_FILL = '0F2A4A';
const ZEBRA_FILL = 'F8FAFC';

function saveDocxBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildSchoolHeader(
  settings: SchoolSettings,
  reportTitle: string,
  subtitleLines: string[]
): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: 'DINAS PENDIDIKAN PROVINSI JAWA BARAT',
          bold: true,
          size: 20,
          color: '334155',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: settings.schoolName.toUpperCase(),
          bold: true,
          size: 28,
          color: '0F2A4A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      border: {
        bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0F2A4A' },
      },
      children: [
        new TextRun({
          text: `${settings.regency} · NPSN ${settings.npsn} · Status ${settings.status} · TP ${settings.academicYear} (Semester ${settings.semester})`,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 60 },
      children: [
        new TextRun({
          text: reportTitle.toUpperCase(),
          bold: true,
          size: 24,
          color: '111318',
          font: 'Calibri',
        }),
      ],
    }),
    ...subtitleLines.map(
      (line, idx) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: idx === subtitleLines.length - 1 ? 180 : 40 },
          children: [
            new TextRun({
              text: line,
              size: 18,
              color: '475569',
              font: 'Calibri',
            }),
          ],
        })
    ),
  ];
}

function buildSignatureFooter(settings: SchoolSettings): Paragraph[] {
  const todayStr = formatIndonesianDate(getWibSnapshot(new Date()).dateWib);
  return [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 280, after: 40 },
      children: [
        new TextRun({
          text: `${settings.regency}, ${todayStr}`,
          size: 19,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 560 },
      children: [
        new TextRun({
          text: `Kepala ${settings.schoolName},`,
          size: 19,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: settings.principalName,
          bold: true,
          underline: {},
          size: 19,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [
        new TextRun({
          text: `NIP. ${settings.principalNip}`,
          size: 17,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
  ];
}

function makeHeaderCell(
  text: string,
  options: {
    widthDxa?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    fill?: string;
    color?: string;
    fontSizeHalfPt?: number;
    rowSpan?: number;
    columnSpan?: number;
  } = {}
): TableCell {
  return new TableCell({
    width: options.widthDxa
      ? { size: options.widthDxa, type: WidthType.DXA }
      : undefined,
    rowSpan: options.rowSpan,
    columnSpan: options.columnSpan,
    verticalAlign: VerticalAlignTable.CENTER,
    shading: {
      type: ShadingType.CLEAR,
      fill: options.fill ?? HEADER_FILL,
      color: 'auto',
    },
    margins: { top: 80, bottom: 80, left: 70, right: 70 },
    children: [
      new Paragraph({
        alignment: options.align ?? AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: true,
            size: options.fontSizeHalfPt ?? 17,
            color: options.color ?? 'FFFFFF',
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function makeBodyCell(
  text: string,
  options: {
    widthDxa?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    fill?: string;
    color?: string;
    bold?: boolean;
    fontSizeHalfPt?: number;
  } = {}
): TableCell {
  return new TableCell({
    width: options.widthDxa
      ? { size: options.widthDxa, type: WidthType.DXA }
      : undefined,
    verticalAlign: VerticalAlignTable.CENTER,
    shading: options.fill
      ? { type: ShadingType.CLEAR, fill: options.fill, color: 'auto' }
      : undefined,
    margins: { top: 60, bottom: 60, left: 70, right: 70 },
    children: [
      new Paragraph({
        alignment: options.align ?? AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: options.bold ?? false,
            size: options.fontSizeHalfPt ?? 17,
            color: options.color ?? '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function codeStyle(code: string): { fill?: string; color: string; bold: boolean } {
  switch (code) {
    case 'H':
      return { fill: 'ECFDF5', color: '065F46', bold: true };
    case 'DT':
      return { fill: 'FEF3C7', color: '92400E', bold: true };
    case 'S':
      return { fill: 'EDE9FE', color: '5B21B6', bold: true };
    case 'I':
      return { fill: 'DBEAFE', color: '1E40AF', bold: true };
    case 'A':
      return { fill: 'FEE2E2', color: '991B1B', bold: true };
    case 'TA':
      return { fill: 'FEF2F2', color: 'B91C1C', bold: true };
    case 'L':
      return { fill: 'FEE2E2', color: 'DC2626', bold: false };
    default:
      return { color: '94A3B8', bold: false };
  }
}

export async function exportLiveReportWord(
  records: AttendanceRecord[],
  settings: SchoolSettings,
  dateStr: string
): Promise<void> {
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('No', { widthDxa: 560 }),
      makeHeaderCell('NIS', { widthDxa: 1300, align: AlignmentType.LEFT }),
      makeHeaderCell('Nama Siswa', { widthDxa: 3000, align: AlignmentType.LEFT }),
      makeHeaderCell('Kelas', { widthDxa: 1100 }),
      makeHeaderCell('Waktu (WIB)', { widthDxa: 1300 }),
      makeHeaderCell('Status', { widthDxa: 1850 }),
      makeHeaderCell('Sumber', { widthDxa: 1200 }),
    ],
  });

  const bodyRows = records.map((r, i) => {
    const calc = computeScanStatus(r.timeWib, settings.entryTime);
    const fill = i % 2 === 1 ? ZEBRA_FILL : undefined;
    const statusText = calc.isLate ? `Terlambat (+${calc.lateMinutes} mnt)` : 'Tepat Waktu';
    const sourceText =
      r.source === 'usb' ? 'Scanner USB' : r.source === 'camera' ? 'Kamera' : 'Simulasi';

    return new TableRow({
      cantSplit: true,
      children: [
        makeBodyCell(String(i + 1), { align: AlignmentType.CENTER, fill }),
        makeBodyCell(r.nis, { fill }),
        makeBodyCell(r.studentName, { fill, bold: true }),
        makeBodyCell(r.className, { align: AlignmentType.CENTER, fill }),
        makeBodyCell(r.timeWib, { align: AlignmentType.CENTER, fill }),
        makeBodyCell(statusText, {
          align: AlignmentType.CENTER,
          fill: calc.isLate ? 'FEF3C7' : 'ECFDF5',
          color: calc.isLate ? '92400E' : '065F46',
          bold: true,
        }),
        makeBodyCell(sourceText, { align: AlignmentType.CENTER, fill }),
      ],
    });
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          ...buildSchoolHeader(settings, 'Live Report Absensi Siswa', [
            `Tanggal: ${formatIndonesianDate(dateStr)} · Jam Masuk Acuan: ${settings.entryTime} WIB · Total Scan: ${records.length} siswa`,
          ]),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: TABLE_BORDERS,
            rows: [headerRow, ...bodyRows],
          }),
          ...buildSignatureFooter(settings),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveDocxBlob(blob, `Live_Report_Absensi_${dateStr.replace(/\s+/g, '_')}.docx`);
}

export async function exportManualAttendanceWord(
  rows: ManualAttendanceExportRow[],
  settings: SchoolSettings,
  dateStr: string,
  classFilter: string
): Promise<void> {
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('No', { widthDxa: 560 }),
      makeHeaderCell('NIS', { widthDxa: 1300, align: AlignmentType.LEFT }),
      makeHeaderCell('Nama Siswa', { widthDxa: 3000, align: AlignmentType.LEFT }),
      makeHeaderCell('Kelas', { widthDxa: 1100 }),
      makeHeaderCell('Kode', { widthDxa: 800 }),
      makeHeaderCell('Status Kehadiran', { widthDxa: 1850 }),
      makeHeaderCell('Keterangan', { widthDxa: 1800, align: AlignmentType.LEFT }),
    ],
  });

  const bodyRows = rows.map((r, i) => {
    const fill = i % 2 === 1 ? ZEBRA_FILL : undefined;
    const st = codeStyle(r.statusCode);
    return new TableRow({
      cantSplit: true,
      children: [
        makeBodyCell(String(i + 1), { align: AlignmentType.CENTER, fill }),
        makeBodyCell(r.nis, { fill }),
        makeBodyCell(r.name, { fill, bold: true }),
        makeBodyCell(r.className, { align: AlignmentType.CENTER, fill }),
        makeBodyCell(r.statusCode, {
          align: AlignmentType.CENTER,
          fill: st.fill ?? fill,
          color: st.color,
          bold: true,
        }),
        makeBodyCell(r.statusLabel, {
          align: AlignmentType.CENTER,
          fill: st.fill ?? fill,
          color: st.color,
          bold: true,
        }),
        makeBodyCell(r.note || '—', { fill }),
      ],
    });
  });

  const filterLabel = classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`;
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          ...buildSchoolHeader(settings, 'Daftar Absen Manual & Siswa Belum Scan QR', [
            `Tanggal: ${formatIndonesianDate(dateStr)} · Filter: ${filterLabel} · Terhubung ke Rekap Wali Kelas (${rows.length} siswa)`,
          ]),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: TABLE_BORDERS,
            rows: [headerRow, ...bodyRows],
          }),
          ...buildSignatureFooter(settings),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  saveDocxBlob(blob, `Absen_Manual_${dateStr}_${suffix}.docx`);
}

export async function exportScannerRecapWord(
  students: Student[],
  attendanceMap: Map<string, AttendanceRecord>,
  year: number,
  month: number,
  holidays: Holiday[],
  todayDateWib: string,
  settings: SchoolSettings,
  classFilter: string
): Promise<void> {
  const days = getMonthCalendarDays(year, month, holidays, todayDateWib);
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;

  const headerRow1 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('No', { rowSpan: 2, fontSizeHalfPt: 14, widthDxa: 420 }),
      makeHeaderCell('NIS', { rowSpan: 2, align: AlignmentType.LEFT, fontSizeHalfPt: 14, widthDxa: 950 }),
      makeHeaderCell('Nama Siswa', { rowSpan: 2, align: AlignmentType.LEFT, fontSizeHalfPt: 14, widthDxa: 2050 }),
      makeHeaderCell('Kelas', { rowSpan: 2, fontSizeHalfPt: 14, widthDxa: 780 }),
      ...days.map((d) =>
        makeHeaderCell(d.dayShort.slice(0, 2), {
          fontSizeHalfPt: 11,
          fill: d.isOffDay ? '991B1B' : HEADER_FILL,
          widthDxa: 290,
        })
      ),
      makeHeaderCell('H', { rowSpan: 2, fontSizeHalfPt: 13, fill: '065F46', widthDxa: 360 }),
      makeHeaderCell('DT', { rowSpan: 2, fontSizeHalfPt: 13, fill: '92400E', widthDxa: 380 }),
      makeHeaderCell('TA', { rowSpan: 2, fontSizeHalfPt: 13, fill: '991B1B', widthDxa: 380 }),
    ],
  });

  const headerRow2 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: days.map((d) =>
      makeHeaderCell(String(d.day), {
        fontSizeHalfPt: 12,
        fill: d.isOffDay ? 'B91C1C' : '1E3A5F',
        widthDxa: 290,
      })
    ),
  });

  const bodyRows = students.map((s, idx) => {
    let totalH = 0;
    let totalDT = 0;
    let totalTA = 0;
    const rowFill = idx % 2 === 1 ? ZEBRA_FILL : undefined;

    const dayCells = days.map((d) => {
      let code = '-';
      if (d.isOffDay) {
        code = 'L';
      } else {
        const rec = attendanceMap.get(`${d.dateStr}__${s.id}`);
        if (rec) {
          const calc = computeScanStatus(rec.timeWib, settings.entryTime);
          if (calc.code === 'H') totalH++;
          else totalDT++;
          code = calc.code;
        } else if (!d.isFuture) {
          totalTA++;
          code = 'TA';
        }
      }
      const st = codeStyle(code);
      return makeBodyCell(code, {
        align: AlignmentType.CENTER,
        fill: st.fill ?? rowFill,
        color: st.color,
        bold: st.bold,
        fontSizeHalfPt: 12,
      });
    });

    return new TableRow({
      cantSplit: true,
      children: [
        makeBodyCell(String(idx + 1), { align: AlignmentType.CENTER, fill: rowFill, fontSizeHalfPt: 14 }),
        makeBodyCell(s.nis, { fill: rowFill, fontSizeHalfPt: 13 }),
        makeBodyCell(s.name, { fill: rowFill, bold: true, fontSizeHalfPt: 14 }),
        makeBodyCell(s.className, { align: AlignmentType.CENTER, fill: rowFill, fontSizeHalfPt: 13 }),
        ...dayCells,
        makeBodyCell(String(totalH), { align: AlignmentType.CENTER, fill: 'ECFDF5', color: '065F46', bold: true, fontSizeHalfPt: 14 }),
        makeBodyCell(String(totalDT), { align: AlignmentType.CENTER, fill: 'FEF3C7', color: '92400E', bold: true, fontSizeHalfPt: 14 }),
        makeBodyCell(String(totalTA), { align: AlignmentType.CENTER, fill: 'FEF2F2', color: 'B91C1C', bold: true, fontSizeHalfPt: 14 }),
      ],
    });
  });

  const filterLabel = classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`;
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 540, bottom: 540, left: 540, right: 540 },
          },
        },
        children: [
          ...buildSchoolHeader(settings, 'Rekap Kehadiran Siswa (Scanner QR)', [
            `Bulan: ${formatMonthLabel(monthKey)} · Filter: ${filterLabel} · Jam Masuk: ${settings.entryTime} WIB · Kode: H = Tepat Waktu, DT = Terlambat, TA = Tidak Absen, L = Libur`,
          ]),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: TABLE_BORDERS,
            rows: [headerRow1, headerRow2, ...bodyRows],
          }),
          ...buildSignatureFooter(settings),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  saveDocxBlob(blob, `Rekap_Scanner_${monthKey}_${suffix}.docx`);
}

export async function exportHomeroomRecapWord(
  students: Student[],
  attendanceMap: Map<string, AttendanceRecord>,
  overrideMap: Map<string, HomeroomOverride>,
  year: number,
  month: number,
  holidays: Holiday[],
  todayDateWib: string,
  settings: SchoolSettings,
  classFilter: string
): Promise<void> {
  const days = getMonthCalendarDays(year, month, holidays, todayDateWib);
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;

  const headerRow1 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('No', { rowSpan: 2, fontSizeHalfPt: 14, widthDxa: 400 }),
      makeHeaderCell('NIS', { rowSpan: 2, align: AlignmentType.LEFT, fontSizeHalfPt: 14, widthDxa: 900 }),
      makeHeaderCell('Nama Siswa', { rowSpan: 2, align: AlignmentType.LEFT, fontSizeHalfPt: 14, widthDxa: 1900 }),
      makeHeaderCell('Kelas', { rowSpan: 2, fontSizeHalfPt: 14, widthDxa: 740 }),
      ...days.map((d) =>
        makeHeaderCell(d.dayShort.slice(0, 2), {
          fontSizeHalfPt: 11,
          fill: d.isOffDay ? '991B1B' : HEADER_FILL,
          widthDxa: 270,
        })
      ),
      makeHeaderCell('H', { rowSpan: 2, fontSizeHalfPt: 12, fill: '065F46', widthDxa: 320 }),
      makeHeaderCell('DT', { rowSpan: 2, fontSizeHalfPt: 12, fill: '92400E', widthDxa: 340 }),
      makeHeaderCell('S', { rowSpan: 2, fontSizeHalfPt: 12, fill: '5B21B6', widthDxa: 320 }),
      makeHeaderCell('I', { rowSpan: 2, fontSizeHalfPt: 12, fill: '1E40AF', widthDxa: 320 }),
      makeHeaderCell('A', { rowSpan: 2, fontSizeHalfPt: 12, fill: '991B1B', widthDxa: 320 }),
      makeHeaderCell('TA', { rowSpan: 2, fontSizeHalfPt: 12, fill: '475569', widthDxa: 340 }),
    ],
  });

  const headerRow2 = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: days.map((d) =>
      makeHeaderCell(String(d.day), {
        fontSizeHalfPt: 11,
        fill: d.isOffDay ? 'B91C1C' : '1E3A5F',
        widthDxa: 270,
      })
    ),
  });

  const bodyRows = students.map((s, idx) => {
    let totalH = 0;
    let totalDT = 0;
    let totalS = 0;
    let totalI = 0;
    let totalA = 0;
    let totalTA = 0;
    const rowFill = idx % 2 === 1 ? ZEBRA_FILL : undefined;

    const dayCells = days.map((d) => {
      let code = '-';
      if (d.isOffDay) {
        code = 'L';
      } else {
        const key = `${d.dateStr}__${s.id}`;
        const rec = attendanceMap.get(key);
        if (rec) {
          const calc = computeScanStatus(rec.timeWib, settings.entryTime);
          if (calc.code === 'H') totalH++;
          else totalDT++;
          code = calc.code;
        } else {
          const ov = overrideMap.get(key);
          if (ov) {
            if (ov.status === 'H') totalH++;
            else if (ov.status === 'S') totalS++;
            else if (ov.status === 'I') totalI++;
            else if (ov.status === 'A') totalA++;
            code = ov.status;
          } else if (!d.isFuture) {
            totalTA++;
            code = 'TA';
          }
        }
      }
      const st = codeStyle(code);
      return makeBodyCell(code, {
        align: AlignmentType.CENTER,
        fill: st.fill ?? rowFill,
        color: st.color,
        bold: st.bold,
        fontSizeHalfPt: 11,
      });
    });

    return new TableRow({
      cantSplit: true,
      children: [
        makeBodyCell(String(idx + 1), { align: AlignmentType.CENTER, fill: rowFill, fontSizeHalfPt: 13 }),
        makeBodyCell(s.nis, { fill: rowFill, fontSizeHalfPt: 12 }),
        makeBodyCell(s.name, { fill: rowFill, bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(s.className, { align: AlignmentType.CENTER, fill: rowFill, fontSizeHalfPt: 12 }),
        ...dayCells,
        makeBodyCell(String(totalH), { align: AlignmentType.CENTER, fill: 'ECFDF5', color: '065F46', bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(String(totalDT), { align: AlignmentType.CENTER, fill: 'FEF3C7', color: '92400E', bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(String(totalS), { align: AlignmentType.CENTER, fill: 'EDE9FE', color: '5B21B6', bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(String(totalI), { align: AlignmentType.CENTER, fill: 'DBEAFE', color: '1E40AF', bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(String(totalA), { align: AlignmentType.CENTER, fill: 'FEE2E2', color: '991B1B', bold: true, fontSizeHalfPt: 13 }),
        makeBodyCell(String(totalTA), { align: AlignmentType.CENTER, fill: 'F1F5F9', color: '334155', bold: true, fontSizeHalfPt: 13 }),
      ],
    });
  });

  const filterLabel = classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`;
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 540, bottom: 540, left: 540, right: 540 },
          },
        },
        children: [
          ...buildSchoolHeader(settings, 'Rekap Administrasi Kehadiran Wali Kelas', [
            `Bulan: ${formatMonthLabel(monthKey)} · Filter: ${filterLabel} · Kode: H = Hadir, DT = Terlambat, S = Sakit, I = Izin, A = Alpa, TA = Belum Diisi, L = Libur`,
          ]),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: TABLE_BORDERS,
            rows: [headerRow1, headerRow2, ...bodyRows],
          }),
          ...buildSignatureFooter(settings),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const suffix = classFilter === 'ALL' ? 'Semua_Kelas' : classFilter.replace(/[^a-zA-Z0-9]/g, '_');
  saveDocxBlob(blob, `Rekap_Wali_Kelas_${monthKey}_${suffix}.docx`);
}

export async function exportDisciplineWord(
  rows: DisciplineRowExport[],
  monthKey: string,
  settings: SchoolSettings
): Promise<void> {
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeHeaderCell('No', { widthDxa: 560 }),
      makeHeaderCell('NIS', { widthDxa: 1350, align: AlignmentType.LEFT }),
      makeHeaderCell('Nama Siswa', { widthDxa: 2900, align: AlignmentType.LEFT }),
      makeHeaderCell('Kelas', { widthDxa: 1050 }),
      makeHeaderCell('Jml Terlambat', { widthDxa: 1200 }),
      makeHeaderCell('Total Menit', { widthDxa: 1450 }),
      makeHeaderCell('Status Kedisiplinan', { widthDxa: 1950 }),
    ],
  });

  const bodyRows = rows.map((r, i) => {
    const fill = i % 2 === 1 ? ZEBRA_FILL : undefined;
    const isHigh = r.lateCount >= settings.lateThresholdAlert;
    const isWarn = r.lateCount >= settings.lateThresholdWarning && !isHigh;
    return new TableRow({
      cantSplit: true,
      children: [
        makeBodyCell(String(i + 1), { align: AlignmentType.CENTER, fill }),
        makeBodyCell(r.nis, { fill }),
        makeBodyCell(r.name, { fill, bold: true }),
        makeBodyCell(r.className, { align: AlignmentType.CENTER, fill }),
        makeBodyCell(`${r.lateCount} kali`, { align: AlignmentType.CENTER, fill, bold: true }),
        makeBodyCell(
          r.totalLateMinutes > 0
            ? `${r.totalLateMinutes} mnt (${formatMinutesReadable(r.totalLateMinutes)})`
            : '0 mnt',
          { align: AlignmentType.CENTER, fill }
        ),
        makeBodyCell(r.statusLabel, {
          align: AlignmentType.CENTER,
          fill: isHigh ? 'FEE2E2' : isWarn ? 'FEF3C7' : r.lateCount === 0 ? 'ECFDF5' : fill,
          color: isHigh ? '991B1B' : isWarn ? '92400E' : r.lateCount === 0 ? '065F46' : '334155',
          bold: true,
        }),
      ],
    });
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          ...buildSchoolHeader(settings, 'Laporan Monitoring Kedisiplinan Siswa', [
            `Bulan: ${formatMonthLabel(monthKey)} · Jam Masuk Acuan: ${settings.entryTime} WIB · Ambang Pembinaan: ${settings.lateThresholdWarning}x · Panggilan BK: ${settings.lateThresholdAlert}x`,
          ]),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            borders: TABLE_BORDERS,
            rows: [headerRow, ...bodyRows],
          }),
          ...buildSignatureFooter(settings),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveDocxBlob(blob, `Laporan_Kedisiplinan_${monthKey}.docx`);
}
