import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  MessageCircle,
  RotateCcw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  Holiday,
  HomeroomOverride,
  HomeroomOverrideCode,
  NavPage,
  SchoolSettings,
  Student,
} from '../types';
import {
  clearBulkHomeroomOverrides,
  clearHomeroomOverride,
  saveBulkHomeroomOverrides,
  saveHomeroomOverride,
} from '../services/attendanceService';
import {
  exportManualAttendanceExcel,
  type ManualAttendanceExportRow,
} from '../utils/qrAndExcel';
import { exportManualAttendanceWord } from '../utils/wordExport';
import { WaRecapModal } from '../components/WaRecapModal';
import { formatIndonesianDate, getHolidayLockStatus } from '../utils/timeWib';

interface AbsenManualPageProps {
  settings: SchoolSettings;
  students: Student[];
  todayDateWib: string;
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  todayAttendance: AttendanceRecord[];
  monthAttendance: AttendanceRecord[];
  monthOverrides: HomeroomOverride[];
  holidays: Holiday[];
  onOverridesChanged: () => Promise<void>;
  onNavigate: (page: NavPage) => void;
  loading: boolean;
}

type FilterMode = 'ALL' | 'UNFILLED' | 'FILLED';
type SortMode = 'name-asc' | 'name-desc' | 'class-asc';

const STATUS_META: Record<
  HomeroomOverrideCode | 'TA',
  { label: string; badgeClass: string }
