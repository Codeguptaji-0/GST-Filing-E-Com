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

export function injectSeoMetadata(html: string, origin: string, pathname: string): string {
  const cleanPath = pathname === '/' ? '' : pathname.replace(/\/+$/, '');
  const canonicalUrl = `${origin}${cleanPath || '/'}`;
  return html
    .replaceAll('__CANONICAL_URL__', canonicalUrl)
    .replaceAll('__SITE_ORIGIN__', origin);
}
