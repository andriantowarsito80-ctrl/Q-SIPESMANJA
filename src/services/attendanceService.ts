import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminUser,
  AttendanceRecord,
  Holiday,
  HomeroomOverride,
  HomeroomOverrideCode,
  ScanSource,
  SchoolSettings,
  Student,
} from '../types';
import { generateUniqueQrCode, sanitizeStudentId } from '../utils/qrAndExcel';
import { computeScanStatus, getWibSnapshot } from '../utils/timeWib';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk kembali.');
  }
  return uid;
}

export async function saveSchoolSettings(settings: SchoolSettings): Promise<void> {
  const uid = requireUid();
  const ref = doc(db, 'settings', 'school');
  const payload = {
    schoolName: settings.schoolName.trim().slice(0, 120),
    regency: settings.regency.trim().slice(0, 100),
    npsn: settings.npsn.replace(/[^0-9]/g, '').slice(0, 20),
    status: settings.status === 'Swasta' ? 'Swasta' : 'Negeri',
    principalName: settings.principalName.trim().slice(0, 120),
    principalNip: settings.principalNip.trim().slice(0, 40),
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    academicYear: settings.academicYear.trim().slice(0, 20),
    entryTime: settings.entryTime.trim().slice(0, 5),
    lateThresholdWarning: Math.min(30, Math.max(1, Number(settings.lateThresholdWarning) || 3)),
    lateThresholdAlert: Math.min(
      60,
      Math.max(
        Math.min(30, Math.max(1, Number(settings.lateThresholdWarning) || 3)),
        Number(settings.lateThresholdAlert) || 6
      )
    ),
    showBackground: Boolean(settings.showBackground),
    backgroundOpacity: Math.min(0.4, Math.max(0, Number(settings.backgroundOpacity) || 0.08)),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/school');
  }
}

export async function createStudent(input: {
  nis: string;
  name: string;
  className: string;
}): Promise<Student> {
  const uid = requireUid();
  const nis = input.nis.trim().slice(0, 30);
  const name = input.name.trim().slice(0, 120);
  const className = input.className.trim().slice(0, 40);
  const studentId = sanitizeStudentId(nis);

  if (!studentId || nis.length < 2) {
    throw new Error('NIS minimal 2 karakter dan valid.');
  }

  const ref = doc(db, 'students', studentId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error(`Siswa dengan NIS ${nis} sudah terdaftar.`);
    }
    const qrCode = generateUniqueQrCode(nis);
    await setDoc(ref, {
      nis,
      name,
      className,
      qrCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
    });
    return {
      id: studentId,
      nis,
      name,
      className,
      qrCode,
      createdBy: uid,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('sudah terdaftar')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `students/${studentId}`);
  }
}

