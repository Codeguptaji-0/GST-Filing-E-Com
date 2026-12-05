/**
 * Extended platform parsers — HSN summaries, document series, B2CL invoices.
 * Ported faithfully from gst_ext_parsers.py.
 */
import * as XLSX from 'xlsx';
import {
  TaxRecord,
  createTaxRecord,
  normalizeStateToCode,
  parseCsvBuffer,
  rateToPercent,
  readWorkbook,
  round2,
  sheetToMatrix,
  sheetToObjects,
  toFloat,
} from './parsers.js';
import { VALID_RATES } from './portalRules.js';

export const FLIPKART_ECO_GSTIN_DEFAULT = '29AAACF1435D1Z5';
export const B2CL_THRESHOLD = 100000.0;
const DELIVERY_STATE_COL = "Customer's Delivery State";

export interface HsnRow {
  hsn: string;
  uqc: string;
  qty: number;
  txval: number;
  iamt: number;
  camt: number;
  samt: number;
  csamt: number;
  rate: number;
  desc: string;
}

export interface DocEntry {
  docId: string;
  kind: 'invoice' | 'credit' | 'debit';
  cancelled?: boolean;
}

export interface SeriesRow {
  kind: 'invoice' | 'credit' | 'debit';
  frm: string;
  to: string;
  totnum: number;
  cancel: number;
  net: number;
}

export interface B2clInvoice {
  pos: string;
  inum: string;
  idt: string;
  val: number;
  rate: number;
  txval: number;
  iamt: number;
  csamt: number;
  etin: string;
}

export function reconcileHsnTax(
  rows: HsnRow[],
  source: string
): { rows: HsnRow[]; warnings: string[] } {
  const warnings: string[] = [];
  for (const r of rows) {
    const expected = round2((r.txval * r.rate) / 100.0);
    const got = round2(r.iamt + r.camt + r.samt);
    if (Math.abs(expected - got) <= 0.02) continue;
    if (r.rate <= 0) {
      warnings.push(
        `${source} HSN ${r.hsn}: tax ${got} reported but the rate is ${r.rate}% — cannot verify. NOT corrected; check before filing.`
      );
      continue;
    }
    if (got === 0) {
      warnings.push(
        `${source} HSN ${r.hsn}: taxable ${r.txval} at ${r.rate}% should carry ${expected} tax but the report shows zero — NOT corrected (cannot tell IGST from CGST/SGST). Check before filing.`
      );
      continue;
    }
    const before = `IGST ${r.iamt}/CGST ${r.camt}/SGST ${r.samt}`;
    if (r.camt === 0 && r.samt === 0) {
      r.iamt = expected;
    } else if (r.iamt === 0) {
      const half = round2(expected / 2.0);
      r.camt = half;
      r.samt = round2(expected - half);
    } else {
      const factor = expected / got;
      r.iamt = round2(r.iamt * factor);
      r.camt = round2(r.camt * factor);
      r.samt = round2(r.samt * factor);
      const residue = round2(expected - (r.iamt + r.camt + r.samt));
      if (residue !== 0) {
        const heads: ('iamt' | 'camt' | 'samt')[] = ['iamt', 'camt', 'samt'];
        heads.sort((a, b) => Math.abs(r[b]) - Math.abs(r[a]));
        r[heads[0]] = round2(r[heads[0]] + residue);
      }
    }
    warnings.push(
      `${source} HSN ${r.hsn}: the report's own HSN sheet showed tax ${got} against taxable ${r.txval} at ${r.rate}% (arithmetically impossible — usually gross tax on zero-value promo/replacement shipments). CORRECTED to ${expected} to match the taxable value and your B2CS [${before} -> IGST ${r.iamt}/CGST ${r.camt}/SGST ${r.samt}].`
    );
  }
  return { rows, warnings };
}

function cleanHsn(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = String(v).trim();
  if (s.endsWith('.0')) s = s.slice(0, -2);
  return s.toLowerCase() === 'nan' ? '' : s;
}

