/**
 * GST portal master data and upload rules, checked BEFORE the JSON is uploaded.
 * Ported faithfully from gst_portal_rules.py.
 */

export const VALID_POS: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli & Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

export const RETIRED_POS: Record<string, string> = {
  '25': '26',
  '28': '37',
};

export const VALID_RATES: readonly number[] = [
  0.0, 0.1, 0.25, 1.0, 1.5, 3.0, 5.0, 6.0, 7.5, 12.0, 18.0, 28.0, 40.0,
];

export const VALID_UQC = new Set<string>([
  'BAG', 'BAL', 'BDL', 'BKL', 'BOU', 'BOX', 'BTL', 'BUN', 'CAN', 'CBM',
  'CCM', 'CMS', 'CTN', 'DOZ', 'DRM', 'GGK', 'GMS', 'GRS', 'GYD', 'KGS',
  'KLR', 'KME', 'LTR', 'MLT', 'MTR', 'MTS', 'NOS', 'OTH', 'PAC', 'PCS',
  'PRS', 'QTL', 'ROL', 'SET', 'SQF', 'SQM', 'SQY', 'TBS', 'TGM', 'THD',
  'TON', 'TUB', 'UGS', 'UNT', 'YDS', 'NA',
]);

export const DOC_NUMBER_RE = /^[A-Za-z0-9/\-]{1,16}$/;
export const GSTIN_RE = /^\d{2}[A-Z0-9]{10}[1-9A-Z][A-Z0-9][0-9A-Z]$/;
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const PORTAL_ERROR_HINTS: Record<string, string> = {
  RET191240:
    'Invalid place of supply. Retired codes (25 Daman & Diu, 28 old Andhra Pradesh) must be 26 / 37 — re-generate the JSON with this tool, it now maps them automatically.',
};

export function posName(code: unknown): string {
  return VALID_POS[String(code ?? '')] ?? '?';
}

export function gstinChecksumOk(gstin: string): boolean {
  const g = String(gstin ?? '').trim().toUpperCase();
  if (!GSTIN_RE.test(g)) return false;
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const prod = GSTIN_CHARS.indexOf(g[i]) * (i % 2 === 1 ? 2 : 1);
    total += Math.floor(prod / 36) + (prod % 36);
  }
  return GSTIN_CHARS[(36 - (total % 36)) % 36] === g[14];
}

export function gstinProblem(
  gstin: unknown,
  label: string,
  checksum = true
): [level: 'error' | 'warning', message: string] | null {
  const g = String(gstin ?? '').trim().toUpperCase();
  if (!GSTIN_RE.test(g)) {
    return ['error', `${label} '${String(gstin ?? '')}' is not a valid GSTIN format.`];
  }
  if (!(g.slice(0, 2) in VALID_POS)) {
    return [
      'error',
      `${label} ${g} starts with state code ${g.slice(0, 2)}, which the portal does not accept.`,
    ];
  }
  if (checksum && !gstinChecksumOk(g)) {
    return [
      'warning',
      `${label} ${g} fails the GSTIN check-digit test — verify it on the portal (Search Taxpayer) before filing.`,
    ];
  }
  return null;
}

export function rateOk(rate: unknown): boolean {
  const r = Number(rate);
  if (Number.isNaN(r)) return false;
  return VALID_RATES.some((v) => Math.abs(r - v) < 1e-6);
}

function numField(row: Record<string, unknown>, key: string): number {
  const v = Number(row[key] ?? 0);
  return Number.isFinite(v) ? v : 0;
}

function hasMoreThan2Decimals(v: unknown): boolean {
  const n = Number(v);
  if (!Number.isFinite(n)) return false;
  return Math.abs(Math.round(n * 100) / 100 - n) > 1e-9;
}

