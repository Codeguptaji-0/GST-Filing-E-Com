import type { Timestamp } from 'firebase/firestore';

export type AppRoute = 'home' | 'gst-helper' | 'tools' | 'pricing' | 'guide';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  planStatus: 'trialing' | 'active' | 'expired';
  trialStartedAt: Timestamp;
  trialEndsAt: Timestamp;
  subscriptionEndsAt?: Timestamp;
  lastPaymentId?: string;
  lastOrderId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentRecord {
  uid: string;
  paymentId: string;
  orderId: string;
  amountInr: number;
  currency: string;
  planCode: string;
  status: 'captured';
  periodStart: Timestamp;
  periodEnd: Timestamp;
  createdAt: Timestamp;
}

export interface FilingSummary {
  id: string;
  uid: string;
  period: string;
  sellerGstin: string;
  platformsCount: number;
  totalTaxable: number;
  totalTax: number;
  b2csRows: number;
  hsnRows: number;
  hasGstr3b: boolean;
  hasGstr2b: boolean;
  warningCount: number;
  errorCount: number;
  createdAt: Timestamp;
}

export interface GuidanceItem {
  level: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface PlatformStatusItem {
  name: string;
  status: 'ok' | 'partial' | 'error' | 'missing';
  detail: string;
  records: number;
  taxable: number;
  tax: number;
}

export interface TableCardItem {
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

export interface ScanEntryItem {
  name: string;
  status: 'ok' | 'error' | 'warning' | 'ignored';
  platform: string;
  kind: string;
  message: string;
}

export interface ExtraDownloadItem {
  label: string;
  filename: string;
  kind: 'csv' | 'xlsx';
  description: string;
}

export interface GstBuildResponse {
  jobId: string;
  expiresInMinutes: number;
  period: string;
  sellerGstin: string;
  ok: boolean;
  totals: {
    taxable: number;
    tax: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
  };
  platforms: PlatformStatusItem[];
  guidance: GuidanceItem[];
  scanEntries: ScanEntryItem[];
  cards: TableCardItem[];
  extraDownloads: ExtraDownloadItem[];
  summaryMeta: {
    platformsCount: number;
    b2csRows: number;
    hsnRows: number;
    hasGstr3b: boolean;
    hasGstr2b: boolean;
    warningCount: number;
    errorCount: number;
  };
}

export interface BillingConfig {
  configured: boolean;
  keyId: string | null;
  planCode: string;
  planName: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  trialDays: number;
  billingCycleDays: number;
}
