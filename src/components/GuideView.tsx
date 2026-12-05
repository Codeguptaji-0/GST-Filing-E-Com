import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { AppRoute } from '../types';

interface GuideViewProps {
  onNavigate: (route: AppRoute) => void;
}

export const GuideView: React.FC<GuideViewProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="space-y-3 border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
          Step-by-Step Filing Guide
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900">
          How to file GSTR-1 &amp; GSTR-3B for Amazon, Flipkart &amp; Meesho
        </h1>
        <p className="text-sm sm:text-base text-slate-600">
          Follow this monthly checklist (GSTR-1 due on the 11th, GSTR-3B due on the 20th) to
          download the right reports and upload cleanly to gst.gov.in.
        </p>
      </div>

      {/* Step 1 */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Step 1 — Download your reports into one monthly folder
        </h2>
        <p className="text-sm text-slate-600">
          Create a folder such as <code className="font-mono text-slate-800">GST-June-2026</code>{' '}
          and save every file below into it. Do not unzip Meesho archives — SellerStack reads inside
          them automatically.
        </p>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              Amazon Seller Central
            </h3>
            <ul className="text-xs text-slate-600 space-y-2 leading-relaxed list-disc pl-4">
              <li>
                <strong>MTR B2C CSV</strong>: Reports → Tax Document Library → Merchant Tax Report
                (MTR) B2C for the month. Supplies exact invoice &amp; credit-note series (Table 13).
              </li>
              <li>
                <strong>GST Ready-to-File XLSX</strong>: Reports → Manage Taxes / GST Reports →
                Download GST Ready-to-File Report. Supplies B2CS, B2CL, and HSN summary.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              Flipkart Seller Hub
            </h3>
            <ul className="text-xs text-slate-600 space-y-2 leading-relaxed list-disc pl-4">
              <li>
                <strong>GSTR Return Report XLSX</strong>: Reports → Report Centre → Tax Reports →
                GSTR Return Report. Provides official Section 7 B2CS, Section 12 HSN, and invoice
                series.
              </li>
              <li>
                <strong>Sales Report XLSX</strong> (optional but recommended): Adds credit-note
                series and Cash Back Report invoice numbers for Table 13.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              Meesho Supplier Panel
            </h3>
            <ul className="text-xs text-slate-600 space-y-2 leading-relaxed list-disc pl-4">
              <li>
                <strong>GST Report ZIP</strong>: Download → GST Report for the month (contains{' '}
                <code className="font-mono">tcs_sales.xlsx</code> &amp;{' '}
                <code className="font-mono">tcs_sales_return.xlsx</code>).
              </li>
              <li>
                <strong>Supplier Tax Invoice ZIP</strong>: Download → Supplier Tax Invoice (contains{' '}
                <code className="font-mono">Tax_invoice_details.xlsx</code> for Table 13). PDF
                invoices inside the zip are automatically skipped.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
            <h3 className="font-display text-base font-bold text-slate-900">
              GST Portal (GSTR-2B for Table 4 ITC)
            </h3>
            <ul className="text-xs text-slate-600 space-y-2 leading-relaxed list-disc pl-4">
              <li>
                Sign in to <strong>gst.gov.in</strong> after the 14th of the next month → Returns
                Dashboard → Select month → GSTR-2B → Download →{' '}
                <strong>GENERATE JSON FILE TO DOWNLOAD</strong>.
              </li>
              <li>
                Drop the downloaded <code className="font-mono">.json</code> file in the same folder
                to auto-populate GSTR-3B Table 4 Input Tax Credit (marketplace commission &amp;
                shipping GST).
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Step 2 */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Step 2 — Run SellerStack GST Helper &amp; review checks
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Open <strong>GST Helper</strong>, select your folder, and click{' '}
          <strong>Build GSTR-1 &amp; GSTR-3B</strong>. SellerStack auto-detects the return month,
          blocks files from any other month, merges B2CS/B2CL/HSN/Table 13 across platforms, and
          checks GSTN validation rules (including retired POS codes, RET191240, and HSN promo-tax
          adjustments).
        </p>
      </section>

      {/* Step 3 */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Step 3 — Upload GSTR-1 JSON on gst.gov.in
        </h2>
        <ol className="text-sm text-slate-600 space-y-2 list-decimal pl-5 leading-relaxed">
          <li>
            Log in to <strong>gst.gov.in</strong> → Services → Returns → Returns Dashboard → choose
            the Financial Year &amp; Return Filing Period.
          </li>
          <li>
            Click <strong>PREPARE OFFLINE</strong> on the GSTR-1 tile.
          </li>
          <li>
            Under <strong>Upload Invoice / Other data</strong>, choose{' '}
            <code className="font-mono text-slate-800">gstr1_full_MMYYYY.json</code> downloaded from
            SellerStack.
          </li>
          <li>
            Wait 2–3 minutes for status <strong>Processed</strong>. If the portal returns an error
            JSON, drop that error file into your folder and re-run SellerStack for a plain-English
            diagnosis.
          </li>
          <li>
            Click <strong>GENERATE SUMMARY</strong>, verify Table 7, 12, and 13 totals against the
            Excel workbook, then submit &amp; file with EVC/DSC.
          </li>
        </ol>
      </section>

      {/* Step 4 */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Step 4 — Verify &amp; file GSTR-3B (after GSTR-1)
        </h2>
        <ol className="text-sm text-slate-600 space-y-2 list-decimal pl-5 leading-relaxed">
          <li>
            First accept your marketplace TCS credits under{' '}
            <strong>Services → Returns → TDS and TCS credit received</strong> so they land in your
            Electronic Cash Ledger.
          </li>
          <li>
            Open <strong>GSTR-3B</strong> on the Returns Dashboard and compare auto-populated Table
            3.1(a), Table 3.2 (inter-state), and Table 4 (ITC) row-by-row against SellerStack&apos;s{' '}
            <code className="font-mono text-slate-800">gstr3b_MMYYYY.json</code> summary card.
          </li>
          <li>Offset tax using ITC + Cash/TCS ledger and file with EVC/DSC.</li>
        </ol>
      </section>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-display text-base font-bold text-slate-900">
            Ready to prepare this month&apos;s return?
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            Start your 15-day free trial — no credit card required.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('gst-helper')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Open GST Helper</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