> = {
  TA: {
    label: 'Belum Diisi (TA)',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  H: {
    label: 'Hadir Manual (H)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  S: {
    label: 'Sakit (S)',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  I: {
    label: 'Izin (I)',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  A: {
    label: 'Alpa (A)',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
};

const QUICK_BUTTONS: {
  code: HomeroomOverrideCode;
  title: string;
  activeClass: string;
  idleClass: string;
}[] = [
  {
    code: 'H',
    title: 'Hadir (Tanpa Scan)',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs',
    idleClass: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
  },
  {
    code: 'S',
    title: 'Sakit',
    activeClass: 'bg-violet-600 text-white border-violet-600 shadow-2xs',
    idleClass: 'bg-white text-violet-700 border-violet-200 hover:bg-violet-50',
  },
  {
    code: 'I',
    title: 'Izin',
    activeClass: 'bg-blue-600 text-white border-blue-600 shadow-2xs',
    idleClass: 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50',
  },
  {
    code: 'A',
    title: 'Alpa (Tanpa Keterangan)',
    activeClass: 'bg-red-600 text-white border-red-600 shadow-2xs',
    idleClass: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
  },
];

export function AbsenManualPage({
  settings,
  students,
  todayDateWib,
  selectedDate,
  onSelectedDateChange,
  todayAttendance,
  monthAttendance,
  monthOverrides,
  holidays,
  onOverridesChanged,
  onNavigate,
  loading,
}: AbsenManualPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [filterMode, setFilterMode] = useState<FilterMode>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('class-asc');
  const [defaultNote, setDefaultNote] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Per-student note modal
  const [noteModal, setNoteModal] = useState<{
    student: Student;
    status: HomeroomOverrideCode;
    note: string;
  } | null>(null);

  const isToday = selectedDate === todayDateWib;

  const holidayInfo = useMemo(
    () => getHolidayLockStatus(selectedDate, holidays, true),
    [selectedDate, holidays]
  );

  // Set of student IDs who HAVE scanned QR on selectedDate
  const scannedStudentIds = useMemo(() => {
    const records = isToday
      ? todayAttendance
      : monthAttendance.filter((r) => r.dateWib === selectedDate);
    return new Set(records.map((r) => r.studentId));
  }, [isToday, todayAttendance, monthAttendance, selectedDate]);

  // Map of homeroom overrides for selectedDate
  const dateOverrideMap = useMemo(() => {
    const map = new Map<string, HomeroomOverride>();
    for (const ov of monthOverrides) {
      if (ov.dateWib === selectedDate) {
        map.set(ov.studentId, ov);
      }
    }
    return map;
  }, [monthOverrides, selectedDate]);

  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.className).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  // All students who did NOT scan QR on selectedDate
  const unscannedStudents = useMemo(
    () => students.filter((s) => !scannedStudentIds.has(s.id)),
    [students, scannedStudentIds]
  );

  const summary = useMemo(() => {
    let unfilled = 0;
    let h = 0;
    let s = 0;
    let i = 0;
    let a = 0;
    for (const st of unscannedStudents) {
      const ov = dateOverrideMap.get(st.id);
      if (!ov) {
        unfilled++;
      } else if (ov.status === 'H') {
        h++;
      } else if (ov.status === 'S') {
        s++;
      } else if (ov.status === 'I') {
        i++;
      } else if (ov.status === 'A') {
        a++;
      }
    }
    return {
      totalUnscanned: unscannedStudents.length,
      totalScanned: scannedStudentIds.size,
      unfilled,
      h,
      s,
      i,
      a,
      sia: s + i + a,
    };
  }, [unscannedStudents, dateOverrideMap, scannedStudentIds.size]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unscannedStudents
      .filter((st) => {
        if (classFilter !== 'ALL' && st.className !== classFilter) return false;
        const ov = dateOverrideMap.get(st.id);
        if (filterMode === 'UNFILLED' && ov) return false;
        if (filterMode === 'FILLED' && !ov) return false;
        if (!q) return true;
        return (
          st.name.toLowerCase().includes(q) ||
          st.nis.toLowerCase().includes(q) ||
          st.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'name-asc') return a.name.localeCompare(b.name, 'id');
        if (sortMode === 'name-desc') return b.name.localeCompare(a.name, 'id');
        return (
          a.className.localeCompare(b.className, 'id', { numeric: true }) ||
          a.name.localeCompare(b.name, 'id')
        );
      });
  }, [unscannedStudents, classFilter, filterMode, search, sortMode, dateOverrideMap]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleQuickMark = async (student: Student, status: HomeroomOverrideCode) => {
    setBusyId(student.id);
    try {
      const existing = dateOverrideMap.get(student.id);
      const noteToSave = defaultNote.trim() || existing?.note || 'Input via Absen Manual';
      await saveHomeroomOverride({
        student,
        dateWib: selectedDate,
        status,
        note: noteToSave,
      });
      await onOverridesChanged();
      showNotice(`${student.name} ditandai ${status} dan tersinkron ke Rekap Wali Kelas.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleResetRow = async (student: Student) => {
    setBusyId(student.id);
    try {
      await clearHomeroomOverride(selectedDate, student.id);
      await onOverridesChanged();
      showNotice(`Status ${student.name} dikembalikan ke TA.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkMark = async (status: HomeroomOverrideCode) => {
    const targets = filteredRows.filter((s) => selectedIds.has(s.id));
    if (targets.length === 0) return;
    setBulkBusy(true);
    try {
      await saveBulkHomeroomOverrides({
        students: targets,
        dateWib: selectedDate,
        status,
        note: defaultNote.trim() || 'Input massal via Absen Manual',
      });
      await onOverridesChanged();
      setSelectedIds(new Set());
      showNotice(
        `${targets.length} siswa ditandai ${status} dan langsung terhubung ke Rekap Wali Kelas.`
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkReset = async () => {
    const targets = filteredRows
      .filter((s) => selectedIds.has(s.id) && dateOverrideMap.has(s.id))
      .map((s) => s.id);
    if (targets.length === 0) return;
    setBulkBusy(true);
    try {
      await clearBulkHomeroomOverrides(selectedDate, targets);
      await onOverridesChanged();
      setSelectedIds(new Set());
      showNotice(`${targets.length} siswa dikembalikan ke TA.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveNoteModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModal) return;
    setBusyId(noteModal.student.id);
    try {
      await saveHomeroomOverride({
        student: noteModal.student,
        dateWib: selectedDate,
        status: noteModal.status,
        note: noteModal.note || 'Input via Absen Manual',
      });
      await onOverridesChanged();
      showNotice(
        `Status & catatan ${noteModal.student.name} disimpan ke Rekap Wali Kelas.`
      );
      setNoteModal(null);
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectAllFiltered = () => {
    if (
      filteredRows.length > 0 &&
      filteredRows.every((s) => selectedIds.has(s.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRows.map((s) => s.id)));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exportRows: ManualAttendanceExportRow[] = useMemo(
    () =>
      filteredRows.map((st) => {
        const ov = dateOverrideMap.get(st.id);
        const code: 'TA' | HomeroomOverrideCode = ov?.status ?? 'TA';
        return {
          nis: st.nis,
          name: st.name,
          className: st.className,
          statusCode: code,
          statusLabel: STATUS_META[code].label,
          note: ov?.note ?? '',
        };
      }),
    [filteredRows, dateOverrideMap]
  );

  const handleDownloadWord = async () => {
    if (exportRows.length === 0) return;
    setExportingWord(true);
    try {
      await exportManualAttendanceWord(exportRows, settings, selectedDate, classFilter);
    } finally {
      setExportingWord(false);
    }
  };

  const selectedCount = useMemo(
    () => filteredRows.filter((s) => selectedIds.has(s.id)).length,
    [filteredRows, selectedIds]
  );

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Absen Manual Siswa
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800">
              <ClipboardCheck className="w-3 h-3" />
              Terhubung ke Rekap Wali Kelas
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Daftar siswa yang belum melakukan scan QR pada{' '}
            <strong className="text-slate-800">{formatIndonesianDate(selectedDate)}</strong> ·
            Setiap status (H / S / I / A) otomatis muncul di menu Wali Kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedIds(new Set());
                  onSelectedDateChange(e.target.value);
                }
              }}
              aria-label="Pilih tanggal absen manual"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums text-slate-800 focus:border-navy-800 focus:outline-none"
            />
          </div>

          {!isToday && (
            <button
              type="button"
              onClick={() => {
                setSelectedIds(new Set());
                onSelectedDateChange(todayDateWib);
              }}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Hari Ini
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('rekap-walikelas')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5b4bd6] bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-md whitespace-nowrap cursor-pointer"
          >
            Buka Wali Kelas
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={unscannedStudents.length === 0}
            onClick={() => setWaModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Rekap WA
          </button>

          <button
            type="button"
            disabled={exportRows.length === 0}
            onClick={() =>
              exportManualAttendanceExcel(exportRows, settings, selectedDate, classFilter)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel
          </button>

          <button
            type="button"
            disabled={exportRows.length === 0 || exportingWord}
            onClick={() => void handleDownloadWord()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingWord ? 'Menyusun Word…' : 'Unduh Word'}
          </button>
        </div>
      </div>

      {/* Holiday Notice */}
      {holidayInfo.reason && (
        <div className="bento-card border-rose-200 bg-rose-50/70 px-4 py-3 flex items-center gap-3 text-xs text-rose-900">
          <CalendarOff className="w-4 h-4 text-rose-600 shrink-0" />
          <div>
            <strong>Tanggal ini merupakan hari libur ({holidayInfo.reason}).</strong>{' '}
            Tidak ada jadwal absensi wajib. Pada Rekap Wali Kelas, hari ini otomatis ditandai
            libur (<span className="font-mono font-bold">L</span>).
          </div>
        </div>
      )}

      {/* Save Feedback Notice */}
      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-medium rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* 4 Summary Tiles */}
      <section className="bento-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Siswa Belum Scan QR</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.totalUnscanned}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            Dari {students.length} siswa ({summary.totalScanned} sudah scan QR)
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Belum Diisi (TA)</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-700">
            {summary.unfilled}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Menunggu konfirmasi manual</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Hadir Manual (H)</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {summary.h}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Hadir di kelas tanpa scan QR</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Sakit / Izin / Alpa</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-violet-700">
            {summary.sia}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
            S: {summary.s} · I: {summary.i} · A: {summary.a}
          </p>
        </div>
      </section>

      {/* Main List Card */}
      <div className="bento-card overflow-hidden">
        {/* Filter & Optional Note Toolbar */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama siswa, NIS, atau kelas…"
                className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-800 focus:outline-none"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter kelas"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-navy-800 focus:outline-none"
            >
              <option value="ALL">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  Kelas {c}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Urutkan siswa"
                className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-navy-800 focus:outline-none"
              >
                <option value="class-asc">Kelas &amp; Nama</option>
                <option value="name-asc">Nama A – Z</option>
                <option value="name-desc">Nama Z – A</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0">
              {(
                [
                  { id: 'ALL', label: `Semua (${summary.totalUnscanned})` },
                  { id: 'UNFILLED', label: `Belum Diisi (${summary.unfilled})` },
                  { id: 'FILLED', label: `Sudah Diisi (${summary.h + summary.sia})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex-1 max-w-xl">
              <input
                type="text"
                maxLength={200}
                value={defaultNote}
                onChange={(e) => setDefaultNote(e.target.value)}
                placeholder="Catatan default untuk klik cepat / tandai massal (opsional, misal: Surat izin orang tua)"
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-navy-800 focus:outline-none"
              />
            </div>

            {selectedCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 bg-violet-50 border border-violet-200 rounded-lg px-3 py-1.5">
                <span className="text-xs font-semibold text-violet-900 mr-1">
                  {selectedCount} dipilih:
                </span>
                {(['H', 'S', 'I', 'A'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkMark(code)}
                    className="px-2.5 py-1 text-xs font-bold rounded bg-white border border-slate-200 hover:bg-navy-900 hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    Tandai {code}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkReset()}
                  className="px-2.5 py-1 text-xs font-medium rounded bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  Reset TA
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={
                      filteredRows.length > 0 &&
                      filteredRows.every((s) => selectedIds.has(s.id))
                    }
                    onChange={toggleSelectAllFiltered}
                    aria-label="Pilih semua siswa"
                    className="rounded border-slate-300 text-navy-900 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-2 w-10">No</th>
                <th className="py-3 px-3">NIS</th>
                <th className="py-3 px-3">Nama Siswa</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3">Status Wali Kelas</th>
                <th className="py-3 px-3">Keterangan</th>
                <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                  Input Absen Manual
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 px-6 text-center">
                    <UserCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      Database siswa masih kosong
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Tambahkan siswa terlebih dahulu pada menu Siswa.
                    </p>
                  </td>
                </tr>
              ) : summary.totalUnscanned === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 px-6 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      Semua siswa telah melakukan scan QR
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Tidak ada siswa yang terlewat pada tanggal{' '}
                      {formatIndonesianDate(selectedDate)}.
                    </p>
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 px-6 text-center">
                    <UserCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      Tidak ada siswa yang sesuai dengan filter
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Ubah filter status, kelas, atau kata kunci pencarian.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((student, idx) => {
                  const ov = dateOverrideMap.get(student.id) ?? null;
                  const currentCode: 'TA' | HomeroomOverrideCode = ov?.status ?? 'TA';
                  const meta = STATUS_META[currentCode];
                  const isBusy = busyId === student.id;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/75 transition-colors">
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(student.id)}
                          onChange={() => toggleSelect(student.id)}
                          aria-label={`Pilih ${student.name}`}
                          className="rounded border-slate-300 text-navy-900 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-xs font-mono text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        {student.nis}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {student.name}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {student.className}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 max-w-[220px]">
                        <button
                          type="button"
                          onClick={() =>
                            setNoteModal({
                              student,
                              status: ov?.status ?? 'S',
                              note: ov?.note ?? defaultNote,
                            })
                          }
                          title="Klik untuk ubah catatan & status"
                          className="text-left truncate max-w-full hover:text-navy-900 hover:underline cursor-pointer"
                        >
                          {ov?.note ? ov.note : <span className="text-slate-400">+ Catatan</span>}
                        </button>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {QUICK_BUTTONS.map((btn) => {
                            const isActive = ov?.status === btn.code;
                            return (
                              <button
                                key={btn.code}
                                type="button"
                                disabled={isBusy || bulkBusy}
                                title={btn.title}
                                onClick={() => void handleQuickMark(student, btn.code)}
                                className={`w-7 h-7 rounded-md border text-xs font-mono font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                                  isActive ? btn.activeClass : btn.idleClass
                                }`}
                              >
                                {btn.code}
                              </button>
                            );
                          })}
                          {ov && (
                            <button
                              type="button"
                              disabled={isBusy || bulkBusy}
                              title="Kembalikan ke TA"
                              onClick={() => void handleResetRow(student)}
                              className="w-7 h-7 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-red-700 hover:bg-red-50 flex items-center justify-center disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Catatan: Status yang diinput di <strong>Absen Manual</strong> tersimpan ke data{' '}
        <strong>Rekap Wali Kelas</strong> sehingga wali kelas langsung melihat keterangan{' '}
        <strong className="font-mono">H / S / I / A</strong> tanpa mengubah rekaman pemindaian QR
        murni di halaman Rekap QR.
      </p>

      {/* Edit Status & Note Modal */}
      {noteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Input Absen Manual &amp; Catatan
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {noteModal.student.name} · NIS {noteModal.student.nis} · Kelas{' '}
                  {noteModal.student.className}
                </p>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  Tanggal: {formatIndonesianDate(selectedDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoteModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNoteModal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Status Kehadiran
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['H', 'S', 'I', 'A'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setNoteModal({ ...noteModal, status: code })}
                      className={`py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                        noteModal.status === code
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {code} · {code === 'H' ? 'Hadir' : code === 'S' ? 'Sakit' : code === 'I' ? 'Izin' : 'Alpa'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Keterangan
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={noteModal.note}
                  onChange={(e) => setNoteModal({ ...noteModal, note: e.target.value })}
                  placeholder="Contoh: Surat dokter / Izin acara keluarga / Lupa bawa kartu"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNoteModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyId === noteModal.student.id}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {busyId === noteModal.student.id ? 'Menyimpan…' : 'Simpan ke Wali Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Announcement Recap Modal */}
      <WaRecapModal
        isOpen={waModalOpen}
        onClose={() => setWaModalOpen(false)}
        settings={settings}
        selectedDate={selectedDate}
        initialClassFilter={classFilter}
        unscannedStudents={unscannedStudents}
        dateOverrideMap={dateOverrideMap}
      />
    </div>
  );
}
