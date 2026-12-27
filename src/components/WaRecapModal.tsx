import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  HomeroomOverride,
  HomeroomOverrideCode,
  SchoolSettings,
  Student,
} from '../types';
import {
  getWibSnapshot,
  INDONESIAN_DAYS_FULL,
  INDONESIAN_MONTHS,
} from '../utils/timeWib';

export type WaScopeMode = 'TA_ONLY' | 'TA_AND_A' | 'ALL_UNSCANNED';

interface WaRecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  selectedDate: string;
  initialClassFilter: string;
  unscannedStudents: Student[];
  dateOverrideMap: Map<string, HomeroomOverride>;
}

const STATUS_SHORT_LABEL: Record<HomeroomOverrideCode, string> = {
  H: 'Hadir Manual',
  S: 'Sakit',
  I: 'Izin',
  A: 'Alpa',
};

function formatDayAndDateIndo(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  const dayName = INDONESIAN_DAYS_FULL[dow] ?? '';
  const monthName = INDONESIAN_MONTHS[m - 1] ?? String(m);
  return `${dayName}, ${d} ${monthName} ${y}`;
}

function getSchoolHeaderLine(schoolName: string, regency: string): string {
  const cleanName = schoolName.trim();
  const cleanRegency = regency.trim();
  if (!cleanRegency) return cleanName;
  if (cleanName.toLowerCase().includes(cleanRegency.toLowerCase())) {
    return cleanName;
  }
  return `${cleanName} ${cleanRegency}`;
}

