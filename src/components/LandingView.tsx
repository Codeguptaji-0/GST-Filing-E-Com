import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FileSpreadsheet,
  FolderArchive,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import heroWorkspaceImg from '../assets/images/hero_sellerstack_workspace_1796447214100.jpg';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types';

interface LandingViewProps {
  onNavigate: (route: AppRoute) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How does the 15-day free trial and ₹49/month plan work?',
    a: 'Sign in with Google to immediately activate a full-featured 15-day free trial with no card required. After 15 days, upgrade for ₹49/month via Razorpay (UPI, RuPay/Visa/Mastercard, or Netbanking). That single ₹49/month pass unlocks GST Helper plus every new seller utility added to the SellerStack Tool Bank.',
  },
  {
    q: 'Which marketplace reports are auto-detected?',
    a: 'Drop your entire month folder — including raw .zip files — without extracting anything. SellerStack detects Amazon MTR B2C CSV & GST Ready-to-File XLSX, Flipkart GSTR Return & Sales/Cashback XLSX, Meesho GST Report ZIP (tcs_sales + tcs_sales_return) & Supplier Tax Invoice ZIP, plus GST Portal GSTR-2B JSON and portal error reports.',
  },
  {
    q: 'Does it generate both GSTR-1 and GSTR-3B portal JSONs?',
    a: 'Yes. You get a complete GSTR-1 JSON covering Table 5 (B2CL), Table 7 (B2CS), Table 12 (HSN B2C with automatic promo-tax reconciliation), and Table 13 (Document Series), plus a matching GSTR-3B JSON with Table 3.1(a), Table 3.2 inter-state supplies, and Table 4 ITC auto-filled from your GSTR-2B JSON.',
  },
  {
    q: 'Are my uploaded marketplace sales reports stored permanently?',
    a: 'No. Your reports are processed ephemerally and all downloadable output artifacts are automatically purged within 1 hour. Only lightweight numeric filing totals (period, GSTIN, and platform count) are kept in your private history.',
  },
  {
    q: 'What GST Portal checks happen before I upload to gst.gov.in?',
    a: 'Every build runs GSTN validation rules: GSTIN mod-36 checksum, retired state code remapping (25 → 26, 28 → 37), RET191240 inter/intra-state tax head checks, valid GST 2.0 rate slabs (including 40%), UQC codes, 16-character document numbers, and wrong-month file exclusion.',
  },
];

