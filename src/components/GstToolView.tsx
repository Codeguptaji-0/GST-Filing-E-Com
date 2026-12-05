import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Info,
  Lock,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, GstBuildResponse, TableCardItem } from '../types';

interface GstToolViewProps {
  onNavigate: (route: AppRoute) => void;
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatPeriodLabel(period: string): string {
  if (/^\d{6}$/.test(period)) {
    const m = Number(period.slice(0, 2));
    const y = period.slice(2);
    if (m >= 1 && m <= 12) return `${MONTH_NAMES[m - 1]} ${y}`;
  }
  return period || '—';
}

function formatInr(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const GstToolView: React.FC<GstToolViewProps> = ({ onNavigate }) => {
  const {
    user,
    loading,
    authBusy,
    entitlement,
    filings,
    signInWithGoogle,
    getIdToken,
    recordFilingSummary,
    deleteFilingSummary,
  } = useAuth();

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [period, setPeriod] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GstBuildResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({
    gstr1_full: false,
    b2cs: true,
    gstr3b: true,
  });
  const [showScanAudit, setShowScanAudit] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  const totalBytes = useMemo(
    () => selectedFiles.reduce((acc, f) => acc + f.size, 0),
    [selectedFiles]
  );

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList).filter((f) => {
      const name = f.name.toLowerCase();
      return !name.startsWith('._') && name !== '.ds_store' && name !== 'thumbs.db';
    });
    setSelectedFiles(arr);
    setErrorMsg(null);
  };

