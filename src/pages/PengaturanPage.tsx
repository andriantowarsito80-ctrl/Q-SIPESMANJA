import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CalendarPlus,
  Check,
  Film,
  Image as ImageIcon,
  Lock,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
} from 'lucide-react';
import type {
  AdminUser,
  Holiday,
  MediaConfig,
  SchoolSettings,
  SchoolStatusType,
  SemesterType,
} from '../types';
import {
  addAdminUser,
  createHoliday,
  deleteHoliday,
  fetchAdmins,
  removeAdminUser,
  updateAdminUserRole,
} from '../services/attendanceService';
import {
  compressImageFile,
  OPENING_VIDEO_URL,
  resetCustomBackground,
  resetCustomLoginImage,
  resetCustomLogo,
  saveCustomBackground,
  saveCustomLoginImage,
  saveCustomLogo,
} from '../utils/mediaStorage';
import {
  announceHolidayBlocked,
  announceLoginSuccess,
  announceLogout,
  announceScanDuplicate,
  announceScanError,
  announceScanLate,
  announceScanSuccess,
  getAvailableVoices,
  stopAllAudio,
  type SoundAlarmSettings,
} from '../utils/audioNotifier';
import { formatIndonesianDate } from '../utils/timeWib';

interface PengaturanPageProps {
  settings: SchoolSettings;
  holidays: Holiday[];
  media: MediaConfig;
  openingEnabled: boolean;
  soundSettings: SoundAlarmSettings;
  alarmSchedule: {
    warningTime: string;
    deadlineTime: string;
  };
  isBootstrappedAdmin: boolean;
  onUpdateSettings: (next: SchoolSettings) => Promise<void>;
  onMediaChange: (next: MediaConfig) => void;
  onToggleOpeningEnabled: (enabled: boolean) => void;
  onReplayOpening: () => void;
  onSoundSettingsChange: (next: SoundAlarmSettings) => void;
  onPreviewAlarm: (kind: 'warning' | 'ended') => void;
}

