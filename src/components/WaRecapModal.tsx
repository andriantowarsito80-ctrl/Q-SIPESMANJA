import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  GripHorizontal,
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
  // Avoid duplicating e.g. "SMA Negeri 1 Majalaya Karawang Kabupaten Karawang"
  const regencyCore = cleanRegency.replace(/^(kabupaten|kab\.|kota)\s+/i, '').trim();
  if (regencyCore) {
    const coreRegex = new RegExp(`\\s+${regencyCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    if (coreRegex.test(cleanName)) {
      return cleanName.replace(coreRegex, ` ${cleanRegency}`);
    }
    if (cleanName.toLowerCase().includes(regencyCore.toLowerCase())) {
      return cleanName;
    }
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

  // Draggable window offset relative to viewport center
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedClass(initialClassFilter);
      setTimeDotWib(getWibSnapshot(new Date()).timeWib.slice(0, 5).replace(':', '.'));
      setManualText(null);
      setCopied(false);
      setCopyError(false);
      setOffset({ x: 0, y: 0 });
      setIsDragging(false);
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

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      const el = dialogRef.current;
      if (!ds || !el) return;

      const rawX = ds.originX + (e.clientX - ds.startX);
      const rawY = ds.originY + (e.clientY - ds.startY);

      const rect = el.getBoundingClientRect();
      const maxX = Math.max(80, (window.innerWidth - rect.width) / 2 + rect.width * 0.35);
      const maxY = Math.max(40, (window.innerHeight - rect.height) / 2 + rect.height * 0.25);
      const minY = -Math.max(0, (window.innerHeight - rect.height) / 2 - 8);

      setOffset({
        x: Math.min(maxX, Math.max(-maxX, rawX)),
        y: Math.min(maxY, Math.max(minY, rawY)),
      });
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDragging]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    e.preventDefault();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setIsDragging(true);
  };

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

  if (!isOpen || typeof document === 'undefined') return null;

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

  return createPortal(
    <div className="fixed inset-0 z-[999] bg-slate-900/35 pointer-events-none flex items-center justify-center p-3">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wa-recap-title"
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        className="pointer-events-auto bg-white border border-slate-300 rounded-2xl w-full max-w-[540px] max-h-[84vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Draggable Header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          title="Tahan & geser untuk memindahkan jendela"
          className={`px-4 py-2.5 border-b border-slate-200 bg-emerald-50/90 flex items-center justify-between gap-2 shrink-0 touch-none select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2
                  id="wa-recap-title"
                  className="text-sm font-bold text-slate-900 leading-tight truncate"
                >
                  Rekap Pengumuman WA
                </h2>
                <GripHorizontal className="w-3.5 h-3.5 text-emerald-700/60 shrink-0" />
              </div>
              <p className="text-[11px] text-slate-600 leading-tight truncate tabular-nums">
                {formatDayAndDateIndo(selectedDate)} · {totalStudents} siswa ({totalClasses} kelas)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela Rekap WA"
            className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Controls */}
        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="wa-class-select"
                className="block text-[10px] font-semibold text-slate-600 mb-0.5"
              >
                Filter Kelas
              </label>
              <select
                id="wa-class-select"
                value={selectedClass}
                onChange={(e) =>
                  resetOptionAndText(() => setSelectedClass(e.target.value))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="ALL">Semua Kelas ({classes.length})</option>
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
                className="block text-[10px] font-semibold text-slate-600 mb-0.5"
              >
                Status Siswa
              </label>
              <select
                id="wa-scope-select"
                value={scope}
                onChange={(e) =>
                  resetOptionAndText(() => setScope(e.target.value as WaScopeMode))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="TA_ONLY">Belum Konfirmasi (TA saja)</option>
                <option value="TA_AND_A">TA &amp; Alpa (A)</option>
                <option value="ALL_UNSCANNED">Semua Belum Scan (+ Status)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
            <div className="flex flex-wrap items-center gap-3">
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
                <span>Pesan penutup</span>
              </label>
            </div>

            {manualText !== null && (
              <button
                type="button"
                onClick={() => setManualText(null)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Editable Compact Preview */}
        <div className="px-4 py-2.5 flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-[10.5px] font-semibold text-slate-600">
              Pratinjau Pesan (bisa diedit langsung)
            </span>
            <span className="text-[10.5px] font-mono tabular-nums text-slate-400">
              {activeText.length.toLocaleString('id-ID')} kar
            </span>
          </div>

          <textarea
            ref={textareaRef}
            value={activeText}
            onChange={(e) => setManualText(e.target.value)}
            rows={10}
            spellCheck={false}
            aria-label="Teks pengumuman WhatsApp"
            className="w-full flex-1 min-h-[160px] rounded-xl border border-slate-300 bg-[#fafdfb] px-3 py-2 text-[11.5px] leading-snug font-mono text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none resize-none overflow-y-auto"
          />

          {isTextLongForWaLink && (
            <p className="text-[10.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-snug shrink-0">
              Pesan panjang. Gunakan <strong>Salin WA</strong> atau filter per kelas agar tidak terpotong.
            </p>
          )}

          {copyError && (
            <p className="text-[10.5px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1 shrink-0">
              Gagal menyalin otomatis. Tekan Ctrl+C pada kotak teks.
            </p>
          )}
        </div>

        {/* Compact Footer Actions */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            .txt
          </button>

          <div className="flex items-center gap-1.5">
            <a
              href={waShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              WhatsApp
            </a>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-semibold text-white rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                copied ? 'bg-emerald-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Tersalin!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin WA
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
