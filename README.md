# SellerStack — Indian E-Commerce Tool Bank & GST Filing Suite

SellerStack is a SaaS tool bank built for Indian Amazon, Flipkart, and Meesho sellers, featuring a **15-day free trial** and a **₹49/month All-Access Pass** powered by **Firebase** and **Razorpay**.

## Flagship Tool: GST Helper for E-Commerce
- Auto-detects raw uploaded folders and nested `.zip` archives:
  - **Amazon**: MTR B2C CSV + GST Ready-to-File XLSX
  - **Flipkart**: GSTR Return Report XLSX + Sales / Cash Back Report XLSX
  - **Meesho**: GST Report ZIP (`tcs_sales.xlsx` + `tcs_sales_return.xlsx`) + Supplier Tax Invoice ZIP (`Tax_invoice_details.xlsx`)
  - **GST Portal**: GSTR-2B JSON (fills GSTR-3B Table 4 ITC) + previous GSTR-1 error reports
- Generates GST Portal-ready **GSTR-1** (Tables 5, 7, 12, 13), **GSTR-3B** (Tables 3.1, 3.2, 4, 5), Offline Tool B2CS CSV, and a styled 3-sheet Excel reconciliation workbook.
- Runs pre-upload GSTN rules (GSTIN mod-36 checksum, retired POS remapping, RET191240, GST 2.0 40% slab, UQC validation, HSN promo-tax reconciliation, and wrong-month exclusion).

## Environment Variables
Configure in `.env` or server Secrets (see `.env.example`):
- `RAZORPAY_KEY_ID` — Razorpay Key ID (`rzp_test_...` or `rzp_live_...`)
- `RAZORPAY_KEY_SECRET` — Razorpay Key Secret (server-side only)
- `RAZORPAY_WEBHOOK_SECRET` — Optional Razorpay webhook signing secret
- `APP_URL` — Public production URL for canonical tags, `sitemap.xml`, `robots.txt`, and `llms.txt`

## Development & Production
```bash
npm install
npm run dev      # Express + Vite dev server on port 3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Production Vite build
npm start        # Production Express server
```