export function formatPortalDate(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const parsed = XLSX.SSF.parse_date_code(v);
    if (parsed) {
      return `${String(parsed.d).padStart(2, '0')}-${String(parsed.m).padStart(2, '0')}-${parsed.y}`;
    }
  }
  const s = String(v).trim();
  const dmy = s.match(/^(\d{1,2})[\-/](\d{1,2})[\-/](20\d{2})/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  const ymd = s.match(/^(20\d{2})[\-/](\d{1,2})[\-/](\d{1,2})/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
  }
  return '';
}

function roundHsnRows(hsnMap: Map<string, HsnRow>): HsnRow[] {
  const out: HsnRow[] = [];
  for (const h of hsnMap.values()) {
    h.qty = round2(h.qty);
    h.txval = round2(h.txval);
    h.iamt = round2(h.iamt);
    h.camt = round2(h.camt);
    h.samt = round2(h.samt);
    h.csamt = round2(h.csamt);
    if (h.txval !== 0 || h.qty !== 0) out.push(h);
  }
  return out;
}

export function parseFlipkartSalesReport(data: Buffer): {
  sellerGstin: string;
  ecoGstin: string;
  records: TaxRecord[];
  hsn: HsnRow[];
  docs: DocEntry[];
  b2cl: B2clInvoice[];
  warnings: string[];
} {
  const wb = readWorkbook(data);
  const sr = sheetToObjects(wb, 'Sales Report');
  const cb = wb.SheetNames.includes('Cash Back Report')
    ? sheetToObjects(wb, 'Cash Back Report')
    : [];
  const warnings: string[] = [];

  const cols = sr.length > 0 ? Object.keys(sr[0]) : [];
  const tvCol = 'Taxable Value (Final Invoice Amount -Taxes)';
  if (!cols.includes(tvCol)) {
    throw new Error('Flipkart Sales Report: taxable value column not found.');
  }
  const sgCol = cols.find((c) => c.startsWith('SGST Amount'));
  const sgrCol = cols.find((c) => c.startsWith('SGST Rate'));
  if (!sgCol || !sgrCol) {
    throw new Error('Flipkart Sales Report: SGST columns not found.');
  }

  let sellerGstin = '';
  for (const r of sr) {
    const g = String(r['Seller GSTIN'] ?? '').trim().toUpperCase();
    if (g.length === 15) {
      sellerGstin = g;
      break;
    }
  }
  if (sellerGstin.length !== 15) {
    throw new Error('Seller GSTIN not found in Flipkart Sales Report.');
  }
  const sellerPos = sellerGstin.slice(0, 2);

  const groups = new Map<string, { pos: string; rate: number; txval: number; iamt: number; camt: number; samt: number }>();
  const hsnMap = new Map<string, HsnRow>();
  const orderHsn = new Map<string, string>();
  const docs: DocEntry[] = [];
  const b2cl: B2clInvoice[] = [];
  const unknownEvents = new Set<string>();

  const bump = (pos: string, rate: number, txval: number, ig: number, cg: number, sg: number) => {
    const key = `${pos}|${rate}`;
    const g = groups.get(key) ?? { pos, rate, txval: 0, iamt: 0, camt: 0, samt: 0 };
    g.txval += txval;
    g.iamt += ig;
    g.camt += cg;
    g.samt += sg;
    groups.set(key, g);
  };

  const bumpHsn = (hsn: string, rate: number, qty: number, txval: number, ig: number, cg: number, sg: number) => {
    const key = `${hsn}|${rate}`;
    const row = hsnMap.get(key) ?? {
      hsn, uqc: 'PCS', qty: 0, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0, rate, desc: '',
    };
    row.qty += qty;
    row.txval += txval;
    row.iamt += ig;
    row.camt += cg;
    row.samt += sg;
    hsnMap.set(key, row);
  };

  for (const r of sr) {
    const event = String(r['Event Type'] ?? '').trim();
    if (event !== 'Sale' && event !== 'Return') {
      if (event && event.toLowerCase() !== 'nan') unknownEvents.add(event);
      continue;
    }
    const stateRaw = r[DELIVERY_STATE_COL];
    const pos = normalizeStateToCode(stateRaw);
    if (!pos) {
      throw new Error(`Flipkart Sales Report: cannot resolve state '${stateRaw}'.`);
    }
    const rate = toFloat(r['IGST Rate']) || (toFloat(r['CGST Rate']) + toFloat(r[sgrCol]));
    const txval = toFloat(r[tvCol]);
    const ig = toFloat(r['IGST Amount']);
    const cg = toFloat(r['CGST Amount']);
    const sg = toFloat(r[sgCol]);
    const hsn = cleanHsn(r['HSN Code']);
    const qty = toFloat(r['Item Quantity']) * (event === 'Sale' ? 1 : -1);
    const invId = String(r['Buyer Invoice ID'] ?? '').trim();
    const orderId = String(r['Order ID'] ?? '').trim();
    if (orderId && hsn && !orderHsn.has(orderId)) orderHsn.set(orderId, hsn);

    const invAmount = toFloat(r['Final Invoice Amount (Price after discount+Shipping Charges)']);
    if (event === 'Return' && pos !== sellerPos && Math.abs(invAmount) > B2CL_THRESHOLD) {
      warnings.push(
        `Flipkart RETURN of a B2C Large invoice detected (order ${orderId}, ₹${Math.abs(invAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}): the correct GSTR-1 treatment is a CDNUR credit note, which this tool does not auto-fill. The amount has been netted into B2CS — REVIEW WITH YOUR TAX CONSULTANT before filing.`
      );
    }
    const isB2cl = event === 'Sale' && pos !== sellerPos && invAmount > B2CL_THRESHOLD;
    if (isB2cl) {
      b2cl.push({
        pos,
        inum: invId,
        idt: formatPortalDate(r['Buyer Invoice Date']),
        val: round2(invAmount),
        rate,
        txval: round2(txval),
        iamt: round2(ig),
        csamt: 0,
        etin: FLIPKART_ECO_GSTIN_DEFAULT,
      });
      warnings.push(
        `Flipkart invoice ${invId} is B2C Large (>Rs 1 lakh, inter-state) — reported in Table 5 (B2CL), not B2CS. Verify before filing.`
      );
    } else {
      bump(pos, rate, txval, ig, cg, sg);
    }
    if (hsn) bumpHsn(hsn, rate, qty, txval, ig, cg, sg);
    if (invId && invId.toLowerCase() !== 'nan') {
      docs.push({ docId: invId, kind: event === 'Sale' ? 'invoice' : 'credit' });
    }
  }

  if (unknownEvents.size > 0) {
    warnings.push(
      `Flipkart Sales Report: unhandled event types skipped: ${[...unknownEvents].sort().join(', ')}. Review whether they carry GST values.`
    );
  }

  if (cb.length > 0) {
    const cbCols = Object.keys(cb[0]);
    const cbSgr = cbCols.find((c) => c.startsWith('SGST Rate'));
    const cbSg = cbCols.find((c) => c.startsWith('SGST Amount'));
    for (const r of cb) {
      const stateRaw = r[DELIVERY_STATE_COL];
      const pos = normalizeStateToCode(stateRaw);
      if (!pos) throw new Error(`Flipkart Cash Back Report: cannot resolve state '${stateRaw}'.`);
      const docTypeRaw = String(r['Document Type'] ?? 'Credit Note').trim().toLowerCase();
      let sign = -1;
      let docKind: 'credit' | 'debit' = 'credit';
      if (docTypeRaw === 'credit note' || docTypeRaw === 'nan' || docTypeRaw === '') {
        sign = -1;
        docKind = 'credit';
      } else if (docTypeRaw === 'debit note') {
        sign = 1;
        docKind = 'debit';
      } else {
        throw new Error(`Flipkart Cash Back Report: unknown Document Type '${r['Document Type']}' — cannot process safely.`);
      }
      const rate = toFloat(r['IGST Rate']) || (toFloat(r['CGST Rate']) + (cbSgr ? toFloat(r[cbSgr]) : 0));
      const txval = toFloat(r['Taxable Value']);
      const ig = toFloat(r['IGST Amount']);
      const cg = toFloat(r['CGST Amount']);
      const sg = cbSg ? toFloat(r[cbSg]) : 0;
      bump(pos, rate, sign * txval, sign * ig, sign * cg, sign * sg);

      const orderId = String(r['Order ID'] ?? '').trim();
      let hsn = orderHsn.get(orderId) ?? '';
      if (!hsn && hsnMap.size > 0) {
        let best: HsnRow | null = null;
        for (const row of hsnMap.values()) {
          if (!best || row.txval > best.txval) best = row;
        }
        if (best) {
          hsn = best.hsn;
          warnings.push(
            `Cashback ${docKind} note for order ${orderId || '?'} could not be matched to an HSN — attributed to ${hsn}.`
          );
        }
      }
      if (hsn) bumpHsn(hsn, rate, 0, sign * txval, sign * ig, sign * cg, sign * sg);
      const cnId = String(r['Credit Note ID/ Debit Note ID'] ?? '').trim();
      if (cnId && cnId.toLowerCase() !== 'nan') {
        docs.push({ docId: cnId, kind: docKind });
      }
    }
  }

  const records: TaxRecord[] = [];
  for (const g of groups.values()) {
    if (round2(g.txval) === 0) continue;
    records.push(
      createTaxRecord('Flipkart', g.pos, g.rate, g.txval, g.iamt, g.camt, g.samt, 0, FLIPKART_ECO_GSTIN_DEFAULT)
    );
  }

  return {
    sellerGstin,
    ecoGstin: FLIPKART_ECO_GSTIN_DEFAULT,
    records,
    hsn: roundHsnRows(hsnMap),
    docs,
    b2cl,
    warnings,
  };
}

