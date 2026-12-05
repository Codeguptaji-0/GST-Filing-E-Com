/**
 * GSTR-3B builder & GSTR-2B JSON ITC parser.
 * Ported faithfully from gst3b_builder.py.
 */
import { B2clInvoice } from './extParsers.js';
import { B2csJsonRow, portalNum, round2, toFloat } from './parsers.js';
import { checkGstr3bPos } from './portalRules.js';

export const TAX_HEADS = ['iamt', 'camt', 'samt', 'csamt'] as const;
export type TaxHead = (typeof TAX_HEADS)[number];

export interface TaxBucket {
  txval: number;
  iamt: number;
  camt: number;
  samt: number;
  csamt: number;
}

function zeroHeads(): TaxBucket {
  return { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
}

export interface Gstr2bResult {
  gstin: string;
  rtnprd: string;
  genDate: string;
  itcOth: TaxBucket;
  itcIsrc: TaxBucket;
  rcm: TaxBucket;
  itcUnavail: TaxBucket;
  docCount: number;
  supplierCount: number;
  warnings: string[];
  errors: string[];
}

const KNOWN_2B_SECTIONS = new Set(['b2b', 'cdnr']);
const MANUAL_2B_SECTIONS: Record<string, string> = {
  b2ba: 'amended B2B invoices (B2BA)',
  cdnra: 'amended credit/debit notes (CDNRA)',
  impg: 'import of goods (IMPG) — belongs in Table 4(A)(1)',
  impgsez: 'import of goods from SEZ (IMPGSEZ) — belongs in Table 4(A)(1)',
  isd: 'Input Service Distributor documents (ISD) — belongs in Table 4(A)(4)',
  isda: 'amended ISD documents (ISDA)',
  eco: 'documents reported by e-commerce operators u/s 9(5) (ECO)',
};

function addBucket(
  bucket: TaxBucket,
  sign: number,
  txval: number,
  ig: number,
  cg: number,
  sg: number,
  cs: number
) {
  bucket.txval += sign * txval;
  bucket.iamt += sign * ig;
  bucket.camt += sign * cg;
  bucket.samt += sign * sg;
  bucket.csamt += sign * cs;
}

export function parseGstr2bJson(data: Buffer): Gstr2bResult {
  const res: Gstr2bResult = {
    gstin: '',
    rtnprd: '',
    genDate: '',
    itcOth: zeroHeads(),
    itcIsrc: zeroHeads(),
    rcm: zeroHeads(),
    itcUnavail: zeroHeads(),
    docCount: 0,
    supplierCount: 0,
    warnings: [],
    errors: [],
  };

  let root: any;
  try {
    root = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''));
  } catch (exc) {
    throw new Error(`GSTR-2B JSON could not be parsed: ${String(exc)}`);
  }
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    throw new Error('GSTR-2B JSON has an unexpected structure (root is not an object).');
  }

  const d = root.data && typeof root.data === 'object' ? root.data : root;
  res.gstin = String(d.gstin ?? '');
  res.rtnprd = String(d.rtnprd || d.ret_period || '');
  res.genDate = String(d.gendt ?? '');

  const docdata = d.docdata;
  if (!docdata || typeof docdata !== 'object') {
    throw new Error(
      "GSTR-2B JSON contains no 'docdata' section — download the full GSTR-2B JSON from the portal (not the summary/Excel)."
    );
  }

  let missingFlag = 0;
  const suppliers = new Set<string>();

  const consume = (doc: Record<string, any>, baseSign: number, docLabel: string) => {
    res.docCount += 1;
    const rev = String(doc.rev ?? 'N').toUpperCase();
    let itcavl = doc.itcavl;
    if (itcavl === null || itcavl === undefined) {
      missingFlag += 1;
      itcavl = 'Y';
    }
    const itcavlStr = String(itcavl).toUpperCase();
    const items: Record<string, any>[] = Array.isArray(doc.items) ? doc.items : [];
    if (items.length === 0) {
      res.errors.push(
        `GSTR-2B document ${docLabel} has no line items — cannot compute its ITC. Verify Table 4 on the portal.`
      );
      return;
    }
    for (const item of items) {
      const txval = round2(toFloat(item.txval));
      const ig = round2(toFloat(item.igst ?? item.iamt));
      const cg = round2(toFloat(item.cgst ?? item.camt));
      const sg = round2(toFloat(item.sgst ?? item.samt));
      const cs = round2(toFloat(item.cess ?? item.csamt));
      if (rev === 'Y') {
        addBucket(res.rcm, baseSign, txval, ig, cg, sg, cs);
        addBucket(res.itcIsrc, baseSign, txval, ig, cg, sg, cs);
      } else if (itcavlStr === 'N') {
        addBucket(res.itcUnavail, baseSign, txval, ig, cg, sg, cs);
      } else {
        addBucket(res.itcOth, baseSign, txval, ig, cg, sg, cs);
      }
    }
  };

  for (const sup of docdata.b2b ?? []) {
    suppliers.add(String(sup.ctin ?? ''));
    for (const inv of sup.inv ?? []) {
      consume(inv, 1, `invoice ${inv.inum ?? '?'} of ${sup.ctin ?? '?'}`);
    }
  }

  for (const sup of docdata.cdnr ?? []) {
    suppliers.add(String(sup.ctin ?? ''));
    for (const nt of sup.nt ?? []) {
      const typ = String(nt.typ ?? nt.ntty ?? '').toUpperCase();
      if (typ === 'C') {
        consume(nt, -1, `note ${nt.ntnum ?? '?'} of ${sup.ctin ?? '?'}`);
      } else if (typ === 'D') {
        consume(nt, 1, `note ${nt.ntnum ?? '?'} of ${sup.ctin ?? '?'}`);
      } else {
        res.errors.push(
          `GSTR-2B note ${nt.ntnum ?? '?'} of ${sup.ctin ?? '?'} has unknown type '${typ}' (expected C or D) — NOT included. Verify Table 4 on the portal.`
        );
      }
    }
  }

  for (const [key, value] of Object.entries(docdata)) {
    if (KNOWN_2B_SECTIONS.has(key)) continue;
    const hasData = Array.isArray(value) ? value.length > 0 : Boolean(value);
    if (!hasData) continue;
    const label = MANUAL_2B_SECTIONS[key] ?? `unrecognized section '${key}'`;
    res.errors.push(
      `GSTR-2B contains ${label}. This tool does not compute that section — fill/verify the affected Table 4 field manually on the portal.`
    );
  }

  res.supplierCount = suppliers.size;
  if (missingFlag > 0) {
    res.warnings.push(
      `${missingFlag} GSTR-2B document(s) had no ITC-availability flag — treated as available. Verify Table 4 against the portal's auto-draft.`
    );
  }
  if (res.docCount === 0) {
    res.warnings.push(
      'GSTR-2B has zero B2B documents — no ITC this month (platform commission invoices usually appear here; check the period).'
    );
  }
  for (const head of ['txval', ...TAX_HEADS] as (keyof TaxBucket)[]) {
    if (res.itcOth[head] < -0.005) {
      res.warnings.push(
        `Net 'All other ITC' ${head} is NEGATIVE (${round2(res.itcOth[head])}) — credit notes exceeded invoices this month. The portal accepts negative Table 4 values; verify before filing.`
      );
      break;
    }
  }

  for (const k of ['txval', ...TAX_HEADS] as (keyof TaxBucket)[]) {
    res.itcOth[k] = round2(res.itcOth[k]);
    res.itcIsrc[k] = round2(res.itcIsrc[k]);
    res.rcm[k] = round2(res.rcm[k]);
    res.itcUnavail[k] = round2(res.itcUnavail[k]);
  }
  return res;
}

