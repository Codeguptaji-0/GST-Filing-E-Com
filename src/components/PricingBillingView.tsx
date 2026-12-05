import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, BillingConfig } from '../types';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

interface PricingBillingViewProps {
  onNavigate: (route: AppRoute) => void;
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const PricingBillingView: React.FC<PricingBillingViewProps> = ({ onNavigate }) => {
  const {
    user,
    entitlement,
    payments,
    authBusy,
    signInWithGoogle,
    getIdToken,
    activateSubscription,
  } = useAuth();

  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [paying, setPaying] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/billing/config')
      .then((r) => r.json())
      .then((data: BillingConfig) => {
        if (active) setConfig(data);
      })
      .catch(() => {
        // Handled cleanly in UI
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePayWithRazorpay = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!user) {
      const ok = await signInWithGoogle();
      if (!ok) return;
    }

    setPaying(true);
    try {
      const token = await getIdToken();
      const orderResp = await fetch('/api/billing/create-order', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const orderData = (await orderResp.json()) as {
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        planName?: string;
        error?: string;
      };

      if (!orderResp.ok || !orderData.orderId || !orderData.keyId) {
        throw new Error(orderData.error || 'Could not initialize Razorpay checkout.');
      }

      const sdkReady = await loadRazorpayCheckoutScript();
      if (!sdkReady || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout script. Check your internet connection.');
      }

      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'SellerStack',
          description: 'All-Access Pass — 30 Days (GST Helper + Tool Bank)',
          order_id: orderData.orderId,
          prefill: {
            name: user?.displayName ?? '',
            email: user?.email ?? '',
          },
          theme: {
            color: '#0F172A',
          },
          modal: {
            ondismiss: () => {
              reject(new Error('Checkout cancelled before payment completed.'));
            },
          },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const freshToken = await getIdToken();
              const verifyResp = await fetch('/api/billing/verify-payment', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${freshToken}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(response),
              });
              const verifyData = (await verifyResp.json()) as {
                verified?: boolean;
                paymentId?: string;
                orderId?: string;
                amountInr?: number;
                currency?: string;
                planCode?: string;
                periodStartIso?: string;
                periodEndIso?: string;
                error?: string;
              };

              if (!verifyResp.ok || !verifyData.verified || !verifyData.paymentId) {
                throw new Error(verifyData.error || 'Payment verification failed.');
              }

              await activateSubscription({
                paymentId: verifyData.paymentId,
                orderId: verifyData.orderId!,
                amountInr: verifyData.amountInr!,
                currency: verifyData.currency!,
                planCode: verifyData.planCode!,
                periodStartIso: verifyData.periodStartIso!,
                periodEndIso: verifyData.periodEndIso!,
              });

              setStatusMsg(
                `Payment verified (${verifyData.paymentId}). Your SellerStack All-Access Pass is active for 30 days.`
              );
              resolve();
            } catch (verifyErr) {
              reject(verifyErr);
            }
          },
        });
        rzp.open();
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete payment.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0D9488]">
          Simple Micro-Subscription
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
          15-day free trial, then ₹49/month for every tool in SellerStack
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
          One transparent monthly pass built for Indian marketplace sellers. Pay securely with
          Razorpay UPI, Cards, or Netbanking.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 flex items-start gap-3 text-sm text-teal-950">
          <CheckCircle2 className="h-5 w-5 text-[#0D9488] shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Subscription Activated</p>
            <p className="mt-0.5">{statusMsg}</p>
            <button
              type="button"
              onClick={() => onNavigate('gst-helper')}
              className="mt-2 text-xs font-semibold text-[#0D9488] underline cursor-pointer"
            >
              Go to GST Helper →
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-900"
        >
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Checkout Notice</p>
            <p className="mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6 items-stretch">
        {/* Plan 1: 15-Day Free Trial */}
        <div className="rounded-2xl border border-slate-200 bg-white p-7 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Getting Started
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
              15-Day Free Trial
            </h2>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              ₹0 <span className="text-sm font-normal text-slate-500">/ first 15 days</span>
            </p>
            <p className="mt-3 text-sm text-slate-600">
              Automatically unlocked the moment you sign in with Google. Test GST Helper on your
              real monthly returns first.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
              {[
                'Full GSTR-1 (Tables 5, 7, 12, 13) & GSTR-3B JSON builds',
                'Amazon, Flipkart, Meesho & GSTR-2B auto-detection',
                'Excel reconciliation workbook & B2CS Offline Tool CSV',
                'No credit card or UPI mandate required to start',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-[#0D9488] mt-0.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-100">
            {user ? (
              <p className="text-xs font-medium text-slate-600">
                {entitlement.status === 'trialing'
                  ? `Active now · ${entitlement.daysRemaining} day(s) remaining${
                      entitlement.endsAt ? ` (ends ${entitlement.endsAt.toLocaleDateString('en-IN')})` : ''
                    }`
                  : entitlement.status === 'active'
                  ? 'Trial completed — you are on the All-Access Pass.'
                  : 'Your 15-day trial window has ended.'}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={authBusy}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                {authBusy ? 'Signing in…' : 'Start 15-Day Free Trial'}
              </button>
            )}
          </div>
        </div>

        {/* Plan 2: ₹49/mo All-Access Pass */}
        <div className="rounded-2xl border-2 border-[#0F172A] bg-white p-7 shadow-sm flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
              Recommended · Tool Bank Pass
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
              All-Access Pass
            </h2>
            <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
              ₹49 <span className="text-sm font-normal text-slate-500">/ 30 days</span>
            </p>
            <p className="mt-3 text-sm text-slate-600">
              Unlocks GST Helper plus every upcoming e-commerce seller tool added to SellerStack at
              no extra charge.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
              {[
                'Everything in the 15-day trial, uninterrupted every month',
                'Instant access to all future SellerStack Tool Bank utilities',
                'Private cloud filing history & GSTN validation alerts',
                'Instant Razorpay checkout via UPI, Cards, or Netbanking',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-[#0D9488] mt-0.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 space-y-3">
            <button
              type="button"
              onClick={() => void handlePayWithRazorpay()}
              disabled={paying || authBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {paying
                  ? 'Opening Razorpay…'
                  : entitlement.status === 'active'
                  ? 'Extend Pass by 30 Days — ₹49'
                  : 'Pay ₹49 with Razorpay'}
              </span>
            </button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-[#0D9488]" />
              <span>Verified HMAC-SHA256 Razorpay Payments</span>
            </p>

            {config && !config.configured && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 leading-relaxed">
                <strong>Gateway keys needed to go live:</strong> Add{' '}
                <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                <code className="font-mono">RAZORPAY_KEY_SECRET</code> in your server environment
                secrets to accept live ₹49 Razorpay checkouts.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Billing & Receipt Ledger */}
      {user && (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900">
              Payment Receipts
            </h3>
            <span className="text-xs font-mono text-slate-500">
              Account: {user.email}
            </span>
          </div>
          {payments.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-slate-500">
              No Razorpay payments yet. Your 15-day trial covers all features right now.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Payment ID</th>
                    <th className="px-5 py-3 font-semibold">Order ID</th>
                    <th className="px-5 py-3 font-semibold">Amount</th>
                    <th className="px-5 py-3 font-semibold">Access Valid Until</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-800">
                  {payments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="px-5 py-3">{p.paymentId}</td>
                      <td className="px-5 py-3 text-slate-500">{p.orderId}</td>
                      <td className="px-5 py-3 tabular-nums">
                        ₹{p.amountInr} {p.currency}
                      </td>
                      <td className="px-5 py-3">
                        {p.periodEnd?.toDate
                          ? p.periodEnd.toDate().toLocaleDateString('en-IN')
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-[#0D9488] font-semibold uppercase">
                        {p.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