export async function updateStudent(
  student: Student,
  updates: { nis: string; name: string; className: string; regenerateQr?: boolean }
): Promise<void> {
  requireUid();
  const ref = doc(db, 'students', student.id);
  const nis = updates.nis.trim().slice(0, 30);
  const name = updates.name.trim().slice(0, 120);
  const className = updates.className.trim().slice(0, 40);
  const qrCode = updates.regenerateQr ? generateUniqueQrCode(nis) : student.qrCode;

  try {
    await updateDoc(ref, {
      nis,
      name,
      className,
      qrCode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
  }
}

export async function deleteStudent(studentId: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${studentId}`);
  }
}

export async function bulkImportStudents(
  rows: { nis: string; name: string; className: string }[],
  existingIds: Set<string>
): Promise<{ imported: number; skipped: number }> {
  const uid = requireUid();
  const toInsert = rows.filter((r) => !existingIds.has(sanitizeStudentId(r.nis)));
  const skipped = rows.length - toInsert.length;

  // Firestore writeBatch limit is 500 ops; chunk safely at 400
  const chunkSize = 400;
  try {
    for (let i = 0; i < toInsert.length; i += chunkSize) {
      const slice = toInsert.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of slice) {
        const nis = item.nis.trim().slice(0, 30);
        const studentId = sanitizeStudentId(nis);
        const ref = doc(db, 'students', studentId);
        batch.set(ref, {
          nis,
          name: item.name.trim().slice(0, 120),
          className: item.className.trim().slice(0, 40),
          qrCode: generateUniqueQrCode(nis),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
        });
      }
      await batch.commit();
    }
    return { imported: toInsert.length, skipped };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students (bulk)');
  }
}

export type RecordScanResult =
  | {
      status: 'recorded';
      record: AttendanceRecord;
      isLate: boolean;
      lateMinutes: number;
    }
  | {
      status: 'duplicate';
      student: Student;
      existingTimeWib: string;
    }
  | {
      status: 'not_found';
      rawCode: string;
    };

export async function recordQrAttendance(
  rawCode: string,
  students: Student[],
  entryTime: string,
  source: ScanSource,
  overrideDateAndTime?: { dateWib: string; timeWib: string }
): Promise<RecordScanResult> {
  const uid = requireUid();
  const trimmed = rawCode.trim();
  const upper = trimmed.toUpperCase();

  // Match strictly by qrCode first, or allow exact NIS scan as convenience
  const student = students.find(
    (s) => s.qrCode.toUpperCase() === upper || s.nis.toUpperCase() === upper
  );

  if (!student) {
    return { status: 'not_found', rawCode: trimmed };
  }

  const now = new Date();
  const wib = getWibSnapshot(now);
  const dateWib = overrideDateAndTime?.dateWib ?? wib.dateWib;
  const monthKey = dateWib.slice(0, 7);
  const timeWib = overrideDateAndTime?.timeWib ?? wib.timeWib;
  const recordId = `${dateWib}__${student.id}`;
  const ref = doc(db, 'attendance', recordId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data() as AttendanceRecord;
      return {
        status: 'duplicate',
        student,
        existingTimeWib: data.timeWib,
      };
    }

    const scannedAtMs = now.getTime();
    await setDoc(ref, {
      studentId: student.id,
      nis: student.nis,
      studentName: student.name,
      className: student.className,
      qrCode: student.qrCode,
      dateWib,
      monthKey,
      timeWib,
      scannedAtMs,
      source,
      createdAt: serverTimestamp(),
      recordedBy: uid,
    });

    const calc = computeScanStatus(timeWib, entryTime);
    return {
      status: 'recorded',
      isLate: calc.isLate,
      lateMinutes: calc.lateMinutes,
      record: {
        id: recordId,
        studentId: student.id,
        nis: student.nis,
        studentName: student.name,
        className: student.className,
        qrCode: student.qrCode,
        dateWib,
        monthKey,
        timeWib,
        scannedAtMs,
        source,
        recordedBy: uid,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attendance/${recordId}`);
  }
}

export async function deleteAttendanceRecord(recordId: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'attendance', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `attendance/${recordId}`);
  }
}

