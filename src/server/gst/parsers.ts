/**
 * Core GST parsers, state normalization, B2CS consolidation, CSV & Excel exports.
 * Ported faithfully from gst_parsers.py and gst_processor.py.
 */
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { parse as parseCsvSync } from 'csv-parse/sync';
import { RETIRED_POS, VALID_POS } from './portalRules.js';

export const GSTR_VERSION = 'GST3.2.4';
export const PORTAL_JSON_TYP = 'OE';
export const PORTAL_JSON_HASH = 'hash';

export const STATE_NAMES: Record<string, string> = {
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
  '25': 'Daman & Diu',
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

export const FLIPKART_STATE_CODES: Record<string, string> = {
  'IN-AP': '37', 'IN-AR': '12', 'IN-AS': '18', 'IN-BR': '10', 'IN-CT': '22',
  'IN-CH': '04', 'IN-DL': '07', 'IN-GA': '30', 'IN-GJ': '24', 'IN-HR': '06',
  'IN-HP': '02', 'IN-JK': '01', 'IN-JH': '20', 'IN-KA': '29', 'IN-KL': '32',
  'IN-LA': '38', 'IN-LD': '31', 'IN-MP': '23', 'IN-MH': '27', 'IN-MN': '14',
  'IN-ML': '17', 'IN-MZ': '15', 'IN-NL': '13', 'IN-OR': '21', 'IN-PY': '34',
  'IN-PB': '03', 'IN-RJ': '08', 'IN-SK': '11', 'IN-TN': '33', 'IN-TG': '36',
  'IN-TR': '16', 'IN-UP': '09', 'IN-UT': '05', 'IN-WB': '19',
  'IN-TS': '36', 'IN-OD': '21', 'IN-UK': '05', 'IN-CG': '22', 'IN-AN': '35',
  'IN-DH': '26', 'IN-DN': '26', 'IN-DD': '26',
};

export const STATE_NORMALIZED_MAP: Record<string, string> = {
  KERALA: '32',
  TAMILNADU: '33',
  UTTARPRADESH: '09',
  MADHYAPRADESH: '23',
  CHHATTISGARH: '22',
  CHATTISGARH: '22',
  ANDHRAPRADESH: '37',
  RAJASTHAN: '08',
  UTTARAKHAND: '05',
  UTTARANCHAL: '05',
  KARNATAKA: '29',
  DELHI: '07',
  NEWDELHI: '07',
  NCTOFDELHI: '07',
  WESTBENGAL: '19',
  GUJARAT: '24',
  ORISSA: '21',
  ODISHA: '21',
  JHARKHAND: '20',
  BIHAR: '10',
  TELANGANA: '36',
  JAMMUKASHMIR: '01',
  JAMMUANDKASHMIR: '01',
  HARYANA: '06',
  MAHARASHTRA: '27',
  ASSAM: '18',
  ANDAMANNICOBAR: '35',
  ANDAMANANDNICOBAR: '35',
  ANDAMANANDNICOBARISLANDS: '35',
  ANDAMANNICOBARISLANDS: '35',
  CHANDIGARH: '04',
  PUNJAB: '03',
  HIMACHALPRADESH: '02',
  SIKKIM: '11',
  ARUNACHALPRADESH: '12',
  NAGALAND: '13',
  MANIPUR: '14',
  MIZORAM: '15',
  TRIPURA: '16',
  MEGHALAYA: '17',
  GOA: '30',
  LAKSHADWEEP: '31',
  PUDUCHERRY: '34',
  PONDICHERRY: '34',
  LADAKH: '38',
  DAMANDIU: '26',
  DAMANANDDIU: '26',
  DADRANAGARHAVELI: '26',
  DADRADRAANDNAGARHAVELI: '26',
  DADRANAGARHAVELIDAMANDIU: '26',
  DADRAANDNAGARHAVELIANDDAMANANDDIU: '26',
  DADRANAGARHAVELIANDDAMANDIU: '26',
  DADRAANDNAGARHAVELIDAMANANDDIU: '26',
  DNHDD: '26',
  TELENGANA: '36',
  PUDDUCHERRY: '34',
  JAMMUANDKASHMIRUT: '01',
  OTHERTERRITORY: '97',
};

export function round2(n: number): number {
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function portalNum(v: number): number {
  const rv = round2(v);
  return Math.trunc(rv) === rv ? Math.trunc(rv) : rv;
}

export function toFloat(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = typeof val === 'number' ? val : Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

export function rateToPercent(value: unknown): number {
  let r = toFloat(value);
  if (r > 0 && r <= 1.0) {
    r *= 100.0;
  }
  return Math.round(r * 1000) / 1000;
}

export function splitTax(
  txval: number,
  rate: number,
  posCode: string,
  sellerPos: string
): [iamt: number, camt: number, samt: number] {
  const tax = round2((txval * rate) / 100.0);
  if (posCode === sellerPos) {
    const camt = round2(tax / 2.0);
    const samt = round2(tax - camt);
    return [0.0, camt, samt];
  }
  return [tax, 0.0, 0.0];
}

export function normalizeStateToCode(stateStr: unknown): string | null {
  if (stateStr === null || stateStr === undefined || stateStr === '') return null;
  let s = String(stateStr).trim().toUpperCase();
  if (!s || s === 'NAN' || s === 'NONE' || s === 'NULL') return null;

  if (/^\d{1,2}(\.0)?$/.test(s)) {
    s = s.split('.')[0].padStart(2, '0');
  }

  const match = s.match(/^(\d{2})(?!\d)\W*(.*)$/);
  if (match) {
    const [, code, rest] = match;
    if (code in VALID_POS) return code;
    const named = rest ? normalizeStateToCode(rest) : null;
    return named ?? RETIRED_POS[code] ?? null;
  }

  if (s in FLIPKART_STATE_CODES) {
    return FLIPKART_STATE_CODES[s];
  }

  let normS = s.replace(/[^A-Z0-9]/g, '');
  for (const prefix of ['THE', 'STATEOF', 'UTOF', 'UNIONTERRITORYOF']) {
    if (normS.startsWith(prefix) && normS.slice(prefix.length) in STATE_NORMALIZED_MAP) {
      normS = normS.slice(prefix.length);
      break;
    }
  }
  if (normS in STATE_NORMALIZED_MAP) {
    return STATE_NORMALIZED_MAP[normS];
  }
  return null;
}

export interface TaxRecord {
  platform: 'Flipkart' | 'Amazon' | 'Meesho';
  posCode: string;
  rate: number;
  txval: number;
  iamt: number;
  camt: number;
  samt: number;
  csamt: number;
  ecoGstin: string;
}

export function createTaxRecord(
  platform: 'Flipkart' | 'Amazon' | 'Meesho',
  posCode: string,
  rate: number,
  txval: number,
  iamt = 0,
  camt = 0,
  samt = 0,
  csamt = 0,
  ecoGstin = ''
): TaxRecord {
  return {
    platform,
    posCode,
    rate,
    txval: round2(txval),
    iamt: round2(iamt),
    camt: round2(camt),
    samt: round2(samt),
    csamt: round2(csamt),
    ecoGstin: ecoGstin.trim().toUpperCase(),
  };
}

export function readWorkbook(data: Buffer): XLSX.WorkBook {
  return XLSX.read(data, { type: 'buffer', cellDates: false });
}

export function sheetToObjects(
  wb: XLSX.WorkBook,
  sheetName: string,
  headerRowIdx = 0,
  normalizeHeaders = false
): Record<string, any>[] {
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];
  const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null });
  if (matrix.length <= headerRowIdx) return [];
  const rawHeaders = matrix[headerRowIdx] ?? [];
  const headers = rawHeaders.map((h, i) => {
    const raw = h === null || h === undefined ? `__col_${i}` : String(h);
    return normalizeHeaders ? raw.replace(/\s+/g, ' ').trim() : raw.trim();
  });
  const rows: Record<string, any>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r];
    if (!rowArr || rowArr.every((v) => v === null || v === undefined || String(v).trim() === '')) {
      continue;
    }
    const obj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rowArr[c] ?? null;
    }
    rows.push(obj);
  }
  return rows;
}