export interface InterSupRow {
  pos: string;
  txval: number;
  iamt: number;
}

export function compute31aAnd32(
  b2csRows: B2csJsonRow[],
  b2clInvoices: B2clInvoice[]
): { t31a: TaxBucket; interRows: InterSupRow[] } {
  const t31a = zeroHeads();
  const inter = new Map<string, { txval: number; iamt: number }>();

  for (const r of b2csRows) {
    const txval = round2(toFloat(r.txval));
    const ig = round2(toFloat(r.iamt));
    const cg = round2(toFloat(r.camt));
    const sg = round2(toFloat(r.samt));
    const cs = round2(toFloat(r.csamt));
    t31a.txval += txval;
    t31a.iamt += ig;
    t31a.camt += cg;
    t31a.samt += sg;
    t31a.csamt += cs;
    if (String(r.sply_ty).toUpperCase() === 'INTER') {
      const slot = inter.get(r.pos) ?? { txval: 0, iamt: 0 };
      slot.txval += txval;
      slot.iamt += ig;
      inter.set(r.pos, slot);
    }
  }

  for (const inv of b2clInvoices) {
    t31a.txval += round2(inv.txval);
    t31a.iamt += round2(inv.iamt);
    t31a.csamt += round2(inv.csamt);
    const slot = inter.get(inv.pos) ?? { txval: 0, iamt: 0 };
    slot.txval += round2(inv.txval);
    slot.iamt += round2(inv.iamt);
    inter.set(inv.pos, slot);
  }

  for (const k of ['txval', ...TAX_HEADS] as (keyof TaxBucket)[]) {
    t31a[k] = round2(t31a[k]);
  }

  const interRows: InterSupRow[] = [...inter.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pos, v]) => ({ pos, txval: round2(v.txval), iamt: round2(v.iamt) }));

  return { t31a, interRows };
}

