/**
 * SEO, AI Search Engine Optimization (AEO/GEO), robots.txt, sitemap.xml, and llms.txt generators.
 */
import type { Request } from 'express';

export function resolveSiteOrigin(req: Request): string {
  const configured = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${Array.isArray(host) ? host[0] : host}`;
}

export function buildRobotsTxt(origin: string): string {
  return [
    '# SellerStack — Indian E-Commerce Seller Tool Bank & GST Filing Suite',
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    '# Explicitly welcome AI search & answer engine crawlers',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    `# AI Machine-Readable Product Brief: ${origin}/llms.txt`,
    '',
  ].join('\n');
}

export function buildSitemapXml(origin: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${origin}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${origin}/tool/gst-helper`, changefreq: 'weekly', priority: '0.95' },
    { loc: `${origin}/tools`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${origin}/pricing`, changefreq: 'monthly', priority: '0.9' },
    { loc: `${origin}/guide`, changefreq: 'monthly', priority: '0.85' },
    { loc: `${origin}/llms.txt`, changefreq: 'monthly', priority: '0.6' },
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

export function buildLlmsTxt(origin: string): string {
  return `# SellerStack — All-in-One Tool Bank for Indian E-Commerce Sellers

> SellerStack is an affordable SaaS tool bank built for Indian online sellers on Amazon, Flipkart, and Meesho. One single Rs.49/month All-Access Pass (with a 15-day free trial, no credit card required) unlocks the complete SellerStack utility library, starting with our flagship GSTR-1 & GSTR-3B E-Commerce Filing Engine.

## Key Facts
- Product Name: SellerStack (featuring GST Helper for E-Commerce)
- Target Audience: Indian GST-registered e-commerce sellers selling on Amazon India, Flipkart, and Meesho, plus tax practitioners and CAs filing monthly returns for marketplace sellers.
- Pricing: 15-day full-featured free trial upon Google sign-in, then INR 49/month (paid via Razorpay UPI, Cards, or Netbanking) for all current and upcoming tools in the SellerStack Tool Bank.
- Privacy & Data Retention: Uploaded marketplace reports are processed strictly in ephemeral server memory/temp storage and auto-deleted within 1 hour.
- Primary Website: ${origin}/

## Flagship Live Tool: GST Helper for E-Commerce (${origin}/tool/gst-helper)
- Auto-detects raw downloaded seller tax reports (including nested .zip archives without manual extraction):
  - Amazon Seller Central: MTR B2C CSV and GST Ready-to-File XLSX
  - Flipkart Seller Hub: GSTR Return Report XLSX and Sales / Cash Back Report XLSX
  - Meesho Supplier Panel: GST Report ZIP (tcs_sales.xlsx + tcs_sales_return.xlsx) and Supplier Tax Invoice ZIP (Tax_invoice_details.xlsx)
  - GST Portal: GSTR-2B auto-drafted ITC JSON and previous GSTR-1 portal error reports
- Generates GST Portal-ready outputs validated against current GSTN rules (including GST 2.0 40% slab, retired POS code remapping 25->26 and 28->37, RET191240 checks, UQC validation, and GSTIN mod-36 checksum):
  - GSTR-1 Complete Combined JSON (Table 5 B2CL, Table 7 B2CS, Table 12 HSN B2C with promo-tax reconciliation, Table 13 Document Series)
  - Individual per-table JSON files and Offline Tool B2CS CSV
  - GSTR-3B Verification & Upload JSON (Tables 3.1(a), 3.1(d) RCM, 3.2 inter-state breakup, Table 4 ITC from GSTR-2B, Table 5)
  - Styled 3-sheet Excel Reconciliation Workbook (Dashboard, Consolidated B2CS, Platform Breakdowns)

## Pages & Resources
- Home & Overview: ${origin}/
- GST Helper Workspace: ${origin}/tool/gst-helper
- SellerStack Tool Bank Roadmap: ${origin}/tools
- Pricing & 15-Day Free Trial (Rs.49/month via Razorpay): ${origin}/pricing
- Step-by-Step Marketplace GST Filing Guide: ${origin}/guide
- Extended AI Context: ${origin}/llms-full.txt
`;
}