export function PengaturanPage({
  settings,
  holidays,
  media,
  openingEnabled,
  soundSettings,
  alarmSchedule,
  isBootstrappedAdmin,
  onUpdateSettings,
  onMediaChange,
  onToggleOpeningEnabled,
  onReplayOpening,
  onSoundSettingsChange,
  onPreviewAlarm,
}: PengaturanPageProps) {
  const [form, setForm] = useState<SchoolSettings>(settings);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getAvailableVoices());

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => setVoices(getAvailableVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    };
  }, []);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Holiday form
  const [holTitle, setHolTitle] = useState('');
  const [holStart, setHolStart] = useState('');
  const [holEnd, setHolEnd] = useState('');
  const [holError, setHolError] = useState<string | null>(null);
  const [savingHol, setSavingHol] = useState(false);

  // Media uploads
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const loginImgInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaMessage, setMediaMessage] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  // Admin list (bootstrap admin only)
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'operator'>('operator');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (!isBootstrappedAdmin) return;
    fetchAdmins()
      .then(setAdmins)
      .catch(() => undefined);
  }, [isBootstrappedAdmin]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMessage(null);

    if (!/^[0-9]{4,20}$/.test(form.npsn.trim())) {
      setProfileError('NPSN harus berupa angka 4–20 digit.');
      return;
    }
    if (!/^[0-9]{4}\/[0-9]{4}$/.test(form.academicYear.trim())) {
      setProfileError('Format tahun pelajaran wajib YYYY/YYYY (contoh: 2026/2027).');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.entryTime.trim())) {
      setProfileError('Format jam masuk wajib HH:mm.');
      return;
    }
    if (form.lateThresholdAlert < form.lateThresholdWarning) {
      setProfileError('Ambang Panggilan Orang Tua/BK harus >= ambang Pembinaan.');
      return;
    }

    setSavingProfile(true);
    try {
      await onUpdateSettings(form);
      setProfileMessage(
        'Pengaturan tersimpan. Perubahan jam masuk langsung diterapkan pada seluruh perhitungan laporan.'
      );
      window.setTimeout(() => setProfileMessage(null), 4000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setHolError(null);
    if (holTitle.trim().length < 2) {
      setHolError('Nama hari libur minimal 2 karakter.');
      return;
    }
    if (!holStart || !holEnd) {
      setHolError('Tanggal mulai dan selesai wajib diisi.');
      return;
    }
    if (holEnd < holStart) {
      setHolError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    setSavingHol(true);
    try {
      await createHoliday({
        title: holTitle.trim(),
        startDate: holStart,
        endDate: holEnd,
      });
      setHolTitle('');
      setHolStart('');
      setHolEnd('');
    } catch (err) {
      setHolError(err instanceof Error ? err.message : 'Gagal menambahkan hari libur.');
    } finally {
      setSavingHol(false);
    }
  };

  const showMediaNotice = (text: string, isError = false) => {
    setMediaMessage({ text, isError });
    window.setTimeout(() => setMediaMessage(null), isError ? 5000 : 3000);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360, 360, 0.9, {
        preserveTransparency: true,
        maxDataUrlChars: 450_000,
      });
      const next = saveCustomLogo(dataUrl);
      onMediaChange(next);
      showMediaNotice('Logo sekolah berhasil diperbarui.');
    } catch (err) {
      showMediaNotice(
        err instanceof Error ? err.message : 'Gagal memproses logo.',
        true
      );
    }
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1440, 900, 0.76, {
        preserveTransparency: false,
        maxDataUrlChars: 950_000,
      });
      const next = saveCustomBackground(dataUrl);
      onMediaChange(next);
      showMediaNotice('Gambar latar belakang aplikasi berhasil diunggah.');
    } catch (err) {
      showMediaNotice(
        err instanceof Error ? err.message : 'Gagal memproses gambar background.',
        true
      );
    }
  };

  const handleLoginImgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1440, 1080, 0.78, {
        preserveTransparency: false,
        maxDataUrlChars: 950_000,
      });
      const next = saveCustomLoginImage(dataUrl);
      onMediaChange(next);
      showMediaNotice('Gambar halaman login berhasil diperbarui.');
    } catch (err) {
      showMediaNotice(
        err instanceof Error ? err.message : 'Gagal memproses gambar halaman login.',
        true
      );
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setSavingAdmin(true);
    try {
      await addAdminUser({
        uid: newAdminUid,
        email: newAdminEmail,
        displayName: newAdminName,
        role: newAdminRole,
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      const refreshed = await fetchAdmins();
      setAdmins(refreshed);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal menambahkan admin.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (uid: string) => {
    await removeAdminUser(uid);
    setAdmins((prev) => prev.filter((a) => a.uid !== uid));
  };

  const handleChangeAdminRole = async (uid: string, role: 'admin' | 'operator') => {
    setAdminError(null);
    try {
      await updateAdminUserRole(uid, role);
      setAdmins((prev) =>
        prev.map((a) => (a.uid === uid ? { ...a, role } : a))
      );
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Gagal memperbarui peran pengguna.'
      );
    }
  };

  const sortedHolidays = [...holidays].sort((a, b) =>
    a.startDate.localeCompare(b.startDate)
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">
          Pengaturan Sistem &amp; Sekolah
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Kelola identitas sekolah, jam masuk WIB, kalender libur, logo, dan latar belakang aplikasi.
        </p>
      </div>

      {/* 1. School Profile & Entry Time */}
      <form
        onSubmit={handleSaveProfile}
        className="bento-card p-6 space-y-5"
      >
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Profil Sekolah &amp; Jam Masuk
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Perubahan jam masuk otomatis menghitung ulang status Tepat Waktu (H), Terlambat (DT),
            dan total menit keterlambatan di seluruh halaman.
          </p>
        </div>

        {profileError && (
          <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md p-3">
            {profileError}
          </div>
        )}
        {profileMessage && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs rounded-md p-3">
            {profileMessage}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Sekolah
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kabupaten / Kota
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={form.regency}
              onChange={(e) => setForm({ ...form, regency: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">NPSN</label>
            <input
              type="text"
              required
              maxLength={20}
              value={form.npsn}
              onChange={(e) =>
                setForm({ ...form, npsn: e.target.value.replace(/[^0-9]/g, '') })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Status Sekolah
            </label>
            <select
              value={form.status}
              onChange={(e) =>
                setForm({ ...form, status: e.target.value as SchoolStatusType })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            >
              <option value="Negeri">Negeri</option>
              <option value="Swasta">Swasta</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Kepala Sekolah
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={form.principalName}
              onChange={(e) => setForm({ ...form, principalName: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NIP Kepala Sekolah
            </label>
            <input
              type="text"
              maxLength={40}
              value={form.principalNip}
              onChange={(e) => setForm({ ...form, principalNip: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Semester
            </label>
            <select
              value={form.semester}
              onChange={(e) =>
                setForm({ ...form, semester: e.target.value as SemesterType })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tahun Pelajaran (YYYY/YYYY)
            </label>
            <input
              type="text"
              required
              placeholder="2026/2027"
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jam Masuk Sekolah (WIB)
            </label>
            <input
              type="time"
              required
              value={form.entryTime}
              onChange={(e) => setForm({ ...form, entryTime: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono font-semibold text-navy-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ambang Pembinaan Wali Kelas (x/bulan)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={form.lateThresholdWarning}
              onChange={(e) =>
                setForm({
                  ...form,
                  lateThresholdWarning: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ambang Panggilan Ortu / BK (x/bulan)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={form.lateThresholdAlert}
              onChange={(e) =>
                setForm({
                  ...form,
                  lateThresholdAlert: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {savingProfile ? 'Menyimpan…' : 'Simpan Pengaturan Sekolah'}
          </button>
        </div>
      </form>

      {/* 2. Holidays Date Range */}
      <section className="bento-card p-6 space-y-5">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Pengaturan Hari Libur Sekolah
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sabtu dan Minggu otomatis ditandai merah (5 hari kerja). Tambahkan rentang libur
            nasional, cuti bersama, atau libur semester di sini.
          </p>
        </div>

        {holError && (
          <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md p-3">
            {holError}
          </div>
        )}

        <form
          onSubmit={handleAddHoliday}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Keterangan Hari Libur
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={holTitle}
              onChange={(e) => setHolTitle(e.target.value)}
              placeholder="Contoh: Libur Semester Ganjil / Hari Raya"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mulai
            </label>
            <input
              type="date"
              required
              value={holStart}
              onChange={(e) => {
                setHolStart(e.target.value);
                if (!holEnd || holEnd < e.target.value) setHolEnd(e.target.value);
              }}
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Selesai
            </label>
            <input
              type="date"
              required
              min={holStart}
              value={holEnd}
              onChange={(e) => setHolEnd(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={savingHol}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              {savingHol ? 'Menambah…' : 'Tambah Libur'}
            </button>
          </div>
        </form>

        {sortedHolidays.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            Belum ada rentang hari libur tambahan yang tercatat.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-200">
            {sortedHolidays.map((h) => (
              <div
                key={h.id}
                className="py-3 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{h.title}</p>
                  <p className="text-xs font-mono text-red-700 mt-0.5">
                    {formatIndonesianDate(h.startDate)}
                    {h.endDate !== h.startDate
                      ? ` s.d. ${formatIndonesianDate(h.endDate)}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteHoliday(h.id)}
                  title="Hapus hari libur"
                  className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Logo, Login Image & Background Image Upload */}
      <section className="bento-card p-6 space-y-5">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Logo Sekolah, Gambar Login &amp; Background
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Logo juga digunakan otomatis pada halaman login dan kartu QR Code siswa saat dicetak atau diunduh PNG.
          </p>
        </div>

        {mediaMessage && (
          <div
            className={`border text-xs rounded-md p-3 ${
              mediaMessage.isError
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {mediaMessage.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Logo */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">Logo Sekolah</p>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 border border-slate-200 rounded-lg bg-white p-2 flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={media.logoDataUrl}
                  alt="Pratinjau Logo Sekolah"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Unggah Logo
                  </button>
                  {media.isCustomLogo && (
                    <button
                      type="button"
                      onClick={() => onMediaChange(resetCustomLogo())}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Bawaan
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  PNG/JPG/WEBP, otomatis dikompresi (maks. 360×360 px).
                </p>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Background Aplikasi */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">
              Gambar Background Aplikasi
            </p>
            <div className="flex items-start gap-4">
              <div className="w-28 h-20 border border-slate-200 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                {media.backgroundDataUrl ? (
                  <img
                    src={media.backgroundDataUrl}
                    alt="Pratinjau Background"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => bgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Unggah Background
                  </button>
                  {media.isCustomBackground && (
                    <button
                      type="button"
                      onClick={() => onMediaChange(resetCustomBackground())}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Bawaan
                    </button>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.showBackground}
                    onChange={(e) => {
                      const next = { ...form, showBackground: e.target.checked };
                      setForm(next);
                      void onUpdateSettings(next);
                    }}
                    className="rounded border-slate-300"
                  />
                  Tampilkan gambar latar tipis di area kerja
                </label>

                {form.showBackground && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span>Opasitas:</span>
                    <input
                      type="range"
                      min={0.03}
                      max={0.25}
                      step={0.01}
                      value={form.backgroundOpacity}
                      onChange={(e) =>
                        setForm({ ...form, backgroundOpacity: Number(e.target.value) })
                      }
                      onMouseUp={() => void onUpdateSettings(form)}
                      onTouchEnd={() => void onUpdateSettings(form)}
                      className="w-28"
                    />
                    <span className="font-mono tabular-nums">
                      {Math.round(form.backgroundOpacity * 100)}%
                    </span>
                  </div>
                )}

                <input
                  ref={bgInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleBgUpload}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Gambar Halaman Login */}
          <div className="md:col-span-2 pt-5 border-t border-slate-100 space-y-3">
            <p className="text-xs font-semibold text-slate-800">
              Gambar Halaman Login
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-full sm:w-48 h-28 border border-slate-200 rounded-lg bg-navy-950 overflow-hidden shrink-0 relative flex items-center justify-center">
                {media.loginImageDataUrl ? (
                  <>
                    <img
                      src={media.loginImageDataUrl}
                      alt="Pratinjau Gambar Halaman Login"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-navy-950/75 via-navy-950/25 to-transparent" />
                  </>
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => loginImgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Unggah Gambar Login
                  </button>
                  {media.isCustomLoginImage && (
                    <button
                      type="button"
                      onClick={() => {
                        onMediaChange(resetCustomLoginImage());
                        showMediaNotice('Gambar halaman login dikembalikan ke bawaan.');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Bawaan
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Ditampilkan pada panel kiri halaman login admin. Disarankan foto kampus
                  lanskap (PNG/JPG/WEBP, otomatis dikompresi maks. 1600×1080 px).
                </p>
                <input
                  ref={loginImgInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLoginImgUpload}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Video Opening Aplikasi */}
          <div className="md:col-span-2 pt-5 border-t border-slate-100 space-y-3">
            <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-[#6d5ce7]" />
              Video Opening Aplikasi (Q-SIPESMANJA)
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-full sm:w-48 h-28 border border-slate-200 rounded-lg bg-[#040a1c] overflow-hidden shrink-0 flex items-center justify-center">
                <video
                  src={OPENING_VIDEO_URL}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-2.5 flex-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openingEnabled}
                    onChange={(e) => onToggleOpeningEnabled(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Putar video opening Q-SIPESMANJA secara otomatis saat aplikasi dibuka
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onReplayOpening}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-md cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Putar Opening Sekarang
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Intro diputar otomatis saat halaman aplikasi dimuat dan dilengkapi tombol lewati serta kontrol suara.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Notifikasi Suara Manusia, Alarm Batas Waktu & Kunci Hari Libur */}
      <section className="bento-card p-6 space-y-5">
        <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#6d5ce7]" />
              Notifikasi Suara, Alarm &amp; Kunci Hari Libur
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur suara manusia bahasa Indonesia untuk absensi, login/logout, alarm batas
              waktu, dan penguncian scanner otomatis pada hari libur.
            </p>
          </div>
          <button
            type="button"
            onClick={stopAllAudio}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            Hentikan Suara
          </button>
        </div>

        {/* Toggle rows */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={soundSettings.soundEnabled}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  soundEnabled: e.target.checked,
                })
              }
              className="mt-1 rounded border-slate-300"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Aktifkan Nada &amp; Suara Notifikasi
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Sakelar utama untuk seluruh nada bunyi, alarm, dan suara absensi/login/logout.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              disabled={!soundSettings.soundEnabled}
              checked={soundSettings.voiceEnabled}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  voiceEnabled: e.target.checked,
                })
              }
              className="mt-1 rounded border-slate-300"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Aktifkan Suara Manusia (Bahasa Indonesia)
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Membacakan status absensi (berhasil, terlambat, gagal), login, logout, dan alarm.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={soundSettings.alarmEnabled}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  alarmEnabled: e.target.checked,
                })
              }
              className="mt-1 rounded border-slate-300"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-[#6d5ce7]" />
                Alarm Batas Waktu Absensi
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Peringatan {alarmSchedule.warningTime} WIB · Berakhir{' '}
                {alarmSchedule.deadlineTime} WIB (hari masuk)
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-rose-200/80 bg-rose-50/60 cursor-pointer">
            <input
              type="checkbox"
              checked={soundSettings.lockScannerOnHoliday}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  lockScannerOnHoliday: e.target.checked,
                })
              }
              className="mt-1 rounded border-slate-300"
            />
            <div>
              <p className="text-xs font-semibold text-rose-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-rose-700" />
                Kunci Scanner Otomatis pada Hari Libur
              </p>
              <p className="text-[11px] text-rose-800/80 mt-0.5">
                Menonaktifkan kamera &amp; scanner USB saat Sabtu, Minggu, atau rentang libur
                sekolah. Terbuka otomatis saat hari masuk.
              </p>
            </div>
          </label>
        </div>

        {/* Alarm Timing & Voice Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Peringatan Sebelum Berakhir (Menit)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={soundSettings.warningMinutesBefore}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  warningMinutesBefore: Math.min(
                    60,
                    Math.max(1, Number(e.target.value) || 10)
                  ),
                })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Acuan Waktu Alarm Berakhir
            </label>
            <select
              value={soundSettings.useEntryTimeAsDeadline ? 'entry' : 'custom'}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  useEntryTimeAsDeadline: e.target.value === 'entry',
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
            >
              <option value="entry">Ikuti Jam Masuk ({settings.entryTime} WIB)</option>
              <option value="custom">Atur Jam Khusus</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jam Khusus Berakhir (WIB)
            </label>
            <input
              type="time"
              disabled={soundSettings.useEntryTimeAsDeadline}
              value={
                soundSettings.useEntryTimeAsDeadline
                  ? settings.entryTime
                  : soundSettings.customDeadlineTime
              }
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  customDeadlineTime: e.target.value,
                })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Pilihan Suara Perangkat
            </label>
            <select
              value={soundSettings.voiceURI}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  voiceURI: e.target.value,
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-navy-800 focus:outline-none"
            >
              <option value="">Otomatis (Prioritas Bahasa Indonesia)</option>
              {voices
                .slice()
                .sort((a, b) => {
                  const aId = a.lang.toLowerCase().startsWith('id') ? 0 : 1;
                  const bId = b.lang.toLowerCase().startsWith('id') ? 0 : 1;
                  return aId - bId || a.name.localeCompare(b.name);
                })
                .map((v, idx) => (
                  <option key={`${v.voiceURI}__${v.lang}__${idx}`} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Volume Suara ({Math.round(soundSettings.volume * 100)}%)
            </label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={soundSettings.volume}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  volume: Number(e.target.value),
                })
              }
              className="w-full mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kecepatan Bicara ({soundSettings.speechRate.toFixed(2)}x)
            </label>
            <input
              type="range"
              min={0.75}
              max={1.25}
              step={0.05}
              value={soundSettings.speechRate}
              onChange={(e) =>
                onSoundSettingsChange({
                  ...soundSettings,
                  speechRate: Number(e.target.value),
                })
              }
              className="w-full mt-2"
            />
          </div>
        </div>

        {/* Interactive Test Buttons */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <p className="text-xs font-semibold text-slate-800">
            Uji Coba Alarm &amp; Notifikasi Suara
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onPreviewAlarm('warning')}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#facc15] hover:bg-[#eab308] text-[#181a20] cursor-pointer"
            >
              Alarm Hampir Berakhir
            </button>
            <button
              type="button"
              onClick={() => onPreviewAlarm('ended')}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
            >
              Alarm Waktu Berakhir
            </button>
            <button
              type="button"
              onClick={() =>
                announceScanSuccess('Aditya Pratama', 'X-1', soundSettings)
              }
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-100 hover:bg-emerald-200 text-emerald-900 cursor-pointer"
            >
              Absen Berhasil
            </button>
            <button
              type="button"
              onClick={() =>
                announceScanLate('Dimas Arya', 'XI-IPA-1', 12, soundSettings)
              }
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-amber-100 hover:bg-amber-200 text-amber-900 cursor-pointer"
            >
              Absen Terlambat
            </button>
            <button
              type="button"
              onClick={() => announceScanDuplicate('Aulia Rahmawati', soundSettings)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
            >
              Absen Ganda
            </button>
            <button
              type="button"
              onClick={() => announceScanError(soundSettings)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-red-100 hover:bg-red-200 text-red-900 cursor-pointer"
            >
              Absen Gagal
            </button>
            <button
              type="button"
              onClick={() => announceLoginSuccess('Admin Sekolah', soundSettings)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-indigo-100 hover:bg-indigo-200 text-indigo-900 cursor-pointer"
            >
              Suara Login
            </button>
            <button
              type="button"
              onClick={() => announceLogout(soundSettings)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
            >
              Suara Logout
            </button>
            <button
              type="button"
              onClick={() =>
                announceHolidayBlocked('Libur Akhir Pekan', soundSettings)
              }
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-rose-100 hover:bg-rose-200 text-rose-900 cursor-pointer"
            >
              Info Hari Libur
            </button>
          </div>
        </div>
      </section>

      {/* 5. Admin Access Management (Bootstrap Admin Only) */}
      {isBootstrappedAdmin && (
        <section className="bento-card p-6 space-y-5">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              Hak Akses Admin &amp; Operator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambahkan UID Firebase staf tata usaha, operator piket, atau wakil kepala sekolah.
              Operator hanya mengakses menu <strong>Dashboard</strong>, <strong>Scanner QR</strong>,
              dan <strong>Live Report</strong>; Admin memiliki akses penuh.
            </p>
          </div>

          {adminError && (
            <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md p-3">
              {adminError}
            </div>
          )}

          <form
            onSubmit={handleAddAdmin}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                UID Firebase
              </label>
              <input
                type="text"
                required
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Salin dari layar login"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-navy-800 focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Google
              </label>
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="operator@sekolah.sch.id"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-navy-800 focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama
              </label>
              <input
                type="text"
                required
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Nama staf"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-navy-800 focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Peran
              </label>
              <select
                value={newAdminRole}
                onChange={(e) =>
                  setNewAdminRole(e.target.value as 'admin' | 'operator')
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-navy-800 focus:outline-none"
              >
                <option value="operator">Operator</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={savingAdmin}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>
          </form>

          {admins.length > 0 && (
            <div className="divide-y divide-slate-100 border-t border-slate-200">
              {admins.map((a) => (
                <div
                  key={a.uid}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {a.displayName} · <span className="font-normal text-slate-600">{a.email}</span>
                    </p>
                    <p className="font-mono text-slate-500">
                      {a.uid} ·{' '}
                      <span className="font-sans font-semibold text-slate-700">
                        {a.role === 'operator'
                          ? 'Operator (Dashboard, Scanner QR, Live Report)'
                          : 'Admin (Akses Penuh)'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Ubah peran ${a.displayName}`}
                      value={a.role}
                      onChange={(e) =>
                        void handleChangeAdminRole(
                          a.uid,
                          e.target.value as 'admin' | 'operator'
                        )
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-navy-800 focus:outline-none"
                    >
                      <option value="operator">Operator</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAdmin(a.uid)}
                      title="Hapus akses staf"
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