export function buildGstr3bPayload(
  gstin: string,
  period: string,
  t31a: TaxBucket,
  interRows: InterSupRow[],
  itc: Gstr2bResult | null
): Record<string, any> {
  const rcm = itc ? itc.rcm : zeroHeads();
  const payload: Record<string, any> = {
    gstin,
    ret_period: period,
    sup_details: {
      osup_det: {
        txval: portalNum(t31a.txval),
        iamt: portalNum(t31a.iamt),
        camt: portalNum(t31a.camt),
        samt: portalNum(t31a.samt),
        csamt: portalNum(t31a.csamt),
      },
      osup_zero: { txval: 0, iamt: 0, csamt: 0 },
      osup_nil_exmp: { txval: 0 },
      isup_rev: {
        txval: portalNum(rcm.txval),
        iamt: portalNum(rcm.iamt),
        camt: portalNum(rcm.camt),
        samt: portalNum(rcm.samt),
        csamt: portalNum(rcm.csamt),
      },
      osup_nongst: { txval: 0 },
    },
  };

  if (interRows.length > 0) {
    payload.inter_sup = {
      unreg_details: interRows.map((r) => ({
        pos: r.pos,
        txval: portalNum(r.txval),
        iamt: portalNum(r.iamt),
      })),
    };
  }

  if (itc !== null) {
    const avl = [
      { ty: 'IMPG', iamt: 0, csamt: 0 },
      { ty: 'IMPS', iamt: 0, csamt: 0 },
      {
        ty: 'ISRC',
        iamt: portalNum(itc.itcIsrc.iamt),
        camt: portalNum(itc.itcIsrc.camt),
        samt: portalNum(itc.itcIsrc.samt),
        csamt: portalNum(itc.itcIsrc.csamt),
      },
      { ty: 'ISD', iamt: 0, camt: 0, samt: 0, csamt: 0 },
      {
        ty: 'OTH',
        iamt: portalNum(itc.itcOth.iamt),
        camt: portalNum(itc.itcOth.camt),
        samt: portalNum(itc.itcOth.samt),
        csamt: portalNum(itc.itcOth.csamt),
      },
    ];
    const net: Record<TaxHead, number> = {
      iamt: portalNum(round2(itc.itcIsrc.iamt + itc.itcOth.iamt)),
      camt: portalNum(round2(itc.itcIsrc.camt + itc.itcOth.camt)),
      samt: portalNum(round2(itc.itcIsrc.samt + itc.itcOth.samt)),
      csamt: portalNum(round2(itc.itcIsrc.csamt + itc.itcOth.csamt)),
    };
    payload.itc_elg = {
      itc_avl: avl,
      itc_rev: [
        { ty: 'RUL', iamt: 0, camt: 0, samt: 0, csamt: 0 },
        { ty: 'OTH', iamt: 0, camt: 0, samt: 0, csamt: 0 },
      ],
      itc_net: net,
      itc_inelg: [
        { ty: 'RUL', iamt: 0, camt: 0, samt: 0, csamt: 0 },
        {
          ty: 'OTH',
          iamt: portalNum(itc.itcUnavail.iamt),
          camt: portalNum(itc.itcUnavail.camt),
          samt: portalNum(itc.itcUnavail.samt),
          csamt: portalNum(itc.itcUnavail.csamt),
        },
      ],
    };
  }

  payload.inward_sup = {
    isup_details: [
      { ty: 'GST', inter: 0, intra: 0 },
      { ty: 'NONGST', inter: 0, intra: 0 },
    ],
  };

  return payload;
}

