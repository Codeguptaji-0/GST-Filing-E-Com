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

export const App: React.FC = () => {
  const { authError } = useAuth();
  const [route, setRoute] = useState<AppRoute>(() =>
    routeFromPathname(window.location.pathname)
  );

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
