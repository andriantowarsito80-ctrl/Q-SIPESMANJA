import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ClipboardCheck,
  IdCard,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  Table2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './firebase';
import {
  DEFAULT_SCHOOL_SETTINGS,
  type AttendanceRecord,
  type Holiday,
  type HomeroomOverride,
  type MediaConfig,
  type NavPage,
  type ScanFeedback,
  type ScanSource,
  type SchoolSettings,
  type Student,
} from './types';
import {
  fetchMonthlyAttendance,
  fetchMonthlyOverrides,
  recordQrAttendance,
  saveSchoolSettings,
  seedSampleStudents,
} from './services/attendanceService';
import { useGlobalUsbScanner } from './hooks/useGlobalUsbScanner';
import { useAttendanceAlarm } from './hooks/useAttendanceAlarm';
import {
  announceHolidayBlocked,
  announceLoginSuccess,
  announceLogout,
  announceScanDuplicate,
  announceScanError,
  announceScanLate,
  announceScanSuccess,
  loadSoundSettings,
  saveSoundSettings,
  stopAllAudio,
  type SoundAlarmSettings,
} from './utils/audioNotifier';
import {
  loadMediaConfig,
  loadOpeningEnabled,
  saveOpeningEnabled,
} from './utils/mediaStorage';
import { getHolidayLockStatus, getWibSnapshot } from './utils/timeWib';
import { LoginScreen } from './components/LoginScreen';
import { OpeningSplash } from './components/OpeningSplash';
import { ScanToast } from './components/ScanToast';
import { AlarmBanner } from './components/AlarmBanner';
import { DashboardPage } from './pages/DashboardPage';
import { StudentsPage } from './pages/StudentsPage';
import { LiveReportPage } from './pages/LiveReportPage';
import { RekapScannerPage } from './pages/RekapScannerPage';
import { RekapWaliKelasPage } from './pages/RekapWaliKelasPage';
import { KedisiplinanPage } from './pages/KedisiplinanPage';
import { ScannerPage } from './pages/ScannerPage';
import { PengaturanPage } from './pages/PengaturanPage';
import { CetakKartuPage } from './pages/CetakKartuPage';
import { AbsenManualPage } from './pages/AbsenManualPage';

interface NavItem {
  id: NavPage;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  chipBg: string;
  chipActiveBg: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    Icon: LayoutDashboard,
    chipBg: 'bg-[#D0E2D9] text-[#3F6B5D]',
    chipActiveBg: 'bg-[#5B8E7D] text-white',
  },
  {
    id: 'scanner',
    label: 'Scanner QR',
    Icon: QrCode,
    chipBg: 'bg-[#CDE4E0] text-[#3A726B]',
    chipActiveBg: 'bg-[#64A69E] text-white',
  },
  {
    id: 'live-report',
    label: 'Live Report',
    Icon: Radio,
    chipBg: 'bg-[#FADFD6] text-[#C65B3D]',
    chipActiveBg: 'bg-[#EE8A6A] text-white',
  },
  {
    id: 'absen-manual',
    label: 'Absen Manual',
    Icon: UserCheck,
    chipBg: 'bg-[#FCECC8] text-[#9A6914]',
    chipActiveBg: 'bg-[#EBB352] text-white',
  },
  {
    id: 'students',
    label: 'Data Siswa',
    Icon: Users,
    chipBg: 'bg-[#D7E4F0] text-[#45678C]',
    chipActiveBg: 'bg-[#769AC1] text-white',
  },
  {
    id: 'kartu-qr',
    label: 'Cetak Kartu QR',
    Icon: IdCard,
    chipBg: 'bg-[#F9DADA] text-[#B34F4F]',
    chipActiveBg: 'bg-[#E58A8A] text-white',
  },
  {
    id: 'rekap-scanner',
    label: 'Rekap QR',
    Icon: Table2,
    chipBg: 'bg-[#DCE7D9] text-[#4B6B47]',
    chipActiveBg: 'bg-[#779A73] text-white',
  },
  {
    id: 'rekap-walikelas',
    label: 'Wali Kelas',
    Icon: ClipboardCheck,
    chipBg: 'bg-[#D6E5EA] text-[#3E6470]',
    chipActiveBg: 'bg-[#678F9C] text-white',
  },
  {
    id: 'kedisiplinan',
    label: 'Kedisiplinan',
    Icon: ShieldAlert,
    chipBg: 'bg-[#F6DFD2] text-[#A2512F]',
    chipActiveBg: 'bg-[#D9825B] text-white',
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    Icon: Settings,
    chipBg: 'bg-[#D3DDD9] text-[#3D524A]',
    chipActiveBg: 'bg-[#5C736B] text-white',
  },
];

