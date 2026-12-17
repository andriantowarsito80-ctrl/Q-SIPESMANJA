import { useMemo, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { Copy, Check, LogOut, ShieldAlert, ArrowRight, ExternalLink } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_LOGIN_IMG_URL, DEFAULT_LOGO_URL } from '../utils/mediaStorage';

const PUBLIC_PROFILE_STORAGE_KEY = 'qsipesmanja_public_profile';

interface CachedPublicProfile {
  schoolName?: string;
  regency?: string;
  npsn?: string;
  status?: string;
}

function readCachedPublicProfile(): CachedPublicProfile {
  try {
    const raw = window.localStorage.getItem(PUBLIC_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as CachedPublicProfile;
  } catch {
    return {};
  }
}

interface LoginScreenProps {
  unauthorizedUser: User | null;
  logoUrl?: string;
  loginImageUrl?: string;
  schoolName?: string;
  regency?: string;
  npsn?: string;
  status?: string;
}

export function LoginScreen({
  unauthorizedUser,
  logoUrl = DEFAULT_LOGO_URL,
  loginImageUrl = DEFAULT_LOGIN_IMG_URL,
  schoolName,
  regency,
  npsn,
  status,
}: LoginScreenProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);
  const [copied, setCopied] = useState(false);

  const cached = useMemo(() => readCachedPublicProfile(), []);
  const displaySchoolName = schoolName || cached.schoolName || 'SMA Negeri 1 Majalaya';
  const displayRegency = regency || cached.regency || 'Kabupaten Karawang';
  const displayNpsn = npsn || cached.npsn || '69915810';
  const displayStatus = status || cached.status || 'Negeri';

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    setUnauthorizedHost(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (msg.includes('unauthorized-domain')) {
        const host = window.location.hostname;
        setUnauthorizedHost(host);
        setErrorMsg(
          `Domain "${host}" belum didaftarkan di Authorized Domains Firebase Authentication.`
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Jendela login ditutup sebelum selesai. Silakan coba lagi.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyHost = async () => {
    if (!unauthorizedHost) return;
    await navigator.clipboard.writeText(unauthorizedHost);
    setCopiedHost(true);
    window.setTimeout(() => setCopiedHost(false), 2000);
  };

  const handleCopyUid = async () => {
    if (!unauthorizedUser?.uid) return;
    await navigator.clipboard.writeText(unauthorizedUser.uid);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row items-stretch bg-white">
      {/* Left Institutional Visual Panel */}
      <div className="relative lg:flex-1 min-h-[300px] lg:min-h-screen overflow-hidden bg-[#0c1f29] flex flex-col justify-between p-6 sm:p-8 lg:p-12">
        <img
          src={loginImageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center scale-105 blur-lg opacity-65 pointer-events-none"
        />
        <img
          src={loginImageUrl}
          alt={`Halaman Kampus ${displaySchoolName} ${displayRegency}`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-contain object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950/92 via-navy-950/55 to-navy-950/45 pointer-events-none" />

        <div className="relative z-10 flex items-center gap-4 sm:gap-5">
          <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 flex items-center justify-center">
            <img
              src={logoUrl}
              alt={`Logo Q-SIPESMANJA ${displaySchoolName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]"
            />
          </div>
          <div className="text-white">
            <p className="text-xs sm:text-sm font-medium tracking-wide text-slate-200">
              Dinas Pendidikan Provinsi Jawa Barat
            </p>
            <p className="text-lg sm:text-xl font-bold leading-snug">
              {displaySchoolName}
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-4 mt-12 lg:mt-0">
          <div className="space-y-1.5">
            <h1 className="text-3xl lg:text-5xl font-bold text-white leading-tight tracking-tight">
              Q-SIPESMANJA
            </h1>
            <p className="text-lg lg:text-2xl font-semibold text-amber-300 leading-snug tracking-tight">
              QR Sistem Presensi Peserta Didik SMANJA
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 font-mono tabular-nums">
            <span>NPSN {displayNpsn}</span>
            <span aria-hidden="true">·</span>
            <span>Status {displayStatus}</span>
            <span aria-hidden="true">·</span>
            <span>Zona Waktu WIB (Asia/Jakarta)</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="relative overflow-hidden lg:w-[440px] xl:w-[480px] shrink-0 flex items-center justify-center p-8 lg:p-12 bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-4"
        >
          <img
            src={logoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-[420px] sm:w-[500px] lg:w-[540px] max-w-[95%] aspect-square object-contain opacity-[0.08] select-none"
          />
        </div>
        <div className="relative z-10 w-full max-w-sm space-y-8">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-navy-800 tracking-wide">
              Q-SIPESMANJA · Akses Admin &amp; Operator
            </p>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              {unauthorizedUser ? 'Akses Belum Diotorisasi' : 'Masuk ke Portal Presensi'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {unauthorizedUser
                ? 'Akun Google Anda berhasil diautentikasi, tetapi belum terdaftar sebagai Admin atau Operator SMA Negeri 1 Majalaya.'
                : 'Gunakan akun Google sekolah yang terdaftar sebagai Admin atau Operator untuk mengakses portal presensi.'}
            </p>
          </div>

          {unauthorizedUser ? (
            <div className="space-y-5">
              <div className="border border-red-200 bg-red-50/70 rounded-lg p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-red-800">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold">{unauthorizedUser.email}</p>
                    <p className="text-red-700 mt-0.5">
                      Hubungi admin utama sekolah untuk menambahkan UID berikut pada menu Pengaturan &rarr; Hak Akses Admin.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 bg-white border border-red-200 rounded px-3 py-2">
                  <code className="text-xs font-mono text-slate-800 truncate">
                    {unauthorizedUser.uid}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    className="inline-flex items-center gap-1 text-xs font-medium text-navy-900 hover:text-navy-700 shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Disalin' : 'Salin UID'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Keluar &amp; Ganti Akun
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {errorMsg && (
                <div className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-lg p-3.5 leading-relaxed space-y-2.5">
                  <p className="font-semibold">{errorMsg}</p>
                  {unauthorizedHost && (
                    <div className="space-y-2 pt-1 border-t border-red-200/80">
                      <p className="text-[11px] text-red-700">
                        Untuk mengizinkan login di Vercel / domain ini, tambahkan domain berikut pada{' '}
                        <strong>Firebase Console &rarr; Authentication &rarr; Settings &rarr; Authorized domains</strong>:
                      </p>
                      <div className="flex items-center justify-between gap-2 bg-white border border-red-200 rounded px-2.5 py-1.5">
                        <code className="text-[11px] font-mono text-slate-900 truncate">
                          {unauthorizedHost}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyHost}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-900 hover:text-navy-700 shrink-0 cursor-pointer"
                        >
                          {copiedHost ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedHost ? 'Disalin' : 'Salin Domain'}
                        </button>
                      </div>
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-900 underline hover:text-red-700"
                      >
                        Buka Firebase Authorized Domains ({firebaseConfig.projectId})
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
              >
                <span>{loading ? 'Memverifikasi akun...' : 'Masuk dengan Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                Keamanan data dilindungi oleh Firebase Authentication dan aturan akses
                Firestore berbasis verifikasi email admin.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
