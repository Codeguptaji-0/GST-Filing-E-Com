/**
 * Auto-detection of e-commerce platform GST report files (including recursive zip expansion).
 * Ported faithfully from gst_autodetect.py.
 */
import AdmZip from 'adm-zip';
import * as XLSX from 'xlsx';
import { parseCsvBuffer, readWorkbook, sheetToObjects } from './parsers.js';

export type FileKind =
  | 'amazon_mtr'
  | 'amazon_rtf'
  | 'flipkart_gstr'
  | 'flipkart_sales'
  | 'meesho_sales'
  | 'meesho_returns'
  | 'meesho_invoices'
  | 'gstr2b'
  | 'portal_error_report'
  | 'ignored'
  | 'unknown';

export const KIND_INFO: Record<FileKind, [platform: string, label: string]> = {
  amazon_mtr: ['Amazon', 'MTR tax report (CSV) — invoice numbers + transactions'],
  amazon_rtf: ['Amazon', 'GST Ready-to-File report — B2CS/B2CL/HSN summaries'],
  flipkart_gstr: ['Flipkart', 'GSTR return report — official aggregates + HSN + invoice series'],
  flipkart_sales: ['Flipkart', 'Sales Report — per-invoice sales/returns + cashback credit notes'],
  meesho_sales: ['Meesho', 'GST report — TCS sales'],
  meesho_returns: ['Meesho', 'GST report — TCS sales returns'],
  meesho_invoices: ['Meesho', 'Supplier Tax Invoice details — invoice/credit-note series'],
  gstr2b: ['GST Portal', 'GSTR-2B auto-drafted ITC statement (JSON) — fills GSTR-3B Table 4'],
  portal_error_report: ['GST Portal', 'Error report from a previous GSTR-1 upload — checked against this build'],
  ignored: ['—', 'Ignored'],
  unknown: ['—', 'Not recognized'],
};

const MONTH_NAMES: Record<string, number> = {
  JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4, MAY: 5, JUNE: 6,
  JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12,
  JAN: 1, FEB: 2, MAR: 3, APR: 4, JUN: 6, JUL: 7, AUG: 8,
  SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12,
};

const PERIOD_RE = /^(0[1-9]|1[0-2])20\d{2}$/;
export const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_ZIP_DEPTH = 3;

export interface DetectedFile {
  name: string;
  kind: FileKind;
  data: Buffer;
  periodHint: string | null;
  message: string;
  excluded: boolean;
  platform: string;
  label: string;
}

function makeDetected(
  name: string,
  kind: FileKind,
  data: Buffer = Buffer.alloc(0),
  periodHint: string | null = null,
  message = ''
): DetectedFile {
  const [platform, label] = KIND_INFO[kind] ?? ['—', 'Not recognized'];
  return { name, kind, data, periodHint, message, excluded: false, platform, label };
}

function periodFromFilename(name: string): string | null {
  const up = name.toUpperCase();
  for (const [mname, mnum] of Object.entries(MONTH_NAMES)) {
    const m = up.match(new RegExp(`\\b${mname}[\\s_\\-]*(20\\d{2})`));
    if (m) return `${String(mnum).padStart(2, '0')}${m[1]}`;
  }
  const range = up.match(/(20\d{2})-(\d{2})-\d{2}[_\- ]+(20\d{2})-(\d{2})-\d{2}/);
  if (range && range[1] === range[3] && range[2] === range[4]) {
    return `${range[2]}${range[1]}`;
  }
  const meesho = up.match(/_(\d{1,2})_(20\d{2})/);
  if (meesho) {
    const mnum = Number(meesho[1]);
    if (mnum >= 1 && mnum <= 12) return `${String(mnum).padStart(2, '0')}${meesho[2]}`;
  }
  return null;
}

