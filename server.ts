import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const HMAC_SECRET =
  process.env.OILCOM_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

const MAX_CACHE_ENTRIES = 10_000;
const HEX_PATTERN = /^[0-9a-f]+$/i;

const usedQrNonces = new Map<string, number>();
const usedUssdRefs = new Map<string, number>();
const usedSandboxCallbacks = new Map<string, number>();
const ussdPinAttempts = new Map<string, { attempts: number; expiresAt: number }>();
const idempotencyCache = new Map<string, { expiresAt: number; body: unknown }>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function setBoundedMap<V>(map: Map<string, V>, key: string, value: V): void {
  if (!map.has(key) && map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function cleanupCaches(): void {
  const now = Date.now();
  for (const [key, exp] of usedQrNonces.entries()) {
    if (exp < now) usedQrNonces.delete(key);
  }
  for (const [key, exp] of usedUssdRefs.entries()) {
    if (exp < now) usedUssdRefs.delete(key);
  }
  for (const [key, exp] of usedSandboxCallbacks.entries()) {
    if (exp < now) usedSandboxCallbacks.delete(key);
  }
  for (const [key, val] of ussdPinAttempts.entries()) {
    if (val.expiresAt < now) ussdPinAttempts.delete(key);
  }
  for (const [key, val] of idempotencyCache.entries()) {
    if (val.expiresAt < now) idempotencyCache.delete(key);
  }
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt < now) rateBuckets.delete(key);
  }
}