export function parseFlipkartGstrExtras(data: Buffer): {
  hsn: HsnRow[];
  series: SeriesRow[];
  b2cl: B2clInvoice[];
  warnings: string[];
} {
  const wb = readWorkbook(data);
  const warnings: string[] = [];
  const hsnRows: HsnRow[] = [];
  const series: SeriesRow[] = [];
  const b2cl: B2clInvoice[] = [];

  if (wb.SheetNames.includes('Section 12 in GSTR-1')) {
    const rows = sheetToObjects(wb, 'Section 12 in GSTR-1', 0, true);
    for (const r of rows) {
      const txval = toFloat(r['Total Taxable Value Rs.']);
      if (round2(txval) === 0) continue;
      const hsn = cleanHsn(r['HSN Number']);
      if (!hsn) {
        throw new Error(
          `Flipkart Section 12: a row has taxable value ${txval} but no HSN Number — cannot build Table 12 safely.`
        );
      }
      const ig = toFloat(r['IGST Amount Rs.']);
      const cg = toFloat(r['CGST Amount Rs.']);
      const sg = toFloat(r['SGST Amount Rs.']);
      const cess = toFloat(r['Cess Rs.']);
      const totalTax = ig + cg + sg;
      const rawRate = txval ? (totalTax / txval) * 100.0 : 0.0;
      let rate = VALID_RATES[0];
      for (const k of VALID_RATES) {
        if (Math.abs(k - rawRate) < Math.abs(rate - rawRate)) rate = k;
      }
      if (Math.abs(rate - rawRate) > 0.3) {
        warnings.push(
          `Flipkart Section 12 HSN ${hsn}: derived rate ${rawRate.toFixed(2)}% is not a standard GST rate — using ${rate}%. Verify.`
        );
      }
      hsnRows.push({
        hsn,
        uqc: 'PCS',
        qty: toFloat(r['Total Quantity in Nos.']),
        txval: round2(txval),
        iamt: round2(ig),
        camt: round2(cg),
        samt: round2(sg),
        csamt: round2(cess),
        rate,
        desc: '',
      });
    }
  }

  if (wb.SheetNames.includes('Section 13 in GSTR-1')) {
    const rows = sheetToObjects(wb, 'Section 13 in GSTR-1', 0, true);
    for (const r of rows) {
      const frm = String(r['Invoice Series From'] ?? '').trim();
      const to = String(r['Invoice Series To'] ?? '').trim();
      const tot = Math.trunc(toFloat(r['Total Number of Invoices']));
      const cancel = Math.trunc(toFloat(r['Cancelled if any']));
      if (frm && frm.toLowerCase() !== 'nan' && tot > 0) {
        series.push({ kind: 'invoice', frm, to, totnum: tot, cancel, net: tot - cancel });
      }
    }
  }

  if (wb.SheetNames.includes('Section 5B in GSTR-1')) {
    const rows = sheetToObjects(wb, 'Section 5B in GSTR-1', 0, true);
    const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
    const cessCol = cols.find(
      (c) => c.toUpperCase().includes('CESS') && c.toUpperCase().includes('AMOUNT')
    );
    for (const r of rows) {
      const txval = toFloat(r['Taxable Value Rs.']);
      const inum = String(r['Invoice Number'] ?? '').trim();
      if (round2(txval) === 0 || !inum || inum.toLowerCase() === 'nan') continue;
      const pos = normalizeStateToCode(r['Delivered State (PoS)']);
      if (!pos) {
        warnings.push(
          `Flipkart Section 5B invoice ${inum}: unresolvable state — SKIPPED. Verify manually.`
        );
        continue;
      }
      b2cl.push({
        pos,
        inum,
        idt: formatPortalDate(r['Invoice Date']),
        val: round2(toFloat(r['Invoice Amount Rs.'])),
        rate: toFloat(r['IGST %']),
        txval: round2(txval),
        iamt: round2(toFloat(r['IGST Amount Rs.'])),
        csamt: round2(cessCol ? toFloat(r[cessCol]) : 0),
        etin: FLIPKART_ECO_GSTIN_DEFAULT,
      });
    }
  }

  return { hsn: hsnRows, series, b2cl, warnings };
}