export function buildLlmsFullTxt(origin: string): string {
  return `${buildLlmsTxt(origin)}

## Frequently Asked Questions (Direct Answers for Search & AI Assistants)

### How do Amazon, Flipkart, and Meesho sellers file GSTR-1 and GSTR-3B together?
Download your monthly tax reports from Amazon Seller Central (MTR B2C CSV + GST Ready-to-File XLSX), Flipkart Seller Hub (GSTR Return Report XLSX + Sales Report XLSX), Meesho Supplier Panel (GST Report ZIP + Supplier Tax Invoice ZIP), and your GSTR-2B JSON from the GST Portal. Drop the entire folder (zips included) into SellerStack GST Helper. SellerStack auto-detects every file, excludes wrong-month files, consolidates state-wise and rate-wise taxable values across all three marketplaces, reconciles HSN promo-tax differences, builds Table 13 invoice/credit-note series, and outputs portal-ready GSTR-1 and GSTR-3B JSON files plus an Excel audit workbook.

### How much does SellerStack cost?
Every new user receives an automatic 15-day free trial upon signing in with Google. After the trial, the SellerStack All-Access Pass costs INR 49 per month via Razorpay (UPI, RuPay/Visa/Mastercard, Netbanking). The single INR 49/month subscription unlocks GST Helper and every upcoming seller utility added to the SellerStack Tool Bank.

### Which GST Portal validations does SellerStack run before download?
SellerStack validates GSTIN format and mod-36 checksum, remaps retired Place of Supply codes (25 Daman & Diu -> 26, 28 undivided Andhra Pradesh -> 37), flags RET191240 issues (intra-state IGST or inter-state CGST/SGST mismatches), checks valid GST slabs (0%, 0.1%, 0.25%, 1%, 1.5%, 3%, 5%, 6%, 7.5%, 12%, 18%, 28%, 40%), enforces 16-character document numbers and valid UQC codes, and cross-checks GSTR-3B Table 3.1(a)/3.2 against GSTR-1.

### What else is planned for the SellerStack Tool Bank?
Included in the same INR 49/month All-Access Pass, the SellerStack Tool Bank roadmap covers Marketplace Settlement & Payment Reconciliation, Return & Claim Loss Tracker, SKU Margin & Commission Calculator, and Multi-Platform Inventory Sync Helper.
`;
}

interface RouteSeoConfig {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  twitterTitle: string;
  twitterDescription: string;
  h1: string;
  sections: Array<{ heading: string; body: string }>;
}