const OPERATOR_ALLOWED_PAGES: NavPage[] = ['dashboard', 'scanner', 'live-report'];

export default function App() {
  const initialWib = useMemo(() => getWibSnapshot(new Date()), []);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<'admin' | 'operator' | null>(null);
  const [checkingRole, setCheckingRole] = useState(false);
  const isAuthorized = userRole !== null;
  const isOperator = userRole === 'operator';

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [media, setMedia] = useState<MediaConfig>(() => loadMediaConfig());
  const [openingEnabled, setOpeningEnabled] = useState<boolean>(() =>
    loadOpeningEnabled()
  );
  const [showOpening, setShowOpening] = useState<boolean>(() =>
    loadOpeningEnabled()
  );
  const showOpeningRef = useRef(showOpening);
  showOpeningRef.current = showOpening;
  const [soundSettings, setSoundSettings] = useState<SoundAlarmSettings>(() =>
    loadSoundSettings()
  );
  const soundSettingsRef = useRef(soundSettings);
  soundSettingsRef.current = soundSettings;
  const announcedLoginUidRef = useRef<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord[]>([]);
  const [monthAttendance, setMonthAttendance] = useState<AttendanceRecord[]>([]);
  const [monthOverrides, setMonthOverrides] = useState<HomeroomOverride[]>([]);

  const [loadingCore, setLoadingCore] = useState(true);
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [todayDateWib, setTodayDateWib] = useState(initialWib.dateWib);
  const [selectedDate, setSelectedDate] = useState(initialWib.dateWib);
  const [selectedYear, setSelectedYear] = useState(initialWib.year);
  const [selectedMonth, setSelectedMonth] = useState(initialWib.month);

  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);
  const [headerClockWib, setHeaderClockWib] = useState(initialWib.timeWib);

  // Close quick search popover on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Startup connectivity verification
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Keep header WIB clock and todayDateWib synced
  useEffect(() => {
    const id = window.setInterval(() => {
      const snap = getWibSnapshot(new Date());
      setHeaderClockWib(snap.timeWib);
      setTodayDateWib((prev) => (prev === snap.dateWib ? prev : snap.dateWib));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Firebase auth observer & admin authorization verification
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser || !nextUser.emailVerified) {
        setUserRole(null);
        setActivePage('dashboard');
        setMobileMenuOpen(false);
        setQuickSearch('');
        setSearchFocused(false);
        setCheckingRole(false);
        setAuthReady(true);
        return;
      }

      if (nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        setUserRole('admin');
        setCheckingRole(false);
        setAuthReady(true);
        if (!showOpeningRef.current && announcedLoginUidRef.current !== nextUser.uid) {
          announcedLoginUidRef.current = nextUser.uid;
          setActivePage('dashboard');
          announceLoginSuccess(
            nextUser.displayName || 'Admin',
            soundSettingsRef.current
          );
        }
        return;
      }

      setCheckingRole(true);
      try {
        const adminDoc = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminDoc.exists()) {
          const data = adminDoc.data() as { role?: string } | undefined;
          const resolvedRole: 'admin' | 'operator' =
            data?.role === 'admin' ? 'admin' : 'operator';
          setUserRole(resolvedRole);
          if (
            !showOpeningRef.current &&
            announcedLoginUidRef.current !== nextUser.uid
          ) {
            announcedLoginUidRef.current = nextUser.uid;
            setActivePage('dashboard');
            announceLoginSuccess(
              nextUser.displayName || (resolvedRole === 'operator' ? 'Operator' : 'Admin'),
              soundSettingsRef.current
            );
          }
        } else {
          setUserRole(null);
        }
      } catch {
        setUserRole(null);
      } finally {
        setCheckingRole(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Announce welcome audio cleanly after opening splash closes
  useEffect(() => {
    if (
      !showOpening &&
      authReady &&
      isAuthorized &&
      user &&
      announcedLoginUidRef.current !== user.uid
    ) {
      announcedLoginUidRef.current = user.uid;
      announceLoginSuccess(
        user.displayName || (isOperator ? 'Operator' : 'Admin'),
        soundSettingsRef.current
      );
    }
  }, [showOpening, authReady, isAuthorized, isOperator, user]);

  // Keep operator strictly on allowed views
  useEffect(() => {
    if (isOperator && !OPERATOR_ALLOWED_PAGES.includes(activePage)) {
      setActivePage('dashboard');
    }
  }, [isOperator, activePage]);

  const isBootstrappedAdmin = Boolean(
    user?.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  // Core live subscriptions (strictly gated on authReady && isAuthorized)
  useEffect(() => {
    if (!authReady || !isAuthorized || !user) return;
    setLoadingCore(true);

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'school'),
      (snap) => {
        const nextSettings = snap.exists()
          ? {
              ...DEFAULT_SCHOOL_SETTINGS,
              ...(snap.data() as Partial<SchoolSettings>),
            }
          : DEFAULT_SCHOOL_SETTINGS;
        setSettings(nextSettings);
        try {
          window.localStorage.setItem(
            'qsipesmanja_public_profile',
            JSON.stringify({
              schoolName: nextSettings.schoolName,
              regency: nextSettings.regency,
              npsn: nextSettings.npsn,
              status: nextSettings.status,
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/school')
    );

    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), limit(2000)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Student, 'id'>),
        }));
        setStudents(list);
        setLoadingCore(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    );

    const unsubHolidays = onSnapshot(
      query(collection(db, 'holidays'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Holiday, 'id'>),
        }));
        setHolidays(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
    );

    const unsubToday = onSnapshot(
      query(
        collection(db, 'attendance'),
        where('dateWib', '==', todayDateWib),
        limit(2000)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }));
        setTodayAttendance(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `attendance/${todayDateWib}`)
    );

    return () => {
      unsubSettings();
      unsubStudents();
      unsubHolidays();
      unsubToday();
    };
  }, [authReady, isAuthorized, user?.uid, todayDateWib]);

  // Selected month key for Rekap / Kedisiplinan / historical dates
  const activeMonthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const loadMonthData = useCallback(
    async (monthKey: string) => {
      if (!authReady || !isAuthorized || !user) return;
      setLoadingMonth(true);
      try {
        const [att, ov] = await Promise.all([
          fetchMonthlyAttendance(monthKey),
          userRole === 'admin' ? fetchMonthlyOverrides(monthKey) : Promise.resolve([]),
        ]);
        setMonthAttendance(att);
        setMonthOverrides(ov);
      } finally {
        setLoadingMonth(false);
      }
    },
    [authReady, isAuthorized, userRole, user]
  );

  useEffect(() => {
    void loadMonthData(activeMonthKey);
  }, [activeMonthKey, loadMonthData]);

  // Merge live todayAttendance into monthAttendance when viewing current month
  const effectiveMonthAttendance = useMemo(() => {
    const todayMonthKey = todayDateWib.slice(0, 7);
    if (activeMonthKey !== todayMonthKey) return monthAttendance;
    const withoutToday = monthAttendance.filter((r) => r.dateWib !== todayDateWib);
    return [...withoutToday, ...todayAttendance];
  }, [activeMonthKey, todayDateWib, monthAttendance, todayAttendance]);

  const handleSelectedDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    const [y, m] = nextDate.split('-').map(Number);
    if (y && m && (y !== selectedYear || m !== selectedMonth)) {
      setSelectedYear(y);
      setSelectedMonth(m);
    }
  };

  const handleMonthChange = (year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  };

  const handleUpdateSettings = async (next: SchoolSettings) => {
    await saveSchoolSettings(next);
    setSettings(next);
    try {
      window.localStorage.setItem(
        'qsipesmanja_public_profile',
        JSON.stringify({
          schoolName: next.schoolName,
          regency: next.regency,
          npsn: next.npsn,
          status: next.status,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleSoundSettingsChange = (next: SoundAlarmSettings) => {
    const saved = saveSoundSettings(next);
    setSoundSettings(saved);
    if (!saved.soundEnabled) {
      stopAllAudio();
    }
  };

  const handleLogout = async () => {
    announcedLoginUidRef.current = null;
    setActivePage('dashboard');
    setMobileMenuOpen(false);
    setQuickSearch('');
    setSearchFocused(false);
    announceLogout(soundSettingsRef.current);
    // Allow brief confirmation chime to begin before switching view
    await new Promise((resolve) => window.setTimeout(resolve, 420));
    await signOut(auth);
  };

  const todayHolidayLock = useMemo(
    () =>
      getHolidayLockStatus(
        todayDateWib,
        holidays,
        soundSettings.lockScannerOnHoliday
      ),
    [todayDateWib, holidays, soundSettings.lockScannerOnHoliday]
  );

  const {
    activeAlarm,
    dismissAlarm,
    deadlineTime,
    warningTime,
    triggerPreviewAlarm,
  } = useAttendanceAlarm({
    enabled: authReady && isAuthorized,
    isHoliday: Boolean(todayHolidayLock.reason && soundSettings.lockScannerOnHoliday),
    entryTime: settings.entryTime,
    soundSettings,
  });

  const handleSeedSampleStudents = async () => {
    const existingIds = new Set(students.map((s) => s.id));
    await seedSampleStudents(existingIds);
  };

  const handleProcessScan = useCallback(
    async (rawCode: string, source: ScanSource) => {
      if (!isAuthorized || !user) return;
      const id = Date.now();

      // Block scanning automatically on weekends / configured school holidays
      if (todayHolidayLock.isLocked) {
        const reason = todayHolidayLock.reason ?? 'Hari Libur';
        announceHolidayBlocked(reason, soundSettingsRef.current);
        setScanFeedback({
          id,
          type: 'error',
          title: 'Hari Libur — Absensi Ditutup',
          message: `Tidak ada absensi siswa hari ini (${reason}). Scanner dikunci otomatis hingga hari masuk berikutnya.`,
          source,
        });
        return;
      }

      try {
        const result = await recordQrAttendance(
          rawCode,
          students,
          settings.entryTime,
          source
        );

        if (result.status === 'recorded') {
          if (result.isLate) {
            announceScanLate(
              result.record.studentName,
              result.record.className,
              result.lateMinutes,
              soundSettingsRef.current
            );
            setScanFeedback({
              id,
              type: 'late',
              title: 'Datang Terlambat (DT)',
              message: `Terlambat ${result.lateMinutes} menit dari jam masuk ${settings.entryTime} WIB.`,
              studentName: result.record.studentName,
              nis: result.record.nis,
              className: result.record.className,
              timeWib: result.record.timeWib,
              lateMinutes: result.lateMinutes,
              source,
            });
          } else {
            announceScanSuccess(
              result.record.studentName,
              result.record.className,
              soundSettingsRef.current
            );
            setScanFeedback({
              id,
              type: 'success',
              title: 'Hadir Tepat Waktu (H)',
              message: 'Kehadiran berhasil dicatat pada sistem.',
              studentName: result.record.studentName,
              nis: result.record.nis,
              className: result.record.className,
              timeWib: result.record.timeWib,
              source,
            });
          }
        } else if (result.status === 'duplicate') {
          announceScanDuplicate(result.student.name, soundSettingsRef.current);
          setScanFeedback({
            id,
            type: 'duplicate',
            title: 'Absensi Ganda Ditolak',
            message: `Siswa sudah melakukan scan hari ini pada pukul ${result.existingTimeWib} WIB.`,
            studentName: result.student.name,
            nis: result.student.nis,
            className: result.student.className,
            timeWib: result.existingTimeWib,
            source,
          });
        } else {
          announceScanError(soundSettingsRef.current);
          setScanFeedback({
            id,
            type: 'error',
            title: 'QR Code Tidak Terdaftar',
            message: `Kode "${result.rawCode}" tidak ditemukan di database siswa.`,
            source,
          });
        }
      } catch {
        announceScanError(soundSettingsRef.current);
        setScanFeedback({
          id,
          type: 'error',
          title: 'Absensi Gagal',
          message: 'Terjadi kendala saat menyimpan data absensi. Silakan coba lagi.',
          source,
        });
      }
    },
    [isAuthorized, user, students, settings.entryTime, todayHolidayLock]
  );

  // Global USB QR Scanner listener active on EVERY page once signed in
  useGlobalUsbScanner({
    enabled: authReady && isAuthorized,
    onScan: (code) => {
      void handleProcessScan(code, 'usb');
    },
  });

  const visibleNavItems = useMemo(
    () =>
      isOperator
        ? NAV_ITEMS.filter((item) => OPERATOR_ALLOWED_PAGES.includes(item.id))
        : NAV_ITEMS,
    [isOperator]
  );

  const quickSearchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return students
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q) ||
          s.qrCode.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [quickSearch, students]);

  if (showOpening) {
    return <OpeningSplash onFinish={() => setShowOpening(false)} />;
  }

  if (!authReady || checkingRole) {
    return (
      <div className="min-h-screen bg-[#faf5eb] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 border-2 border-[#64A69E] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-[#6B5B4E]">
            Memuat portal absensi SMA Negeri 1 Majalaya…
          </p>
        </div>
      </div>
    );
  }

  if (!user || !isAuthorized) {
    return (
      <LoginScreen
        unauthorizedUser={user}
        logoUrl={media.logoDataUrl}
        loginImageUrl={media.loginImageDataUrl}
        schoolName={settings.schoolName}
        regency={settings.regency}
        npsn={settings.npsn}
        status={settings.status}
      />
    );
  }

  const navigateTo = (page: NavPage) => {
    if (isOperator && !OPERATOR_ALLOWED_PAGES.includes(page)) {
      setActivePage('dashboard');
    } else {
      setActivePage(page);
    }
    setMobileMenuOpen(false);
  };

  const firstName = (user.displayName || (isOperator ? 'Operator' : 'Admin')).split(' ')[0];
  const effectivePage: NavPage =
    isOperator && !OPERATOR_ALLOWED_PAGES.includes(activePage)
      ? 'dashboard'
      : activePage;
  const activeNavMeta =
    visibleNavItems.find((item) => item.id === effectivePage) ?? visibleNavItems[0];

  return (
    <div className="min-h-screen bg-[#faf5eb] text-[#2b211b] flex relative">
      {/* Global Scan Toast */}
      <ScanToast feedback={scanFeedback} onDismiss={() => setScanFeedback(null)} />

      {/* Optional subtle custom background image configured in Pengaturan */}
      {settings.showBackground && media.backgroundDataUrl && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <img
            src={media.backgroundDataUrl}
            alt=""
            referrerPolicy="no-referrer"
            style={{ opacity: settings.backgroundOpacity }}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Left Fixed Sage Clay Sidebar (Desktop) */}
      <aside className="no-print hidden lg:flex w-64 shrink-0 flex-col justify-between clay-sidebar rounded-[28px] my-4 ml-4 p-4 sticky top-4 h-[calc(100vh-2rem)] z-20">
        {/* Brand Avatar & Greeting */}
        <div className="flex flex-col items-center text-center pt-1 pb-3 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="w-20 h-20 rounded-full bg-[#fffdf8] p-1.5 border-4 border-white/90 shadow-md overflow-hidden flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.03]"
          >
            <img
              src={media.logoDataUrl}
              alt={`Logo Q-SIPESMANJA ${settings.schoolName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-full"
            />
          </button>
          <p className="mt-2.5 font-display font-bold text-base text-[#2b211b] leading-tight">
            Halo, {firstName}!
          </p>
          <p className="text-[11px] font-medium text-[#5c665b] mt-0.5 truncate max-w-full px-2">
            Q-SIPESMANJA · {isOperator ? 'Operator' : 'Administrator'}
          </p>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Navigasi utama"
          className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 my-1"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.Icon;
            const active = effectivePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-[13px] font-semibold rounded-2xl transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'clay-pill-active text-[#2b211b]'
                    : 'text-[#4e594d] hover:bg-white/45 hover:text-[#2b211b]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-xl clay-icon-badge flex items-center justify-center shrink-0 transition-colors ${
                      active ? item.chipActiveBg : item.chipBg
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'live-report' && todayAttendance.length > 0 && (
                  <span className="text-[10px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-full bg-[#EE8A6A] text-white shrink-0">
                    {todayAttendance.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Highlighted Scanner / Kartu Card (echoing Go Premium card) */}
        <div className="clay-surface-peach rounded-[22px] p-3.5 text-center space-y-2.5 mt-3 shrink-0">
          <div className="w-9 h-9 rounded-2xl bg-[#f5c15d] text-white clay-icon-badge flex items-center justify-center mx-auto">
            <QrCode className="w-4 h-4" />
          </div>
          <div>
            <p className="font-display font-bold text-xs text-[#2b211b]">
              {todayHolidayLock.isLocked ? 'Scanner Terkunci' : 'Scanner QR Aktif'}
            </p>
            <p className="text-[11px] text-[#755a4a] leading-snug mt-0.5">
              {todayHolidayLock.isLocked
                ? todayHolidayLock.reason || 'Hari libur sekolah'
                : 'Scan kamera & USB otomatis siap'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('scanner')}
            className="w-full py-2 px-3 rounded-full clay-btn-coral text-xs font-bold transition-transform active:scale-[0.98] cursor-pointer"
          >
            {todayHolidayLock.isLocked ? 'Lihat Status' : 'Buka Scanner'}
          </button>
        </div>
      </aside>

      {/* Right Main Content Pane */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* Compact Top Header Bar */}
        <header className="no-print sticky top-0 z-30 bg-[#faf5eb]/90 backdrop-blur-md">
          <div className="max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-7 py-4 flex items-center justify-between gap-3">
            {/* Left: Mobile Drawer Trigger + Active Page Title */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="lg:hidden w-10 h-10 rounded-full clay-input flex items-center justify-center text-[#2b211b] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#2b211b] truncate">
                {activeNavMeta.label}
              </h1>
            </div>

            {/* Center/Right: Pill Search Input + Clock + Sound + Logout */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div ref={searchWrapRef} className="relative hidden md:block w-72 lg:w-80">
                <Search className="w-4 h-4 text-[#8c7b6b] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={quickSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Cari nama, NIS, kelas, atau QR…"
                  className="w-full rounded-full clay-input pl-10 pr-9 py-2 text-xs text-[#2b211b] placeholder:text-[#9c8c7c] focus:outline-none focus:ring-2 focus:ring-[#64A69E]/30 transition-all"
                />
                {quickSearch && (
                  <button
                    type="button"
                    onClick={() => setQuickSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c7b6b] hover:text-[#2b211b] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {searchFocused && quickSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 mt-2 bg-[#fffdf9] border border-[#e5d9c8] rounded-2xl shadow-lg overflow-hidden z-40">
                    {quickSearchMatches.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-[#756556]">
                        {isOperator
                          ? 'Siswa tidak ditemukan. Coba kata kunci nama, NIS, atau kelas lain.'
                          : 'Siswa tidak ditemukan. Coba kata kunci lain atau buka menu Data Siswa.'}
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#f1e9dc]">
                        {quickSearchMatches.map((s) => {
                          const alreadyScanned = todayAttendance.some(
                            (a) => a.studentId === s.id
                          );
                          return (
                            <li
                              key={s.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#faf5eb] text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#2b211b] truncate">
                                  {s.name}
                                </p>
                                <p className="text-[#756556] font-mono tabular-nums text-[11px]">
                                  NIS {s.nis} · {s.className}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {alreadyScanned ? (
                                  <span className="text-[#4a8378] font-semibold text-[11px]">
                                    Sudah Scan
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void handleProcessScan(s.qrCode, 'manual_test');
                                      setQuickSearch('');
                                      setSearchFocused(false);
                                    }}
                                    className="px-2.5 py-1 rounded-full clay-btn-coral text-[11px] font-semibold cursor-pointer"
                                  >
                                    Catat Hadir
                                  </button>
                                )}
                                {!isOperator && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSearchFocused(false);
                                      navigateTo('students');
                                    }}
                                    className="px-2 py-1 rounded-full bg-[#efe7d8] hover:bg-[#e4d9c5] text-[#2b211b] text-[11px] font-medium cursor-pointer"
                                  >
                                    Detail
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <span className="hidden sm:inline-flex items-center px-3 py-2 rounded-full clay-input text-[11px] font-mono font-semibold tabular-nums text-[#594b3e] whitespace-nowrap">
                {headerClockWib} WIB
              </span>

              <button
                type="button"
                onClick={() =>
                  handleSoundSettingsChange({
                    ...soundSettings,
                    soundEnabled: !soundSettings.soundEnabled,
                  })
                }
                title={
                  soundSettings.soundEnabled
                    ? 'Notifikasi suara aktif (klik untuk bisukan)'
                    : 'Notifikasi suara dibisukan (klik untuk aktifkan)'
                }
                aria-label={
                  soundSettings.soundEnabled
                    ? 'Bisukan notifikasi suara'
                    : 'Aktifkan notifikasi suara'
                }
                className={`relative w-10 h-10 rounded-full clay-input flex items-center justify-center transition-colors cursor-pointer ${
                  soundSettings.soundEnabled
                    ? 'text-[#594b3e] hover:text-[#2b211b]'
                    : 'bg-[#fde4de] text-[#c7543b]'
                }`}
              >
                {soundSettings.soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                {todayAttendance.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-[#EE8A6A] text-white text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">
                    {todayAttendance.length > 99 ? '99+' : todayAttendance.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleLogout()}
                title={`Keluar (${user.email ?? 'Admin'})`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full clay-input text-[#594b3e] hover:text-[#b9422b] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </header>

        {/* Active Attendance Deadline Alarm Banner */}
        <AlarmBanner alarm={activeAlarm} onDismiss={dismissAlarm} />

        {/* Mobile / Tablet Slide-over Menu */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex justify-start">
            <div
              className="fixed inset-0 bg-[#2b211b]/35 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-76 max-w-[84vw] clay-sidebar h-full z-10 flex flex-col">
              <div className="px-5 py-4 border-b border-white/50 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={media.logoDataUrl}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 object-contain rounded-full bg-white p-0.5"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#2b211b] truncate">
                      Q-SIPESMANJA
                    </p>
                    <p className="text-[11px] text-[#5c665b] truncate">
                      {settings.schoolName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="p-1.5 rounded-full hover:bg-white/60 text-[#4e594d] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {visibleNavItems.map((item) => {
                  const Icon = item.Icon;
                  const active = effectivePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-semibold rounded-2xl transition-all cursor-pointer ${
                        active
                          ? 'clay-pill-active text-[#2b211b]'
                          : 'text-[#4e594d] hover:bg-white/50 hover:text-[#2b211b]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          className={`w-7 h-7 rounded-xl clay-icon-badge flex items-center justify-center shrink-0 ${
                            active ? item.chipActiveBg : item.chipBg
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        {item.label}
                      </span>
                      {item.id === 'live-report' && todayAttendance.length > 0 && (
                        <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#EE8A6A] text-white">
                          {todayAttendance.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-white/50 space-y-2">
                <p className="text-xs font-semibold text-[#2b211b] truncate">
                  {user.displayName || (isOperator ? 'Operator Sekolah' : 'Admin Sekolah')}
                </p>
                <p className="text-[11px] text-[#5c665b] truncate">{user.email}</p>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#b9422b] bg-[#fde4de] hover:bg-[#fad5cd] rounded-full cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar Akun
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Container */}
        <main className="relative z-10 flex-1 max-w-[1260px] w-full mx-auto px-4 sm:px-6 lg:px-7 pb-8 pt-1 space-y-5">
          {effectivePage === 'dashboard' && (
            <DashboardPage
              adminName={firstName}
              isOperator={isOperator}
              settings={settings}
              logoUrl={media.logoDataUrl}
              students={students}
              todayAttendance={todayAttendance}
              monthAttendance={effectiveMonthAttendance}
              holidays={holidays}
              todayHolidayLock={todayHolidayLock}
              alarmSchedule={{
                enabled: soundSettings.alarmEnabled,
                warningTime,
                deadlineTime,
              }}
              selectedDate={selectedDate}
              onSelectedDateChange={handleSelectedDateChange}
              onUpdateSettings={handleUpdateSettings}
              onNavigate={navigateTo}
              onSeedSampleStudents={handleSeedSampleStudents}
              loading={loadingCore}
            />
          )}

          {!isOperator && effectivePage === 'students' && (
            <StudentsPage
              students={students}
              settings={settings}
              logoUrl={media.logoDataUrl}
              loading={loadingCore}
              onSeedSampleStudents={handleSeedSampleStudents}
            />
          )}

          {!isOperator && effectivePage === 'kartu-qr' && (
            <CetakKartuPage
              students={students}
              settings={settings}
              logoUrl={media.logoDataUrl}
              loading={loadingCore}
              onNavigate={navigateTo}
            />
          )}

          {effectivePage === 'live-report' && (
            <LiveReportPage
              isOperator={isOperator}
              settings={settings}
              students={students}
              todayDateWib={todayDateWib}
              selectedDate={selectedDate}
              onSelectedDateChange={handleSelectedDateChange}
              todayAttendance={todayAttendance}
              monthAttendance={effectiveMonthAttendance}
              loading={loadingCore || (selectedDate !== todayDateWib && loadingMonth)}
            />
          )}

          {!isOperator && effectivePage === 'absen-manual' && (
            <AbsenManualPage
              settings={settings}
              students={students}
              todayDateWib={todayDateWib}
              selectedDate={selectedDate}
              onSelectedDateChange={handleSelectedDateChange}
              todayAttendance={todayAttendance}
              monthAttendance={effectiveMonthAttendance}
              monthOverrides={monthOverrides}
              holidays={holidays}
              onOverridesChanged={() => loadMonthData(activeMonthKey)}
              onNavigate={navigateTo}
              loading={loadingCore || loadingMonth}
            />
          )}

          {!isOperator && effectivePage === 'rekap-scanner' && (
            <RekapScannerPage
              settings={settings}
              students={students}
              monthAttendance={effectiveMonthAttendance}
              holidays={holidays}
              todayDateWib={todayDateWib}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              loading={loadingCore || loadingMonth}
            />
          )}

          {!isOperator && effectivePage === 'rekap-walikelas' && (
            <RekapWaliKelasPage
              settings={settings}
              students={students}
              monthAttendance={effectiveMonthAttendance}
              monthOverrides={monthOverrides}
              holidays={holidays}
              todayDateWib={todayDateWib}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              onOverridesChanged={() => loadMonthData(activeMonthKey)}
              loading={loadingCore || loadingMonth}
            />
          )}

          {!isOperator && effectivePage === 'kedisiplinan' && (
            <KedisiplinanPage
              settings={settings}
              students={students}
              monthAttendance={effectiveMonthAttendance}
              todayDateWib={todayDateWib}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onMonthChange={handleMonthChange}
              loading={loadingCore || loadingMonth}
            />
          )}

          {effectivePage === 'scanner' && (
            <ScannerPage
              settings={settings}
              students={students}
              todayAttendance={todayAttendance}
              lastFeedback={scanFeedback}
              holidayLock={todayHolidayLock}
              onProcessScan={handleProcessScan}
            />
          )}

          {!isOperator && effectivePage === 'pengaturan' && (
            <PengaturanPage
              settings={settings}
              holidays={holidays}
              media={media}
              openingEnabled={openingEnabled}
              soundSettings={soundSettings}
              alarmSchedule={{ warningTime, deadlineTime }}
              isBootstrappedAdmin={isBootstrappedAdmin}
              onUpdateSettings={handleUpdateSettings}
              onMediaChange={setMedia}
              onToggleOpeningEnabled={(enabled) =>
                setOpeningEnabled(saveOpeningEnabled(enabled))
              }
              onReplayOpening={() => setShowOpening(true)}
              onSoundSettingsChange={handleSoundSettingsChange}
              onPreviewAlarm={triggerPreviewAlarm}
            />
          )}
        </main>
      </div>
    </div>
  );
}
