/**
 * Full GST Helper build pipeline (GSTR-1 Tables 5/7/12/13 + GSTR-3B + validation + guidance).
 * Ported faithfully from gst_builder.py.
 */
import { DetectedFile, FileKind } from './autodetect.js';
import {
  B2clInvoice,
  DocEntry,
  HsnRow,
  SeriesRow,
  parseAmazonMtrExtras,
  parseAmazonRtfExtras,
  parseFlipkartGstrExtras,
  parseFlipkartSalesReport,
  parseMeeshoHsn,
  parseMeeshoInvoiceDetails,
  reconcileHsnTax,
} from './extParsers.js';
import {
  Gstr2bResult,
  TAX_HEADS,
  buildGstr3bPayload,
  compute31aAnd32,
  parseGstr2bJson,
  validateGstr3b,
} from './gstr3bBuilder.js';
import {
  B2csCsvRow,
  BreakdownStats,
  GSTConsolidator,
  GSTR_VERSION,
  PORTAL_JSON_HASH,
  PlatformBreakdownStat,
  ReportParsers,
  STATE_NAMES,
  TaxRecord,
  portalNum,
  round2,
  toFloat,
} from './parsers.js';
import { checkGstr1Rules, explainPortalError } from './portalRules.js';

const DOC_NUM_INVOICE = 1;
const DOC_NUM_DEBIT = 4;
const DOC_NUM_CREDIT = 5;

export interface Guidance {
  level: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface PlatformStatus {
  name: string;
  status: 'ok' | 'partial' | 'error' | 'missing';
  detail: string;
  records: number;
  taxable: number;
  tax: number;
}

export interface TableCard {
  id: string;
  table_no: string;
  title: string;
  subtitle: string;
  stats: Array<{ label: string; value: string | number }>;
  headers: string[];
  rows: Array<Array<string | number>>;
  json_str: string;
  filename: string;
}

export interface ScanEntry {
  name: string;
  status: 'ok' | 'error' | 'warning' | 'ignored';
  platform: string;
  kind: string;
  message: string;
}

export interface BuildResult {
  period: string;
  sellerGstin: string;
  scanEntries: ScanEntry[];
  guidance: Guidance[];
  platforms: PlatformStatus[];
  totals: PlatformBreakdownStat;
  cards: TableCard[];
  payloadFull: Record<string, any>;
  payload3b: Record<string, any>;
  csvRows: B2csCsvRow[];
  breakdownStats: BreakdownStats;
  recordsByPlatform: Record<'Flipkart' | 'Amazon' | 'Meesho', TaxRecord[]>;
  ok: boolean;
}

const DOWNLOAD_HELP: Record<string, string> = {
  amazon_mtr:
    'Amazon Seller Central → Reports → Tax Document Library → Merchant Tax Report (MTR) B2C for the month.',
  amazon_rtf:
    "Amazon Seller Central → GST Reports → 'GST Ready-to-File Reports' card → Download Report.",
  flipkart_gstr: 'Flipkart Seller Hub → Reports → GST Reports → GSTR return report.',
  flipkart_sales: 'Flipkart Seller Hub → Reports → Sales Report for the month.',
  meesho_sales:
    'Meesho Supplier Panel → Download → GST Report (contains tcs_sales.xlsx + tcs_sales_return.xlsx).',
  meesho_invoices:
    'Meesho Supplier Panel → Download → Supplier Tax Invoice (contains Tax_invoice_details.xlsx).',
  gstr2b:
    "GST portal → Returns Dashboard → select the month → GSTR-2B tile → Download → 'GENERATE JSON FILE TO DOWNLOAD' (a .json file).",
};

const KINDS_TITLE: Record<string, string> = {
  amazon_mtr: 'Amazon MTR',
  amazon_rtf: 'Amazon Ready-to-File',
  flipkart_gstr: 'Flipkart GSTR report',
  flipkart_sales: 'Flipkart Sales Report',
  meesho_sales: 'Meesho GST sales',
  meesho_returns: 'Meesho GST returns',
  meesho_invoices: 'Meesho invoice details',
  gstr2b: 'GSTR-2B (ITC statement)',
  portal_error_report: 'GST portal error report',
};

function fmtPeriod(period: string): string {
  return period.length === 6 ? `${period.slice(0, 2)}/${period.slice(2)}` : period;
}

function fmtMoney(v: number): string {
  return v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildSeries(docs: DocEntry[], policy: 'runs' | 'span'): SeriesRow[] {
  const out: SeriesRow[] = [];
  const grouped = new Map<string, { kind: DocEntry['kind']; items: Array<[number, string, boolean]> }>();
  const singletons: SeriesRow[] = [];
  const seen = new Set<string>();

  for (const d of docs) {
    if (seen.has(d.docId)) continue;
    seen.add(d.docId);
    const m = d.docId.match(/^(.*?)(\d+)$/);
    if (!m) {
      const c = d.cancelled ? 1 : 0;
      singletons.push({ kind: d.kind, frm: d.docId, to: d.docId, totnum: 1, cancel: c, net: 1 - c });
      continue;
    }
    const [, prefix, numS] = m;
    const key = `${d.kind}|${prefix}|${numS.length}`;
    const bucket = grouped.get(key) ?? { kind: d.kind, items: [] };
    bucket.items.push([Number(numS), d.docId, Boolean(d.cancelled)]);
    grouped.set(key, bucket);
  }

  for (const { kind, items } of grouped.values()) {
    items.sort((a, b) => a[0] - b[0]);
    if (policy === 'span') {
      const span = items[items.length - 1][0] - items[0][0] + 1;
      const explicitCancel = items.filter((x) => x[2]).length;
      const gaps = span - items.length;
      const cancel = gaps + explicitCancel;
      out.push({
        kind,
        frm: items[0][1],
        to: items[items.length - 1][1],
        totnum: span,
        cancel,
        net: span - cancel,
      });
    } else {
      let run: Array<[number, string, boolean]> = [];
      const flush = () => {
        if (run.length === 0) return;
        const cancel = run.filter((x) => x[2]).length;
        out.push({
          kind,
          frm: run[0][1],
          to: run[run.length - 1][1],
          totnum: run.length,
          cancel,
          net: run.length - cancel,
        });
      };
      for (const item of items) {
        if (run.length > 0 && item[0] !== run[run.length - 1][0] + 1) {
          flush();
          run = [];
        }
        run.push(item);
      }
      flush();
    }
  }

  out.push(...singletons);
  out.sort((a, b) => a.kind.localeCompare(b.kind) || a.frm.localeCompare(b.frm));
  return out;
}

export function mergeHsn(rows: HsnRow[]): HsnRow[] {
  const merged = new Map<string, HsnRow>();
  for (const r of rows) {
    const key = `${r.hsn}|${r.uqc}|${r.rate}`;
    const m = merged.get(key);
    if (!m) {
      merged.set(key, { ...r });
    } else {
      m.qty += r.qty;
      m.txval += r.txval;
      m.iamt += r.iamt;
      m.camt += r.camt;
      m.samt += r.samt;
      m.csamt += r.csamt;
      if (!m.desc) m.desc = r.desc;
    }
  }
  const out: HsnRow[] = [];
  for (const m of merged.values()) {
    m.qty = round2(m.qty);
    m.txval = round2(m.txval);
    m.iamt = round2(m.iamt);
    m.camt = round2(m.camt);
    m.samt = round2(m.samt);
    m.csamt = round2(m.csamt);
    out.push(m);
  }
  out.sort((a, b) => Math.abs(b.txval) - Math.abs(a.txval) || a.hsn.localeCompare(b.hsn));
  return out;
}

function hsnSection(rows: HsnRow[]) {
  return {
    hsn_b2c: rows.map((r, i) => {
      const entry: Record<string, any> = {
        num: i + 1,
        hsn_sc: r.hsn,
        uqc: r.uqc,
        qty: portalNum(r.qty),
        txval: portalNum(r.txval),
        iamt: portalNum(r.iamt),
        camt: portalNum(r.camt),
        samt: portalNum(r.samt),
        csamt: portalNum(r.csamt),
        rt: portalNum(r.rate),
      };
      if (r.desc) entry.desc = r.desc;
      return entry;
    }),
  };
}

function docIssueSection(series: SeriesRow[]) {
  const docDet: Array<{ doc_num: number; docs: Record<string, any>[] }> = [];
  for (const [docNum, kind] of [
    [DOC_NUM_INVOICE, 'invoice'],
    [DOC_NUM_DEBIT, 'debit'],
    [DOC_NUM_CREDIT, 'credit'],
  ] as const) {
    const rows = series.filter((s) => s.kind === kind);
    if (rows.length === 0) continue;
    docDet.push({
      doc_num: docNum,
      docs: rows.map((s, i) => ({
        num: i + 1,
        from: s.frm,
        to: s.to,
        totnum: s.totnum,
        cancel: s.cancel,
        net_issue: s.net,
      })),
    });
  }
  return { doc_det: docDet };
}

function b2clSection(invoices: B2clInvoice[]) {
  const byPos = new Map<string, B2clInvoice[]>();
  for (const inv of invoices) {
    const list = byPos.get(inv.pos) ?? [];
    list.push(inv);
    byPos.set(inv.pos, list);
  }
  return [...byPos.keys()].sort().map((pos) => ({
    pos,
    inv: byPos.get(pos)!.map((inv) => {
      const item: Record<string, any> = {
        inum: inv.inum,
        idt: inv.idt,
        val: portalNum(inv.val),
        itms: [
          {
            num: 1,
            itm_det: {
              rt: portalNum(inv.rate),
              txval: portalNum(inv.txval),
              iamt: portalNum(inv.iamt),
              csamt: portalNum(inv.csamt),
            },
          },
        ],
      };
      if (inv.etin) item.etin = inv.etin;
      return item;
    }),
  }));
}

function makePayload(gstin: string, period: string, sections: Record<string, any>) {
  const payload: Record<string, any> = {
    gstin,
    fp: period,
    version: GSTR_VERSION,
    hash: PORTAL_JSON_HASH,
  };
  for (const [k, v] of Object.entries(sections)) {
    if (v && (!Array.isArray(v) || v.length > 0)) {
      payload[k] = v;
    }
  }
  return payload;
}

export function validateFullPayload(payload: Record<string, any>): {
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const key of ['gstin', 'fp', 'version', 'hash']) {
    if (!(key in payload)) errors.push(`Missing root key '${key}'.`);
  }
  const fp = String(payload.fp ?? '');
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(fp)) {
    errors.push(`Return period '${fp}' is not MMYYYY.`);
  }