setInterval(cleanupCaches, 60_000).unref();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      setBoundedMap(rateBuckets, key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before retrying.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

interface AuthedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

async function verifyFirebaseBearer(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authentication token.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUid = decoded.uid;
    req.authEmail = decoded.email || '';
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function signPayload(data: string): string {
  return crypto.createHmac('sha256', HMAC_SECRET).update(data).digest('hex');
}

function safeCompareHex(a: string, b: string): boolean {
  if (
    typeof a !== 'string' ||
    typeof b !== 'string' ||
    a.length === 0 ||
    a.length !== b.length ||
    a.length % 2 !== 0 ||
    !HEX_PATTERN.test(a) ||
    !HEX_PATTERN.test(b)
  ) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function verifySameOriginApi(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    next();
    return;
  }
  const originHeader = req.headers.origin;
  if (!originHeader) {
    next();
    return;
  }
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const rawHost =
      (Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host']) ||
      req.headers.host ||
      '';
    const requestHost = rawHost.split(',')[0].trim().toLowerCase();
    const allowedHosts = [requestHost];
    if (process.env.APP_URL) {
      try {
        allowedHosts.push(new URL(process.env.APP_URL).host.toLowerCase());
      } catch {
        // Ignore invalid APP_URL
      }
    }
    if (originHost && allowedHosts.includes(originHost)) {
      next();
      return;
    }
  } catch {
    // Malformed Origin header falls through to 403
  }
  res.status(403).json({ error: 'Cross-origin API mutation blocked.' });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()'
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }
    next();
  });
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    verifySameOriginApi(req, res, next);
  });
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'oilcom-super-app' });
  });

  app.get('/api/public-config', (_req: Request, res: Response) => {
    const mapsKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      '';
    res.json({
      googleMapsApiKey: mapsKey,
      sandboxMode: true,
    });
  });

  // Issue cryptographically signed Loyalty QR payload (10-minute TTL, single-use nonce)
  app.post(
    '/api/qr/issue',
    rateLimit(30, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const customerCode = String(req.body?.customerCode || '').trim();
      if (!/^[A-Z0-9\-]{4,32}$/.test(customerCode)) {
        res.status(400).json({ error: 'Valid customerCode is required.' });
        return;
      }
      const issuedAt = Date.now();
      const expiresAt = issuedAt + 10 * 60 * 1000;
      const nonce = crypto.randomBytes(12).toString('hex');
      const raw = `${req.authUid}|${customerCode}|${issuedAt}|${expiresAt}|${nonce}`;
      const sig = signPayload(raw);
      const tokenObj = {
        v: 1,
        uid: req.authUid,
        code: customerCode,
        iat: issuedAt,
        exp: expiresAt,
        nonce,
        sig,
      };
      const qrToken = `OILCOM-QR:${Buffer.from(JSON.stringify(tokenObj)).toString('base64url')}`;
      res.json({
        qrToken,
        expiresAt,
        nonce,
      });
    }
  );

  // Verify signed Loyalty QR code on server (prevents tampering & duplicate replay)
  app.post(
    '/api/qr/verify',
    rateLimit(20, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const qrToken = String(req.body?.qrToken || '').trim();
      const amountTzs = Number(req.body?.amountTzs || 0);
      const pointsPer1000 = Number(req.body?.pointsPer1000Tzs || 10);

      if (!qrToken.startsWith('OILCOM-QR:')) {
        res.status(400).json({ error: 'Invalid OILCOM QR token format.' });
        return;
      }
      if (!Number.isFinite(amountTzs) || amountTzs <= 0 || amountTzs > 50_000_000) {
        res.status(400).json({ error: 'Purchase amount must be positive.' });
        return;
      }

      let parsed: {
        v: number;
        uid: string;
        code: string;
        iat: number;
        exp: number;
        nonce: string;
        sig: string;
      };
      try {
        const b64 = qrToken.slice('OILCOM-QR:'.length);
        parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed QR payload.' });
        return;
      }

      if (
        !parsed.uid ||
        !parsed.code ||
        !parsed.nonce ||
        !parsed.sig ||
        typeof parsed.exp !== 'number'
      ) {
        res.status(400).json({ error: 'Incomplete QR fields.' });
        return;
      }

      if (Date.now() > parsed.exp) {
        res.status(400).json({ error: 'QR code has expired. Ask customer to refresh QR.' });
        return;
      }

      const raw = `${parsed.uid}|${parsed.code}|${parsed.iat}|${parsed.exp}|${parsed.nonce}`;
      const expectedSig = signPayload(raw);
      if (!safeCompareHex(parsed.sig, expectedSig)) {
        res.status(403).json({ error: 'QR signature verification failed.' });
        return;
      }

      if (usedQrNonces.has(parsed.nonce)) {
        res.status(409).json({
          error: 'Duplicate QR scan blocked: this QR nonce was already redeemed.',
        });
        return;
      }

      setBoundedMap(usedQrNonces, parsed.nonce, parsed.exp + 3_600_000);
      const pointsAwarded = Math.max(
        1,
        Math.floor((amountTzs / 1000) * Math.max(1, pointsPer1000))
      );

      res.json({
        verified: true,
        customerUid: parsed.uid,
        customerCode: parsed.code,
        nonce: parsed.nonce,
        pointsAwarded,
        verifiedAt: new Date().toISOString(),
      });
    }
  );

  // Sandbox Payment Initiation (M-Pesa, Airtel Money, Mixx by Yas, Bank, COD)
  app.post(
    '/api/payments/sandbox-initiate',
    rateLimit(15, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const idempotencyKey = String(req.headers['idempotency-key'] || '').trim();
      if (idempotencyKey && idempotencyCache.has(idempotencyKey)) {
        const cached = idempotencyCache.get(idempotencyKey)!;
        res.json(cached.body);
        return;
      }

      const provider = String(req.body?.provider || '');
      const amountTzs = Number(req.body?.amountTzs || 0);
      const phoneOrRef = String(req.body?.phoneOrRef || '').trim();
      const orderId = String(req.body?.orderId || '').trim();

      const validProviders = ['mpesa', 'airtel_money', 'mixx_by_yas', 'bank', 'cod'];
      if (!validProviders.includes(provider)) {
        res.status(400).json({ error: 'Unsupported payment provider.' });
        return;
      }
      if (!Number.isFinite(amountTzs) || amountTzs <= 0) {
        res.status(400).json({ error: 'Invalid payment amount.' });
        return;
      }
      if (phoneOrRef.length < 3 || !orderId) {
        res.status(400).json({ error: 'Order ID and phone/account reference are required.' });
        return;
      }

      const sandboxRef = `SBX-${provider.toUpperCase().slice(0, 4)}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;
      const issuedAt = Date.now();
      const callbackToken = signPayload(`${sandboxRef}|${orderId}|${amountTzs}|${req.authUid}`);

      const responseBody = {
        mode: 'SANDBOX_TEST',
        status: 'pending',
        sandboxRef,
        provider,
        amountTzs,
        issuedAt,
        callbackSignature: callbackToken,
        notice: 'Sandbox Test Mode active. Real carrier settlement is disabled until merchant credentials are configured.',
      };

      if (idempotencyKey) {
        setBoundedMap(idempotencyCache, idempotencyKey, {
          expiresAt: Date.now() + 5 * 60_000,
          body: responseBody,
        });
      }

      res.json(responseBody);
    }
  );

  // Verify Sandbox Payment Callback Signature on Server
  app.post(
    '/api/payments/sandbox-callback',
    rateLimit(15, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const sandboxRef = String(req.body?.sandboxRef || '').trim().slice(0, 64);
      const orderId = String(req.body?.orderId || '').trim().slice(0, 128);
      const amountTzs = Number(req.body?.amountTzs || 0);
      const outcome = req.body?.outcome === 'failed' ? 'failed' : 'successful';
      const callbackSignature = String(req.body?.callbackSignature || '').trim();
      const targetUserId = String(req.body?.targetUserId || req.authUid || '').trim().slice(0, 128);

      if (!sandboxRef || !orderId || !Number.isFinite(amountTzs) || amountTzs <= 0) {
        res.status(400).json({ verified: false, error: 'Invalid callback parameters.' });
        return;
      }

      const expected = signPayload(`${sandboxRef}|${orderId}|${amountTzs}|${targetUserId}`);
      if (!callbackSignature || !safeCompareHex(callbackSignature, expected)) {
        res.status(403).json({
          verified: false,
          error: 'Sandbox callback signature mismatch.',
        });
        return;
      }

      if (usedSandboxCallbacks.has(sandboxRef)) {
        res.status(409).json({
          verified: false,
          error: 'Sandbox callback reference was already verified.',
        });
        return;
      }
      setBoundedMap(usedSandboxCallbacks, sandboxRef, Date.now() + 3_600_000);

      res.json({
        verified: true,
        mode: 'SANDBOX_TEST',
        sandboxRef,
        status: outcome,
        verifiedAt: new Date().toISOString(),
      });
    }
  );

  // Helper to extract OILCOM-PAY token whether scanned raw or from deep-link URL (?payqr=...)
  const extractPaymentQrToken = (rawInput: string): string => {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('OILCOM-PAY:')) return trimmed;
    try {
      const url = new URL(trimmed);
      const qp = url.searchParams.get('payqr');
      if (qp && qp.trim().startsWith('OILCOM-PAY:')) {
        return qp.trim();
      }
    } catch {
      // Not a URL; fall through
    }
    return trimmed;
  };

  // Issue cryptographically signed Payment QR for Station / Attendant / Order USSD Push (30-min TTL)
  app.post(
    '/api/payments/qr-issue',
    rateLimit(30, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const amountTzs = Math.round(Number(req.body?.amountTzs || 0));
      if (!Number.isFinite(amountTzs) || amountTzs < 500 || amountTzs > 50_000_000) {
        res.status(400).json({ error: 'Amount must be between TZS 500 and TZS 50,000,000.' });
        return;
      }

      const stationId = String(req.body?.stationId || '').trim().slice(0, 128);
      const stationName = String(req.body?.stationName || 'OILCOM Station').trim().slice(0, 120);
      const orderId = String(req.body?.orderId || '').trim().slice(0, 128);
      const orderNumber = String(req.body?.orderNumber || '').trim().slice(0, 40);
      const orderType = req.body?.orderType === 'gas' ? 'gas' : 'fuel';
      const rawProvider = String(req.body?.provider || 'mpesa');
      const provider = ['mpesa', 'airtel_money', 'mixx_by_yas'].includes(rawProvider)
        ? rawProvider
        : 'mpesa';
      const description = String(req.body?.description || '').trim().slice(0, 140);

      const issuedAt = Date.now();
      const expiresAt = issuedAt + 30 * 60 * 1000;
      const nonce = crypto.randomBytes(10).toString('hex');
      const raw = `${req.authUid}|${amountTzs}|${stationId}|${orderId}|${issuedAt}|${expiresAt}|${nonce}`;
      const sig = signPayload(raw);

      const tokenObj = {
        v: 1,
        kind: 'pay',
        uid: req.authUid,
        amountTzs,
        stationId,
        stationName,
        orderId,
        orderNumber,
        orderType,
        provider,
        description,
        iat: issuedAt,
        exp: expiresAt,
        nonce,
        sig,
      };
      const qrToken = `OILCOM-PAY:${Buffer.from(JSON.stringify(tokenObj)).toString('base64url')}`;
      res.json({
        qrToken,
        expiresAt,
        nonce,
        amountTzs,
      });
    }
  );

  // Verify signed Payment QR token (raw token or ?payqr= URL)
  app.post(
    '/api/payments/qr-verify',
    rateLimit(30, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const qrToken = extractPaymentQrToken(String(req.body?.qrToken || ''));
      if (!qrToken.startsWith('OILCOM-PAY:')) {
        res.status(400).json({ error: 'Invalid OILCOM Payment QR format.' });
        return;
      }

      let parsed: {
        v: number;
        kind: string;
        uid: string;
        amountTzs: number;
        stationId?: string;
        stationName?: string;
        orderId?: string;
        orderNumber?: string;
        orderType?: 'fuel' | 'gas';
        provider?: 'mpesa' | 'airtel_money' | 'mixx_by_yas';
        description?: string;
        iat: number;
        exp: number;
        nonce: string;
        sig: string;
      };
      try {
        const b64 = qrToken.slice('OILCOM-PAY:'.length);
        parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed Payment QR payload.' });
        return;
      }

      if (
        parsed.kind !== 'pay' ||
        !parsed.uid ||
        !parsed.nonce ||
        !parsed.sig ||
        typeof parsed.exp !== 'number' ||
        !Number.isFinite(parsed.amountTzs) ||
        parsed.amountTzs <= 0
      ) {
        res.status(400).json({ error: 'Incomplete Payment QR fields.' });
        return;
      }

      if (Date.now() > parsed.exp) {
        res.status(400).json({ error: 'Payment QR code has expired. Request a fresh QR code.' });
        return;
      }

      const raw = `${parsed.uid}|${parsed.amountTzs}|${parsed.stationId || ''}|${parsed.orderId || ''}|${parsed.iat}|${parsed.exp}|${parsed.nonce}`;
      const expectedSig = signPayload(raw);
      if (!safeCompareHex(parsed.sig, expectedSig)) {
        res.status(403).json({ error: 'Payment QR signature verification failed.' });
        return;
      }

      res.json({
        verified: true,
        qrToken,
        issuerUid: parsed.uid,
        amountTzs: parsed.amountTzs,
        stationId: parsed.stationId || '',
        stationName: parsed.stationName || 'OILCOM Station',
        orderId: parsed.orderId || '',
        orderNumber: parsed.orderNumber || '',
        orderType: parsed.orderType === 'gas' ? 'gas' : 'fuel',
        provider:
          parsed.provider && ['mpesa', 'airtel_money', 'mixx_by_yas'].includes(parsed.provider)
            ? parsed.provider
            : 'mpesa',
        description: parsed.description || '',
        nonce: parsed.nonce,
        expiresAt: parsed.exp,
      });
    }
  );

  // Verify customer OILCOM-QR signature without consuming loyalty nonce (for Staff Reverse USSD Push)
  app.post(
    '/api/payments/customer-qr-inspect',
    rateLimit(25, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const qrToken = String(req.body?.qrToken || '').trim();
      if (!qrToken.startsWith('OILCOM-QR:')) {
        res.status(400).json({ error: 'Invalid customer OILCOM-QR token format.' });
        return;
      }

      let parsed: {
        v: number;
        uid: string;
        code: string;
        iat: number;
        exp: number;
        nonce: string;
        sig: string;
      };
      try {
        const b64 = qrToken.slice('OILCOM-QR:'.length);
        parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed customer QR payload.' });
        return;
      }

      if (!parsed.uid || !parsed.code || !parsed.nonce || !parsed.sig || typeof parsed.exp !== 'number') {
        res.status(400).json({ error: 'Incomplete customer QR fields.' });
        return;
      }

      if (Date.now() > parsed.exp) {
        res.status(400).json({ error: 'Customer QR code has expired. Ask customer to refresh QR.' });
        return;
      }

      const raw = `${parsed.uid}|${parsed.code}|${parsed.iat}|${parsed.exp}|${parsed.nonce}`;
      const expectedSig = signPayload(raw);
      if (!safeCompareHex(parsed.sig, expectedSig)) {
        res.status(403).json({ error: 'Customer QR signature verification failed.' });
        return;
      }

      res.json({
        verified: true,
        customerUid: parsed.uid,
        customerCode: parsed.code,
        expiresAt: parsed.exp,
      });
    }
  );

  // Initiate Sandbox Mobile Money USSD / STK Push prompt after scanning Payment QR or checkout
  app.post(
    '/api/payments/ussd-push-initiate',
    rateLimit(20, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const provider = String(req.body?.provider || 'mpesa');
      const phone = String(req.body?.phone || '').trim();
      const amountTzs = Math.round(Number(req.body?.amountTzs || 0));
      const refCode = String(req.body?.refCode || '').trim().slice(0, 64);
      const stationName = String(req.body?.stationName || 'OILCOM Tanzania').trim().slice(0, 100);

      const mobileProviders = ['mpesa', 'airtel_money', 'mixx_by_yas'] as const;
      if (!mobileProviders.includes(provider as (typeof mobileProviders)[number])) {
        res.status(400).json({ error: 'Select M-Pesa, Mixx by Yas, or Airtel Money for USSD Push.' });
        return;
      }
      const digitsOnly = phone.replace(/\D/g, '');
      if (digitsOnly.length < 9 || digitsOnly.length > 15) {
        res.status(400).json({ error: 'Enter a valid Tanzanian mobile number (e.g. 0712 345 678).' });
        return;
      }
      if (!Number.isFinite(amountTzs) || amountTzs < 500 || amountTzs > 50_000_000) {
        res.status(400).json({ error: 'Invalid USSD Push amount.' });
        return;
      }
      if (!refCode) {
        res.status(400).json({ error: 'Payment reference code is required.' });
        return;
      }

      const carrierMap: Record<
        'mpesa' | 'airtel_money' | 'mixx_by_yas',
        { ussdCode: string; carrierName: string; promptTitleSw: string; promptTitleEn: string }
      > = {
        mpesa: {
          ussdCode: '*150*00#',
          carrierName: 'Vodacom M-Pesa',
          promptTitleSw: 'M-Pesa PayBill · OILCOM',
          promptTitleEn: 'Vodacom M-Pesa STK Push',
        },
        mixx_by_yas: {
          ussdCode: '*150*01#',
          carrierName: 'Mixx by Yas (Tigo Pesa)',
          promptTitleSw: 'Mixx by Yas · Lipa OILCOM',
          promptTitleEn: 'Mixx by Yas USSD Push',
        },
        airtel_money: {
          ussdCode: '*150*60#',
          carrierName: 'Airtel Money',
          promptTitleSw: 'Airtel Money · Lipa OILCOM',
          promptTitleEn: 'Airtel Money USSD Push',
        },
      };

      const meta = carrierMap[provider as 'mpesa' | 'airtel_money' | 'mixx_by_yas'];
      const sandboxRef = `USSD-${provider.toUpperCase().slice(0, 4)}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;
      const issuedAt = Date.now();
      const callbackSignature = signPayload(
        `USSD|${sandboxRef}|${refCode}|${amountTzs}|${req.authUid}`
      );

      res.json({
        mode: 'SANDBOX_TEST',
        sandboxRef,
        provider,
        carrierName: meta.carrierName,
        ussdCode: meta.ussdCode,
        promptTitleSw: meta.promptTitleSw,
        promptTitleEn: meta.promptTitleEn,
        phone,
        amountTzs,
        refCode,
        stationName,
        callbackSignature,
        issuedAt,
      });
    }
  );

  // Confirm 4-digit Sandbox PIN on simulated USSD Push dialog (rate-limited + single-use)
  app.post(
    '/api/payments/ussd-push-confirm',
    rateLimit(12, 60_000),
    verifyFirebaseBearer,
    (req: AuthedRequest, res: Response) => {
      const sandboxRef = String(req.body?.sandboxRef || '').trim().slice(0, 64);
      const refCode = String(req.body?.refCode || '').trim().slice(0, 64);
      const amountTzs = Math.round(Number(req.body?.amountTzs || 0));
      const pin = String(req.body?.pin || '').trim();
      const callbackSignature = String(req.body?.callbackSignature || '').trim();

      if (
        !/^USSD-[A-Z0-9]{2,6}-[A-F0-9]{8}$/.test(sandboxRef) ||
        !refCode ||
        !Number.isFinite(amountTzs) ||
        amountTzs < 500 ||
        amountTzs > 50_000_000
      ) {
        res.status(400).json({ error: 'Invalid USSD Push payment session parameters.' });
        return;
      }

      const expected = signPayload(`USSD|${sandboxRef}|${refCode}|${amountTzs}|${req.authUid}`);
      if (!callbackSignature || !safeCompareHex(callbackSignature, expected)) {
        res.status(403).json({ error: 'USSD Push session signature invalid.' });
        return;
      }

      if (usedUssdRefs.has(sandboxRef)) {
        res.status(409).json({
          error: 'This USSD Push payment session has already been confirmed.',
        });
        return;
      }

      const attemptKey = `${req.authUid || 'anon'}:${sandboxRef}`;
      const existingAttempt = ussdPinAttempts.get(attemptKey);
      if (
        existingAttempt &&
        existingAttempt.attempts >= 3 &&
        existingAttempt.expiresAt > Date.now()
      ) {
        res.status(429).json({
          error: 'Maximum PIN attempts reached for this session. Request a fresh USSD Push.',
        });
        return;
      }

      if (!/^\d{4}$/.test(pin)) {
        const nextCount =
          existingAttempt && existingAttempt.expiresAt > Date.now()
            ? existingAttempt.attempts + 1
            : 1;
        setBoundedMap(ussdPinAttempts, attemptKey, {
          attempts: nextCount,
          expiresAt: Date.now() + 15 * 60_000,
        });
        res.status(400).json({ error: 'Enter a valid 4-digit Sandbox PIN (e.g. 1234).' });
        return;
      }

      ussdPinAttempts.delete(attemptKey);
      setBoundedMap(usedUssdRefs, sandboxRef, Date.now() + 3_600_000);

      res.json({
        verified: true,
        mode: 'SANDBOX_TEST',
        sandboxRef,
        status: 'pin_confirmed',
        confirmedAt: new Date().toISOString(),
      });
    }
  );

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      console.error('[OILCOM API Error]', err);
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: [
        {
          name: 'safe-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0];
            if (cleanId.endsWith('vite/dist/client/client.mjs')) {
              if (!hmrDisabled) {
                return code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
                );
              }
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR disabled via DISABLE_HMR=true */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return;'
                );
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : undefined,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    // Unregister any previously cached dev/preview Service Worker in browsers
    const cleanupSwScript = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => {
        if ('navigate' in client) client.navigate(client.url);
      });
    } catch {}
  })());
});
`.trim();

    app.get(['/dev-sw.js', '/sw.js'], (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.send(cleanupSwScript);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`OILCOM SUPER APP server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