export function sheetToMatrix(wb: XLSX.WorkBook, sheetName: string): any[][] {
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null });
}

export function parseCsvBuffer(data: Buffer): Record<string, string>[] {
  const text = data.toString('utf8').replace(/^\uFEFF/, '');
  return parseCsvSync(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: false,
  }) as Record<string, string>[];
}

export class ReportParsers {
  static parseFlipkart(data: Buffer): {
    sellerGstin: string;
    ecoGstin: string;
    records: TaxRecord[];
  } {
    const wb = readWorkbook(data);
    let sellerGstin = '';
    for (const sheet of ['Section 7(A)(2) in GSTR-1', 'Section 7(B)(2) in GSTR-1']) {
      if (wb.SheetNames.includes(sheet)) {
        const rows = sheetToObjects(wb, sheet);
        if (rows.length > 0 && 'GSTIN' in rows[0]) {
          const g = String(rows[0]['GSTIN'] ?? '').trim().toUpperCase();
          if (g.length === 15) {
            sellerGstin = g;
            break;
          }
        }
      }
    }
    if (!sellerGstin) {
      throw new Error('Seller GSTIN not found in Flipkart report.');
    }

    let flipkartGstin = '29AAACF1435D1Z5';
    if (wb.SheetNames.includes('Section 3 in GSTR-8')) {
      const rows = sheetToObjects(wb, 'Section 3 in GSTR-8');
      if (rows.length > 0 && 'GSTIN of Flipkart.Com' in rows[0]) {
        const g = String(rows[0]['GSTIN of Flipkart.Com'] ?? '').trim().toUpperCase();
        if (g.length === 15) flipkartGstin = g;
      }
    }

    const records: TaxRecord[] = [];
    const sheetIntra = 'Section 7(A)(2) in GSTR-1';
    if (wb.SheetNames.includes(sheetIntra)) {
      const rows = sheetToObjects(wb, sheetIntra);
      for (const row of rows) {
        const txval = toFloat(row['Aggregate Taxable Value Rs.']);
        if (round2(txval) === 0) continue;
        const rate = toFloat(row['CGST %']) + toFloat(row['SGST/UT %']);
        const camt = toFloat(row['CGST Amount Rs.']);
        const samt = toFloat(row['SGST /UT Amount Rs.']);
        const cess = toFloat(row['CESS Amount Rs.']);
        records.push(
          createTaxRecord('Flipkart', sellerGstin.slice(0, 2), rate, txval, 0, camt, samt, cess, flipkartGstin)
        );
      }
    }

    const sheetInter = 'Section 7(B)(2) in GSTR-1';
    if (wb.SheetNames.includes(sheetInter)) {
      const rows = sheetToObjects(wb, sheetInter);
      for (const row of rows) {
        const txval = toFloat(row['Aggregate Taxable Value Rs.']);
        if (round2(txval) === 0) continue;
        const stateCode = normalizeStateToCode(row['Delivered State Code']);
        if (!stateCode) {
          const stateName = row['Delivered State (PoS)'] ?? 'Unknown';
          throw new Error(`Could not resolve Flipkart state POS code for: ${stateName}`);
        }
        const rate = toFloat(row['IGST %']);
        const iamt = toFloat(row['IGST Amount Rs.']);
        const cess = toFloat(row['CESS Amount Rs.']);
        records.push(
          createTaxRecord('Flipkart', stateCode, rate, txval, iamt, 0, 0, cess, flipkartGstin)
        );
      }
    }

    return { sellerGstin, ecoGstin: flipkartGstin, records };
  }