export function parseAmazonMtrExtras(data: Buffer): {
  docs: DocEntry[];
  hsn: HsnRow[];
  sellerGstin: string;
  warnings: string[];
} {
  const rows = parseCsvBuffer(data);
  const warnings: string[] = [];
  const docs: DocEntry[] = [];
  const hsnMap = new Map<string, HsnRow>();
  let refunds = 0;
  let sellerGstin = '';

  for (const r of rows) {
    const g = String(r['Seller Gstin'] ?? '').trim().toUpperCase();
    if (g.length === 15) {
      sellerGstin = g;
      break;
    }
  }

  const unknownTypes = new Map<string, number>();
  for (const r of rows) {
    const t = String(r['Transaction Type'] ?? '').trim();
    const inum = String(r['Invoice Number'] ?? '').trim();
    const hasInum = Boolean(inum) && inum.toLowerCase() !== 'nan';
    if (t === 'Shipment' && hasInum) {
      docs.push({ docId: inum, kind: 'invoice' });
    } else if (t === 'Cancel' && hasInum) {
      docs.push({ docId: inum, kind: 'invoice', cancelled: true });
    } else if (t === 'Refund') {
      refunds += 1;
    } else if (t && t.toLowerCase() !== 'nan') {
      unknownTypes.set(t, (unknownTypes.get(t) ?? 0) + 1);
    }

    if (t === 'Shipment' || t === 'Refund') {
      const txval = toFloat(r['Tax Exclusive Gross']);
      if (round2(txval) === 0) continue;
      const hsn = cleanHsn(r['Hsn/sac']);
      if (!hsn) {
        warnings.push(
          `Amazon MTR: invoice ${inum} has taxable value ${txval} but no HSN code — its amount is missing from the HSN summary. Verify.`
        );
        continue;
      }
      const rate = round2(
        (toFloat(r['Igst Rate']) + toFloat(r['Cgst Rate']) + toFloat(r['Sgst Rate'])) * 100.0
      );
      const qty = toFloat(r['Quantity']) * (txval > 0 ? 1 : -1);
      const key = `${hsn}|${rate}`;
      const row = hsnMap.get(key) ?? {
        hsn, uqc: 'PCS', qty: 0, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0, rate, desc: '',
      };
      row.qty += qty;
      row.txval += txval;
      row.iamt += toFloat(r['Igst Tax']);
      row.camt += toFloat(r['Cgst Tax']);
      row.samt += toFloat(r['Sgst Tax']);
      row.csamt += toFloat(r['Compensatory Cess Tax']);
      hsnMap.set(key, row);
    }
  }

  if (refunds > 0) {
    warnings.push(
      `Amazon MTR: ${refunds} refund row(s) reuse the original invoice number — Amazon issues no separate credit-note series, so none is reported in Table 13 for Amazon.`
    );
  }
  if (unknownTypes.size > 0) {
    const obj = Object.fromEntries(unknownTypes.entries());
    warnings.push(
      `Amazon MTR: unhandled transaction types skipped: ${JSON.stringify(obj)}. Review whether they carry GST values or documents.`
    );
  }

  return { docs, hsn: roundHsnRows(hsnMap), sellerGstin, warnings };
}