  const rules = checkGstr1Rules(payload);
  errors.push(...rules.errors);
  warnings.push(...rules.warnings);

  const seen = new Set<string>();
  const b2cs: Record<string, any>[] = payload.b2cs ?? [];
  b2cs.forEach((row, i) => {
    const key = `${row.pos}|${row.rt}|${row.sply_ty}`;
    if (seen.has(key)) errors.push(`b2cs[${i}]: duplicate POS+rate row ${key} — portal will reject.`);
    seen.add(key);
    const expected = round2((toFloat(row.txval) * toFloat(row.rt)) / 100.0);
    const got = round2(toFloat(row.iamt) + toFloat(row.camt) + toFloat(row.samt));
    if (Math.abs(expected - got) > 0.02) {
      errors.push(`b2cs[${i}] POS ${row.pos}: tax ${got} does not match txval×rate = ${expected}.`);
    }
    if (toFloat(row.txval) < 0) {
      const pos = String(row.pos);
      warnings.push(
        `B2CS row for ${pos}-${STATE_NAMES[pos] ?? '?'} is NEGATIVE (${row.txval}): returns exceeded sales this month for that state. The portal may reject negative B2CS rows — consult your tax advisor (usually adjusted against next month).`
      );
    }
  });

  const hsnRows: Record<string, any>[] = payload.hsn?.hsn_b2c ?? [];
  const hsnSeen = new Set<string>();
  hsnRows.forEach((row, i) => {
    const hsnSc = String(row.hsn_sc ?? '');
    if (!/^\d{4}(\d{2})?(\d{2})?$/.test(hsnSc)) {
      errors.push(`HSN row ${i + 1}: code '${hsnSc}' is not a valid 4/6/8-digit HSN.`);
    }
    const hkey = `${hsnSc}|${row.uqc}|${row.rt}`;
    if (hsnSeen.has(hkey)) errors.push(`HSN row ${i + 1}: duplicate HSN+UQC+rate ${hkey} — portal will reject.`);
    hsnSeen.add(hkey);
    const expected = round2((toFloat(row.txval) * toFloat(row.rt)) / 100.0);
    const got = round2(toFloat(row.iamt) + toFloat(row.camt) + toFloat(row.samt));
    if (Math.abs(expected - got) > 1.0) {
      warnings.push(`HSN ${row.hsn_sc}: tax ${got} vs txval×rate ${expected} differs by more than Rs 1 — verify.`);
    }
  });

