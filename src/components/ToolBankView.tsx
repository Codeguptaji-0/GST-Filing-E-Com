import React from 'react';
import { ArrowRight, Calculator, FileCheck2, PackageSearch, Scale } from 'lucide-react';
import ogShowcaseImg from '../assets/images/og_sellerstack_card_1796447212991.jpg';
import type { AppRoute } from '../types';

interface ToolBankViewProps {
  onNavigate: (route: AppRoute) => void;
}

const TOOLS = [
  {
    id: 'gst-helper',
    name: 'GST Helper for E-Commerce',
    status: 'Live Now',
    live: true,
    icon: FileCheck2,
    summary:
      'Auto-detects Amazon, Flipkart, Meesho, and GSTR-2B reports (including zips) to generate portal-ready GSTR-1 (Tables 5, 7, 12, 13), GSTR-3B JSON, Offline Tool CSV, and a 3-sheet Excel audit workbook.',
  },
  {
    id: 'settlement-reconciler',
    name: 'Settlement & UTR Payout Reconciler',
    status: 'In Development',
    live: false,
    icon: Scale,
    summary:
      'Upload marketplace payment sheets to spot unpaid delivered orders, excess weight-handling charges, and commission discrepancies across Amazon, Flipkart, and Meesho.',
  },
  {
    id: 'return-claim-tracker',
    name: 'Return Loss & SPF / SAFE-T Claim Tracker',
    status: 'Planned',
    live: false,
    icon: PackageSearch,
    summary:
      'Automatically track customer returns and courier RTOs, highlight high-return SKUs, and remind you before marketplace claim windows expire.',
  },
  {
    id: 'margin-calculator',
    name: 'Multi-Marketplace Net Margin Calculator',
    status: 'Planned',
    live: false,
    icon: Calculator,
    summary:
      'Model real post-GST, post-shipping, and post-return profit per SKU across Amazon Easy Ship, Flipkart FBF, and Meesho 0% commission pricing.',
  },
];

export const ToolBankView: React.FC<ToolBankViewProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="grid lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
            SellerStack Tool Bank · Single ₹49/mo Pass
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            One affordable tool bank for Indian e-commerce sellers
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Every small utility an Amazon, Flipkart, or Meesho seller needs every month — bundled
            together under one ₹49/month subscription instead of separate expensive plans.
          </p>
          <div className="pt-1 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('gst-helper')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <span>Launch GST Helper</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              View ₹49/mo All-Access Pass
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <img
              src={ogShowcaseImg}
              alt="SellerStack unified Indian e-commerce tool bank overview"
              className="w-full h-56 object-cover"
            />
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          return (
            <div
              key={tool.id}
              className={`rounded-2xl border p-6 bg-white flex flex-col justify-between ${
                tool.live ? 'border-slate-300 shadow-sm' : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      tool.live ? 'text-[#0D9488]' : 'text-slate-500'
                    }`}
                  >
                    {tool.status}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">{tool.name}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{tool.summary}</p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">Included in ₹49/mo All-Access Pass</span>
                {tool.live ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('gst-helper')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D9488] hover:text-teal-700 cursor-pointer"
                  >
                    <span>Open tool</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span className="text-xs font-medium text-slate-400">Auto-unlocked at launch</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
