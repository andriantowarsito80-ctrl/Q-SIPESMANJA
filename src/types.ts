export type NavPage =
  | 'dashboard'
  | 'scanner'
  | 'live-report'
  | 'absen-manual'
  | 'students'
  | 'kartu-qr'
  | 'rekap-scanner'
  | 'rekap-walikelas'
  | 'kedisiplinan'
  | 'pengaturan';

export type QrCardOrientation = 'portrait' | 'landscape';
export type QrCardTheme = 'crimson' | 'navy' | 'violet' | 'emerald';

export type SemesterType = 'Ganjil' | 'Genap';
export type SchoolStatusType = 'Negeri' | 'Swasta';
export type ScanSource = 'usb' | 'camera' | 'manual_test';
export type ScannerStatusCode = 'H' | 'DT' | 'TA' | 'L' | 'FUTURE';
export type HomeroomOverrideCode = 'S' | 'I' | 'A' | 'H';
export type HomeroomDisplayCode = 'H' | 'DT' | 'S' | 'I' | 'A' | 'TA' | 'L' | 'FUTURE';

export interface SchoolSettings {
  schoolName: string;
  regency: string;
  npsn: string;
  status: SchoolStatusType;
  principalName: string;
  principalNip: string;
  semester: SemesterType;
  academicYear: string;
  entryTime: string; // HH:mm WIB
  lateThresholdWarning: number;
  lateThresholdAlert: number;
  showBackground: boolean;
  backgroundOpacity: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolName: 'SMA Negeri 1 Majalaya',
  regency: 'Kabupaten Karawang',
  npsn: '69915810',
  status: 'Negeri',
  principalName: 'H. Ahmad Suryadi, S.Pd., M.Pd.',
  principalNip: '19690412 199503 1 004',
  semester: 'Ganjil',
  academicYear: '2026/2027',
  entryTime: '07:00',
  lateThresholdWarning: 3,
  lateThresholdAlert: 6,
  showBackground: false,
  backgroundOpacity: 0.08,
};

export interface Student {
  id: string;
  nis: string;
  name: string;
  className: string;
  qrCode: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
}

export interface AttendanceRecord {
  id: string; // YYYY-MM-DD__studentId
  studentId: string;
  nis: string;
  studentName: string;
  className: string;
  qrCode: string;
  dateWib: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  timeWib: string; // HH:mm:ss
  scannedAtMs: number;
  source: ScanSource;
  createdAt?: unknown;
  recordedBy?: string;
}

export interface HomeroomOverride {
  id: string; // YYYY-MM-DD__studentId
  studentId: string;
  nis: string;
  dateWib: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  status: HomeroomOverrideCode;
  note: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface Holiday {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  createdAt?: unknown;
  createdBy?: string;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'operator';
  createdAt?: unknown;
}

export interface ScanFeedback {
  id: number;
  type: 'success' | 'late' | 'duplicate' | 'error';
  title: string;
  message: string;
  studentName?: string;
  nis?: string;
  className?: string;
  timeWib?: string;
  lateMinutes?: number;
  source?: ScanSource;
}

export interface MediaConfig {
  logoDataUrl: string;
  backgroundDataUrl: string;
  loginImageDataUrl: string;
  isCustomLogo: boolean;
  isCustomBackground: boolean;
  isCustomLoginImage: boolean;
}