  for (const det of payload.doc_issue?.doc_det ?? []) {
    for (const row of det.docs ?? []) {
      if (row.net_issue !== row.totnum - row.cancel) {
        errors.push(`Table 13 row ${row.from}: net must equal total - cancelled.`);
      }
    }
  }

  if (hsnRows.length > 0) {
    const hsnTotal = hsnRows.reduce((s, r) => s + toFloat(r.txval), 0);
    const b2csTotal = b2cs.reduce((s, r) => s + toFloat(r.txval), 0);
    let b2clTotal = 0;
    for (const grp of payload.b2cl ?? []) {
      for (const inv of grp.inv ?? []) {
        for (const itm of inv.itms ?? []) {
          b2clTotal += toFloat(itm.itm_det?.txval);
        }
      }
    }
    if (Math.abs(hsnTotal - (b2csTotal + b2clTotal)) > 1.0) {
      warnings.push(
        `HSN summary total (${hsnTotal.toFixed(2)}) differs from B2CS+B2CL total (${(b2csTotal + b2clTotal).toFixed(2)}) by more than Rs 1 — the portal cross-checks these. Verify before filing.`
      );
    }
  }

  return { errors, warnings };
}

const ROW_KEYS: Record<string, string[]> = {
  b2cs: ['pos', 'rt', 'sply_ty'],
  b2cl: ['pos', 'inum'],
  hsn: ['hsn_sc', 'uqc', 'rt'],
  doc_issue: ['from'],
};

function flattenErrors(node: any, ctx: Record<string, any>): Record<string, any>[] {
  const found: Record<string, any>[] = [];
  if (Array.isArray(node)) {
    for (const item of node) found.push(...flattenErrors(item, ctx));
  } else if (node && typeof node === 'object') {
    const here: Record<string, any> = { ...ctx };
    for (const [k, v] of Object.entries(node)) {
      if (!v || typeof v !== 'object') here[k] = v;
    }
    if ('error_msg' in node || 'error_cd' in node) found.push(here);
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') found.push(...flattenErrors(v, here));
    }
  }
  return found;
}

function sameVal(a: unknown, b: unknown): boolean {
  if (String(a) === String(b)) return true;
  const na = Number(a);
  const nb = Number(b);
  return Number.isFinite(na) && Number.isFinite(nb) && Math.abs(na - nb) < 1e-6;
}

function payloadRows(payload: Record<string, any>, section: string): Record<string, any>[] {
  if (section === 'b2cs') return payload.b2cs ?? [];
  if (section === 'b2cl') {
    const out: Record<string, any>[] = [];
    for (const g of payload.b2cl ?? []) {
      for (const inv of g.inv ?? []) out.push({ pos: g.pos, ...inv });
    }
    return out;
  }
  if (section === 'hsn') return payload.hsn?.hsn_b2c ?? [];
  if (section === 'doc_issue') {
    const out: Record<string, any>[] = [];
    for (const det of payload.doc_issue?.doc_det ?? []) {
      for (const d of det.docs ?? []) out.push(d);
    }
    return out;
  }
  return [];
}

export function reviewPortalErrorReport(data: Buffer, payload: Record<string, any>): Guidance[] {
  let report: any;
  try {
    report = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''));
  } catch (exc) {
    return [{ level: 'warning', title: 'Portal error report unreadable', detail: String(exc) }];
  }
  const out: Guidance[] = [];
  for (const [section, body] of Object.entries(report.error_report ?? {})) {
    const keys = ROW_KEYS[section];
    const current = payloadRows(payload, section);
    for (const err of flattenErrors(body, {})) {
      const code = String(err.error_cd ?? '');
      const msg = String(err.error_msg ?? '');
      const ident = (keys ?? [])
        .filter((k) => k in err)
        .map((k) => `${k}=${err[k]}`)
        .join(', ');
      let level: Guidance['level'] = 'warning';
      let status = 'Cannot auto-verify this section — check it manually.';
      if (keys) {
        const present = current.some((r) =>
          keys.filter((k) => k in err).every((k) => sameVal(r[k], err[k]))
        );
        if (present) {
          level = 'error';
          status = 'STILL PRESENT in this build — fix before uploading again.';
        } else {
          level = 'info';
          status = 'FIXED in this build — upload the newly generated JSON.';
        }
      }
      out.push({
        level,
        title: `Portal rejected ${section.toUpperCase()} row (${code || 'no code'})`,
        detail: `${msg} [${ident || 'row details in report'}]\nWhat it means: ${explainPortalError(code, msg)}\n${status}`,
      });
    }
  }
  if (out.length === 0) {
    out.push({
      level: 'info',
      title: 'Portal error report has no row errors',
      detail: 'The report lists no rejected rows.',
    });
  }
  return out;
}

function resolvePeriod(detected: DetectedFile[], requested: string): { period: string; guidance: Guidance[] } {
  const guidance: Guidance[] = [];
  const hints = detected
    .filter((d) => d.periodHint && d.kind !== 'ignored' && d.kind !== 'unknown')
    .map((d) => d.periodHint!);

  let period = '';
  if (requested) {
    if (!/^(0[1-9]|1[0-2])\d{4}$/.test(requested)) {
      throw new Error(`Return period '${requested}' is not valid — use MMYYYY, e.g. 062026.`);
    }
    period = requested;
  } else if (hints.length > 0) {
    const counts = new Map<string, number>();
    for (const h of hints) counts.set(h, (counts.get(h) ?? 0) + 1);
    period = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    guidance.push({
      level: 'info',
      title: `Return period auto-detected: ${fmtPeriod(period)}`,
      detail: 'Detected from the dates inside your files. Set it explicitly if this is wrong.',
    });
  } else {
    throw new Error('Could not auto-detect the return period from the files — enter it explicitly (MMYYYY).');
  }

  for (const d of detected) {
    if (d.kind === 'ignored' || d.kind === 'unknown') continue;
    if (d.periodHint && d.periodHint !== period) {
      d.excluded = true;
      d.message = `File is for ${fmtPeriod(d.periodHint)} but you are filing ${fmtPeriod(period)} — EXCLUDED to protect your filing.`;
    }
  }

  const excluded = detected.filter((d) => d.excluded);
  if (excluded.length > 0) {
    guidance.push({
      level: 'warning',
      title: `${excluded.length} file(s) from a different month excluded`,
      detail: excluded.map((d) => `• ${d.name} → ${d.message}`).join('\n'),
    });
  }

  return { period, guidance };
}

