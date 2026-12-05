import React, { useCallback, useEffect, useState } from 'react';
import { GstToolView } from './components/GstToolView';
import { GuideView } from './components/GuideView';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { PricingBillingView } from './components/PricingBillingView';
import { ToolBankView } from './components/ToolBankView';
import { useAuth } from './contexts/AuthContext';
import type { AppRoute } from './types';

function routeFromPathname(pathname: string): AppRoute {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/tool/gst-helper' || p === '/gst-helper') return 'gst-helper';
  if (p === '/tools') return 'tools';
  if (p === '/pricing' || p === '/billing') return 'pricing';
  if (p === '/guide' || p === '/help') return 'guide';
  return 'home';
}

function pathnameForRoute(route: AppRoute): string {
  switch (route) {
    case 'gst-helper':
      return '/tool/gst-helper';
    case 'tools':
      return '/tools';
    case 'pricing':
      return '/pricing';
    case 'guide':
      return '/guide';
    default:
      return '/';
  }
}

const ROUTE_META: Record<AppRoute, { title: string; description: string }> = {
  home: {
    title: 'SellerStack — GSTR-1 & GSTR-3B Tool for E-Commerce',
    description:
      'Generate portal-ready GSTR-1 & GSTR-3B JSONs from Amazon, Flipkart & Meesho tax reports in seconds. 15-day free trial, then ₹49/month.',
  },
  'gst-helper': {
    title: 'GST Helper — Amazon, Flipkart & Meesho GSTR-1 Tool',
    description:
      'Upload raw Amazon, Flipkart, Meesho & GSTR-2B reports to build GSTN-validated GSTR-1 and GSTR-3B JSONs and a 3-sheet Excel audit workbook.',
  },
  tools: {
    title: 'SellerStack Tool Bank — E-Commerce Seller Utilities',
    description:
      'Explore the SellerStack Tool Bank for Indian online sellers: live GST Helper plus upcoming settlement, return loss, and margin calculators.',
  },
  pricing: {
    title: 'SellerStack Pricing — 15-Day Free Trial, ₹49/month',
    description:
      'Start with a 15-day free trial upon Google sign-in, then ₹49/month via Razorpay UPI, cards, or netbanking for every tool in SellerStack.',
  },
  guide: {
    title: 'Marketplace GST Filing Guide — GSTR-1 & GSTR-3B',
    description:
      'Step-by-step guide to downloading Amazon, Flipkart & Meesho tax reports and uploading GSTR-1 and GSTR-3B JSON files on gst.gov.in.',
  },
};

export const App: React.FC = () => {
  const { authError } = useAuth();
  const [route, setRoute] = useState<AppRoute>(() =>
    routeFromPathname(window.location.pathname)
  );

  useEffect(() => {
    const meta = ROUTE_META[route];
    document.title = meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', meta.description);
  }, [route]);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    const targetPath = pathnameForRoute(nextRoute);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(routeFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <Header route={route} onNavigate={navigate} />

      {authError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2.5 text-center text-xs text-red-800">
          {authError}
        </div>
      )}

      <main className="flex-1">
        {route === 'home' && <LandingView onNavigate={navigate} />}
        {route === 'gst-helper' && <GstToolView onNavigate={navigate} />}
        {route === 'tools' && <ToolBankView onNavigate={navigate} />}
        {route === 'pricing' && <PricingBillingView onNavigate={navigate} />}
        {route === 'guide' && <GuideView onNavigate={navigate} />}
      </main>
    </div>
  );
};