  const handleProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entitlement.canUseTools) {
      onNavigate('pricing');
      return;
    }
    if (selectedFiles.length === 0) {
      setErrorMsg('Choose your reports folder or select marketplace files first.');
      return;
    }
    const cleanPeriod = period.trim();
    if (cleanPeriod && !/^(0[1-9]|1[0-2])\d{4}$/.test(cleanPeriod)) {
      setErrorMsg('Return period must be MMYYYY (e.g. 062026) or left blank to auto-detect.');
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    setErrorMsg(null);

    try {
      const token = await getIdToken();
      const formData = new FormData();
      for (const file of selectedFiles) {
        formData.append('files', file, file.name);
      }
      if (cleanPeriod) {
        formData.append('period', cleanPeriod);
      }

      const data = await new Promise<GstBuildResponse>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/gst/process', true);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            const pct = Math.min(90, Math.round((evt.loaded / evt.total) * 90));
            setUploadProgress(pct);
          }
        };

        xhr.onload = () => {
          setUploadProgress(100);
          try {
            const parsed = JSON.parse(xhr.responseText) as GstBuildResponse & { error?: string };
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || `Processing failed (${xhr.status}).`));
            }
          } catch {
            reject(new Error(`Server returned invalid response (${xhr.status}).`));
          }
        };

        xhr.onerror = () => reject(new Error('Network error while uploading reports.'));
        xhr.send(formData);
      });

      setResult(data);
      setShowScanAudit(false);

      // Persist lightweight metadata summary to private Firestore history
      try {
        await recordFilingSummary({
          period: data.period,
          sellerGstin: data.sellerGstin || '',
          platformsCount: data.summaryMeta.platformsCount,
          totalTaxable: Number(data.totals.taxable.toFixed(2)),
          totalTax: Number(data.totals.tax.toFixed(2)),
          b2csRows: data.summaryMeta.b2csRows,
          hsnRows: data.summaryMeta.hsnRows,
          hasGstr3b: data.summaryMeta.hasGstr3b,
          hasGstr2b: data.summaryMeta.hasGstr2b,
          warningCount: data.summaryMeta.warningCount,
          errorCount: data.summaryMeta.errorCount,
        });
      } catch (historyErr) {
        console.error('Could not save filing history summary:', historyErr);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process reports.');
    } finally {
      setUploading(false);
    }
  };

  const handleCopyJson = async (card: TableCardItem) => {
    try {
      await navigator.clipboard.writeText(card.json_str);
      setCopiedId(card.id);
      setTimeout(() => setCopiedId((curr) => (curr === card.id ? null : curr)), 2000);
    } catch {
      setErrorMsg('Clipboard access denied by browser. Use Download instead.');
    }
  };

  const handleDownloadArtifact = async (filename: string) => {
    if (!result) return;
    setDownloadingFile(filename);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const resp = await fetch(
        `/api/gst/download/${encodeURIComponent(result.jobId)}/${encodeURIComponent(filename)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Download failed (${resp.status}).`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File download failed.');
    } finally {
      setDownloadingFile(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
        Loading workspace…
      </div>
    );
  }

  // Gate 1: Sign-in required to activate 15-day free trial
  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-900">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Sign in to start your 15-day free trial
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
            Create your SellerStack account with Google in one click. You get immediate 15-day full
            access to GST Helper (GSTR-1 &amp; GSTR-3B) with no payment card required.
          </p>
          <div className="pt-1 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={authBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              <span>{authBusy ? 'Signing in…' : 'Continue with Google'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Read Filing Guide
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2: Trial expired → ₹49/mo upgrade wall
  if (!entitlement.canUseTools) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Your 15-day free trial has ended
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
            Activate the SellerStack All-Access Pass for ₹49/month via Razorpay to continue
            generating GSTR-1 &amp; GSTR-3B portal JSONs and unlock every tool in the Tool Bank.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors cursor-pointer"
          >
            <span>Upgrade for ₹49 / month</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
            SellerStack Tool 01 ·{' '}
            {entitlement.status === 'active'
              ? `All-Access Pass (${entitlement.daysRemaining} days left)`
              : `15-Day Free Trial (${entitlement.daysRemaining} days left)`}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            GST Helper for E-Commerce
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload your monthly reports folder (zips included) to build GSTR-1 &amp; GSTR-3B portal
            JSONs and a CA reconciliation workbook.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {result && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setSelectedFiles([]);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>New Upload</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="text-sm font-medium text-[#0D9488] hover:text-teal-700 whitespace-nowrap cursor-pointer"
          >
            Step-by-step guide
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-900"
        >
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Error</p>
            <p className="mt-0.5 text-red-800">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Upload Form (shown when no active result) */}
      {!result ? (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleProcess} className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  1. Choose your monthly reports folder
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Drop all downloaded Amazon, Flipkart, Meesho, and GSTR-2B files in one folder —
                  keep .zip archives as-is. Files are processed ephemerally and auto-deleted within
                  1 hour.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-4">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <span>Browse Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => filesInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Select Files Individually</span>
                  </button>
                </div>

                {/* Hidden inputs */}
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  webkitdirectory=""
                  onChange={(e) => handleSelectFiles(e.target.files)}
                  className="hidden"
                />
                <input
                  ref={filesInputRef}
                  type="file"
                  multiple
                  accept=".csv,.xlsx,.xls,.zip,.json"
                  onChange={(e) => handleSelectFiles(e.target.files)}
                  className="hidden"
                />

                <p className="text-xs text-slate-500">
                  Accepts .csv, .xlsx, .xls, .zip, and .json · Up to 200 MB per upload · On mobile,
                  use &ldquo;Select Files Individually&rdquo;.
                </p>

                {selectedFiles.length > 0 && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-left">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span>
                        {selectedFiles.length} file(s) selected · {formatBytes(totalBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedFiles([])}
                        className="text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <ul className="mt-2 max-h-36 overflow-y-auto divide-y divide-slate-100 text-xs text-slate-600 font-mono">
                      {selectedFiles.slice(0, 40).map((f, idx) => (
                        <li key={`${f.name}-${idx}`} className="py-1 flex justify-between gap-2">
                          <span className="truncate">{f.name}</span>
                          <span className="shrink-0 text-slate-400 tabular-nums">
                            {formatBytes(f.size)}
                          </span>
                        </li>
                      ))}
                      {selectedFiles.length > 40 && (
                        <li className="py-1 text-slate-400">
                          …and {selectedFiles.length - 40} more files
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label
                    htmlFor="gst-period"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                  >
                    Return Period (MMYYYY — Optional)
                  </label>
                  <input
                    id="gst-period"
                    type="text"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                    placeholder="Auto-detect (e.g. 062026)"
                    inputMode="numeric"
                    maxLength={6}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-[#0D9488] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={uploading || selectedFiles.length === 0}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>
                    {uploading ? `Processing (${uploadProgress}%)…` : 'Build GSTR-1 & GSTR-3B'}
                  </span>
                  {!uploading && <ArrowRight className="h-4 w-4" />}
                </button>
              </div>

              {uploading && (
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#0D9488] transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Scanning files, unpacking zips, reconciling HSN &amp; running GSTN validation…
                  </p>
                </div>
              )}
            </div>
          </form>

          {/* What to Download Reference Card */}
          <aside className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              What to drop in your folder
            </h2>
            <div className="divide-y divide-slate-200 text-sm">
              <div className="py-3">
                <p className="font-semibold text-slate-900">Amazon · Seller Central</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  <strong>MTR B2C CSV</strong> (Tax Document Library — invoice numbers &amp; Table 13)
                  {' + '}
                  <strong>GST Ready-to-File XLSX</strong> (GST Reports — B2CS, B2CL &amp; HSN).
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-slate-900">Flipkart · Seller Hub</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  <strong>GSTR Return Report XLSX</strong> (official aggregates + HSN + invoice
                  series) and/or <strong>Sales Report XLSX</strong> (for credit-note series).
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-slate-900">Meesho · Supplier Panel</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  <strong>GST Report ZIP</strong> (tcs_sales + tcs_sales_return) +{' '}
                  <strong>Supplier Tax Invoice ZIP</strong> (Tax_invoice_details.xlsx for Table 13).
                </p>
              </div>
              <div className="pt-3">
                <p className="font-semibold text-slate-900">GST Portal · For GSTR-3B Table 4</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Returns Dashboard → GSTR-2B → Download →{' '}
                  <strong>GENERATE JSON FILE TO DOWNLOAD</strong> (fills ITC on marketplace fees).
                </p>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* ───────── RESULTS DASHBOARD ───────── */
        <div className="space-y-8">
          {/* Build Metadata + Consolidated Totals Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                  Build Ready · Auto-deletes in {result.expiresInMinutes} min
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
                  Return Period: {formatPeriodLabel(result.period)}{' '}
                  <span className="font-mono text-base font-medium text-slate-500">
                    ({result.period})
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 font-mono">
                  Seller GSTIN: {result.sellerGstin || 'Not detected'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {result.extraDownloads.map((item) => (
                  <button
                    key={item.filename}
                    type="button"
                    onClick={() => void handleDownloadArtifact(item.filename)}
                    disabled={downloadingFile === item.filename}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    title={item.description}
                  >
                    <FileSpreadsheet className="h-4 w-4 text-[#0D9488]" />
                    <span>
                      {downloadingFile === item.filename ? 'Downloading…' : item.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Consolidated KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Taxable Value', val: result.totals.taxable },
                { label: 'Total Tax', val: result.totals.tax },
                { label: 'IGST', val: result.totals.igst },
                { label: 'CGST', val: result.totals.cgst },
                { label: 'SGST', val: result.totals.sgst },
                { label: 'Cess', val: result.totals.cess },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    {kpi.label}
                  </p>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                    ₹{formatInr(kpi.val)}
                  </p>
                </div>
              ))}
            </div>

            {/* Platform Status Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {result.platforms.map((plat) => (
                <div
                  key={plat.name}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-slate-900">
                      {plat.name}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        plat.status === 'ok'
                          ? 'text-[#0D9488]'
                          : plat.status === 'partial'
                          ? 'text-amber-700'
                          : plat.status === 'error'
                          ? 'text-red-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {plat.status === 'ok'
                        ? 'Included'
                        : plat.status === 'partial'
                        ? 'Partial'
                        : plat.status === 'error'
                        ? 'Error'
                        : 'Not provided'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{plat.detail}</p>
                  {(plat.taxable !== 0 || plat.tax !== 0) && (
                    <p className="mt-2 pt-2 border-t border-slate-100 text-xs font-mono text-slate-700 tabular-nums">
                      Taxable ₹{formatInr(plat.taxable)} · Tax ₹{formatInr(plat.tax)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Guidance & Validation Alerts */}
          {result.guidance.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Validation &amp; Filing Checks ({result.guidance.length})
              </h3>
              <div className="space-y-2.5">
                {result.guidance.map((g, idx) => {
                  const style =
                    g.level === 'error'
                      ? 'border-red-200 bg-red-50/70 text-red-950'
                      : g.level === 'warning'
                      ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                      : 'border-slate-200 bg-white text-slate-900';
                  const label =
                    g.level === 'error'
                      ? 'Error'
                      : g.level === 'warning'
                      ? 'Warning'
                      : 'Info';
                  const Icon =
                    g.level === 'error'
                      ? AlertCircle
                      : g.level === 'warning'
                      ? AlertTriangle
                      : Info;
                  const iconColor =
                    g.level === 'error'
                      ? 'text-red-600'
                      : g.level === 'warning'
                      ? 'text-amber-600'
                      : 'text-[#0D9488]';

                  return (
                    <div
                      key={`${g.title}-${idx}`}
                      className={`rounded-xl border p-4 flex items-start gap-3 ${style}`}
                    >
                      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          <span className="uppercase text-[11px] tracking-wider opacity-75 mr-2">
                            {label}
                          </span>
                          {g.title}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed whitespace-pre-line opacity-90">
                          {g.detail}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Portal JSON Cards (GSTR-1 Full, Tables 5/7/12/13, GSTR-3B) */}
          <section className="space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Ready-to-Upload GST Portal JSONs
            </h3>

            <div className="space-y-4">
              {result.cards.map((card) => {
                const isExpanded = Boolean(expandedCards[card.id]);
                const isPrimary = card.id === 'gstr1_full' || card.id === 'gstr3b';
                return (
                  <div
                    key={card.id}
                    className={`rounded-2xl border bg-white shadow-sm overflow-hidden ${
                      isPrimary ? 'border-slate-300' : 'border-slate-200'
                    }`}
                  >
                    <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                          {card.table_no}
                        </p>
                        <h4 className="font-display text-base font-bold text-slate-900">
                          {card.title}
                        </h4>
                        <p className="text-xs text-slate-600">{card.subtitle}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyJson(card)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {copiedId === card.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy JSON</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadArtifact(card.filename)}
                          disabled={downloadingFile === card.filename}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                            isPrimary
                              ? 'bg-[#0F172A] text-white hover:bg-slate-800'
                              : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                          }`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>
                            {downloadingFile === card.filename
                              ? 'Downloading…'
                              : `Download ${card.filename}`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Stats Bar */}
                    {card.stats.length > 0 && (
                      <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
                        {card.stats.map((st) => (
                          <div key={st.label}>
                            <span className="text-slate-500">{st.label}: </span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {st.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Expandable Data Table */}
                    {card.rows.length > 0 && (
                      <div className="border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCards((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                          }
                          className="w-full px-5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <span>
                            {isExpanded ? 'Hide' : 'Preview'} table rows ({card.rows.length})
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isExpanded && (
                          <div className="overflow-x-auto border-t border-slate-100">
                            <table className="min-w-full text-left text-xs">
                              <thead className="bg-slate-50 text-slate-600">
                                <tr>
                                  {card.headers.map((h) => (
                                    <th
                                      key={h}
                                      className="px-4 py-2.5 font-semibold whitespace-nowrap"
                                    >
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-slate-800">
                                {card.rows.slice(0, 100).map((row, rIdx) => (
                                  <tr key={rIdx} className="hover:bg-slate-50/50">
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="px-4 py-2 whitespace-nowrap"
                                      >
                                        {String(cell)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {card.rows.length > 100 && (
                              <p className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-t border-slate-100">
                                Showing first 100 of {card.rows.length} rows. Download the JSON or
                                Excel workbook for the full table.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* File Scan Audit */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setShowScanAudit((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50"
            >
              <span className="font-display text-sm font-bold text-slate-900">
                File Detection Audit ({result.scanEntries.length} scanned items)
              </span>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 transition-transform ${
                  showScanAudit ? 'rotate-180' : ''
                }`}
              />
            </button>
            {showScanAudit && (
              <div className="overflow-x-auto border-t border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">File</th>
                      <th className="px-4 py-2.5 font-semibold">Platform</th>
                      <th className="px-4 py-2.5 font-semibold">Detected As</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {result.scanEntries.map((entry, idx) => (
                      <tr key={`${entry.name}-${idx}`}>
                        <td className="px-4 py-2 font-mono">{entry.name}</td>
                        <td className="px-4 py-2 whitespace-nowrap">{entry.platform}</td>
                        <td className="px-4 py-2">
                          <div>{entry.kind}</div>
                          {entry.message && (
                            <div className="text-slate-500 mt-0.5">{entry.message}</div>
                          )}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap font-semibold">
                          {entry.status === 'ok' && (
                            <span className="text-[#0D9488]">Used</span>
                          )}
                          {entry.status === 'error' && (
                            <span className="text-red-700">Excluded</span>
                          )}
                          {entry.status === 'warning' && (
                            <span className="text-amber-700">Unrecognized</span>
                          )}
                          {entry.status === 'ignored' && (
                            <span className="text-slate-400">Ignored</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Private Filing History (Firestore) */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Recent Filing Summaries
            </h3>
            <p className="text-xs text-slate-500">
              Lightweight numeric totals saved to your account (raw files are never stored).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {filings.length} recorded
          </span>
        </div>

        {filings.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500">
            No filing builds recorded yet. Upload your first monthly reports folder above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Period</th>
                  <th className="px-5 py-3 font-semibold">GSTIN</th>
                  <th className="px-5 py-3 font-semibold">Platforms</th>
                  <th className="px-5 py-3 font-semibold text-right">Taxable ₹</th>
                  <th className="px-5 py-3 font-semibold text-right">Total Tax ₹</th>
                  <th className="px-5 py-3 font-semibold">3B / 2B</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {filings.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/50">
                    <td className="px-5 py-3 font-semibold whitespace-nowrap">
                      {formatPeriodLabel(f.period)}
                    </td>
                    <td className="px-5 py-3 font-mono whitespace-nowrap">
                      {f.sellerGstin || '—'}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap tabular-nums">
                      {f.platformsCount} active
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums whitespace-nowrap">
                      ₹{formatInr(f.totalTaxable)}
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums whitespace-nowrap">
                      ₹{formatInr(f.totalTax)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {f.hasGstr3b ? (
                        <span className="inline-flex items-center gap-1 text-[#0D9488] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {f.hasGstr2b ? '3B + 2B ITC' : '3B ready'}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void deleteFilingSummary(f.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove summary"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