export function validateGstr3b(
  payload: Record<string, any>,
  gstr1Taxable: number,
  gstr1Tax: number
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  const det = payload.sup_details.osup_det;
  const outTax = round2(
    toFloat(det.iamt) + toFloat(det.camt) + toFloat(det.samt) + toFloat(det.csamt)
  );
  if (Math.abs(round2(toFloat(det.txval)) - round2(gstr1Taxable)) > 0.02) {
    errors.push(
      `GSTR-3B 3.1(a) taxable ${det.txval} does not equal the GSTR-1 total ${gstr1Taxable} — the portal cross-checks these.`
    );
  }
  if (Math.abs(outTax - round2(gstr1Tax)) > 0.05) {
    errors.push(`GSTR-3B 3.1(a) tax ${outTax} does not equal the GSTR-1 tax ${gstr1Tax}.`);
  }
  if (round2(toFloat(det.txval)) < 0) {
    warnings.push(
      'GSTR-3B 3.1(a) is NEGATIVE (returns exceeded sales this month). The portal permits negative values here since Jan-2025, but verify with your tax advisor.'
    );
  }

  const inter: Record<string, any>[] = payload.inter_sup?.unreg_details ?? [];
  const interTxval = inter.reduce((sum, r) => sum + round2(toFloat(r.txval)), 0);
  const interIgst = inter.reduce((sum, r) => sum + round2(toFloat(r.iamt)), 0);
  const intraNegative = round2(toFloat(det.camt)) + round2(toFloat(det.samt)) < 0;
  if (
    inter.length > 0 &&
    ((!intraNegative && interTxval - round2(toFloat(det.txval)) > 0.02) ||
      interIgst - round2(toFloat(det.iamt)) > 0.02)
  ) {
    errors.push('Table 3.2 totals exceed Table 3.1(a) — impossible; investigate.');
  }

  errors.push(...checkGstr3bPos(payload));
  for (const r of inter) {
    if (round2(toFloat(r.txval)) < 0) {
      warnings.push(
        `Table 3.2 state ${r.pos} is negative (${r.txval}) — the portal may reject negative state rows; usually adjusted in the next month. Consult your advisor.`
      );
    }
  }

  const itc = payload.itc_elg;
  if (itc) {
    for (const h of TAX_HEADS) {
      const avl = (itc.itc_avl as Record<string, any>[]).reduce((s, r) => s + round2(toFloat(r[h])), 0);
      const rev = (itc.itc_rev as Record<string, any>[]).reduce((s, r) => s + round2(toFloat(r[h])), 0);
      if (Math.abs(round2(avl - rev) - round2(toFloat(itc.itc_net[h]))) > 0.02) {
        errors.push(`Table 4 net ITC (${h}) must equal available minus reversed.`);
      }
    }
  }

  return { errors, warnings };
}
