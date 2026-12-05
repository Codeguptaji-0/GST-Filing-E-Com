import React, { useState } from 'react';
import { Layers, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string }> = [
  { route: 'gst-helper', label: 'GST Helper' },
  { route: 'tools', label: 'Tool Bank' },
  { route: 'pricing', label: 'Pricing' },
  { route: 'guide', label: 'Filing Guide' },
];

export const Header: React.FC<HeaderProps> = ({ route, onNavigate }) => {
  const { user, entitlement, authBusy, signInWithGoogle, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (target: AppRoute) => {
    setMobileOpen(false);
    onNavigate(target);
  };

  const handleStartTrial = async () => {
    if (user) {
      handleNav('gst-helper');
      return;
    }
    const ok = await signInWithGoogle();
    if (ok) {
      handleNav('gst-helper');
    }
  };

  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center gap-2.5 text-slate-900 hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-white">
            <Layers className="h-4 w-4 text-[#2DD4BF]" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight">
            SellerStack
          </span>
        </button>

        {/* Zone 2: Primary Navigation (4 clean links) */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = route === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#0D9488] font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action / Account Control */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('pricing')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {entitlement.status === 'active'
                  ? `All-Access · ${entitlement.daysRemaining}d left`
                  : entitlement.status === 'trialing'
                  ? `Free Trial · ${entitlement.daysRemaining}d left`
                  : 'Trial Ended · Upgrade ₹49/mo'}
              </button>
              <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={() => void signOut()}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                title={user.email ?? 'Sign out'}
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartTrial()}
              disabled={authBusy}
              className="inline-flex items-center justify-center rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {authBusy ? 'Signing in…' : 'Start 15-Day Free Trial'}
            </button>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-700 hover:bg-slate-100 cursor-pointer"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-3 shadow-sm">
          <div className="flex flex-col space-y-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`text-left rounded-lg px-3 py-2 text-sm font-medium cursor-pointer ${
                  route === item.route
                    ? 'bg-teal-50 text-[#0D9488] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-200">
            {user ? (
              <div className="flex items-center justify-between gap-2 px-2">
                <span className="text-xs text-slate-600 truncate">
                  {user.email} ·{' '}
                  {entitlement.status === 'active'
                    ? `Active (${entitlement.daysRemaining}d)`
                    : entitlement.status === 'trialing'
                    ? `Trial (${entitlement.daysRemaining}d)`
                    : 'Expired'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut();
                  }}
                  className="text-xs font-semibold text-slate-800 hover:text-slate-950 whitespace-nowrap cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartTrial()}
                disabled={authBusy}
                className="w-full rounded-lg bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {authBusy ? 'Signing in…' : 'Start 15-Day Free Trial'}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