export function parseAmazonRtfExtras(data: Buffer): {
  hsn: HsnRow[];
  b2cl: B2clInvoice[];
  warnings: string[];
} {
  const wb = readWorkbook(data);
  const warnings: string[] = [];
  const hsnRows: HsnRow[] = [];
  const b2cl: B2clInvoice[] = [];

  const findHeader = (sheet: string, needles: string[]): number => {
    const matrix = sheetToMatrix(wb, sheet);
    for (let i = 0; i < Math.min(matrix.length, 30); i++) {
      const vals = (matrix[i] ?? []).map((v) => String(v ?? '').trim());
      if (needles.every((n) => vals.includes(n))) return i;
    }
    throw new Error(
      `Amazon Ready-to-File: could not find the header row (${needles.join(', ')}) in sheet '${sheet}' — the report layout may have changed. Do NOT file until this is resolved.`
    );
  };

  if (wb.SheetNames.includes('HSN Summary')) {
    const hdr = findHeader('HSN Summary', ['HSN', 'Taxable Value']);
    const rows = sheetToObjects(wb, 'HSN Summary', hdr);
    for (const r of rows) {
      const txval = toFloat(r['Taxable Value']);
      const hsn = cleanHsn(r['HSN']);
      if (round2(txval) === 0 || !hsn) continue;
      const uqcRaw = String(r['UQC'] ?? 'PCS').trim() || 'PCS';
      const descRaw = String(r['Description'] ?? '').trim();
      hsnRows.push({
        hsn,
        uqc: uqcRaw.toLowerCase() === 'nan' ? 'PCS' : uqcRaw,
        qty: toFloat(r['Total Quantity']),
        txval: round2(txval),
        iamt: round2(toFloat(r['Integrated Tax Amount'])),
        camt: round2(toFloat(r['Central Tax Amount'])),
        samt: round2(toFloat(r['State/UT Tax Amount'])),
        csamt: round2(toFloat(r['Cess Amount'])),
        rate: rateToPercent(r['Rate']),
        desc: descRaw.toLowerCase() === 'nan' ? '' : descRaw,
      });
    }
  }

  if (wb.SheetNames.includes('B2C Large')) {
    const hdr = findHeader('B2C Large', ['Place Of Supply', 'Invoice Number']);
    const rows = sheetToObjects(wb, 'B2C Large', hdr);
    for (const r of rows) {
      const txval = toFloat(r['Taxable Value']);
      const inum = String(r['Invoice Number'] ?? '').trim();
      if (round2(txval) === 0 || !inum || inum.toLowerCase() === 'nan') continue;
      const pos = normalizeStateToCode(r['Place Of Supply']);
      if (!pos) {
        warnings.push(`Amazon B2C Large invoice ${inum}: unresolvable state — SKIPPED. Verify.`);
        continue;
      }
      const rate = rateToPercent(r['Rate']);
      const eco = String(r['E-Commerce GSTIN'] ?? '').trim().toUpperCase();
      b2cl.push({
        pos,
        inum,
        idt: formatPortalDate(r['Invoice date']),
        val: round2(toFloat(r['Invoice Value'])),
        rate,
        txval: round2(txval),
        iamt: round2((txval * rate) / 100.0),
        csamt: round2(toFloat(r['Cess Amount'])),
        etin: eco.length === 15 ? eco : '',
      });
    }
  }

  return { hsn: hsnRows, b2cl, warnings };
}