export const LandingView: React.FC<LandingViewProps> = ({ onNavigate }) => {
  const { user, authBusy, signInWithGoogle } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handlePrimaryCta = async () => {
    if (user) {
      onNavigate('gst-helper');
      return;
    }
    const ok = await signInWithGoogle();
    if (ok) onNavigate('gst-helper');
  };

  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
              Indian E-Commerce Seller Tool Bank · ₹49 / month
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.08]">
              Drop your seller reports. Download portal-ready GSTR-1 &amp; GSTR-3B.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Built for Amazon, Flipkart, and Meesho sellers. Auto-detect raw folders and zips,
              reconcile HSN &amp; Table 13 invoice series, fill GSTR-3B ITC from GSTR-2B, and unlock
              every upcoming SellerStack utility under one ₹49/month pass.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handlePrimaryCta()}
                disabled={authBusy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <span>{user ? 'Open GST Helper' : 'Start 15-Day Free Trial'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('guide')}
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read Filing Guide
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
              <span>15-day free trial · No card needed</span>
              <span>·</span>
              <span>Razorpay UPI &amp; Cards (₹49/mo)</span>
              <span>·</span>
              <span>Files auto-deleted in 1 hour</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <img
                src={heroWorkspaceImg}
                alt="SellerStack e-commerce GST filing desk consolidating Amazon, Flipkart, and Meesho tax reports"
                className="w-full h-[320px] sm:h-[380px] object-cover"
              />
              <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-white px-4 py-3.5">
                <div className="px-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Marketplaces
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    Amazon · Flipkart · Meesho
                  </p>
                </div>
                <div className="px-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Portal Outputs
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    GSTR-1 + 3B + Excel
                  </p>
                </div>
                <div className="px-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    All-Access Pass
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0D9488] tabular-nums">
                    ₹49 / month
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mechanism to Outcome */}
      <section className="border-y border-slate-200 bg-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
              Engineered for gst.gov.in
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              From messy marketplace downloads to clean GST portal JSONs in under 60 seconds
            </h2>
          </div>

          <div className="mt-10 grid md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900">
                <FolderArchive className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Zero-config folder &amp; ZIP auto-detection
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Select your entire monthly folder with Meesho zips, Amazon CSV/XLSX, Flipkart GSTR &amp;
                Sales reports, and GSTR-2B JSON. Nested zips unpack automatically, PDF invoices are
                ignored, and wrong-month files are blocked before they corrupt your return.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Pre-upload GSTN rule validation
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Catches portal rejections before you upload: retired POS remapping (25→26, 28→37),
                RET191240 IGST vs CGST/SGST checks, HSN promo-tax reconciliation, GST 2.0 40% slab,
                UQC validation, and previous portal error report diagnosis.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Complete GSTR-1, GSTR-3B &amp; CA audit workbook
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Download one combined GSTR-1 JSON (Tables 5, 7, 12, 13), individual per-table JSONs,
                Offline Tool B2CS CSV, GSTR-3B JSON with GSTR-2B ITC in Table 4, and a formatted
                3-sheet Excel reconciliation workbook.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Tool Bank + Pricing Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
              One Subscription · Growing Tool Bank
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Every seller utility we ship is included in your ₹49/month pass
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Instead of charging ₹999 per tool like legacy enterprise software, SellerStack bundles
              practical daily utilities for Indian marketplace sellers under one micro-subscription.
            </p>

            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">
                    1. GST Helper for E-Commerce (GSTR-1 &amp; GSTR-3B)
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    Amazon, Flipkart, Meesho + GSTR-2B consolidation, validation &amp; Excel audit.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#0D9488] whitespace-nowrap shrink-0">
                  Live now
                </span>
              </div>
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">
                    2. Marketplace Settlement &amp; Payout Reconciler
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    Match bank UTR payouts against shipped orders, shipping overcharges &amp; TDS/TCS.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                  Coming next
                </span>
              </div>
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">
                    3. Return Loss &amp; SPF/SAFE-T Claim Tracker
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    Spot damaged/missing customer returns before claim windows expire.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                  Planned
                </span>
              </div>
              <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">
                    4. Multi-Marketplace Net Margin &amp; Fee Calculator
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    Compare true per-SKU profit across Amazon, Flipkart, and Meesho slabs.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                  Planned
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
                All-Access Pass
              </p>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-extrabold text-slate-900 tabular-nums">
                  ₹49
                </span>
                <span className="text-sm text-slate-500">/ month</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Start with a full 15-day free trial. Renew monthly via Razorpay only if it saves you
                hours every filing cycle.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {[
                  'Unlimited monthly GSTR-1 & GSTR-3B builds during active access',
                  'Amazon, Flipkart, Meesho & GSTR-2B auto-detection',
                  'Styled 3-sheet Excel audit workbook + Offline Tool CSV',
                  'Automatic access to all future SellerStack Tool Bank utilities',
                  'Secure Razorpay checkout (UPI, Cards, Netbanking)',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-[#0D9488] mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => void handlePrimaryCta()}
                disabled={authBusy}
                className="mt-7 w-full rounded-lg bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                {user ? 'Launch GST Helper' : 'Start 15-Day Free Trial with Google'}
              </button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                <span>Ephemeral processing · Auto-deleted within 1 hour</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SEO & AEO FAQ Section */}
      <section className="border-t border-slate-200 bg-white py-16">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Frequently asked questions
          </h2>
          <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="font-display text-sm sm:text-base font-semibold text-slate-900">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed pr-6">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-[#F8FAFC] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} SellerStack · Built for Indian Amazon, Flipkart &amp; Meesho
            sellers.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="hover:text-slate-800 cursor-pointer"
            >
              Filing Guide
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="hover:text-slate-800 cursor-pointer"
            >
              Pricing (₹49/mo)
            </button>
            <a href="/llms.txt" className="hover:text-slate-800">
              llms.txt
            </a>
            <a href="/sitemap.xml" className="hover:text-slate-800">
              sitemap.xml
            </a>
            <a href="/robots.txt" className="hover:text-slate-800">
              robots.txt
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