export function checkGstr1Rules(payload: Record<string, any>): {
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const gstin = String(payload.gstin ?? '');

  const add = (problem: ['error' | 'warning', string] | null) => {
    if (!problem) return;
    if (problem[0] === 'error') errors.push(problem[1]);
    else warnings.push(problem[1]);
  };

  add(gstinProblem(gstin, 'Seller GSTIN'));
  const sellerState = gstin.slice(0, 2);

  const posCheck = (where: string, pos: unknown): boolean => {
    const p = String(pos ?? '');
    if (p in RETIRED_POS) {
      errors.push(
        `${where}: POS ${p} is retired — the portal rejects it (RET191240 'Invalid POS selected'). It must be ${RETIRED_POS[p]}-${posName(RETIRED_POS[p])}.`
      );
      return false;
    }
    if (!(p in VALID_POS)) {
      errors.push(`${where}: POS '${p}' is not a valid 2-digit state code — the portal rejects it.`);
      return false;
    }
    return true;
  };

  const b2cs: Record<string, any>[] = Array.isArray(payload.b2cs) ? payload.b2cs : [];
  b2cs.forEach((row, i) => {
    const pos = String(row.pos ?? '');
    const where = `B2CS row ${i + 1} (POS ${pos}-${posName(pos)})`;
    posCheck(where, pos);
    if (!rateOk(row.rt)) {
      errors.push(`${where}: rate ${row.rt}% is not a GST rate the portal accepts.`);
    }
    const sply = String(row.sply_ty ?? '').toUpperCase();
    const want = pos === sellerState ? 'INTRA' : 'INTER';
    if (sply !== want) {
      errors.push(
        `${where}: supply type is ${sply || 'missing'} but POS ${want === 'INTRA' ? 'equals' : 'differs from'} your state ${sellerState} — must be ${want}.`
      );
    }
    if (want === 'INTER' && (numField(row, 'camt') || numField(row, 'samt'))) {
      errors.push(`${where}: inter-state row carries CGST/SGST — only IGST is allowed.`);
    }
    if (want === 'INTRA') {
      if (numField(row, 'iamt')) {
        errors.push(`${where}: intra-state row carries IGST — only CGST+SGST is allowed.`);
      }
      if (Math.abs(numField(row, 'camt') - numField(row, 'samt')) > 0.01) {
        errors.push(`${where}: CGST ${row.camt} and SGST ${row.samt} must be equal.`);
      }
    }
    const typ = String(row.typ ?? '');
    if (typ !== 'OE' && typ !== 'E') {
      errors.push(`${where}: type '${typ}' must be OE or E.`);
    }
    if (typ === 'E') {
      add(gstinProblem(row.etin ?? '', `${where}: e-commerce GSTIN`, false));
    }
    for (const k of ['txval', 'iamt', 'camt', 'samt', 'csamt']) {
      if (hasMoreThan2Decimals(row[k] ?? 0)) {
        errors.push(`${where}: ${k} ${row[k]} has more than 2 decimals.`);
      }
    }
  });

  const b2cl: Record<string, any>[] = Array.isArray(payload.b2cl) ? payload.b2cl : [];
  for (const grp of b2cl) {
    const pos = String(grp.pos ?? '');
    const where = `B2CL POS ${pos}-${posName(pos)}`;
    if (posCheck(where, pos) && pos === sellerState) {
      errors.push(
        `${where}: B2CL is only for INTER-state invoices — an invoice to your own state belongs in B2CS.`
      );
    }
    for (const inv of grp.inv ?? []) {
      const inum = String(inv.inum ?? '');
      if (!DOC_NUMBER_RE.test(inum)) {
        errors.push(
          `${where}: invoice number '${inum}' must be 1-16 characters of letters, digits, '/' or '-'.`
        );
      }
      if (numField(inv, 'val') <= 100000) {
        errors.push(
          `${where} invoice ${inum}: value ${inv.val} is not above Rs 1,00,000 — it belongs in B2CS, not B2CL.`
        );
      }
      if (!/^\d{2}-\d{2}-\d{4}$/.test(String(inv.idt ?? ''))) {
        errors.push(`${where} invoice ${inum}: date '${inv.idt}' must be DD-MM-YYYY.`);
      }
      if (inv.etin) {
        add(gstinProblem(inv.etin, `${where} invoice ${inum}: e-commerce GSTIN`, false));
      }
      for (const itm of inv.itms ?? []) {
        const det = itm.itm_det ?? {};
        if (!rateOk(det.rt)) {
          errors.push(`${where} invoice ${inum}: rate ${det.rt}% is not a valid GST rate.`);
        }
      }
    }
  }

  const hsnRows: Record<string, any>[] = payload.hsn?.hsn_b2c ?? [];
  hsnRows.forEach((row, i) => {
    const where = `HSN row ${i + 1} (${row.hsn_sc})`;
    if (!VALID_UQC.has(String(row.uqc ?? '').toUpperCase())) {
      errors.push(
        `${where}: unit '${row.uqc}' is not a portal UQC code (e.g. PCS, NOS, KGS, BOX, SET, PRS).`
      );
    }
    if (!rateOk(row.rt)) {
      errors.push(`${where}: rate ${row.rt}% is not a valid GST rate.`);
    }
    if (String(row.desc ?? '').length > 30) {
      warnings.push(`${where}: description longer than 30 characters — the portal may truncate it.`);
    }
  });

  const docDets: Record<string, any>[] = payload.doc_issue?.doc_det ?? [];
  for (const det of docDets) {
    const seenFrom = new Set<string>();
    for (const row of det.docs ?? []) {
      const where = `Table 13 series ${row.from}..${row.to}`;
      for (const k of ['from', 'to'] as const) {
        if (!DOC_NUMBER_RE.test(String(row[k] ?? ''))) {
          errors.push(
            `${where}: '${k}' serial must be 1-16 characters of letters, digits, '/' or '-'.`
          );
        }
      }
      if (seenFrom.has(String(row.from))) {
        errors.push(`${where}: duplicate series start — the portal rejects repeats.`);
      }
      seenFrom.add(String(row.from));
      const tot = Math.trunc(Number(row.totnum ?? 0));
      const can = Math.trunc(Number(row.cancel ?? 0));
      if (tot < 0 || can < 0 || can > tot) {
        errors.push(
          `${where}: cancelled (${can}) cannot exceed total (${tot}) and neither can be negative.`
        );
      }
    }
  }

  return { errors, warnings };
}