export function parseMeeshoInvoiceDetails(data: Buffer): {
  docs: DocEntry[];
  warnings: string[];
} {
  const wb = readWorkbook(data);
  const rows = sheetToObjects(wb, 'Invoice_Info');
  const docs: DocEntry[] = [];
  const warnings: string[] = [];

  for (const r of rows) {
    const t = String(r['Type'] ?? '').trim().toUpperCase();
    const inv = String(r['Invoice No.'] ?? '').trim();
    if (!inv || inv.toLowerCase() === 'nan') continue;
    if (t === 'INVOICE') {
      docs.push({ docId: inv, kind: 'invoice' });
    } else if (t === 'CREDIT NOTE' || t === 'CREDIT_DISCOUNT' || t === 'CREDIT DISCOUNT') {
      docs.push({ docId: inv, kind: 'credit' });
    } else {
      warnings.push(`Meesho invoice details: unknown document type '${t}' for ${inv} — skipped.`);
    }
  }

  return { docs, warnings };
}

export function parseMeeshoHsn(salesData: Buffer, returnsData: Buffer | null): HsnRow[] {
  const hsnMap = new Map<string, HsnRow>();
  let sellerPos = '';

  const ingest = (data: Buffer, sign: number) => {
    const wb = readWorkbook(data);
    const sheet = wb.SheetNames.find((s) => s !== 'Help');
    if (!sheet) return;
    const rows = sheetToObjects(wb, sheet);
    if (!sellerPos) {
      for (const r of rows) {
        const g = String(r['gstin'] ?? '').trim();
        if (g.length >= 2) {
          sellerPos = g.slice(0, 2);
          break;
        }
      }
    }
    for (const r of rows) {
      const stateRaw = r['end_customer_state_new'];
      const pos = normalizeStateToCode(stateRaw);
      if (!pos) throw new Error(`Meesho HSN: cannot resolve state '${stateRaw}'.`);
      const hsn = cleanHsn(r['hsn_code']);
      if (!hsn) {
        throw new Error(
          `Meesho HSN: row for sub-order '${r['sub_order_num']}' has no HSN code — cannot build Table 12 safely.`
        );
      }
      const rate = toFloat(r['gst_rate']);
      const txval = toFloat(r['total_taxable_sale_value']) * sign;
      const tax = toFloat(r['tax_amount']) * sign;
      const qty = toFloat(r['quantity']) * sign;
      const key = `${hsn}|${rate}`;
      const row = hsnMap.get(key) ?? {
        hsn, uqc: 'PCS', qty: 0, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0, rate, desc: '',
      };
      row.qty += qty;
      row.txval += txval;
      if (pos === sellerPos) {
        row.camt += tax / 2.0;
        row.samt += tax / 2.0;
      } else {
        row.iamt += tax;
      }
      hsnMap.set(key, row);
    }
  };

  ingest(salesData, 1);
  if (returnsData) ingest(returnsData, -1);
  return roundHsnRows(hsnMap);
}