const ROUTE_SEO: Record<string, RouteSeoConfig> = {
  '/': {
    title: 'SellerStack — GSTR-1 & GSTR-3B Tool for E-Commerce',
    description:
      'Generate portal-ready GSTR-1 & GSTR-3B JSONs from Amazon, Flipkart & Meesho tax reports in seconds. 15-day free trial, then ₹49/month.',
    ogTitle: 'SellerStack — ₹49/mo Tool Bank for Amazon, Flipkart & Meesho Sellers',
    ogDescription:
      'Drop your marketplace GST report folder (zips included) and get GST-portal-ready GSTR-1 & GSTR-3B JSONs plus an Excel reconciliation workbook.',
    twitterTitle: 'SellerStack — GSTR-1 & GSTR-3B Filing + Tool Bank (₹49/mo)',
    twitterDescription:
      'Built for Indian Amazon, Flipkart & Meesho sellers. 15-day free trial, then ₹49/month All-Access Pass via Razorpay.',
    h1: 'SellerStack — GSTR-1 & GSTR-3B Tool for Indian E-Commerce Sellers',
    sections: [
      {
        heading: 'Automated Multi-Marketplace GST Return Preparation',
        body: 'SellerStack consolidates monthly tax reports from Amazon Seller Central (MTR B2C CSV and GST Ready-to-File XLSX), Flipkart Seller Hub (GSTR Return Report and Sales Report XLSX), Meesho Supplier Panel (GST Report ZIP and Supplier Tax Invoice ZIP), and GST Portal GSTR-2B JSON files. Simply select your raw folder—nested zip archives are unpacked in memory, PDF invoice copies are ignored, and wrong-month files are automatically skipped.',
      },
      {
        heading: 'GSTN-Validated JSONs & 3-Sheet Excel Audit Workbook',
        body: 'Before you download gstr1_full and gstr3b JSON files, SellerStack validates GSTIN mod-36 checksums, remaps retired Place of Supply codes (25 to 26 and 28 to 37), detects RET191240 intra-state IGST and inter-state CGST/SGST mismatches, checks GST 2.0 40% slabs and UQC codes, and reconciles HSN promo-tax values across a 3-sheet styled Excel workbook.',
      },
      {
        heading: '15-Day Free Trial & Ephemeral Data Privacy',
        body: 'Every new seller account receives a full 15-day free trial upon Google sign-in with no credit card required, followed by the ₹49/month All-Access Pass via Razorpay UPI, cards, or netbanking. All uploaded marketplace files stay in isolated ephemeral storage and are automatically deleted within 1 hour, while only lightweight filing summary totals are stored in your private account history.',
      },
    ],
  },
  '/tool/gst-helper': {
    title: 'GST Helper — Amazon, Flipkart & Meesho GSTR-1 Tool',
    description:
      'Upload raw Amazon, Flipkart, Meesho & GSTR-2B reports to build GSTN-validated GSTR-1 and GSTR-3B JSONs and a 3-sheet Excel audit workbook.',
    ogTitle: 'SellerStack GST Helper — Multi-Marketplace GSTR-1 & GSTR-3B Builder',
    ogDescription:
      'Consolidate Amazon MTR, Flipkart GSTR/Sales, Meesho tax ZIPs, and GSTR-2B ITC into portal-ready JSONs without manual Excel formulas.',
    twitterTitle: 'GST Helper — Auto-Build GSTR-1 & GSTR-3B from Seller Reports',
    twitterDescription:
      'Drop Amazon, Flipkart, Meesho & GSTR-2B files to generate GST-portal-ready GSTR-1, GSTR-3B JSON, and Excel reconciliation workbooks.',
    h1: 'GST Helper Workspace for Amazon, Flipkart & Meesho',
    sections: [
      {
        heading: 'Supported Marketplace Tax Reports & Auto-Detection',
        body: 'The GST Helper workspace accepts an entire folder of raw marketplace downloads without manual renaming or unzipping. It automatically detects Amazon MTR B2C CSV and GST Ready-to-File XLSX files, Flipkart GSTR Return Report and Sales / Cash Back XLSX files, Meesho GST Report ZIP archives (tcs_sales.xlsx and tcs_sales_return.xlsx) and Supplier Tax Invoice ZIPs, plus your GST Portal GSTR-2B JSON and error reports.',
      },
      {
        heading: 'Complete GSTR-1, GSTR-3B & GSTN Rule Checks',
        body: 'Your output package includes the combined GSTR-1 portal JSON covering Table 5 (B2CL), Table 7 (B2CS), Table 12 (HSN B2C with promo-tax reconciliation), and Table 13 (Document Series), alongside individual table JSONs, Offline Tool B2CS CSV, GSTR-3B verification JSON (Tables 3.1, 3.2, Table 4 ITC from GSTR-2B, and Table 5), and a 3-sheet Excel audit workbook.',
      },
      {
        heading: 'Built-In Error Prevention Before You Upload to gst.gov.in',
        body: 'SellerStack runs pre-flight portal validations before generating downloads: GSTIN format and mod-36 check-digit verification, automatic retired state code remapping from 25 to 26 and 28 to 37, RET191240 tax-split enforcement, 16-character document number validation, valid UQC code checks, and HSN summary reconciliation against B2CS and B2CL taxable values. Temporary job files are isolated per account and deleted automatically within 1 hour.',
      },
    ],
  },
  '/tools': {
    title: 'SellerStack Tool Bank — E-Commerce Seller Utilities',
    description:
      'Explore the SellerStack Tool Bank for Indian online sellers: live GST Helper plus upcoming settlement, return loss, and margin calculators.',
    ogTitle: 'SellerStack Tool Bank — All Seller Utilities in One ₹49/mo Pass',
    ogDescription:
      'One ₹49/month All-Access Pass unlocks GST Helper today plus upcoming Settlement Reconciliation, Return & Claim Tracker, and SKU Margin tools.',
    twitterTitle: 'SellerStack Tool Bank — Utilities for Indian Online Sellers',
    twitterDescription:
      'One ₹49/month subscription unlocks GST Helper and every upcoming tool built for Amazon, Flipkart, and Meesho sellers.',
    h1: 'SellerStack Tool Bank for Indian Marketplace Sellers',
    sections: [
      {
        heading: 'Flagship Live Tool: GST Helper for E-Commerce',
        body: 'GST Helper is live today inside the SellerStack Tool Bank, converting raw Amazon, Flipkart, Meesho, and GSTR-2B reports into GSTN-validated GSTR-1 and GSTR-3B portal JSONs, Offline Tool CSVs, and 3-sheet CA-ready Excel workbooks in seconds. Built for Indian GST-registered sellers and tax practitioners managing monthly marketplace filings across multiple states and GST slabs.',
      },
      {
        heading: 'Upcoming Tools Included in the ₹49/month All-Access Pass',
        body: 'Every SellerStack subscriber receives access to new utilities as they ship without separate per-tool fees. The Tool Bank roadmap includes Marketplace Settlement & Payment Reconciliation to audit TCS/TDS and shipping deductions, Return & Claim Loss Tracker for courier damage and SPF claims, SKU Margin & Commission Calculator across marketplace fee slabs, and Multi-Platform Inventory Sync Helper.',
      },
      {
        heading: 'Designed for Speed, Accuracy & Small-Ticket Affordability',
        body: 'Instead of paying separately for heavy enterprise suites or spending hours matching spreadsheets by hand every month, Indian e-commerce sellers get focused single-purpose workflows under one ₹49/month pass after a full 15-day free trial. Every utility in the SellerStack Tool Bank shares your single Google sign-in, private Firestore filing history, and Razorpay subscription, while uploaded tax files are processed ephemerally in isolated temporary storage and automatically deleted within 1 hour.',
      },
    ],
  },
  '/pricing': {
    title: 'SellerStack Pricing — 15-Day Free Trial, ₹49/month',
    description:
      'Start with a 15-day free trial upon Google sign-in, then ₹49/month via Razorpay UPI, cards, or netbanking for every tool in SellerStack.',
    ogTitle: 'SellerStack Pricing — 15-Day Free Trial & ₹49/month All-Access Pass',
    ogDescription:
      'No credit card needed for your 15-day trial. Subscribe for ₹49/month via Razorpay to unlock GST Helper and all upcoming SellerStack tools.',
    twitterTitle: 'SellerStack Pricing — 15-Day Free Trial, Then ₹49/month',
    twitterDescription:
      'Try SellerStack free for 15 days with Google Sign-In. Upgrade for ₹49/month via Razorpay UPI, RuPay/Visa/Mastercard, or Netbanking.',
    h1: 'Simple ₹49/month Pricing with a 15-Day Free Trial',
    sections: [
      {
        heading: '15-Day Full-Featured Free Trial on Google Sign-In',
        body: 'Every new SellerStack account starts with an automatic 15-day free trial—no credit card or upfront payment mandate required. During your trial, you get unrestricted access to the GST Helper workspace, multi-marketplace zip scanning across Amazon, Flipkart, and Meesho, GSTR-1 and GSTR-3B JSON builders, GSTN validation checks, and 3-sheet Excel reconciliation exports for your monthly return filings.',
      },
      {
        heading: '₹49/month All-Access Pass via Razorpay',
        body: 'After your 15-day trial, continue for ₹49 per 30-day billing cycle through Razorpay using UPI, debit or credit cards, or netbanking. All payments are verified server-side with timing-safe HMAC-SHA256 signatures and recorded as immutable billing receipts on your Firestore account so your subscription status updates instantly upon payment without manual intervention or support tickets.',
      },
      {
        heading: 'One Subscription Unlocks Every Current & Upcoming Tool',
        body: 'Your ₹49/month All-Access Pass covers GST Helper for Amazon, Flipkart, and Meesho today as well as every upcoming seller tool added to the SellerStack Tool Bank—including marketplace settlement reconciliation, return and claim loss tracking, SKU margin and commission calculators, and multi-platform inventory sync helpers—with zero extra per-tool charges, no long-term lock-in, full GSTN rule validation, and automatic 1-hour deletion of all uploaded tax report files.',
      },
    ],
  },
  '/guide': {
    title: 'Marketplace GST Filing Guide — GSTR-1 & GSTR-3B',
    description:
      'Step-by-step guide to downloading Amazon, Flipkart & Meesho tax reports and uploading GSTR-1 and GSTR-3B JSON files on gst.gov.in.',
    ogTitle: 'Step-by-Step E-Commerce GST Filing Guide — SellerStack',
    ogDescription:
      'Learn which reports to download from Amazon Seller Central, Flipkart Seller Hub, Meesho Supplier Panel, and GST Portal for error-free filing.',
    twitterTitle: 'Marketplace GST Filing Guide for Amazon, Flipkart & Meesho',
    twitterDescription:
      'Complete checklist to download seller GST reports, run SellerStack consolidation, and upload GSTR-1 & GSTR-3B on gst.gov.in.',
    h1: 'Step-by-Step GST Filing Guide for E-Commerce Sellers',
    sections: [
      {
        heading: 'Step 1: Download Monthly Marketplace Reports & GSTR-2B',
        body: 'From Amazon Seller Central, download your MTR B2C CSV and GST Ready-to-File XLSX for the return month. From Flipkart Seller Hub, download the GSTR Return Report XLSX and Sales / Cash Back Report XLSX. From Meesho Supplier Panel, download the GST Report ZIP and Supplier Tax Invoice ZIP as-is without extracting. Also download your GSTR-2B JSON from gst.gov.in if you want Table 4 ITC auto-filled in GSTR-3B.',
      },
      {
        heading: 'Step 2: Consolidate, Validate & Upload on the GST Portal',
        body: 'Drop the entire folder into SellerStack GST Helper and enter your GSTIN and return period. Review the platform breakdown, Table 12 HSN reconciliation, Table 13 document series, and any GSTN rule warnings such as retired POS remapping or RET191240 checks. Download gstr1_full_<period>.json to upload under Returns Dashboard → GSTR-1 → Prepare Offline on gst.gov.in.',
      },
      {
        heading: 'Step 3: Cross-Check GSTR-3B & Resolve Common Portal Errors',
        body: 'Compare your GSTR-3B Table 3.1(a) outward taxable supplies, Table 3.2 inter-state breakup, and Table 4 eligible ITC against your downloaded 3-sheet Excel workbook before submitting on gst.gov.in. If you previously received a GSTR-1 portal error report JSON, include it in your upload folder so SellerStack can surface exact row-level fixes before your final submission, and rely on automatic 1-hour ephemeral cleanup for privacy.',
      },
    ],
  },
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getRouteSeo(pathname: string): { cleanPath: string; config: RouteSeoConfig } {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/gst-helper') {
    return { cleanPath: '/tool/gst-helper', config: ROUTE_SEO['/tool/gst-helper'] };
  }
  if (normalized === '/billing') {
    return { cleanPath: '/pricing', config: ROUTE_SEO['/pricing'] };
  }
  if (normalized === '/help') {
    return { cleanPath: '/guide', config: ROUTE_SEO['/guide'] };
  }
  const config = ROUTE_SEO[normalized] ?? ROUTE_SEO['/'];
  const cleanPath = ROUTE_SEO[normalized] ? normalized : '/';
  return { cleanPath, config };
}

