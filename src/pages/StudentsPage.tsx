import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SchoolSettings, Student } from '../types';
import {
  bulkImportStudents,
  createStudent,
  deleteStudent,
  updateStudent,
} from '../services/attendanceService';
import {
  downloadStudentExcelTemplate,
  parseStudentExcelFile,
  sanitizeStudentId,
  type ParsedStudentRow,
} from '../utils/qrAndExcel';
import { QrCardModal } from '../components/QrCardModal';

interface StudentsPageProps {
  students: Student[];
  settings: SchoolSettings;
  logoUrl: string;
  loading: boolean;
  onSeedSampleStudents: () => Promise<void>;
}

type SortMode = 'name-asc' | 'name-desc' | 'nis-asc' | 'class-asc';

export function StudentsPage({
  students,
  settings,
  logoUrl,
  loading,
  onSeedSampleStudents,
}: StudentsPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('name-asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [nisInput, setNisInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [classInput, setClassInput] = useState('');
  const [regenQr, setRegenQr] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Excel import modal
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importRows, setImportRows] = useState<ParsedStudentRow[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // QR Card print/download modal
  const [qrModalStudents, setQrModalStudents] = useState<Student[]>([]);
  const [seeding, setSeeding] = useState(false);

  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  const existingIdSet = useMemo(() => new Set(students.map((s) => s.id)), [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== 'ALL' && s.className !== classFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q) ||
          s.qrCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'name-asc') return a.name.localeCompare(b.name, 'id');
        if (sortMode === 'name-desc') return b.name.localeCompare(a.name, 'id');
        if (sortMode === 'nis-asc') return a.nis.localeCompare(b.nis, 'id', { numeric: true });
        return (
          a.className.localeCompare(b.className, 'id', { numeric: true }) ||
          a.name.localeCompare(b.name, 'id')
        );
      });
  }, [students, search, classFilter, sortMode]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const openCreateModal = () => {
    setEditingStudent(null);
    setNisInput('');
    setNameInput('');
    setClassInput(classFilter !== 'ALL' ? classFilter : '');
    setRegenQr(false);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setNisInput(student.nis);
    setNameInput(student.name);
    setClassInput(student.className);
    setRegenQr(false);
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const nis = nisInput.trim();
    const name = nameInput.trim();
    const className = classInput.trim();

    if (nis.length < 2 || !/^[a-zA-Z0-9._\-]+$/.test(nis)) {
      setFormError('NIS minimal 2 karakter (hanya huruf, angka, titik, strip, underscore).');
      return;
    }
    if (name.length < 2) {
      setFormError('Nama lengkap siswa minimal 2 karakter.');
      return;
    }
    if (className.length < 1) {
      setFormError('Kelas wajib diisi (contoh: X-1, XI-IPA-1).');
      return;
    }

    setSubmitting(true);
    try {
      if (editingStudent) {
        await updateStudent(editingStudent, {
          nis,
          name,
          className,
          regenerateQr: regenQr,
        });
        showNotice(`Data siswa ${name} berhasil diperbarui.`);
      } else {
        const created = await createStudent({ nis, name, className });
        showNotice(`Siswa ${created.name} ditambahkan dengan QR ${created.qrCode}.`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data siswa.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStudent(deleteTarget.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      showNotice(`Siswa ${deleteTarget.name} (${deleteTarget.nis}) dihapus.`);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseStudentExcelFile(file);
      setImportRows(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const handleConfirmImport = async () => {
    if (!importRows) return;
    const validRows = importRows.filter(
      (r) => !r.error && !existingIdSet.has(sanitizeStudentId(r.nis))
    );
    if (validRows.length === 0) {
      setImportError('Tidak ada baris baru yang valid untuk diimpor.');
      return;
    }
    setImporting(true);
    try {
      const res = await bulkImportStudents(validRows, existingIdSet);
      setImportRows(null);
      showNotice(
        `Impor selesai: ${res.imported} siswa baru ditambahkan & QR Code dibuat otomatis${
          res.skipped > 0 ? `, ${res.skipped} dilewati (NIS sudah ada)` : ''
        }.`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal mengimpor data siswa.');
    } finally {
      setImporting(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((s) => s.id)));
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

  const handlePrintSelectedOrFiltered = () => {
    if (selectedIds.size > 0) {
      setQrModalStudents(students.filter((s) => selectedIds.has(s.id)));
    } else {
      setQrModalStudents(filtered);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleStudents();
      showNotice('8 data siswa contoh berhasil ditambahkan beserta QR Code unik.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Database Siswa
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {students.length} siswa terdaftar · {classes.length} kelas · QR Code unik otomatis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadStudentExcelTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Template Excel
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Excel
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFileSelected}
            className="hidden"
          />

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handlePrintSelectedOrFiltered}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-navy-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {selectedIds.size > 0
                ? `Cetak QR (${selectedIds.size})`
                : `Cetak QR Kelas (${filtered.length})`}
            </button>
          )}

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-medium rounded-md px-4 py-2.5">
          {notice}
        </div>
      )}

      {importError && !importRows && (
        <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md px-4 py-2.5 flex items-center justify-between gap-2">
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search / Filter / Sort Bar */}
      <div className="bento-card">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa, NIS, kelas, atau kode QR…"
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
              <option value="name-asc">Nama A – Z</option>
              <option value="name-desc">Nama Z – A</option>
              <option value="nis-asc">NIS Terkecil</option>
              <option value="class-asc">Kelas &amp; Nama</option>
            </select>
          </div>
        </div>

        {/* Students Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.size === filtered.length}
                    onChange={toggleSelectAll}
                    aria-label="Pilih semua siswa"
                    className="rounded border-slate-300 text-navy-900 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 w-12">No</th>
                <th className="py-3 px-3">NIS</th>
                <th className="py-3 px-3">Nama Siswa</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3">Kode QR Unik</th>
                <th className="py-3 pl-3 pr-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="h-11">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-6 text-center">
                    <FileSpreadsheet className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      {students.length === 0
                        ? 'Database siswa masih kosong'
                        : 'Tidak ada siswa yang cocok dengan filter'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {students.length === 0
                        ? 'Tambah siswa manual, unggah template Excel, atau muat data contoh.'
                        : 'Ubah kata kunci pencarian atau pilih "Semua Kelas".'}
                    </p>
                    {students.length === 0 && (
                      <button
                        type="button"
                        onClick={handleSeed}
                        disabled={seeding}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                      >
                        {seeding ? 'Memuat…' : 'Muat 8 Siswa Contoh'}
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((student, idx) => (
                  <tr
                    key={student.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(student.id)}
                        onChange={() => toggleSelect(student.id)}
                        aria-label={`Pilih ${student.name}`}
                        className="rounded border-slate-300 text-navy-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                      {student.nis}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {student.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {student.className}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {student.qrCode}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setQrModalStudents([student])}
                          title="Lihat / Cetak Kartu QR"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-navy-900 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">Kartu QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(student)}
                          title="Edit Siswa"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(student)}
                          title="Hapus Siswa"
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bento-card w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md p-3">
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NIS (Nomor Induk Siswa)
                </label>
                <input
                  type="text"
                  value={nisInput}
                  onChange={(e) => setNisInput(e.target.value)}
                  disabled={Boolean(editingStudent)}
                  placeholder="Contoh: 26271001"
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-navy-800 focus:outline-none"
                />
                {editingStudent && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    NIS adalah kunci identitas permanen siswa.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Contoh: Aditya Pratama Putra"
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kelas
                </label>
                <input
                  type="text"
                  value={classInput}
                  onChange={(e) => setClassInput(e.target.value)}
                  list="existing-classes-list"
                  placeholder="Contoh: X-1, XI-IPA-2, XII-IPS-1"
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
                <datalist id="existing-classes-list">
                  {classes.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              {editingStudent && (
                <label className="flex items-start gap-2.5 text-xs text-slate-600 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regenQr}
                    onChange={(e) => setRegenQr(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    Buat ulang kode QR unik (centang hanya jika kartu lama hilang/rusak).
                  </span>
                </label>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {submitting
                    ? 'Menyimpan…'
                    : editingStudent
                    ? 'Simpan Perubahan'
                    : 'Simpan & Buat QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Hapus Data Siswa?</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Siswa <strong>{deleteTarget.name}</strong> (NIS{' '}
              <span className="font-mono">{deleteTarget.nis}</span> · Kelas{' '}
              {deleteTarget.className}) akan dihapus dari database master. Riwayat scan
              lama tetap tersimpan untuk arsip.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-md cursor-pointer"
              >
                {deleting ? 'Menghapus…' : 'Hapus Siswa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Preview Modal */}
      {importRows && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Pratinjau Impor Excel ({importRows.length} baris)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Baris valid dengan NIS baru akan otomatis dibuatkan QR Code unik.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportRows(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {importError && (
              <div className="mx-6 mt-4 border border-red-200 bg-red-50 text-red-800 text-xs rounded-md p-3">
                {importError}
              </div>
            )}

            <div className="overflow-y-auto flex-1 p-6">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-2">Baris</th>
                    <th className="py-2 px-2">NIS</th>
                    <th className="py-2 px-2">Nama</th>
                    <th className="py-2 px-2">Kelas</th>
                    <th className="py-2 px-2">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importRows.map((row) => {
                    const alreadyExists =
                      !row.error && existingIdSet.has(sanitizeStudentId(row.nis));
                    return (
                      <tr key={row.rowNumber}>
                        <td className="py-2 px-2 font-mono text-slate-500">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-2 font-mono">{row.nis || '—'}</td>
                        <td className="py-2 px-2">{row.name || '—'}</td>
                        <td className="py-2 px-2">{row.className || '—'}</td>
                        <td className="py-2 px-2 font-medium">
                          {row.error ? (
                            <span className="text-red-700">{row.error}</span>
                          ) : alreadyExists ? (
                            <span className="text-amber-700">Lewati (NIS sudah ada)</span>
                          ) : (
                            <span className="text-emerald-700">Siap impor</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600 tabular-nums">
                Siap diimpor:{' '}
                <strong>
                  {
                    importRows.filter(
                      (r) => !r.error && !existingIdSet.has(sanitizeStudentId(r.nis))
                    ).length
                  }
                </strong>{' '}
                siswa
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportRows(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importing}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {importing ? 'Mengimpor…' : 'Impor Data Valid'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable / Downloadable QR Code Card Modal */}
      {qrModalStudents.length > 0 && (
        <QrCardModal
          students={qrModalStudents}
          settings={settings}
          logoUrl={logoUrl}
          onClose={() => setQrModalStudents([])}
        />
      )}
    </div>
  );
}
