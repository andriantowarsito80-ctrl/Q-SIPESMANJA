import { useMemo, useState } from 'react';
import { Calendar, Download, FileText, Radio, Search, Trash2 } from 'lucide-react';
import type { AttendanceRecord, SchoolSettings, Student } from '../types';
import { deleteAttendanceRecord } from '../services/attendanceService';
import { exportLiveReportExcel } from '../utils/qrAndExcel';
import { exportLiveReportWord } from '../utils/wordExport';
import { computeScanStatus, formatIndonesianDate } from '../utils/timeWib';

interface LiveReportPageProps {
  settings: SchoolSettings;
  students: Student[];
  todayDateWib: string;
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  todayAttendance: AttendanceRecord[];
  monthAttendance: AttendanceRecord[];
  loading: boolean;
  isOperator?: boolean;
}

export function LiveReportPage({
  settings,
  students,
  todayDateWib,
  selectedDate,
  onSelectedDateChange,
  todayAttendance,
  monthAttendance,
  loading,
  isOperator = false,
}: LiveReportPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'H' | 'DT'>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);

  const isToday = selectedDate === todayDateWib;

  const baseRecords = useMemo(() => {
    const raw = isToday
      ? todayAttendance
      : monthAttendance.filter((r) => r.dateWib === selectedDate);
    // Newest scanned entry always on top
    return [...raw].sort(
      (a, b) =>
        (b.scannedAtMs || 0) - (a.scannedAtMs || 0) ||
        b.timeWib.localeCompare(a.timeWib)
    );
  }, [isToday, todayAttendance, monthAttendance, selectedDate]);

  const classes = useMemo(() => {
    const set = new Set<string>([
      ...students.map((s) => s.className),
      ...baseRecords.map((r) => r.className),
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students, baseRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRecords.filter((rec) => {
      if (classFilter !== 'ALL' && rec.className !== classFilter) return false;
      if (statusFilter !== 'ALL') {
        const calc = computeScanStatus(rec.timeWib, settings.entryTime);
        if (calc.code !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        rec.studentName.toLowerCase().includes(q) ||
        rec.nis.toLowerCase().includes(q) ||
        rec.className.toLowerCase().includes(q)
      );
    });
  }, [baseRecords, classFilter, statusFilter, search, settings.entryTime]);

  const counts = useMemo(() => {
    let h = 0;
    let dt = 0;
    for (const r of baseRecords) {
      if (computeScanStatus(r.timeWib, settings.entryTime).code === 'H') h++;
      else dt++;
    }
    return { total: baseRecords.length, h, dt };
  }, [baseRecords, settings.entryTime]);

  const handleDelete = async (id: string) => {
    setDeleting(true);
    try {
      await deleteAttendanceRecord(id);
      setConfirmDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Live Report Absensi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {formatIndonesianDate(selectedDate)}
            {isToday ? ' · Sinkronisasi langsung aktif' : ''} · Jam masuk{' '}
            {settings.entryTime} WIB · {counts.total} scan ({counts.h} tepat waktu,{' '}
            {counts.dt} terlambat)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && onSelectedDateChange(e.target.value)}
              aria-label="Filter tanggal laporan"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums text-slate-800 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => exportLiveReportExcel(filtered, settings, selectedDate)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel
          </button>

          <button
            type="button"
            onClick={async () => {
              setExportingWord(true);
              try {
                await exportLiveReportWord(filtered, settings, selectedDate);
              } finally {
                setExportingWord(false);
              }
            }}
            disabled={filtered.length === 0 || exportingWord}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingWord ? 'Menyusun Word…' : 'Unduh Word'}
          </button>
        </div>
      </div>

      <div className="bento-card">
        {/* Filter toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa atau NIS…"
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

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'H', label: 'Tepat Waktu' },
                { id: 'DT', label: 'Terlambat' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-3 w-12">No</th>
                <th className="py-3 px-3">NIS</th>
                <th className="py-3 px-3">Nama Siswa</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3">Waktu Absensi (WIB)</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Sumber</th>
                {!isOperator && (
                  <th className="py-3 pl-3 pr-4 text-right">Hapus</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={isOperator ? 7 : 8} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={isOperator ? 7 : 8} className="py-16 px-6 text-center">
                    <Radio className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      Belum ada data pemindaian
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Pindai kartu QR siswa menggunakan scanner USB atau buka halaman
                      Scanner Kamera. Data terbaru akan langsung muncul di baris paling atas.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((rec, idx) => {
                  const calc = computeScanStatus(rec.timeWib, settings.entryTime);
                  const sourceLabel =
                    rec.source === 'usb'
                      ? 'Scanner USB'
                      : rec.source === 'camera'
                      ? 'Kamera'
                      : 'Simulasi';
                  return (
                    <tr
                      key={rec.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        idx === 0 && isToday ? 'bg-emerald-50/35' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3 text-xs font-mono text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        {rec.nis}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {rec.studentName}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {rec.className}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {rec.timeWib}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold whitespace-nowrap">
                        {calc.isLate ? (
                          <span className="text-amber-700">
                            Terlambat (+{calc.lateMinutes} mnt)
                          </span>
                        ) : (
                          <span className="text-emerald-700">Tepat Waktu</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {sourceLabel}
                      </td>
                      {!isOperator && (
                        <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                          {confirmDeleteId === rec.id ? (
                            <span className="inline-flex items-center gap-1.5 text-xs">
                              <button
                                type="button"
                                onClick={() => handleDelete(rec.id)}
                                disabled={deleting}
                                className="font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                Ya
                              </button>
                              <span className="text-slate-300">/</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-600 hover:underline cursor-pointer"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              title="Hapus log scan"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
