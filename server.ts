import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

import {
  type AuthenticatedRequest,
  requireFirebaseAuth,
} from './src/server/auth.js';
import { scanFiles } from './src/server/gst/autodetect.js';
import { buildGstPackage } from './src/server/gst/builder.js';
import { GSTConsolidator, writeCsvBytes } from './src/server/gst/parsers.js';
import {
  BILLING_CYCLE_DAYS,
  PLAN_AMOUNT_INR,
  PLAN_CODE,
  PLAN_CURRENCY,
  createRazorpayOrder,
  getRazorpayPublicConfig,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './src/server/razorpay.js';
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  injectSeoMetadata,
  resolveSiteOrigin,
} from './src/server/seo.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const JOBS_ROOT = path.resolve(os.tmpdir(), 'sellerstack-gst-jobs');
const JOB_TTL_MS = 60 * 60 * 1000; // 1 hour ephemeral retention
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const JOB_ID_RE = /^[a-f0-9]{24}$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]{1,120}$/;

fs.mkdirSync(JOBS_ROOT, { recursive: true });

interface StoredJob {
  jobId: string;
  ownerUid: string;
  dir: string;
  createdAt: number;
  files: Set<string>;
}

const jobStore = new Map<string, StoredJob>();

function cleanupExpiredJobs(): void {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [jobId, job] of jobStore.entries()) {
    if (job.createdAt < cutoff) {
      jobStore.delete(jobId);
      try {
        fs.rmSync(job.dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

setInterval(cleanupExpiredJobs, 5 * 60 * 1000).unref();

function safeJobFilePath(jobDir: string, filename: string): string | null {
  if (!SAFE_FILENAME_RE.test(filename)) return null;
  const resolvedDir = path.resolve(jobDir);
  const resolvedFile = path.resolve(resolvedDir, filename);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) return null;
  return resolvedFile;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 120,
  },
});

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://apis.google.com https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com wss://*.firebaseio.com",
    "frame-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://*.firebaseapp.com https://accounts.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

  app.use((_req, res, next) => {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', cspDirectives);
    next();
  });

  // Razorpay Webhook must verify HMAC over exact raw bytes
  app.post(
    '/api/billing/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    (req: Request, res: Response) => {
      const signature = String(req.headers['x-razorpay-signature'] ?? '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }
      res.status(200).json({ received: true });
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // ── SEO & AI Search Engine Discovery Routes ──

  app.get('/robots.txt', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('text/plain; charset=utf-8').send(buildRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('application/xml; charset=utf-8').send(buildSitemapXml(origin));
  });

  app.get('/llms.txt', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('text/plain; charset=utf-8').send(buildLlmsTxt(origin));
  });

  app.get('/llms-full.txt', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('text/plain; charset=utf-8').send(buildLlmsFullTxt(origin));
  });

  app.get('/og-image.jpg', (_req, res) => {
    const ogPath = path.resolve(
      ROOT_DIR,
      'src/assets/images/og_sellerstack_card_1796447212991.jpg'
    );
    if (fs.existsSync(ogPath)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(ogPath);
    } else {
      res.status(404).end();
    }
  });

  // ── Health & Public Billing Config ──

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sellerstack',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/billing/config', (_req, res) => {
    res.json(getRazorpayPublicConfig());
  });

  // ── Razorpay Billing Routes (Protected by Firebase Auth) ──

  app.post(
    '/api/billing/create-order',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        const cfg = getRazorpayPublicConfig();
        if (!cfg.configured || !cfg.keyId) {
          res.status(503).json({
            error:
              'Razorpay gateway keys are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your server environment secrets to accept live payments.',
            code: 'RAZORPAY_NOT_CONFIGURED',
          });
          return;
        }

        const order = await createRazorpayOrder({
          uid: user.uid,
          email: user.email,
        });

        res.json({
          orderId: order.id,
          amount: order.amount,
          currency: order.currency,
          keyId: cfg.keyId,
          planCode: PLAN_CODE,
          planName: cfg.planName,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to create payment order.';
        res.status(502).json({ error: message });
      }
    }
  );

  app.post(
    '/api/billing/verify-payment',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      const orderId = String(body?.razorpay_order_id ?? '').trim();
      const paymentId = String(body?.razorpay_payment_id ?? '').trim();
      const signature = String(body?.razorpay_signature ?? '').trim();

      if (!orderId || !paymentId || !signature) {
        res.status(400).json({ error: 'Missing Razorpay payment verification parameters.' });
        return;
      }

      const valid = verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature,
      });

      if (!valid) {
        res.status(400).json({ error: 'Payment signature verification failed. Please contact support.' });
        return;
      }

      const now = new Date();
      const periodEnd = new Date(now.getTime() + BILLING_CYCLE_DAYS * 24 * 60 * 60 * 1000);

      res.json({
        verified: true,
        paymentId,
        orderId,
        amountInr: PLAN_AMOUNT_INR,
        currency: PLAN_CURRENCY,
        planCode: PLAN_CODE,
        periodStartIso: now.toISOString(),
        periodEndIso: periodEnd.toISOString(),
      });
    }
  );

  // ── GST Processing Engine (Protected by Firebase Auth) ──

  app.post(
    '/api/gst/process',
    requireFirebaseAuth,
    upload.array('files', 120),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        cleanupExpiredJobs();
        const user = req.user!;
        const files = (req.files as Express.Multer.File[] | undefined) ?? [];

        if (files.length === 0) {
          res.status(400).json({
            error: 'Please choose your reports folder or select at least one marketplace report file.',
          });
          return;
        }

        const requestedPeriod = String((req.body as { period?: string })?.period ?? '').trim();
        if (requestedPeriod && !/^(0[1-9]|1[0-2])\d{4}$/.test(requestedPeriod)) {
          res.status(400).json({
            error: 'Return period must be in MMYYYY format (for example 062026) or left blank to auto-detect.',
          });
          return;
        }

        const namedBlobs = files.map((f) => ({
          name: path.basename(f.originalname || 'upload'),
          data: f.buffer,
        }));

        const detected = scanFiles(namedBlobs);
        const result = buildGstPackage(detected, requestedPeriod);

        const jobId = crypto.randomBytes(12).toString('hex');
        const jobDir = path.resolve(JOBS_ROOT, jobId);
        fs.mkdirSync(jobDir, { recursive: true });

        const savedFiles = new Set<string>();
        const writeArtifact = (filename: string, content: Buffer | string): string => {
          const safeTarget = safeJobFilePath(jobDir, filename);
          if (!safeTarget) {
            throw new Error(`Unsafe artifact filename: ${filename}`);
          }
          fs.writeFileSync(safeTarget, content);
          savedFiles.add(filename);
          return filename;
        };

        for (const card of result.cards) {
          if (card.filename && card.json_str) {
            writeArtifact(card.filename, card.json_str);
          }
        }

        const extraDownloads: Array<{
          label: string;
          filename: string;
          kind: 'csv' | 'xlsx';
          description: string;
        }> = [];

        if (result.csvRows.length > 0) {
          const csvName = `b2cs_offline_tool_${result.period}.csv`;
          writeArtifact(csvName, writeCsvBytes(result.csvRows));
          extraDownloads.push({
            label: 'B2CS Offline Tool CSV',
            filename: csvName,
            kind: 'csv',
            description: 'Import directly into the GST Returns Offline Tool',
          });
        }

        if (
          result.csvRows.length > 0 ||
          result.recordsByPlatform.Amazon.length > 0 ||
          result.recordsByPlatform.Flipkart.length > 0 ||
          result.recordsByPlatform.Meesho.length > 0
        ) {
          const xlsxBuf = await GSTConsolidator.generateExcelBuffer({
            sellerGstin: result.sellerGstin,
            period: result.period,
            csvRows: result.csvRows,
            stats: result.breakdownStats,
            flipkartRecords: result.recordsByPlatform.Flipkart,
            amazonRecords: result.recordsByPlatform.Amazon,
            meeshoRecords: result.recordsByPlatform.Meesho,
          });
          const xlsxName = `gst_reconciliation_${result.period}.xlsx`;
          writeArtifact(xlsxName, xlsxBuf);
          extraDownloads.push({
            label: 'Reconciliation Workbook (.xlsx)',
            filename: xlsxName,
            kind: 'xlsx',
            description: '3-sheet CA audit workbook: Dashboard, B2CS & Platform Breakdowns',
          });
        }

        jobStore.set(jobId, {
          jobId,
          ownerUid: user.uid,
          dir: jobDir,
          createdAt: Date.now(),
          files: savedFiles,
        });

        res.json({
          jobId,
          expiresInMinutes: 60,
          period: result.period,
          sellerGstin: result.sellerGstin,
          ok: result.ok,
          totals: result.totals,
          platforms: result.platforms,
          guidance: result.guidance,
          scanEntries: result.scanEntries,
          cards: result.cards,
          extraDownloads,
          summaryMeta: {
            platformsCount: result.platforms.filter(
              (p) => p.status === 'ok' || p.status === 'partial'
            ).length,
            b2csRows: result.csvRows.length,
            hsnRows:
              result.cards.find((c) => c.id === 'hsn')?.rows.length ?? 0,
            hasGstr3b: result.cards.some((c) => c.id === 'gstr3b'),
            hasGstr2b: result.platforms.some(
              (p) => p.name === 'GSTR-2B' && p.status === 'ok'
            ),
            warningCount: result.guidance.filter((g) => g.level === 'warning').length,
            errorCount: result.guidance.filter((g) => g.level === 'error').length,
          },
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to process uploaded reports.';
        res.status(400).json({ error: message });
      }
    }
  );

  app.get(
    '/api/gst/download/:jobId/:filename',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      cleanupExpiredJobs();
      const jobId = String(req.params.jobId ?? '');
      const filename = String(req.params.filename ?? '');

      if (!JOB_ID_RE.test(jobId) || !SAFE_FILENAME_RE.test(filename)) {
        res.status(400).json({ error: 'Invalid download request.' });
        return;
      }

      const job = jobStore.get(jobId);
      if (!job) {
        res.status(404).json({
          error: 'This temporary build expired (auto-deleted after 1 hour). Please re-upload your reports.',
        });
        return;
      }

      if (job.ownerUid !== req.user?.uid) {
        res.status(403).json({ error: 'You do not have permission to download this file.' });
        return;
      }

      if (!job.files.has(filename)) {
        res.status(404).json({ error: 'Requested file not found in this build.' });
        return;
      }

      const filePath = safeJobFilePath(job.dir, filename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File no longer available.' });
        return;
      }

      res.download(filePath, filename);
    }
  );

  // ── Frontend Serving (Vite Dev Middleware or Production Dist) ──

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const origin = resolveSiteOrigin(req);
        const templatePath = path.resolve(ROOT_DIR, 'index.html');
        let html = fs.readFileSync(templatePath, 'utf8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        html = injectSeoMetadata(html, origin, req.path);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { index: false }));

    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.resolve(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) {
        res.status(503).send('Application build missing. Run npm run build first.');
        return;
      }
      const origin = resolveSiteOrigin(req);
      const html = injectSeoMetadata(fs.readFileSync(indexPath, 'utf8'), origin, req.path);
      res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SellerStack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SellerStack server:', err);
  process.exit(1);
});
