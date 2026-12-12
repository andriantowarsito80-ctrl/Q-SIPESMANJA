# Security Specification — SIABSEN SMA Negeri 1 Majalaya

## 1. Data Invariants
1. Seluruh operasi baca dan tulis hanya diizinkan untuk admin terautentikasi dengan email terverifikasi (`request.auth.token.email_verified == true`), baik admin bootstrap (`andriantowarsito80@gmail.com`) maupun UID yang terdaftar di `/admins/{uid}`.
2. Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`) diterapkan di baris teratas.
3. Setiap document ID wajib memenuhi `^[a-zA-Z0-9_\-]+$` dengan panjang maksimal 128 karakter.
4. `students/{studentId}` memiliki `nis` unik, `qrCode` permanen (tidak dapat diubah sembarangan setelah pembuatan tanpa update admin terkontrol), dan `createdAt`/`createdBy` bersifat immutable.
5. `attendance/{recordId}` menggunakan composite ID `${dateWib}__${studentId}` sehingga absensi ganda pada tanggal yang sama ditolak pada level Firestore. Dokumen wajib merujuk siswa yang benar-benar ada (`exists(/databases/$(database)/documents/students/$(incoming().studentId))`).
6. `homeroomOverrides/{overrideId}` terpisah total dari `attendance`, hanya menerima status enum `['S', 'I', 'A', 'H']`, dan wajib merujuk siswa yang ada.
7. Semua timestamp (`createdAt`, `updatedAt`) wajib sama dengan `request.time`.
8. Tidak ada shadow/ghost fields (`hasAll` + `hasOnly` pada create, `affectedKeys().hasOnly` pada update).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** pada `/students` atau `/attendance`.
2. **Unverified admin email spoof**: `email == 'andriantowarsito80@gmail.com'` tetapi `email_verified == false`.
3. **Non-admin authenticated user** mencoba `list` atau `get` pada `/students` (PII protection).
4. **Self-privilege escalation**: user biasa mencoba `create` di `/admins/{ownUid}` dengan `role: 'admin'`.
5. **Shadow field injection** pada `students` create (`{ ..., isSuperUser: true }`).
6. **ID Poisoning** pada `students/{id}` dengan ID 500 karakter atau karakter ilegal.
7. **Orphaned attendance write**: `attendance/2026-12-05__fakeId` dimana `students/fakeId` tidak ada.
8. **Composite ID mismatch**: `attendance/2026-12-05__1001` dengan payload `dateWib: '2026-12-06'`.
9. **Client-forged timestamp**: `createdAt` tidak sama dengan `request.time`.
10. **Immutable field tampering**: update `students` yang mengubah `createdAt` atau `createdBy`.
11. **Invalid enum / status poisoning**: `homeroomOverrides` dengan `status: 'BOLOS'` atau `settings/school` dengan `entryTime: '25:99'`.
12. **Oversized string DoS**: `students.name` dengan panjang 5000 karakter.
