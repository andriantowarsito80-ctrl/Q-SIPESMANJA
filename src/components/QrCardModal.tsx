import { useEffect, useState } from 'react';
import {
  Download,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  X,
} from 'lucide-react';
import type { QrCardOrientation, QrCardTheme, SchoolSettings, Student } from '../types';
import {
  downloadStudentQrCardPng,
  generateQrDataUrl,
  QR_CARD_THEMES,
} from '../utils/qrAndExcel';
import { StudentQrCard } from './StudentQrCard';

interface QrCardModalProps {
  students: Student[];
  settings: SchoolSettings;
  logoUrl: string;
  onClose: () => void;
}

const THEME_KEYS: QrCardTheme[] = ['crimson', 'navy', 'violet', 'emerald'];

export function QrCardModal({ students, settings, logoUrl, onClose }: QrCardModalProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<QrCardOrientation>('portrait');
  const [theme, setTheme] = useState<QrCardTheme>('crimson');

  useEffect(() => {
    let active = true;
    async function buildAll() {
      const next: Record<string, string> = {};
      for (const s of students) {
        next[s.id] = await generateQrDataUrl(s.qrCode, 300);
      }
      if (active) setQrMap(next);
    }
    void buildAll();
    return () => {
      active = false;
    };
  }, [students]);

  const handleDownloadPng = async (student: Student) => {
    setDownloadingId(student.id);
    try {
      await downloadStudentQrCardPng(student, settings, logoUrl, {
        orientation,
        theme,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (students.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0 print:block">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-xl print:max-h-none print:max-w-none print:border-0 print:shadow-none print:rounded-none">
        {/* Modal Header (hidden in print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h2 className="text-base font-bold text-[#181a20]">
              {students.length === 1
                ? 'Kartu QR Code Siswa (Ukuran KTP)'
                : `Cetak Massal Kartu QR (${students.length} Siswa)`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              85,6 × 53,98 mm (8,6 × 5,4 cm) · Cetak A4 skala 100% atau unduh PNG 300 DPI.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#181a20] hover:bg-[#272a34] rounded-full transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak Kartu
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup jendela kartu QR"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-full hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Style Toolbar (hidden in print) */}
        <div className="no-print px-6 py-3 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                orientation === 'portrait'
                  ? 'bg-[#181a20] text-white border-[#181a20]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              <RectangleVertical className="w-3.5 h-3.5" />
              Vertikal 5,4×8,6 cm
            </button>
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                orientation === 'landscape'
                  ? 'bg-[#181a20] text-white border-[#181a20]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              <RectangleHorizontal className="w-3.5 h-3.5" />
              Horizontal 8,6×5,4 cm
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {THEME_KEYS.map((key) => {
              const t = QR_CARD_THEMES[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTheme(key)}
                  title={t.label}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    theme === key
                      ? 'border-[#181a20] scale-110'
                      : 'border-white shadow-xs opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: t.primary }}
                />
              );
            })}
          </div>
        </div>

        {/* Screen Cards Grid */}
        <div className="no-print p-6 overflow-y-auto">
          <div
            className={
              students.length === 1
                ? 'flex flex-col items-center gap-4'
                : 'flex flex-wrap justify-center gap-6'
            }
          >
            {students.map((student) => (
              <div key={student.id} className="flex flex-col items-center gap-2.5">
                <StudentQrCard
                  student={student}
                  settings={settings}
                  logoUrl={logoUrl}
                  qrDataUrl={qrMap[student.id]}
                  orientation={orientation}
                  theme={theme}
                  className="shadow-md"
                />
                <button
                  type="button"
                  onClick={() => void handleDownloadPng(student)}
                  disabled={downloadingId === student.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#facc15] hover:bg-[#eab308] text-[#181a20] text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingId === student.id ? 'Mengunduh…' : 'Unduh PNG (300 DPI)'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Exact physical KTP print output */}
        <div className="print-sheet-only">
          <div
            className={`ktp-print-page ${
              orientation === 'portrait'
                ? 'ktp-print-page-portrait'
                : 'ktp-print-page-landscape'
            }`}
          >
            {students.map((student) => (
              <div key={student.id} className="ktp-print-slot ktp-print-slot-guides">
                <StudentQrCard
                  student={student}
                  settings={settings}
                  logoUrl={logoUrl}
                  qrDataUrl={qrMap[student.id]}
                  orientation={orientation}
                  theme={theme}
                  forPrint
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