  static parseAmazonReadyToFile(
    data: Buffer,
    amazonGstinDefault = '27AAPCA8805L1ZS',
    sheets: string[] = ['B2C Small', 'B2C Large']
  ): { sellerGstin: string; ecoGstin: string; records: TaxRecord[] } {
    const wb = readWorkbook(data);
    let sellerGstin = '';
    if (wb.SheetNames.includes('GSTIN')) {
      const raw = sheetToMatrix(wb, 'GSTIN');
      for (let i = 0; i < raw.length && !sellerGstin; i++) {
        for (let j = 0; j < (raw[i]?.length ?? 0); j++) {
          const cell = String(raw[i][j] ?? '').trim();
          if (cell.toLowerCase() === 'merchant gstin' && i + 1 < raw.length) {
            const candidate = String(raw[i + 1]?.[j] ?? '').trim().toUpperCase();
            if (candidate.length === 15) {
              sellerGstin = candidate;
            }
            break;
          }
        }
      }
    }
    if (!sellerGstin || sellerGstin.length !== 15) {
      throw new Error(
        "Could not locate the Merchant GSTIN in the Amazon Ready-to-File report (expected on the 'GSTIN' sheet)."
      );
    }

    const sellerPos = sellerGstin.slice(0, 2);
    const records: TaxRecord[] = [];
    let representativeEco = amazonGstinDefault;

    const readSection = (sheetName: string): Record<string, any>[] => {
      if (!wb.SheetNames.includes(sheetName)) return [];
      const matrix = sheetToMatrix(wb, sheetName);
      let headerIdx = -1;
      for (let i = 0; i < Math.min(matrix.length, 15); i++) {
        const vals = (matrix[i] ?? []).map((v) => String(v ?? '').trim());
        if (vals.includes('Place Of Supply') && vals.includes('Taxable Value')) {
          headerIdx = i;
          break;
        }
      }
      if (headerIdx < 0) return [];
      return sheetToObjects(wb, sheetName, headerIdx);
    };

    const ecoFrom = (v: unknown): string => {
      const c = String(v ?? '').trim().toUpperCase();
      return c.length === 15 ? c : amazonGstinDefault;
    };

    for (const sheetName of sheets) {
      const rows = readSection(sheetName);
      for (const row of rows) {
        const posCode = normalizeStateToCode(row['Place Of Supply']);
        if (!posCode) continue;
        const txval = toFloat(row['Taxable Value']);
        if (round2(txval) === 0) continue;
        const rate = rateToPercent(row['Rate']);
        const cess = toFloat(row['Cess Amount']);
        const ecoGstin = ecoFrom(row['E-Commerce GSTIN']);
        if (representativeEco === amazonGstinDefault && ecoGstin !== amazonGstinDefault) {
          representativeEco = ecoGstin;
        }
        const [iamt, camt, samt] = splitTax(txval, rate, posCode, sellerPos);
        records.push(
          createTaxRecord('Amazon', posCode, rate, txval, iamt, camt, samt, cess, ecoGstin)
        );
      }
    }

    return { sellerGstin, ecoGstin: representativeEco, records };
  }