export function buildGstPackage(detected: DetectedFile[], requestedPeriod = ''): BuildResult {
  const guidance: Guidance[] = [];
  const { period, guidance: periodGuidance } = resolvePeriod(detected, requestedPeriod.trim());
  guidance.push(...periodGuidance);

  const active = new Map<FileKind, DetectedFile[]>();
  for (const d of detected) {
    if (!d.excluded && d.kind !== 'ignored' && d.kind !== 'unknown') {
      const list = active.get(d.kind) ?? [];
      list.push(d);
      active.set(d.kind, list);
    }
  }

  for (const [kind, files] of active.entries()) {
    if (files.length > 1) {
      const matching = files.filter((f) => f.periodHint === period);
      const keep = (matching.length > 0 ? matching : files).slice(-1)[0];
      const skippedNames: string[] = [];
      for (const extra of files) {
        if (extra === keep) continue;
        extra.excluded = true;
        extra.message = `Duplicate ${extra.label} — using ${keep.name} instead.`;
        skippedNames.push(extra.name);
      }
      guidance.push({
        level: 'warning',
        title: `Multiple ${KINDS_TITLE[kind] ?? kind} files found`,
        detail: `Using ${keep.name}; skipped: ${skippedNames.join(', ')}. Remove stale copies from the folder to avoid mistakes.`,
      });
      active.set(kind, [keep]);
    }
  }

  const unknown = detected.filter((d) => d.kind === 'unknown');
  if (unknown.length > 0) {
    guidance.push({
      level: 'warning',
      title: `${unknown.length} file(s) not recognized`,
      detail:
        unknown.map((d) => `• ${d.name}: ${d.message}`).join('\n') +
        '\nIf one of these is a platform GST report, check the Help guide for the expected report format.',
    });
  }

  const dataOf = (kind: FileKind): Buffer | null => active.get(kind)?.[0]?.data ?? null;

  const platforms: PlatformStatus[] = [];
  const recordsByPlatform: Record<'Flipkart' | 'Amazon' | 'Meesho', TaxRecord[]> = {
    Flipkart: [],
    Amazon: [],
    Meesho: [],
  };
  const allHsn: HsnRow[] = [];
  const allSeries: SeriesRow[] = [];
  const allB2cl: B2clInvoice[] = [];
  const sellerGstins: Record<string, string> = {};

  const addHsn = (rows: HsnRow[], source: string) => {
    const { rows: fixed, warnings } = reconcileHsnTax(rows, source);
    allHsn.push(...fixed);
    for (const msg of warnings) {
      guidance.push({
        level: 'warning',
        title: `${source}: HSN tax corrected to match taxable value`,
        detail: msg,
      });
    }
  };

  // --- Amazon ---
  const amzRtf = dataOf('amazon_rtf');
  const amzMtr = dataOf('amazon_mtr');
  if (amzRtf || amzMtr) {
    let status: PlatformStatus = { name: 'Amazon', status: 'ok', detail: '', records: 0, taxable: 0, tax: 0 };
    const notes: string[] = [];
    try {
      if (amzRtf) {
        const parsed = ReportParsers.parseAmazonReadyToFile(amzRtf, undefined, ['B2C Small']);
        const extras = parseAmazonRtfExtras(amzRtf);
        recordsByPlatform.Amazon = parsed.records;
        addHsn(extras.hsn, 'Amazon Ready-to-File');
        allB2cl.push(...extras.b2cl);
        notes.push(...extras.warnings);
        sellerGstins.Amazon = parsed.sellerGstin;
        if (extras.b2cl.length > 0) {
          const uniq = new Set(extras.b2cl.map((i) => i.inum));
          notes.push(`${uniq.size} Amazon B2C Large invoice(s) routed to Table 5.`);
        }
      }
      if (amzMtr) {
        const mtr = parseAmazonMtrExtras(amzMtr);
        allSeries.push(...buildSeries(mtr.docs, 'runs'));
        notes.push(...mtr.warnings);
        if (!amzRtf) {
          const parsed = ReportParsers.parseAmazonMtr(amzMtr);
          recordsByPlatform.Amazon = parsed.records;
          addHsn(mtr.hsn, 'Amazon MTR');
          sellerGstins.Amazon = parsed.sellerGstin;
          notes.push('Values computed from MTR (Ready-to-File not provided — recommended for Amazon official HSN summary).');
        } else if (mtr.sellerGstin && mtr.sellerGstin !== sellerGstins.Amazon) {
          notes.push(`Amazon MTR GSTIN ${mtr.sellerGstin} differs from Ready-to-File GSTIN ${sellerGstins.Amazon} — check!`);
        }
      }
      if (amzRtf && !amzMtr) {
        status.status = 'partial';
        guidance.push({
          level: 'warning',
          title: 'Amazon: invoice numbers missing (Table 13)',
          detail: `The Ready-to-File report has no invoice numbers. Download the MTR B2C CSV as well:\n${DOWNLOAD_HELP.amazon_mtr}`,
        });
      }
      status.detail = notes.join(' ');
    } catch (exc) {
      status = { name: 'Amazon', status: 'error', detail: String(exc instanceof Error ? exc.message : exc), records: 0, taxable: 0, tax: 0 };
      guidance.push({ level: 'error', title: 'Amazon report failed to process', detail: status.detail });
    }
    platforms.push(status);
  } else {
    platforms.push({ name: 'Amazon', status: 'missing', detail: 'No Amazon report found.', records: 0, taxable: 0, tax: 0 });
    guidance.push({
      level: 'info',
      title: 'No Amazon report in the folder',
      detail: `If you sell on Amazon, download:\n• ${DOWNLOAD_HELP.amazon_rtf}\n• ${DOWNLOAD_HELP.amazon_mtr}`,
    });
  }

  // --- Flipkart ---
  const fkGstr = dataOf('flipkart_gstr');
  const fkSales = dataOf('flipkart_sales');
  if (fkGstr || fkSales) {
    let status: PlatformStatus = { name: 'Flipkart', status: 'ok', detail: '', records: 0, taxable: 0, tax: 0 };
    const notes: string[] = [];
    try {
      if (fkGstr) {
        const parsed = ReportParsers.parseFlipkart(fkGstr);
        const extras = parseFlipkartGstrExtras(fkGstr);
        recordsByPlatform.Flipkart = parsed.records;
        addHsn(extras.hsn, 'Flipkart GSTR report');
        allSeries.push(...extras.series);
        allB2cl.push(...extras.b2cl);
        notes.push(...extras.warnings);
        sellerGstins.Flipkart = parsed.sellerGstin;
        if (fkSales) {
          const sales = parseFlipkartSalesReport(fkSales);
          const noteDocs = sales.docs.filter((d) => d.kind === 'credit' || d.kind === 'debit');
          allSeries.push(...buildSeries(noteDocs, 'runs'));
          notes.push(...sales.warnings);
          const gstrTotal = round2(parsed.records.reduce((s, r) => s + r.txval, 0));
          const salesTotal = round2(sales.records.reduce((s, r) => s + r.txval, 0));
          if (Math.abs(gstrTotal - salesTotal) > 1.0) {
            guidance.push({
              level: 'warning',
              title: 'Flipkart reports disagree',
              detail: `GSTR return report total ${gstrTotal} vs Sales Report total ${salesTotal}. Using the official GSTR report values; investigate the difference before filing.`,
            });
          }
        } else {
          status.status = 'partial';
          guidance.push({
            level: 'warning',
            title: 'Flipkart: credit-note series missing (Table 13)',
            detail: `The GSTR return report lists only the invoice series. For returns/cashback credit-note series also add the Sales Report:\n${DOWNLOAD_HELP.flipkart_sales}`,
          });
        }
      } else if (fkSales) {
        const sales = parseFlipkartSalesReport(fkSales);
        recordsByPlatform.Flipkart = sales.records;
        addHsn(sales.hsn, 'Flipkart Sales Report');
        allSeries.push(...buildSeries(sales.docs, 'runs'));
        allB2cl.push(...sales.b2cl);
        notes.push(...sales.warnings);
        sellerGstins.Flipkart = sales.sellerGstin;
        notes.push('Computed from the per-invoice Sales Report (sales − returns − cashback credit notes).');
      }
      status.detail = notes.join(' ');
    } catch (exc) {
      status = { name: 'Flipkart', status: 'error', detail: String(exc instanceof Error ? exc.message : exc), records: 0, taxable: 0, tax: 0 };
      guidance.push({ level: 'error', title: 'Flipkart report failed to process', detail: status.detail });
    }
    platforms.push(status);
  } else {
    platforms.push({ name: 'Flipkart', status: 'missing', detail: 'No Flipkart report found.', records: 0, taxable: 0, tax: 0 });
    guidance.push({
      level: 'info',
      title: 'No Flipkart report in the folder',
      detail: `If you sell on Flipkart, download:\n• ${DOWNLOAD_HELP.flipkart_gstr}\n• ${DOWNLOAD_HELP.flipkart_sales}`,
    });
  }

  // --- Meesho ---
  const msSales = dataOf('meesho_sales');
  const msReturns = dataOf('meesho_returns');
  const msInv = dataOf('meesho_invoices');
  if (msReturns && !msSales) {
    platforms.push({
      name: 'Meesho',
      status: 'error',
      detail: 'Found the RETURNS file but not the sales file (tcs_sales.xlsx) — returns cannot be netted against nothing.',
      records: 0,
      taxable: 0,
      tax: 0,
    });
    guidance.push({
      level: 'error',
      title: 'Meesho: returns file found but sales file missing',
      detail: `tcs_sales_return.xlsx was detected, but tcs_sales.xlsx was not (missing, or excluded as wrong-month). Meesho was NOT included in this build. Add the sales file and re-run:\n${DOWNLOAD_HELP.meesho_sales}`,
    });
  } else if (msSales || msInv) {
    let status: PlatformStatus = { name: 'Meesho', status: 'ok', detail: '', records: 0, taxable: 0, tax: 0 };
    const notes: string[] = [];
    try {
      if (msSales) {
        const parsed = ReportParsers.parseMeesho(msSales, msReturns);
        recordsByPlatform.Meesho = parsed.records;
        addHsn(parseMeeshoHsn(msSales, msReturns), 'Meesho');
        sellerGstins.Meesho = parsed.sellerGstin;
        if (!msReturns) {
          notes.push('No returns file — assuming zero Meesho returns.');
          guidance.push({
            level: 'warning',
            title: 'Meesho returns file not found',
            detail: 'Only tcs_sales.xlsx was found. If you had returns this month, also include tcs_sales_return.xlsx (it is inside the same GST Report zip).',
          });
        }
      } else {
        status.status = 'partial';
        guidance.push({
          level: 'error',
          title: 'Meesho: values missing',
          detail: `Found the Supplier Tax Invoice file but not the GST Report (tcs_sales.xlsx) which carries the amounts:\n${DOWNLOAD_HELP.meesho_sales}`,
        });
      }
      if (msInv) {
        const inv = parseMeeshoInvoiceDetails(msInv);
        allSeries.push(...buildSeries(inv.docs, 'span'));
        notes.push(...inv.warnings);
      } else {
        status.status = 'partial';
        guidance.push({
          level: 'warning',
          title: 'Meesho: invoice series missing (Table 13)',
          detail: `Download the Supplier Tax Invoice file too:\n${DOWNLOAD_HELP.meesho_invoices}`,
        });
      }
      status.detail = notes.join(' ');
    } catch (exc) {
      status = { name: 'Meesho', status: 'error', detail: String(exc instanceof Error ? exc.message : exc), records: 0, taxable: 0, tax: 0 };
      guidance.push({ level: 'error', title: 'Meesho report failed to process', detail: status.detail });
    }
    platforms.push(status);
  } else {
    platforms.push({ name: 'Meesho', status: 'missing', detail: 'No Meesho report found.', records: 0, taxable: 0, tax: 0 });
    guidance.push({
      level: 'info',
      title: 'No Meesho report in the folder',
      detail: `If you sell on Meesho, download:\n• ${DOWNLOAD_HELP.meesho_sales}\n• ${DOWNLOAD_HELP.meesho_invoices}`,
    });
  }

  // --- Seller GSTIN ---
  const gstinValues = Object.values(sellerGstins);
  if (gstinValues.length === 0) {
    throw new Error('No platform report could be processed — nothing to build. Check the files uploaded and try again.');
  }
  const sellerGstin = gstinValues[0];
  const mismatched = Object.entries(sellerGstins).filter(([, g]) => g !== sellerGstin);
  if (mismatched.length > 0) {
    guidance.push({
      level: 'error',
      title: 'Seller GSTIN differs between platforms!',
      detail: `Primary: ${sellerGstin}. Mismatches: ${mismatched.map(([p, g]) => `${p}=${g}`).join(', ')}. All reports must belong to the same GSTIN for one GSTR-1.`,
    });
  }

  // --- Consolidate B2CS ---
  const { csvRows, jsonRows, stats } = GSTConsolidator.consolidate(
    recordsByPlatform.Flipkart,
    recordsByPlatform.Amazon,
    recordsByPlatform.Meesho,
    sellerGstin
  );
  for (const p of platforms) {
    if ((p.name === 'Flipkart' || p.name === 'Amazon' || p.name === 'Meesho') && (p.status === 'ok' || p.status === 'partial')) {
      p.records = recordsByPlatform[p.name].length;
      p.taxable = stats[p.name].taxable;
      p.tax = stats[p.name].tax;
    }
  }

  const mergedHsn = mergeHsn(allHsn);
  allSeries.sort((a, b) => a.kind.localeCompare(b.kind) || a.frm.localeCompare(b.frm));

  // --- Full GSTR-1 payload ---
  const sections: Record<string, any> = { b2cs: jsonRows };
  if (allB2cl.length > 0) sections.b2cl = b2clSection(allB2cl);
  if (mergedHsn.length > 0) sections.hsn = hsnSection(mergedHsn);
  if (allSeries.length > 0) sections.doc_issue = docIssueSection(allSeries);
  const payloadFull = makePayload(sellerGstin, period, sections);

  const { errors, warnings: valWarnings } = validateFullPayload(payloadFull);
  for (const e of errors) guidance.push({ level: 'error', title: 'Validation failed', detail: e });
  for (const w of valWarnings) guidance.push({ level: 'warning', title: 'Check before filing', detail: w });

  const portalErrData = dataOf('portal_error_report');
  if (portalErrData) {
    guidance.push(...reviewPortalErrorReport(portalErrData, payloadFull));
  }

  // --- GSTR-2B / GSTR-3B ---
  let itc: Gstr2bResult | null = null;
  const gstr2bData = dataOf('gstr2b');
  if (gstr2bData) {
    let tile: PlatformStatus = { name: 'GSTR-2B (ITC)', status: 'ok', detail: '', records: 0, taxable: 0, tax: 0 };
    try {
      itc = parseGstr2bJson(gstr2bData);
      if (itc.gstin && itc.gstin !== sellerGstin) {
        guidance.push({
          level: 'error',
          title: 'GSTR-2B belongs to a different GSTIN!',
          detail: `GSTR-2B is for ${itc.gstin} but the sales reports are for ${sellerGstin}. ITC was NOT included — use your own GSTR-2B.`,
        });
        itc = null;
        tile = { name: 'GSTR-2B (ITC)', status: 'error', detail: 'Different GSTIN — not used.', records: 0, taxable: 0, tax: 0 };
      } else if (itc.rtnprd !== period) {
        guidance.push({
          level: 'error',
          title: 'GSTR-2B is not for this filing period!',
          detail: `The GSTR-2B file reports period ${itc.rtnprd || 'unknown'} but you are filing ${fmtPeriod(period)}. ITC was NOT included — download the GSTR-2B for ${fmtPeriod(period)}:\n${DOWNLOAD_HELP.gstr2b}`,
        });
        itc = null;
        tile = { name: 'GSTR-2B (ITC)', status: 'error', detail: 'Wrong or unreadable period — not used.', records: 0, taxable: 0, tax: 0 };
      } else {
        for (const msg of itc.errors) guidance.push({ level: 'error', title: 'GSTR-2B needs manual attention', detail: msg });
        for (const msg of itc.warnings) guidance.push({ level: 'warning', title: 'GSTR-2B check', detail: msg });
        const itcTax = TAX_HEADS.reduce((s, h) => s + itc!.itcOth[h] + itc!.itcIsrc[h], 0);
        tile.records = itc.docCount;
        tile.taxable = round2(itc.itcOth.txval + itc.itcIsrc.txval);
        tile.tax = round2(itcTax);
        tile.detail = `${itc.docCount} document(s) from ${itc.supplierCount} supplier(s) — ITC for Table 4.`;
        if (itc.errors.length > 0) tile.status = 'partial';
      }
    } catch (exc) {
      const msg = String(exc instanceof Error ? exc.message : exc);
      tile = { name: 'GSTR-2B (ITC)', status: 'error', detail: msg, records: 0, taxable: 0, tax: 0 };
      guidance.push({ level: 'error', title: 'GSTR-2B file failed to process', detail: msg });
    }
    platforms.push(tile);
  } else {
    platforms.push({
      name: 'GSTR-2B (ITC)',
      status: 'missing',
      detail: 'No GSTR-2B JSON — GSTR-3B Table 4 (ITC) not computed.',
      records: 0,
      taxable: 0,
      tax: 0,
    });
    guidance.push({
      level: 'info',
      title: 'For GSTR-3B ITC, add your GSTR-2B JSON',
      detail:
        `GSTR-3B Table 4 (your Input Tax Credit — mainly the GST on Amazon/Flipkart/Meesho commissions and fees) comes from the portal's auto-drafted GSTR-2B, not from the marketplace sales reports.\nDownload it and drop it in the same folder, then re-run:\n• ${DOWNLOAD_HELP.gstr2b}\nUntil then the GSTR-3B JSON contains NO Table 4, so the portal's auto-drafted ITC stays untouched — verify it there.`,
    });
  }

  const b2csTaxable = round2(jsonRows.reduce((s, r) => s + toFloat(r.txval), 0));
  const b2csTax = round2(jsonRows.reduce((s, r) => s + toFloat(r.iamt) + toFloat(r.camt) + toFloat(r.samt), 0));
  const b2clTaxable = round2(allB2cl.reduce((s, i) => s + i.txval, 0));
  const b2clTax = round2(allB2cl.reduce((s, i) => s + i.iamt + i.csamt, 0));

  const { t31a, interRows } = compute31aAnd32(jsonRows, allB2cl);
  const payload3b = buildGstr3bPayload(sellerGstin, period, t31a, interRows, itc);
  const { errors: errors3b, warnings: warnings3b } = validateGstr3b(
    payload3b,
    round2(b2csTaxable + b2clTaxable),
    round2(b2csTax + b2clTax)
  );
  for (const e of errors3b) guidance.push({ level: 'error', title: 'GSTR-3B validation failed', detail: e });
  for (const w of warnings3b) guidance.push({ level: 'warning', title: 'GSTR-3B — check before filing', detail: w });
  errors.push(...errors3b);

  const tcsEstimate = t31a.txval > 0 ? round2(0.005 * t31a.txval) : 0;
  if (tcsEstimate > 0) {
    guidance.push({
      level: 'info',
      title: `TCS credit to accept separately (≈ ₹${fmtMoney(tcsEstimate)})`,
      detail:
        'Marketplaces deduct TCS u/s 52 (0.5% of net taxable sales). It is NOT part of GSTR-3B — accept it on the portal under Services → Returns → TDS and TCS credit received, and it lands in your cash ledger before you pay GSTR-3B tax.',
    });
  }

  // --- Cards ---
  const dump = (p: Record<string, any>) => JSON.stringify(p);
  const cards: TableCard[] = [];

  cards.push({
    id: 'b2cs',
    table_no: 'Table 7',
    title: 'B2CS — B2C (Others)',
    subtitle: 'State-wise net taxable supplies through e-commerce',
    stats: [
      { label: 'Rows', value: jsonRows.length },
      { label: 'Taxable ₹', value: fmtMoney(stats.Consolidated.taxable) },
      { label: 'Tax ₹', value: fmtMoney(stats.Consolidated.tax) },
    ],
    headers: ['POS', 'Type', 'Rate %', 'Taxable ₹', 'IGST ₹', 'CGST ₹', 'SGST ₹'],
    rows: jsonRows.map((r) => [
      `${r.pos}-${STATE_NAMES[r.pos] ?? '?'}`,
      r.sply_ty,
      r.rt,
      r.txval,
      r.iamt,
      r.camt,
      r.samt,
    ]),
    json_str: dump(makePayload(sellerGstin, period, { b2cs: jsonRows })),
    filename: 'b2cs.json',
  });

  if (allB2cl.length > 0) {
    const b2clRows = b2clSection(allB2cl);
    cards.push({
      id: 'b2cl',
      table_no: 'Table 5',
      title: 'B2CL — Large B2C invoices',
      subtitle: 'Inter-state invoices above ₹1,00,000 (per invoice)',
      stats: [
        { label: 'Invoices', value: allB2cl.length },
        { label: 'Taxable ₹', value: fmtMoney(allB2cl.reduce((s, i) => s + i.txval, 0)) },
      ],
      headers: ['POS', 'Invoice', 'Date', 'Value ₹', 'Rate %', 'Taxable ₹', 'IGST ₹'],
      rows: allB2cl.map((i) => [
        `${i.pos}-${STATE_NAMES[i.pos] ?? '?'}`,
        i.inum,
        i.idt,
        i.val,
        i.rate,
        i.txval,
        i.iamt,
      ]),
      json_str: dump(makePayload(sellerGstin, period, { b2cl: b2clRows })),
      filename: 'b2cl.json',
    });
  }

  if (mergedHsn.length > 0) {
    cards.push({
      id: 'hsn',
      table_no: 'Table 12',
      title: 'HSN summary (B2C)',
      subtitle: 'Enter in the B2C tab; HSN must be picked from the portal dropdown',
      stats: [
        { label: 'HSN rows', value: mergedHsn.length },
        { label: 'Qty', value: Math.round(mergedHsn.reduce((s, h) => s + h.qty, 0)).toLocaleString('en-IN') },
        { label: 'Taxable ₹', value: fmtMoney(mergedHsn.reduce((s, h) => s + h.txval, 0)) },
      ],
      headers: ['HSN', 'UQC', 'Qty', 'Rate %', 'Taxable ₹', 'IGST ₹', 'CGST ₹', 'SGST ₹'],
      rows: mergedHsn.map((h) => [h.hsn, h.uqc, h.qty, h.rate, h.txval, h.iamt, h.camt, h.samt]),
      json_str: dump(makePayload(sellerGstin, period, { hsn: hsnSection(mergedHsn) })),
      filename: 'hsn.json',
    });
  }

  if (allSeries.length > 0) {
    const invRows = allSeries.filter((s) => s.kind === 'invoice');
    const cnRows = allSeries.filter((s) => s.kind === 'credit');
    const kindLabels: Record<string, string> = { invoice: 'Invoice', credit: 'Credit note', debit: 'Debit note' };
    cards.push({
      id: 'docs',
      table_no: 'Table 13',
      title: 'Documents issued',
      subtitle: 'Invoice and credit/debit-note series (from/to/cancelled)',
      stats: [
        { label: 'Invoice series', value: invRows.length },
        { label: 'Net invoices', value: invRows.reduce((s, r) => s + r.net, 0) },
        { label: 'Credit notes', value: cnRows.reduce((s, r) => s + r.net, 0) },
      ],
      headers: ['Type', 'From', 'To', 'Total', 'Cancelled', 'Net'],
      rows: allSeries.map((s) => [kindLabels[s.kind] ?? s.kind, s.frm, s.to, s.totnum, s.cancel, s.net]),
      json_str: dump(makePayload(sellerGstin, period, { doc_issue: docIssueSection(allSeries) })),
      filename: 'docs.json',
    });
  }

  cards.push({
    id: 'full',
    table_no: 'GSTR-1',
    title: 'Complete GSTR-1 JSON',
    subtitle: 'One file, all tables — upload via Prepare Offline on the portal',
    stats: [
      {
        label: 'Sections',
        value: ['b2cs', 'b2cl', 'hsn', 'doc_issue'].filter((k) => k in payloadFull).join(', '),
      },
      { label: 'Taxable ₹', value: fmtMoney(stats.Consolidated.taxable) },
      { label: 'Tax ₹', value: fmtMoney(stats.Consolidated.tax) },
    ],
    headers: [],
    rows: [],
    json_str: dump(payloadFull),
    filename: `gstr1_full_${period}.json`,
  });

  // --- GSTR-3B Card ---
  const det = payload3b.sup_details.osup_det;
  const rcm = payload3b.sup_details.isup_rev;
  const outTax = round2(toFloat(det.iamt) + toFloat(det.camt) + toFloat(det.samt) + toFloat(det.csamt));
  const rows3b: Array<Array<string | number>> = [
    ['3.1(a)', 'Outward taxable supplies (other than zero/nil/exempt)', det.txval, det.iamt, det.camt, det.samt, det.csamt],
    ['3.1(b)', 'Outward zero-rated (exports/SEZ)', 0, 0, '—', '—', 0],
    ['3.1(c)', 'Other outward (nil-rated, exempted)', 0, '—', '—', '—', '—'],
    ['3.1(d)', 'Inward supplies liable to reverse charge', rcm.txval, rcm.iamt, rcm.camt, rcm.samt, rcm.csamt],
    ['3.1(e)', 'Non-GST outward supplies', 0, '—', '—', '—', '—'],
    ['3.1.1', 'Supplies u/s 9(5) via e-commerce operator — services only, not applicable to goods sellers', 0, 0, 0, 0, 0],
  ];
  for (const r of payload3b.inter_sup?.unreg_details ?? []) {
    rows3b.push([
      '3.2',
      `Inter-state to unregistered — ${r.pos}-${STATE_NAMES[String(r.pos)] ?? '?'}`,
      r.txval,
      r.iamt,
      '—',
      '—',
      '—',
    ]);
  }
  if (itc !== null) {
    rows3b.push(
      ['4(A)(3)', 'ITC — inward supplies liable to reverse charge', '—', portalNum(itc.itcIsrc.iamt), portalNum(itc.itcIsrc.camt), portalNum(itc.itcIsrc.samt), portalNum(itc.itcIsrc.csamt)],
      ['4(A)(5)', 'ITC — all other ITC (from GSTR-2B)', '—', portalNum(itc.itcOth.iamt), portalNum(itc.itcOth.camt), portalNum(itc.itcOth.samt), portalNum(itc.itcOth.csamt)],
      ['4(B)', 'ITC reversed', '—', 0, 0, 0, 0],
      ['4(C)', 'Net ITC available', '—', payload3b.itc_elg.itc_net.iamt, payload3b.itc_elg.itc_net.camt, payload3b.itc_elg.itc_net.samt, payload3b.itc_elg.itc_net.csamt]
    );
    if (TAX_HEADS.some((h) => itc!.itcUnavail[h] !== 0)) {
      rows3b.push([
        '4(D)(2)',
        'ITC unavailable per GSTR-2B (informational)',
        '—',
        portalNum(itc.itcUnavail.iamt),
        portalNum(itc.itcUnavail.camt),
        portalNum(itc.itcUnavail.samt),
        portalNum(itc.itcUnavail.csamt),
      ]);
    }
  } else {
    rows3b.push([
      '4',
      "ITC not computed — add the GSTR-2B JSON and re-run; meanwhile keep the portal's auto-drafted Table 4",
      '—', '—', '—', '—', '—',
    ]);
  }
  rows3b.push(
    ['5', 'Exempt/nil-rated/non-GST inward supplies', 0, '—', '—', '—', '—'],
    ['5.1', 'Interest & late fee (if filing on time: zero)', '—', 0, 0, 0, 0]
  );

  const itcTotal = itc !== null
    ? round2(TAX_HEADS.reduce((s, h) => s + itc!.itcOth[h] + itc!.itcIsrc[h], 0))
    : null;
  const stats3b: Array<{ label: string; value: string | number }> = [
    { label: 'Output tax ₹', value: fmtMoney(outTax) },
    { label: 'ITC ₹', value: itcTotal !== null ? fmtMoney(itcTotal) : 'add GSTR-2B' },
    {
      label: 'Net payable ₹ (indicative)',
      value: itcTotal !== null ? fmtMoney(Math.max(0, round2(outTax - itcTotal))) : '—',
    },
  ];
  if (tcsEstimate > 0) {
    stats3b.push({ label: 'TCS credit ≈ ₹ (accept separately)', value: fmtMoney(tcsEstimate) });
  }
  cards.push({
    id: 'gstr3b',
    table_no: 'GSTR-3B',
    title: 'GSTR-3B — summary return',
    subtitle: "File AFTER GSTR-1. Values below match your GSTR-1 exactly — verify them against the portal's auto-drafted 3B, table by table",
    stats: stats3b,
    headers: ['Table', 'Description', 'Taxable ₹', 'IGST ₹', 'CGST ₹', 'SGST ₹', 'Cess ₹'],
    rows: rows3b,
    json_str: dump(payload3b),
    filename: `gstr3b_${period}.json`,
  });

  const scanEntries: ScanEntry[] = detected.map((d) => {
    let status: ScanEntry['status'] = 'ok';
    if (d.excluded) status = 'error';
    else if (d.kind === 'unknown') status = 'warning';
    else if (d.kind === 'ignored') status = 'ignored';
    return {
      name: d.name,
      status,
      platform: d.platform,
      kind: d.label,
      message: d.message,
    };
  });

  const order = { error: 0, warning: 1, info: 2 };
  guidance.sort((a, b) => order[a.level] - order[b.level]);

  return {
    period,
    sellerGstin,
    scanEntries,
    guidance,
    platforms,
    totals: { ...stats.Consolidated },
    cards,
    payloadFull,
    payload3b,
    csvRows,
    breakdownStats: stats,
    recordsByPlatform,
    ok: errors.length === 0,
  };
}