export function WaRecapModal({
  isOpen,
  onClose,
  settings,
  selectedDate,
  initialClassFilter,
  unscannedStudents,
  dateOverrideMap,
}: WaRecapModalProps) {
  const [selectedClass, setSelectedClass] = useState(initialClassFilter);
  const [scope, setScope] = useState<WaScopeMode>('TA_ONLY');
  const [showNis, setShowNis] = useState(true);
  const [includeClosing, setIncludeClosing] = useState(true);
  const [timeDotWib, setTimeDotWib] = useState(() =>
    getWibSnapshot(new Date()).timeWib.slice(0, 5).replace(':', '.')
  );
  const [manualText, setManualText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedClass(initialClassFilter);
      setTimeDotWib(getWibSnapshot(new Date()).timeWib.slice(0, 5).replace(':', '.'));
      setManualText(null);
      setCopied(false);
      setCopyError(false);
    }
  }, [isOpen, initialClassFilter]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const classes = useMemo(() => {
    const set = new Set(unscannedStudents.map((s) => s.className).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [unscannedStudents]);

  const { groupedByClass, totalStudents, totalClasses } = useMemo(() => {
    const filtered = unscannedStudents.filter((st) => {
      if (selectedClass !== 'ALL' && st.className !== selectedClass) return false;
      const ov = dateOverrideMap.get(st.id);
      if (scope === 'TA_ONLY') return !ov;
      if (scope === 'TA_AND_A') return !ov || ov.status === 'A';
      return true;
    });

    const buckets = new Map<string, Student[]>();
    for (const st of filtered) {
      const key = st.className || 'Tanpa Kelas';
      const arr = buckets.get(key) ?? [];
      arr.push(st);
      buckets.set(key, arr);
    }

    const sortedEntries = Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'id', { numeric: true }))
      .map(
        ([cls, list]) =>
          [
            cls,
            [...list].sort((a, b) => a.name.localeCompare(b.name, 'id')),
          ] as const
      );

    return {
      groupedByClass: sortedEntries,
      totalStudents: filtered.length,
      totalClasses: sortedEntries.length,
    };
  }, [unscannedStudents, selectedClass, scope, dateOverrideMap]);

  const generatedMessage = useMemo(() => {
    const schoolLine = getSchoolHeaderLine(settings.schoolName, settings.regency);
    const dayDateLine = formatDayAndDateIndo(selectedDate);

    const header = [
      '📢 *NOTIFIKASI PRESENSI SISWA BELUM HADIR*',
      `🏫 *${schoolLine}*`,
      `📅 Hari ${dayDateLine}`,
      `⏰ Pukul: ${timeDotWib} WIB (Batas Masuk: ${settings.entryTime} WIB)`,
    ].join('\n');

    if (totalStudents === 0) {
      const emptyNote =
        scope === 'TA_ONLY'
          ? 'Seluruh siswa telah melakukan absensi QR atau sudah dikonfirmasi statusnya.'
          : scope === 'TA_AND_A'
          ? 'Tidak ada siswa dengan status Belum Konfirmasi (TA) maupun Alpa (A).'
          : 'Tidak ada siswa yang belum melakukan scan QR pada filter ini.';
      return `${header}\n\n✅ ${emptyNote}`;
    }

    const classScopeLabel =
      selectedClass === 'ALL' ? '' : ` *Kelas ${selectedClass}*`;

    const summarySentence =
      scope === 'TA_ONLY'
        ? `⚠️ Sebanyak *${totalStudents} siswa*${classScopeLabel} belum melakukan absensi QR dan belum ada konfirmasi izin/sakit:`
        : scope === 'TA_AND_A'
        ? `⚠️ Sebanyak *${totalStudents} siswa*${classScopeLabel} belum melakukan absensi QR (Belum Konfirmasi / Alpa):`
        : `⚠️ Rekap *${totalStudents} siswa*${classScopeLabel} yang belum melakukan absensi QR:`;

    const sections = groupedByClass.map(([cls, list]) => {
      const lines = list.map((st, idx) => {
        const ov = dateOverrideMap.get(st.id);
        const nisPart = showNis ? ` (NIS: ${st.nis})` : '';
        let statusPart = '';
        if (scope === 'ALL_UNSCANNED') {
          statusPart = ov ? ` — [${STATUS_SHORT_LABEL[ov.status]}]` : ' — [Belum Konfirmasi]';
        } else if (scope === 'TA_AND_A' && ov?.status === 'A') {
          statusPart = ' — [Alpa]';
        }
        return `${idx + 1}. ${st.name}${nisPart}${statusPart}`;
      });
      return `📌 *Kelas ${cls}* (${list.length} siswa):\n${lines.join('\n')}`;
    });

    const parts = [header, '', summarySentence, '', sections.join('\n\n')];

    if (includeClosing) {
      parts.push(
        '',
        'Mohon bantuan Bapak/Ibu Wali Kelas dan Orang Tua/Wali murid untuk mengonfirmasi apabila putra/putrinya sedang *Sakit*, *Izin*, atau sudah hadir di sekolah namun belum melakukan scan QR. Terima kasih. 🙏'
      );
    }

    return parts.join('\n');
  }, [
    settings.schoolName,
    settings.regency,
    settings.entryTime,
    selectedDate,
    timeDotWib,
    totalStudents,
    scope,
    selectedClass,
    groupedByClass,
    dateOverrideMap,
    showNis,
    includeClosing,
  ]);

  const activeText = manualText ?? generatedMessage;
  const isTextLongForWaLink = activeText.length > 1800;

  const waShareHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(activeText)}`,
    [activeText]
  );

  if (!isOpen) return null;

  const handleCopy = async () => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      try {
        const el = textareaRef.current;
        if (el) {
          el.select();
          el.setSelectionRange(0, activeText.length);
          document.execCommand('copy');
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2600);
          return;
        }
      } catch {
        // Fallback failed
      }
      setCopyError(true);
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([activeText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const clsSuffix =
      selectedClass === 'ALL' ? 'Semua_Kelas' : `Kelas_${selectedClass.replace(/\s+/g, '_')}`;
    a.href = url;
    a.download = `Rekap_WA_Belum_Absen_${selectedDate}_${clsSuffix}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const resetOptionAndText = (fn: () => void) => {
    fn();
    setManualText(null);
    setCopied(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wa-recap-title"
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-emerald-50/70 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="wa-recap-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                Rekap Pengumuman WhatsApp (Wali Kelas &amp; Orang Tua)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {formatDayAndDateIndo(selectedDate)} · {totalStudents} siswa dari{' '}
                {totalClasses} kelas siap diumumkan ke grup WA
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela Rekap WA"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="wa-class-select"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Filter Kelas
              </label>
              <select
                id="wa-class-select"
                value={selectedClass}
                onChange={(e) =>
                  resetOptionAndText(() => setSelectedClass(e.target.value))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="ALL">Semua Kelas ({classes.length} kelas)</option>
                {classes.map((c) => {
                  const count = unscannedStudents.filter((s) => {
                    if (s.className !== c) return false;
                    const ov = dateOverrideMap.get(s.id);
                    if (scope === 'TA_ONLY') return !ov;
                    if (scope === 'TA_AND_A') return !ov || ov.status === 'A';
                    return true;
                  }).length;
                  return (
                    <option key={c} value={c}>
                      Kelas {c} ({count} siswa)
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="wa-scope-select"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Daftar Siswa yang Diumumkan
              </label>
              <select
                id="wa-scope-select"
                value={scope}
                onChange={(e) =>
                  resetOptionAndText(() => setScope(e.target.value as WaScopeMode))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="TA_ONLY">
                  Belum Ada Konfirmasi (TA saja)
                </option>
                <option value="TA_AND_A">
                  Belum Konfirmasi &amp; Alpa (TA &amp; A)
                </option>
                <option value="ALL_UNSCANNED">
                  Semua Belum Scan QR (dengan status S/I/A/H)
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showNis}
                  onChange={(e) =>
                    resetOptionAndText(() => setShowNis(e.target.checked))
                  }
                  className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                />
                <span>Tampilkan NIS</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeClosing}
                  onChange={(e) =>
                    resetOptionAndText(() => setIncludeClosing(e.target.checked))
                  }
                  className="rounded border-slate-300 text-emerald-600 cursor-pointer"
                />
                <span>Sertakan pesan penutup konfirmasi</span>
              </label>
            </div>

            {manualText !== null && (
              <button
                type="button"
                onClick={() => setManualText(null)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Teks Otomatis
              </button>
            )}
          </div>
        </div>

        {/* Editable WhatsApp Message Preview */}
        <div className="p-5 flex-1 overflow-y-auto space-y-2.5 min-h-[240px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600">
              Pratinjau Pesan (format teks WhatsApp — bisa diedit langsung sebelum disalin)
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {activeText.length.toLocaleString('id-ID')} karakter
            </span>
          </div>

          <textarea
            ref={textareaRef}
            value={activeText}
            onChange={(e) => setManualText(e.target.value)}
            rows={14}
            spellCheck={false}
            aria-label="Teks pengumuman WhatsApp"
            className="w-full rounded-xl border border-slate-300 bg-[#fafdfb] px-4 py-3 text-[12.5px] leading-relaxed font-mono text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none resize-y min-h-[260px]"
          />

          {isTextLongForWaLink && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
              Pesan cukup panjang ({activeText.length.toLocaleString('id-ID')} karakter).
              Untuk hasil utuh tanpa terpotong di grup WhatsApp, gunakan tombol{' '}
              <strong>Salin Pesan</strong> lalu tempel langsung ke grup WA, atau pilih
              per kelas pada <strong>Filter Kelas</strong>.
            </p>
          )}

          {copyError && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
              Gagal menyalin otomatis. Silakan tekan Ctrl+C pada kotak teks di atas.
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh .txt
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={waShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka WhatsApp
            </a>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                copied
                  ? 'bg-emerald-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Tersalin! Tempel ke Grup WA
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Pesan WA
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