  static parseAmazonMtr(
    data: Buffer,
    amazonGstinDefault = '27AAPCA8805L1ZS'
  ): { sellerGstin: string; ecoGstin: string; records: TaxRecord[] } {
    const rows = parseCsvBuffer(data);
    let sellerGstin = '';
    if (rows.length > 0) {
      const cols = Object.keys(rows[0]);
      const gstinCol =
        cols.find((c) => c === 'Seller Gstin') ??
        cols.find((c) => c.toLowerCase().includes('seller') && c.toLowerCase().includes('gst'));
      if (gstinCol) {
        for (const r of rows) {
          const val = String(r[gstinCol] ?? '').trim().toUpperCase();
          if (val.length === 15) {
            sellerGstin = val;
            break;
          }
        }
      }
    }
    if (!sellerGstin || sellerGstin.length !== 15) {
      throw new Error(`Could not locate valid Seller GSTIN in Amazon report. Got: ${sellerGstin}`);
    }

    const records: TaxRecord[] = [];
    for (const row of rows) {
      const tType = String(row['Transaction Type'] ?? '').trim();
      if (tType !== 'Shipment' && tType !== 'Refund') continue;
      const txval = toFloat(row['Tax Exclusive Gross']);
      if (round2(txval) === 0) continue;
      let posCode = normalizeStateToCode(row['Ship To State']);
      if (!posCode) {
        posCode = normalizeStateToCode(row['Bill From State']);
        if (!posCode) continue;
      }
      const rate = round2(
        (toFloat(row['Igst Rate']) + toFloat(row['Cgst Rate']) + toFloat(row['Sgst Rate'])) * 100.0
      );
      const iamt = toFloat(row['Igst Tax']);
      const camt = toFloat(row['Cgst Tax']);
      const samt = toFloat(row['Sgst Tax']);
      const csamt = toFloat(row['Compensatory Cess Tax']);
      records.push(
        createTaxRecord('Amazon', posCode, rate, txval, iamt, camt, samt, csamt, amazonGstinDefault)
      );
    }

    return { sellerGstin, ecoGstin: amazonGstinDefault, records };
  }