export function checkGstr3bPos(payload: Record<string, any>): string[] {
  const errors: string[] = [];
  const sellerState = String(payload.gstin ?? '').slice(0, 2);
  const rows: Record<string, any>[] = payload.inter_sup?.unreg_details ?? [];
  for (const r of rows) {
    const p = String(r.pos ?? '');
    if (p in RETIRED_POS) {
      errors.push(`GSTR-3B Table 3.2: POS ${p} is retired — must be ${RETIRED_POS[p]}.`);
    } else if (!(p in VALID_POS)) {
      errors.push(`GSTR-3B Table 3.2: POS '${p}' is not a valid state code.`);
    } else if (p === sellerState) {
      errors.push(
        `GSTR-3B Table 3.2: your own state ${p} cannot appear (3.2 is inter-state supplies only).`
      );
    }
  }
  return errors;
}

export function explainPortalError(code: string, msg: string): string {
  if (PORTAL_ERROR_HINTS[code]) return PORTAL_ERROR_HINTS[code];
  const m = String(msg ?? '').toLowerCase();
  if (m.includes('pos') || m.includes('place of supply')) {
    return 'Place-of-supply problem — check the state code of this row.';
  }
  if (m.includes('rate')) {
    return 'Rate problem — the portal only accepts standard GST rates.';
  }
  if (m.includes('hsn') || m.includes('uqc')) {
    return 'HSN summary problem — check the HSN code, unit and tax amounts.';
  }
  if (m.includes('invoice') || m.includes('doc')) {
    return "Document-number problem — max 16 characters, letters/digits/'/'/'-'.";
  }
  return 'Not a known code — share this error report with support.';
}