export async function saveHomeroomOverride(input: {
  student: Student;
  dateWib: string;
  status: HomeroomOverrideCode;
  note: string;
}): Promise<void> {
  const uid = requireUid();
  const overrideId = `${input.dateWib}__${input.student.id}`;
  const monthKey = input.dateWib.slice(0, 7);
  const ref = doc(db, 'homeroomOverrides', overrideId);
  try {
    await setDoc(ref, {
      studentId: input.student.id,
      nis: input.student.nis,
      dateWib: input.dateWib,
      monthKey,
      status: input.status,
      note: input.note.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `homeroomOverrides/${overrideId}`);
  }
}

export async function clearHomeroomOverride(dateWib: string, studentId: string): Promise<void> {
  requireUid();
  const overrideId = `${dateWib}__${studentId}`;
  try {
    await deleteDoc(doc(db, 'homeroomOverrides', overrideId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `homeroomOverrides/${overrideId}`);
  }
}

export async function saveBulkHomeroomOverrides(input: {
  students: Student[];
  dateWib: string;
  status: HomeroomOverrideCode;
  note: string;
}): Promise<void> {
  const uid = requireUid();
  const monthKey = input.dateWib.slice(0, 7);
  const cleanNote = input.note.trim().slice(0, 200);
  const chunkSize = 400;

  try {
    for (let i = 0; i < input.students.length; i += chunkSize) {
      const slice = input.students.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const s of slice) {
        const overrideId = `${input.dateWib}__${s.id}`;
        batch.set(doc(db, 'homeroomOverrides', overrideId), {
          studentId: s.id,
          nis: s.nis,
          dateWib: input.dateWib,
          monthKey,
          status: input.status,
          note: cleanNote,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'homeroomOverrides (bulk)');
  }
}

export async function clearBulkHomeroomOverrides(
  dateWib: string,
  studentIds: string[]
): Promise<void> {
  requireUid();
  const chunkSize = 400;
  try {
    for (let i = 0; i < studentIds.length; i += chunkSize) {
      const slice = studentIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const sid of slice) {
        batch.delete(doc(db, 'homeroomOverrides', `${dateWib}__${sid}`));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'homeroomOverrides (bulk)');
  }
}

export async function createHoliday(input: {
  title: string;
  startDate: string;
  endDate: string;
}): Promise<void> {
  const uid = requireUid();
  const id = `libur_${input.startDate.replace(/-/g, '')}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'holidays', id), {
      title: input.title.trim().slice(0, 120),
      startDate: input.startDate,
      endDate: input.endDate,
      createdAt: serverTimestamp(),
      createdBy: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `holidays/${id}`);
  }
}

export async function deleteHoliday(holidayId: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'holidays', holidayId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `holidays/${holidayId}`);
  }
}

export async function fetchMonthlyAttendance(monthKey: string): Promise<AttendanceRecord[]> {
  try {
    const q = query(
      collection(db, 'attendance'),
      where('monthKey', '==', monthKey),
      limit(5000)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `attendance?monthKey=${monthKey}`);
  }
}

export async function fetchMonthlyOverrides(monthKey: string): Promise<HomeroomOverride[]> {
  try {
    const q = query(
      collection(db, 'homeroomOverrides'),
      where('monthKey', '==', monthKey),
      limit(5000)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HomeroomOverride, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `homeroomOverrides?monthKey=${monthKey}`);
  }
}

export async function fetchAdmins(): Promise<AdminUser[]> {
  try {
    const q = query(collection(db, 'admins'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      uid: d.id,
      ...(d.data() as Omit<AdminUser, 'uid'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function addAdminUser(input: {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'operator';
}): Promise<void> {
  const cleanUid = input.uid.trim();
  if (!/^[a-zA-Z0-9_\-]{6,128}$/.test(cleanUid)) {
    throw new Error('Format UID Firebase tidak valid.');
  }
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      email: input.email.trim().slice(0, 120),
      displayName: input.displayName.trim().slice(0, 120),
      role: input.role,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
  }
}

export async function updateAdminUserRole(
  uid: string,
  role: 'admin' | 'operator'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'admins', uid), { role });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admins/${uid}`);
  }
}

export async function removeAdminUser(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${uid}`);
  }
}

/**
 * Explicit user-triggered seed helper (never called automatically on mount).
 * Inserts 8 realistic SMAN 1 Majalaya students for quick testing.
 */
export async function seedSampleStudents(existingIds: Set<string>): Promise<number> {
  const sample = [
    { nis: '26271001', name: 'Aditya Pratama Putra', className: 'X-1' },
    { nis: '26271002', name: 'Aulia Rahmawati', className: 'X-1' },
    { nis: '26271003', name: 'Bagas Maulana Hakim', className: 'X-2' },
    { nis: '26271004', name: 'Citra Dewi Kartika', className: 'X-2' },
    { nis: '25261101', name: 'Dimas Arya Nugraha', className: 'XI-IPA-1' },
    { nis: '25261102', name: 'Farah Nabila Azzahra', className: 'XI-IPA-1' },
    { nis: '24251201', name: 'Galih Saputra Wibowo', className: 'XII-IPS-1' },
    { nis: '24251202', name: 'Nadia Putri Ramadhani', className: 'XII-IPS-1' },
  ];
  const res = await bulkImportStudents(sample, existingIds);
  return res.imported;
}

export type { Holiday };