  static parseMeesho(
    salesData: Buffer,
    returnsData: Buffer | null,
    meeshoGstinDefault = '09AARCM9332R1CM'
  ): { sellerGstin: string; ecoGstin: string; records: TaxRecord[] } {
    const wbSales = readWorkbook(salesData);
    const dataSheet = wbSales.SheetNames.find((s) => s !== 'Help');
    if (!dataSheet) throw new Error('Meesho sales workbook has no data sheet.');
    const dfSales = sheetToObjects(wbSales, dataSheet);

    let sellerGstin = '';
    for (const r of dfSales) {
      const g = String(r['gstin'] ?? '').trim().toUpperCase();
      if (g.length === 15) {
        sellerGstin = g;
        break;
      }
    }
    if (!sellerGstin) {
      throw new Error('Valid Seller GSTIN not found in Meesho sales report.');
    }

    let meeshoGstin = meeshoGstinDefault;
    for (const r of dfSales) {
      const g = String(r['eco_tcs_gstin'] ?? '').trim().toUpperCase();
      if (g.length === 15) {
        meeshoGstin = g;
        break;
      }
    }

    const salesMap = new Map<string, { posCode: string; rate: number; txval: number; tax: number }>();
    for (const row of dfSales) {
      const posCode = normalizeStateToCode(row['end_customer_state_new']);
      if (!posCode) {
        throw new Error(
          `Could not resolve Meesho state POS code for: '${row['end_customer_state_new']}' (sales report).`
        );
      }
      const rate = toFloat(row['gst_rate']);
      const txval = toFloat(row['total_taxable_sale_value']);
      const tax = toFloat(row['tax_amount']);
      const key = `${posCode}|${rate}`;
      const existing = salesMap.get(key) ?? { posCode, rate, txval: 0, tax: 0 };
      existing.txval += txval;
      existing.tax += tax;
      salesMap.set(key, existing);
    }

    const returnsMap = new Map<string, { posCode: string; rate: number; txval: number; tax: number }>();
    if (returnsData) {
      const wbRet = readWorkbook(returnsData);
      const retSheet = wbRet.SheetNames.find((s) => s !== 'Help');
      if (retSheet) {
        const dfRet = sheetToObjects(wbRet, retSheet);
        for (const row of dfRet) {
          const posCode = normalizeStateToCode(row['end_customer_state_new']);
          if (!posCode) {
            throw new Error(
              `Could not resolve Meesho state POS code for: '${row['end_customer_state_new']}' (returns report).`
            );
          }
          const rate = toFloat(row['gst_rate']);
          const txval = toFloat(row['total_taxable_sale_value']);
          const tax = toFloat(row['tax_amount']);
          const key = `${posCode}|${rate}`;
          const existing = returnsMap.get(key) ?? { posCode, rate, txval: 0, tax: 0 };
          existing.txval += txval;
          existing.tax += tax;
          returnsMap.set(key, existing);
        }
      }
    }

    const allKeys = new Set<string>([...salesMap.keys(), ...returnsMap.keys()]);
    const sellerPos = sellerGstin.slice(0, 2);
    const records: TaxRecord[] = [];

    for (const key of allKeys) {
      const s = salesMap.get(key);
      const r = returnsMap.get(key);
      const posCode = (s ?? r)!.posCode;
      const rate = (s ?? r)!.rate;
      const netTxval = (s?.txval ?? 0) - (r?.txval ?? 0);
      const netTax = (s?.tax ?? 0) - (r?.tax ?? 0);
      if (round2(netTxval) === 0) continue;

      let iamt = 0;
      let camt = 0;
      let samt = 0;
      if (posCode === sellerPos) {
        camt = round2(netTax / 2.0);
        samt = round2(netTax - camt);
      } else {
        iamt = netTax;
      }

      records.push(
        createTaxRecord('Meesho', posCode, rate, netTxval, iamt, camt, samt, 0, meeshoGstin)
      );
    }

    return { sellerGstin, ecoGstin: meeshoGstin, records };
  }
}

export interface PlatformBreakdownStat {
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
}

export type BreakdownStats = Record<'Flipkart' | 'Amazon' | 'Meesho' | 'Consolidated', PlatformBreakdownStat>;

export interface B2csCsvRow {
  Type: string;
  'Place Of Supply': string;
  Rate: string;
  'Applicable % of Tax Rate': string;
  'Taxable Value': number;
  'Cess Amount': number;
  'E-Commerce GSTIN': string;
  posCode: string;
  rate: number;
}

export interface B2csJsonRow {
  sply_ty: 'INTRA' | 'INTER';
  pos: string;
  typ: string;
  txval: number;
  rt: number;
  iamt: number;
  camt: number;
  samt: number;
  csamt: number;
}

