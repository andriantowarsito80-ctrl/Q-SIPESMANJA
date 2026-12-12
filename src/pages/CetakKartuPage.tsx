import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Check,
  CheckSquare,
  Download,
  Info,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  Ruler,
  Scissors,
  Search,
  Square,
  Users,
  X,
} from 'lucide-react';
import type {
  NavPage,
  QrCardOrientation,
  QrCardTheme,
  SchoolSettings,
  Student,
} from '../types';
import {
  downloadStudentQrCardPng,
  generateQrDataUrl,
  QR_CARD_THEMES,
} from '../utils/qrAndExcel';
import { StudentQrCard } from '../components/StudentQrCard';

interface CetakKartuPageProps {
  students: Student[];
  settings: SchoolSettings;
  logoUrl: string;
  loading: boolean;
  onNavigate: (page: NavPage) => void;
}

const THEME_KEYS: QrCardTheme[] = ['crimson', 'navy', 'violet', 'emerald'];

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    pages.push(items.slice(i, i + chunkSize));
  }
  return pages;
}

export function CetakKartuPage({
  students,
  settings,
  logoUrl,
  loading,
  onNavigate,
}: CetakKartuPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortAsc, setSortAsc] = useState(true);
  const [orientation, setOrientation] = useState<QrCardOrientation>('portrait');
  const [theme, setTheme] = useState<QrCardTheme>('crimson');
  const [showCutGuides, setShowCutGuides] = useState(true);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [singlePrintStudent, setSinglePrintStudent] = useState<Student | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const classOptions = useMemo(() => {
    const unique = Array.from(new Set(students.map((s) => s.className).filter(Boolean)));
    return unique.sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.qrCode.toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
      return sortAsc ? cmp : -cmp;
    });
  }, [students, search, classFilter, sortAsc]);

  // Generate QR data URLs lazily and cache by qrCode
  useEffect(() => {
    let active = true;
    const missing = students.filter((s) => !qrMap[s.qrCode]);
    if (missing.length === 0) return;

    async function buildMissing() {
      const updates: Record<string, string> = {};
      for (const s of missing) {
        if (!active) return;
        updates[s.qrCode] = await generateQrDataUrl(s.qrCode, 300);
      }
      if (active && Object.keys(updates).length > 0) {
        setQrMap((prev) => ({ ...prev, ...updates }));
      }
    }

    void buildMissing();
    return () => {
      active = false;
    };
  }, [students, qrMap]);

  // Reset single-card print override after print dialog closes
  useEffect(() => {
    const handleAfterPrint = () => {
      setSinglePrintStudent(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const selectedFilteredCount = useMemo(
    () => filteredStudents.filter((s) => selectedIds.has(s.id)).length,
    [filteredStudents, selectedIds]
  );

  // Cards sent to the physical A4 print sheet
  const cardsToPrint = useMemo(() => {
    if (singlePrintStudent) return [singlePrintStudent];
    if (selectedIds.size > 0) {
      return students
        .filter((s) => selectedIds.has(s.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));
    }
    return filteredStudents;
  }, [singlePrintStudent, selectedIds, students, filteredStudents]);

  const cardsPerA4 = orientation === 'portrait' ? 9 : 8;
  const printPages = useMemo(
    () => chunkArray(cardsToPrint, cardsPerA4),
    [cardsToPrint, cardsPerA4]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredStudents.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handlePrintBatch = () => {
    if (cardsToPrint.length === 0) return;
    setSinglePrintStudent(null);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const handlePrintSingle = (student: Student) => {
    setSinglePrintStudent(student);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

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

  return (
    <div className="space-y-5">
      {/* Screen-only Admin Workspace */}
      <div className="no-print space-y-5">
        {/* Page Header & Primary Print CTA */}
        <div className="bento-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#181a20]">
                Cetak Kartu QR Code
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums font-semibold text-[#6d5ce7] bg-[#6d5ce7]/10 px-2.5 py-1 rounded-full">
                <Ruler className="w-3 h-3" />
                Ukuran KTP · 85,6 × 53,98 mm (8,6 × 5,4 cm)
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500">
              Cetak massal kartu absensi siswa standar ISO/IEC 7810 ID-1 (CR80) siap potong di kertas A4 atau unduh PNG 300 DPI per siswa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200/80 text-right">
              <p className="text-[11px] text-slate-500 leading-none">
                {selectedIds.size > 0 ? 'Kartu dipilih' : 'Kartu terfilter'}
              </p>
              <p className="text-sm font-bold text-[#181a20] font-mono tabular-nums mt-1 leading-none">
                {cardsToPrint.length} kartu · {printPages.length} lbr A4
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrintBatch}
              disabled={cardsToPrint.length === 0}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#181a20] hover:bg-[#272a34] disabled:opacity-40 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {selectedIds.size > 0
                ? `Cetak ${selectedIds.size} Terpilih`
                : `Cetak Semua (${filteredStudents.length})`}
            </button>
          </div>
        </div>

        {/* Card Style, Orientation & Filter Controls */}
        <div className="bento-card p-4 sm:p-5 space-y-4">
          {/* Row 1: Style customization */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            {/* Orientation toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 mr-1">Orientasi:</span>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-[#181a20] text-white border-[#181a20]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                Vertikal (5,4 × 8,6 cm · 9/A4)
              </button>
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-[#181a20] text-white border-[#181a20]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                Horizontal (8,6 × 5,4 cm · 8/A4)
              </button>
            </div>

            {/* Color theme + Crop guides */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Tema:</span>
                <div className="flex items-center gap-1.5">
                  {THEME_KEYS.map((key) => {
                    const t = QR_CARD_THEMES[key];
                    const active = theme === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTheme(key)}
                        title={t.label}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'border-[#181a20] bg-slate-100 text-[#181a20]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: t.primary }}
                        />
                        <span className="hidden sm:inline">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showCutGuides}
                  onChange={(e) => setShowCutGuides(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#181a20] cursor-pointer"
                />
                <Scissors className="w-3.5 h-3.5 text-slate-500" />
                Garis potong
              </label>
            </div>
          </div>

          {/* Row 2: Search, class filter, sort, selection */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama siswa, NIS, atau kode QR…"
                  className="w-full pl-10 pr-8 py-2 text-xs sm:text-sm rounded-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6d5ce7] focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter kelas"
                className="px-3.5 py-2 text-xs sm:text-sm rounded-full bg-slate-50 border border-slate-200 font-medium text-slate-700 focus:bg-white focus:border-[#6d5ce7] focus:outline-none cursor-pointer"
              >
                <option value="ALL">Semua Kelas ({students.length})</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSortAsc((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-full bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {sortAsc ? (
                  <>
                    <ArrowDownAZ className="w-3.5 h-3.5" />
                    A–Z
                  </>
                ) : (
                  <>
                    <ArrowUpZA className="w-3.5 h-3.5" />
                    Z–A
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Pilih Semua ({filteredStudents.length})
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Batal Pilih ({selectedIds.size})
                </button>
              )}
            </div>
          </div>

          {/* Compact Print Calibration Tip */}
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-[11px] sm:text-xs text-amber-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              <strong>Tips Cetak Presisi KTP:</strong> Pada dialog cetak browser, atur{' '}
              <strong>Paper Size = A4</strong>, <strong>Scale = 100% (Actual Size)</strong>, dan centang{' '}
              <strong>Background graphics</strong> agar ukuran fisik tepat{' '}
              <span className="font-mono font-semibold">85,6 × 53,98 mm</span> (unduhan PNG otomatis beresolusi <strong>300 DPI</strong>: {orientation === 'portrait' ? '638 × 1011 px' : '1011 × 638 px'}).
            </p>
          </div>
        </div>

        {/* Cards Preview Grid */}
        {loading ? (
          <div className="bento-card p-12 text-center">
            <div className="w-8 h-8 border-2 border-[#6d5ce7] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 mt-3">Memuat daftar kartu siswa…</p>
          </div>
        ) : students.length === 0 ? (
          <div className="bento-card p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[#181a20]">Belum ada data siswa</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Tambahkan siswa terlebih dahulu pada menu Database Siswa atau unggah file Excel agar kartu QR Code otomatis dibuat.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#181a20] text-white text-xs font-semibold cursor-pointer"
            >
              Buka Database Siswa
            </button>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="bento-card p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[#181a20]">
              Tidak ada siswa yang cocok dengan filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setClassFilter('ALL');
              }}
              className="text-xs font-semibold text-[#6d5ce7] hover:underline cursor-pointer"
            >
              Reset pencarian & filter kelas
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1 text-xs text-slate-500">
              <span>
                Menampilkan <strong className="text-[#181a20]">{filteredStudents.length}</strong> kartu siswa
                {selectedFilteredCount > 0 && (
                  <>
                    {' '}· <strong className="text-[#6d5ce7]">{selectedFilteredCount} dipilih</strong>
                  </>
                )}
              </span>
              <span className="font-mono text-[11px]">
                Rasio {orientation === 'portrait' ? '53,98 : 85,6 mm' : '85,6 : 53,98 mm'}
              </span>
            </div>

            <div
              className={
                orientation === 'portrait'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5'
                  : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5'
              }
            >
              {filteredStudents.map((student) => {
                const isSelected = selectedIds.has(student.id);
                return (
                  <div
                    key={student.id}
                    className={`bento-card p-4 flex flex-col items-center gap-3.5 transition-all ${
                      isSelected
                        ? 'ring-2 ring-[#6d5ce7] border-[#6d5ce7]/40 bg-[#f8f7ff]'
                        : 'hover:border-slate-300'
                    }`}
                  >
                    {/* Card top selection row */}
                    <div className="w-full flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelect(student.id)}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-[#181a20] min-w-0 cursor-pointer"
                      >
                        <span
                          className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[#6d5ce7] border-[#6d5ce7] text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="truncate">{student.className}</span>
                      </button>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                        {orientation === 'portrait' ? '5,4×8,6 cm' : '8,6×5,4 cm'}
                      </span>
                    </div>

                    {/* Live True-Ratio KTP Card Preview */}
                    <div
                      onClick={() => toggleSelect(student.id)}
                      className={`cursor-pointer transition-transform hover:scale-[1.01] ${
                        showCutGuides
                          ? 'p-1 border border-dashed border-slate-300 rounded-[14px]'
                          : ''
                      }`}
                    >
                      <StudentQrCard
                        student={student}
                        settings={settings}
                        logoUrl={logoUrl}
                        qrDataUrl={qrMap[student.qrCode]}
                        orientation={orientation}
                        theme={theme}
                        className="shadow-md"
                      />
                    </div>

                    {/* Per-card action bar */}
                    <div className="w-full flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handlePrintSingle(student)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-[#181a20] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cetak
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadPng(student)}
                        disabled={downloadingId === student.id}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-[#facc15] hover:bg-[#eab308] disabled:opacity-50 text-[#181a20] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingId === student.id ? 'Menyimpan…' : 'PNG 300 DPI'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Exact-Scale Physical Print Sheet (hidden on screen, shown only in @media print) */}
      <div className="print-sheet-only">
        {printPages.map((pageStudents, pageIdx) => (
          <div
            key={`sheet-${pageIdx}`}
            className={`ktp-print-page ${
              orientation === 'portrait'
                ? 'ktp-print-page-portrait'
                : 'ktp-print-page-landscape'
            }`}
          >
            {pageStudents.map((student) => (
              <div
                key={student.id}
                className={`ktp-print-slot ${showCutGuides ? 'ktp-print-slot-guides' : ''}`}
              >
                <StudentQrCard
                  student={student}
                  settings={settings}
                  logoUrl={logoUrl}
                  qrDataUrl={qrMap[student.qrCode]}
                  orientation={orientation}
                  theme={theme}
                  forPrint
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