function extractMonthYear(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y >= 2000 && parsed.y <= 2099) {
      return `${String(parsed.m).padStart(2, '0')}${parsed.y}`;
    }
  }
  const s = String(val).trim();
  const ymd = s.match(/^(20\d{2})[\-/](\d{1,2})[\-/](\d{1,2})/);
  if (ymd) return `${ymd[2].padStart(2, '0')}${ymd[1]}`;
  const dmy = s.match(/^(\d{1,2})[\-/](\d{1,2})[\-/](20\d{2})/);
  if (dmy) {
    const m = Number(dmy[2]);
    if (m >= 1 && m <= 12) return `${String(m).padStart(2, '0')}${dmy[3]}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime()) && dt.getFullYear() >= 2000 && dt.getFullYear() <= 2099) {
    return `${String(dt.getMonth() + 1).padStart(2, '0')}${dt.getFullYear()}`;
  }
  return null;
}

function periodFromDates(values: unknown[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values.slice(0, 2000)) {
    const p = extractMonthYear(v);
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [k, c] of counts.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

function periodFromFyMonth(rows: Record<string, any>[]): string | null {
  if (rows.length === 0) return null;
  if (!('month_number' in rows[0]) || !('financial_year' in rows[0])) return null;
  const counts = new Map<number, number>();
  let fy = '';
  for (const r of rows.slice(0, 500)) {
    const m = Number(r['month_number']);
    if (Number.isFinite(m) && m >= 1 && m <= 12) {
      const mi = Math.trunc(m);
      counts.set(mi, (counts.get(mi) ?? 0) + 1);
    }
    if (!fy && r['financial_year']) fy = String(r['financial_year']);
  }
  if (!fy || counts.size === 0) return null;
  let month = 0;
  let best = 0;
  for (const [k, c] of counts.entries()) {
    if (c > best) {
      month = k;
      best = c;
    }
  }
  const years = fy.match(/20\d{2}/g);
  if (!years || years.length === 0) return null;
  const year = month >= 4 ? years[0] : (years[1] ?? String(Number(years[0]) + 1));
  return `${String(month).padStart(2, '0')}${year}`;
}

function detectCsv(name: string, data: Buffer): DetectedFile {
  let rows: Record<string, string>[];
  try {
    rows = parseCsvBuffer(data).slice(0, 2000);
  } catch (exc) {
    return makeDetected(name, 'unknown', data, null, `CSV could not be read: ${String(exc)}`);
  }
  const cols = new Set(rows.length > 0 ? Object.keys(rows[0]) : []);
  if (
    cols.has('Transaction Type') &&
    cols.has('Invoice Number') &&
    (cols.has('Seller Gstin') || cols.has('Ship To State'))
  ) {
    let hint: string | null = null;
    for (const c of ['Invoice Date', 'Order Date']) {
      if (cols.has(c)) {
        hint = periodFromDates(rows.map((r) => r[c]));
        if (hint) break;
      }
    }
    return makeDetected(name, 'amazon_mtr', data, hint ?? periodFromFilename(name));
  }
  return makeDetected(name, 'unknown', data, null, 'CSV columns do not match any known platform report.');
}

function detectExcel(name: string, data: Buffer): DetectedFile {
  let wb: XLSX.WorkBook;
  try {
    wb = readWorkbook(data);
  } catch (exc) {
    return makeDetected(name, 'unknown', data, null, `Excel could not be read: ${String(exc)}`);
  }

  const sheets = new Set(wb.SheetNames);

  if (sheets.has('GSTIN') && sheets.has('B2C Small')) {
    return makeDetected(name, 'amazon_rtf', data, periodFromFilename(name));
  }

  if (sheets.has('Section 7(A)(2) in GSTR-1') || sheets.has('Section 7(B)(2) in GSTR-1')) {
    return makeDetected(name, 'flipkart_gstr', data, periodFromFilename(name));
  }

  if (sheets.has('Sales Report')) {
    const rows = sheetToObjects(wb, 'Sales Report').slice(0, 500);
    const cols = new Set(rows.length > 0 ? Object.keys(rows[0]) : []);
    if (cols.has('Buyer Invoice ID') || cols.has('Event Type')) {
      let hint: string | null = null;
      for (const c of ['Buyer Invoice Date', 'Order Date']) {
        if (cols.has(c)) {
          hint = periodFromDates(rows.map((r) => r[c]));
          if (hint) break;
        }
      }
      return makeDetected(name, 'flipkart_sales', data, hint ?? periodFromFilename(name));
    }
  }

  if (sheets.has('Invoice_Info')) {
    const rows = sheetToObjects(wb, 'Invoice_Info').slice(0, 500);
    const cols = new Set(rows.length > 0 ? Object.keys(rows[0]) : []);
    if (cols.has('Invoice No.')) {
      const hint = cols.has('Order Date') ? periodFromDates(rows.map((r) => r['Order Date'])) : null;
      return makeDetected(name, 'meesho_invoices', data, hint ?? periodFromFilename(name));
    }
  }

  const dataSheets = wb.SheetNames.filter((s) => s !== 'Help');
  if (dataSheets.length > 0) {
    const rows = sheetToObjects(wb, dataSheets[0]).slice(0, 500);
    const cols = new Set(rows.length > 0 ? Object.keys(rows[0]) : []);
    const needed = ['gstin', 'sub_order_num', 'end_customer_state_new', 'total_taxable_sale_value'];
    if (needed.every((c) => cols.has(c))) {
      const base = name.split(' ▸ ').pop()!.replace(/\\/g, '/').split('/').pop()!.toLowerCase();
      const kind: FileKind = base.includes('return') ? 'meesho_returns' : 'meesho_sales';
      const hint = periodFromFyMonth(rows) ?? periodFromFilename(name);
      let msg = '';
      if (!base.includes('tcs_sales')) {
        msg =
          `Classified as Meesho ${kind === 'meesho_returns' ? 'returns' : 'sales'} by content, ` +
          'but the filename is non-standard — keep Meesho original names (tcs_sales.xlsx / tcs_sales_return.xlsx) so sales and returns cannot be confused.';
      }
      return makeDetected(name, kind, data, hint, msg);
    }
  }

  let msg = 'Excel sheets/columns do not match any known platform report.';
  if (name.toLowerCase().replace(/[^a-z0-9]/g, '').includes('gstr2b')) {
    msg =
      "Looks like the GSTR-2B Excel — this tool reads the GSTR-2B JSON instead: portal → Returns Dashboard → GSTR-2B → Download → 'GENERATE JSON FILE TO DOWNLOAD', then put that .json here.";
  }
  return makeDetected(name, 'unknown', data, null, msg);
}

function detectJson(name: string, data: Buffer): DetectedFile {
  let root: any;
  try {
    root = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''));
  } catch (exc) {
    return makeDetected(name, 'unknown', data, null, `JSON could not be parsed: ${String(exc)}`);
  }
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    return makeDetected(name, 'unknown', data, null, 'JSON root is not an object — not a GST file.');
  }

  const inner = root.data && typeof root.data === 'object' ? root.data : root;
  if (
    (inner.docdata && typeof inner.docdata === 'object') ||
    ('rtnprd' in inner && ('itcsumm' in inner || 'docdata' in inner))
  ) {
    const rtnprd = String(inner.rtnprd ?? '');
    const hint = PERIOD_RE.test(rtnprd) ? rtnprd : periodFromFilename(name);
    return makeDetected(name, 'gstr2b', data, hint);
  }

  if (root.error_report && typeof root.error_report === 'object') {
    const fp = String(root.fp ?? '');
    const hint = PERIOD_RE.test(fp) ? fp : periodFromFilename(name);
    return makeDetected(name, 'portal_error_report', data, hint);
  }

  if ('gstin' in root && 'fp' in root && 'hash' in root) {
    return makeDetected(name, 'ignored', Buffer.alloc(0), null, 'GSTR-1 JSON generated by this tool — ignored.');
  }
  if ('gstin' in root && 'ret_period' in root) {
    return makeDetected(name, 'ignored', Buffer.alloc(0), null, 'GSTR-3B JSON generated by this tool — ignored.');
  }

  return makeDetected(
    name,
    'unknown',
    data,
    null,
    "JSON does not match the GSTR-2B format (expected the file from portal → GSTR-2B → Download → 'GENERATE JSON FILE TO DOWNLOAD')."
  );
}

function detectOne(name: string, data: Buffer): DetectedFile {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return makeDetected(name, 'ignored', Buffer.alloc(0), null, 'PDF invoice copy — not needed for filing data.');
  }
  if (['.png', '.jpg', '.jpeg', '.txt', '.docx'].some((ext) => lower.endsWith(ext))) {
    return makeDetected(name, 'ignored', Buffer.alloc(0), null, 'Not a report file.');
  }
  if (['.xlsx', '.xls', '.xlsm'].some((ext) => lower.endsWith(ext))) {
    return detectExcel(name, data);
  }
  if (lower.endsWith('.csv')) {
    return detectCsv(name, data);
  }
  if (lower.endsWith('.json')) {
    return detectJson(name, data);
  }
  return makeDetected(name, 'unknown', Buffer.alloc(0), null, 'Unsupported file type.');
}

function scanBlob(name: string, data: Buffer, results: DetectedFile[], zipDepth = 0): void {
  if (data.length > MAX_FILE_BYTES) {
    results.push(
      makeDetected(
        name,
        'ignored',
        Buffer.alloc(0),
        null,
        `File is larger than ${MAX_FILE_BYTES / (1024 * 1024)} MB and was not scanned.`
      )
    );
    return;
  }

  if (name.toLowerCase().endsWith('.zip')) {
    if (zipDepth >= MAX_ZIP_DEPTH) {
      results.push(makeDetected(name, 'ignored', Buffer.alloc(0), null, 'Zip nested too deep — not scanned.'));
      return;
    }
    try {
      const zip = new AdmZip(data);
      let pdfCount = 0;
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue;
        const member = entry.entryName.split('/').pop() ?? entry.entryName;
        if (!member || member.startsWith('._')) continue;
        const display = `${name} ▸ ${member}`;
        if (entry.header.size > MAX_FILE_BYTES) {
          results.push(makeDetected(display, 'ignored', Buffer.alloc(0), null, 'Zip member too large — not scanned.'));
          continue;
        }
        if (member.toLowerCase().endsWith('.pdf')) {
          pdfCount += 1;
          continue;
        }
        scanBlob(display, entry.getData(), results, zipDepth + 1);
      }
      if (pdfCount > 0) {
        results.push(
          makeDetected(
            `${name} ▸ (${pdfCount} PDF invoice copies)`,
            'ignored',
            Buffer.alloc(0),
            null,
            'PDF invoice copies — not needed for filing data.'
          )
        );
      }
    } catch {
      results.push(
        makeDetected(name, 'unknown', Buffer.alloc(0), null, 'File has a .zip name but is not a readable zip archive.')
      );
    }
    return;
  }

  results.push(detectOne(name, data));
}

export function scanFiles(namedBlobs: Array<{ name: string; data: Buffer }>): DetectedFile[] {
  const results: DetectedFile[] = [];
  for (const { name, data } of namedBlobs) {
    scanBlob(name, data, results, 0);
  }
  return results;
}