export class GSTConsolidator {
  static consolidate(
    flipkartRecords: TaxRecord[],
    amazonRecords: TaxRecord[],
    meeshoRecords: TaxRecord[],
    sellerGstin: string
  ): { csvRows: B2csCsvRow[]; jsonRows: B2csJsonRow[]; stats: BreakdownStats } {
    const sellerPos = sellerGstin.slice(0, 2);
    const allRecords = [...flipkartRecords, ...amazonRecords, ...meeshoRecords];

    const empty = (): PlatformBreakdownStat => ({
      taxable: 0, tax: 0, cgst: 0, sgst: 0, igst: 0, cess: 0,
    });
    const stats: BreakdownStats = {
      Flipkart: empty(),
      Amazon: empty(),
      Meesho: empty(),
      Consolidated: empty(),
    };

    for (const r of allRecords) {
      const p = stats[r.platform];
      p.taxable += r.txval;
      p.cgst += r.camt;
      p.sgst += r.samt;
      p.igst += r.iamt;
      p.cess += r.csamt;
      p.tax += r.camt + r.samt + r.iamt + r.csamt;

      const c = stats.Consolidated;
      c.taxable += r.txval;
      c.cgst += r.camt;
      c.sgst += r.samt;
      c.igst += r.iamt;
      c.cess += r.csamt;
      c.tax += r.camt + r.samt + r.iamt + r.csamt;
    }

    for (const key of Object.keys(stats) as (keyof BreakdownStats)[]) {
      for (const field of Object.keys(stats[key]) as (keyof PlatformBreakdownStat)[]) {
        stats[key][field] = round2(stats[key][field]);
      }
    }

    const csvGroups = new Map<string, { posCode: string; rate: number; ecoGstin: string; txval: number; cess: number }>();
    for (const r of allRecords) {
      const key = `${r.posCode}|${r.rate}|${r.ecoGstin}`;
      const grp = csvGroups.get(key) ?? {
        posCode: r.posCode, rate: r.rate, ecoGstin: r.ecoGstin, txval: 0, cess: 0,
      };
      grp.txval += r.txval;
      grp.cess += r.csamt;
      csvGroups.set(key, grp);
    }

    const csvRows: B2csCsvRow[] = [];
    for (const grp of csvGroups.values()) {
      if (round2(grp.txval) === 0) continue;
      const posLabel = `${grp.posCode}-${STATE_NAMES[grp.posCode] ?? 'Unknown'}`;
      const rateLabel = grp.rate.toFixed(1).replace(/0+$/, '').replace(/\.$/, '');
      csvRows.push({
        Type: 'E',
        'Place Of Supply': posLabel,
        Rate: rateLabel,
        'Applicable % of Tax Rate': '',
        'Taxable Value': round2(grp.txval),
        'Cess Amount': round2(grp.cess),
        'E-Commerce GSTIN': grp.ecoGstin,
        posCode: grp.posCode,
        rate: grp.rate,
      });
    }
    csvRows.sort((a, b) => a.posCode.localeCompare(b.posCode) || a.rate - b.rate);

    const jsonGroups = new Map<
      string,
      { posCode: string; rate: number; splyTy: 'INTRA' | 'INTER'; txval: number; csamt: number }
    >();
    for (const r of allRecords) {
      const splyTy: 'INTRA' | 'INTER' = r.posCode === sellerPos ? 'INTRA' : 'INTER';
      const key = `${r.posCode}|${r.rate}|${splyTy}`;
      const grp = jsonGroups.get(key) ?? {
        posCode: r.posCode, rate: r.rate, splyTy, txval: 0, csamt: 0,
      };
      grp.txval += r.txval;
      grp.csamt += r.csamt;
      jsonGroups.set(key, grp);
    }

    const jsonRows: B2csJsonRow[] = [];
    for (const ams of jsonGroups.values()) {
      if (round2(ams.txval) === 0) continue;
      const totalTx = round2((ams.txval * ams.rate) / 100.0);
      let iamt = 0;
      let camt = 0;
      let samt = 0;
      if (ams.splyTy === 'INTRA') {
        camt = round2(totalTx / 2.0);
        samt = round2(totalTx - camt);
      } else {
        iamt = totalTx;
      }
      jsonRows.push({
        sply_ty: ams.splyTy,
        pos: ams.posCode,
        typ: PORTAL_JSON_TYP,
        txval: portalNum(ams.txval),
        rt: portalNum(ams.rate),
        iamt: portalNum(iamt),
        camt: portalNum(camt),
        samt: portalNum(samt),
        csamt: portalNum(ams.csamt),
      });
    }
    jsonRows.sort(
      (a, b) => a.sply_ty.localeCompare(b.sply_ty) || a.pos.localeCompare(b.pos) || a.rt - b.rt
    );

    return { csvRows, jsonRows, stats };
  }