function buildSsrFallbackHtml(config: RouteSeoConfig): string {
  const sectionsHtml = config.sections
    .map(
      (s) => `        <section style="margin-top:20px;">
          <h2>${escapeHtml(s.heading)}</h2>
          <p>${escapeHtml(s.body)}</p>
        </section>`
    )
    .join('\n');

  return `<main style="max-width:880px;margin:48px auto;padding:0 24px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">
        <h1>${escapeHtml(config.h1)}</h1>
${sectionsHtml}
        <nav aria-label="Primary links" style="margin-top:24px;">
          <a href="/">Home</a> |
          <a href="/tool/gst-helper">GST Helper</a> |
          <a href="/tools">Tool Bank</a> |
          <a href="/pricing">Pricing (₹49/mo)</a> |
          <a href="/guide">Filing Guide</a>
        </nav>
      </main>`;
}

export function injectSeoMetadata(html: string, origin: string, pathname: string): string {
  const { cleanPath, config } = getRouteSeo(pathname);
  const canonicalUrl = `${origin}${cleanPath === '/' ? '/' : cleanPath}`;
  return html
    .replaceAll('__CANONICAL_URL__', canonicalUrl)
    .replaceAll('__SITE_ORIGIN__', origin)
    .replaceAll('__PAGE_TITLE__', escapeHtml(config.title))
    .replaceAll('__PAGE_DESCRIPTION__', escapeHtml(config.description))
    .replaceAll('__OG_TITLE__', escapeHtml(config.ogTitle))
    .replaceAll('__OG_DESCRIPTION__', escapeHtml(config.ogDescription))
    .replaceAll('__TWITTER_TITLE__', escapeHtml(config.twitterTitle))
    .replaceAll('__TWITTER_DESCRIPTION__', escapeHtml(config.twitterDescription))
    .replaceAll('__SSR_FALLBACK_HTML__', buildSsrFallbackHtml(config));
}