  static async generateExcelBuffer(params: {
    sellerGstin: string;
    period: string;
    csvRows: B2csCsvRow[];
    stats: BreakdownStats;
    flipkartRecords: TaxRecord[];
    amazonRecords: TaxRecord[];
    meeshoRecords: TaxRecord[];
  }): Promise<Buffer> {
    const { sellerGstin, period, csvRows, stats, flipkartRecords, amazonRecords, meeshoRecords } = params;
    const wb = new ExcelJS.Workbook();
    const currencyFmt = '₹#,##0.00';
    const pctFmt = '0.0%';

    const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
    const zebraFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    const totalFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    const thinSide: ExcelJS.Border = { style: 'thin', color: { argb: 'FFCBD5E1' } };
    const doubleSide: ExcelJS.Border = { style: 'double', color: { argb: 'FF475569' } };
    const gridBorder: Partial<ExcelJS.Borders> = {
      left: thinSide, right: thinSide, top: thinSide, bottom: thinSide,
    };
    const totalBorder: Partial<ExcelJS.Borders> = { top: thinSide, bottom: doubleSide };

    // Sheet 1: Dashboard
    const ws1 = wb.addWorksheet('Dashboard');
    ws1.getCell('A1').value = 'GST FILING E-COMMERCE CONSOLIDATION REPORT';
    ws1.getCell('A1').font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF1B365D' } };
    ws1.getCell('A2').value = `Seller GSTIN: ${sellerGstin}   |   Filing Period: ${period}`;
    ws1.getCell('A2').font = { name: 'Segoe UI', size: 11, italic: true, color: { argb: 'FF475569' } };
    ws1.getCell('A4').value = 'Platform-wise Performance Summary';
    ws1.getCell('A4').font = { name: 'Segoe UI', size: 12, bold: true };

    const summaryHeaders = [
      'Platform', 'Net Taxable Value (₹)', 'IGST (₹)', 'CGST (₹)', 'SGST (₹)', 'Cess (₹)', 'Total Tax (₹)',
    ];
    summaryHeaders.forEach((h, idx) => {
      const cell = ws1.getCell(5, idx + 1);
      cell.value = h;
      cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = headerFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = gridBorder;
    });

    (['Flipkart', 'Amazon', 'Meesho', 'Consolidated'] as const).forEach((plat, idx) => {
      const rowIdx = 6 + idx;
      const s = stats[plat];
      const isTotal = plat === 'Consolidated';
      const vals = [
        isTotal ? `${plat} Total` : plat,
        s.taxable, s.igst, s.cgst, s.sgst, s.cess, s.tax,
      ];
      vals.forEach((v, cIdx) => {
        const cell = ws1.getCell(rowIdx, cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Segoe UI', size: 10, bold: isTotal };
        cell.alignment = { horizontal: cIdx === 0 ? 'left' : 'right', vertical: 'middle' };
        cell.border = isTotal ? totalBorder : gridBorder;
        if (isTotal) cell.fill = totalFill;
        else if (rowIdx % 2 === 1) cell.fill = zebraFill;
        if (cIdx > 0) cell.numFmt = currencyFmt;
      });
    });

    // Sheet 2: Consolidated B2CS
    const ws2 = wb.addWorksheet('Consolidated B2CS');
    ws2.getCell('A1').value = 'GSTR-1 B2CS Consolidated Upload Sheet';
    ws2.getCell('A1').font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF1B365D' } };
    ws2.getCell('A2').value = 'Formatted precisely according to the GST Returns Offline Tool specifications.';
    ws2.getCell('A2').font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: 'FF475569' } };

    const b2csHeaders = [
      'Type', 'Place Of Supply', 'Rate', 'Applicable % of Tax Rate',
      'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN',
    ];
    b2csHeaders.forEach((h, idx) => {
      const cell = ws2.getCell(4, idx + 1);
      cell.value = h;
      cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = headerFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = gridBorder;
    });

    let totalTaxable = 0;
    let totalCess = 0;
    csvRows.forEach((r, idx) => {
      const rowIdx = 5 + idx;
      totalTaxable += r['Taxable Value'];
      totalCess += r['Cess Amount'];
      const vals = [
        r.Type,
        r['Place Of Supply'],
        r.rate / 100.0,
        r['Applicable % of Tax Rate'],
        r['Taxable Value'],
        r['Cess Amount'],
        r['E-Commerce GSTIN'],
      ];
      vals.forEach((v, cIdx) => {
        const cell = ws2.getCell(rowIdx, cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Segoe UI', size: 10 };
        cell.border = gridBorder;
        if (rowIdx % 2 === 1) cell.fill = zebraFill;
        if (cIdx === 2) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          cell.numFmt = pctFmt;
        } else if (cIdx === 4 || cIdx === 5) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          cell.numFmt = currencyFmt;
        } else {
          cell.alignment = { horizontal: cIdx === 1 ? 'left' : 'center', vertical: 'middle' };
        }
      });
    });

    const totRow = csvRows.length + 5;
    for (let col = 1; col <= 7; col++) {
      const cell = ws2.getCell(totRow, col);
      cell.border = totalBorder;
      cell.fill = totalFill;
      if (col === 1) {
        cell.value = 'Total';
        cell.font = { name: 'Segoe UI', size: 10, bold: true };
      } else if (col === 5) {
        cell.value = round2(totalTaxable);
        cell.font = { name: 'Segoe UI', size: 10, bold: true };
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = currencyFmt;
      } else if (col === 6) {
        cell.value = round2(totalCess);
        cell.font = { name: 'Segoe UI', size: 10, bold: true };
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = currencyFmt;
      }
    }

    // Sheet 3: Platform Breakdowns
    const ws3 = wb.addWorksheet('Platform Breakdowns');
    ws3.getCell('A1').value = 'Detailed Platform Breakdowns (Net Aggregates)';
    ws3.getCell('A1').font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF1B365D' } };

    const platHeaders = [
      'Platform', 'Place of Supply', 'Rate (%)', 'Taxable Value (₹)',
      'IGST (₹)', 'CGST (₹)', 'SGST (₹)', 'Cess (₹)', 'E-Commerce GSTIN',
    ];
    platHeaders.forEach((h, idx) => {
      const cell = ws3.getCell(4, idx + 1);
      cell.value = h;
      cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = headerFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = gridBorder;
    });

    let curRow = 5;
    const allBreakdowns: [string, TaxRecord[]][] = [
      ['Flipkart', flipkartRecords],
      ['Amazon', amazonRecords],
      ['Meesho', meeshoRecords],
    ];
    for (const [platName, recs] of allBreakdowns) {
      for (const r of recs) {
        const vals = [
          platName,
          `${r.posCode}-${STATE_NAMES[r.posCode] ?? 'Unknown'}`,
          r.rate / 100.0,
          r.txval, r.iamt, r.camt, r.samt, r.csamt,
          r.ecoGstin,
        ];
        vals.forEach((v, cIdx) => {
          const cell = ws3.getCell(curRow, cIdx + 1);
          cell.value = v;
          cell.font = { name: 'Segoe UI', size: 10 };
          cell.border = gridBorder;
          if (curRow % 2 === 1) cell.fill = zebraFill;
          if (cIdx === 2) {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = pctFmt;
          } else if (cIdx >= 3 && cIdx <= 7) {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = currencyFmt;
          } else {
            cell.alignment = { horizontal: cIdx === 8 ? 'center' : 'left', vertical: 'middle' };
          }
        });
        curRow++;
      }
    }

    wb.worksheets.forEach((sheet) => {
      sheet.columns.forEach((col) => {
        let maxLen = 12;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          const s = String(cell.value ?? '');
          if (s.length + 3 > maxLen) maxLen = Math.min(s.length + 3, 42);
        });
        col.width = maxLen;
      });
    });

    const arrBuf = await wb.xlsx.writeBuffer();
    return Buffer.from(arrBuf);
  }
}

const CSV_HEADERS = [
  'Type',
  'Place Of Supply',
  'Rate',
  'Applicable % of Tax Rate',
  'Taxable Value',
  'Cess Amount',
  'E-Commerce GSTIN',
] as const;

function formatTaxable(value: number): string {
  const rounded = round2(value);
  if (Math.trunc(rounded) === rounded) return String(Math.trunc(rounded));
  return rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function csvEscape(v: string): string {
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

export function writeCsvBytes(csvRows: B2csCsvRow[]): Buffer {
  const lines: string[] = [CSV_HEADERS.join(',')];
  for (const r of csvRows) {
    const rateStr = Number.isInteger(r.rate)
      ? String(r.rate)
      : r.rate.toFixed(1).replace(/0+$/, '').replace(/\.$/, '');
    const fields = [
      r.Type,
      r['Place Of Supply'],
      rateStr,
      r['Applicable % of Tax Rate'] ?? '',
      formatTaxable(r['Taxable Value']),
      formatTaxable(r['Cess Amount']),
      r['E-Commerce GSTIN'],
    ];
    lines.push(fields.map((f) => csvEscape(String(f))).join(','));
  }
  return Buffer.from(lines.join('\r\n') + '\r\n', 'utf8');
}
