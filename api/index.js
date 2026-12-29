const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getSupabaseConfig, callDarpanBackend } = require('../lib/supabase-bridge');
const { resolveCoupon } = require('../lib/coupons');

function getRuntimeEnv() {
  getSupabaseConfig(); // Ensures .env.local is loaded in local dev
  return {
    adminPin: (process.env.ADMIN_PIN || '').trim(),
    tinkuPin: (process.env.TINKU_PIN || '').trim(),
    goldenPin: (process.env.GOLDEN_PIN || '').trim(),
    studioWhatsApp: process.env.STUDIO_WHATSAPP || '918106511911',
    studioGstin: process.env.STUDIO_GSTIN || '',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || ''
  };
}

// Local /tmp fallback only when Supabase env vars are absent
const TMP_ORDERS_FILE = path.join(process.env.TEMP || '/tmp', 'darpan_orders.json');
const SEED_ORDERS_FILE = path.join(process.cwd(), 'orders.json');

// Brute-force PIN rate limiter (per IP: max 8 failures per 5 min)
const pinAttemptsMap = new Map();
const PIN_WINDOW_MS = 5 * 60 * 1000;
const PIN_MAX_FAILURES = 8;

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff) return xff.split(',')[0].trim();
  return req.socket?.remoteAddress || 'local';
}

function isRateLimited(ip) {
  const rec = pinAttemptsMap.get(ip);
  if (!rec) return false;
  if (Date.now() - rec.firstAt > PIN_WINDOW_MS) {
    pinAttemptsMap.delete(ip);
    return false;
  }
  return rec.failures >= PIN_MAX_FAILURES;
}

function recordPinFailure(ip) {
  const now = Date.now();
  const rec = pinAttemptsMap.get(ip);
  if (!rec || now - rec.firstAt > PIN_WINDOW_MS) {
    pinAttemptsMap.set(ip, { failures: 1, firstAt: now });
  } else {
    rec.failures += 1;
  }
}

function clearPinFailures(ip) {
  pinAttemptsMap.delete(ip);
}

function safeEqualStrings(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (!strA || !strB || strA.length !== strB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(strA, 'utf8'), Buffer.from(strB, 'utf8'));
}

function authenticatePin(req, parsedUrl) {
  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return { ok: false, statusCode: 429, error: 'Too many failed PIN attempts. Wait 5 minutes and retry.' };
  }
  const env = getRuntimeEnv();
  const providedPin = String(req.headers['x-admin-pin'] || parsedUrl.searchParams.get('pin') || '').trim();
  if (!providedPin) {
    return { ok: false, statusCode: 401, error: 'Studio PIN required.' };
  }

  if (safeEqualStrings(providedPin, env.adminPin)) {
    clearPinFailures(ip);
    return { ok: true, role: 'ADMIN', operator: 'Rajesh (Founder)' };
  }
  if (safeEqualStrings(providedPin, env.tinkuPin)) {
    clearPinFailures(ip);
    return { ok: true, role: 'LAB', operator: 'Tinku (Lab)' };
  }
  if (safeEqualStrings(providedPin, env.goldenPin)) {
    clearPinFailures(ip);
    return { ok: true, role: 'DISPATCH', operator: 'Golden (Dispatch)' };
  }

  recordPinFailure(ip);
  return { ok: false, statusCode: 401, error: 'Invalid PIN. Use your assigned Lab, Delivery, or Admin PIN.' };
}

function readFallbackOrders() {
  try {
    if (fs.existsSync(TMP_ORDERS_FILE)) {
      return JSON.parse(fs.readFileSync(TMP_ORDERS_FILE, 'utf8'));
    }
    if (fs.existsSync(SEED_ORDERS_FILE)) {
      return JSON.parse(fs.readFileSync(SEED_ORDERS_FILE, 'utf8'));
    }
    return [];
  } catch (_) {
    return [];
  }
}

function writeFallbackOrders(orders) {
  try {
    fs.writeFileSync(TMP_ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
  } catch (_) {}
}

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return Promise.resolve(req.body);
    if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
    return Promise.resolve(JSON.stringify(req.body || {}));
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.socket.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  if (req.body !== undefined && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body || {};
  }
  const raw = await readRawBody(req, maxBytes);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (_) {
    throw new Error('Invalid JSON payload');
  }
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

const LAB_KEYS = new Set(['lab_photo_ok', 'lab_printed', 'lab_framed', 'lab_proof_ok']);
const PACK_KEYS = new Set(['pack_armored', 'pack_weighed_labeled', 'pack_awb_bound', 'pack_dispatched']);

module.exports = async (req, res) => {
  const parsedUrl = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const supaCfg = getSupabaseConfig();
  const env = getRuntimeEnv();

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.end();
    return;
  }

  // 1. Healthcheck
  if (pathname === '/api/health' && req.method === 'GET') {
    if (supaCfg.isConfigured) {
      try {
        const health = await callDarpanBackend('health');
        sendJson(res, 200, {
          status: 'ok',
          service: 'Darpan Color Lab API',
          storage: 'supabase',
          version: health.version || 5,
          region: health.region,
          bucket: health.bucket,
          razorpayConfigured: Boolean(env.razorpayKeyId && env.razorpayKeySecret),
          ordersCount: health.ordersCount
        });
        return;
      } catch (err) {
        sendJson(res, 502, { status: 'degraded', storage: 'supabase_error', error: err.message });
        return;
      }
    }
    sendJson(res, 200, { status: 'ok', service: 'Darpan Color Lab API', storage: 'local_fallback' });
    return;
  }

  // 2. Public Storefront Config
  if (pathname === '/api/config' && req.method === 'GET') {
    sendJson(res, 200, {
      studioWhatsApp: env.studioWhatsApp,
      studioGstin: env.studioGstin,
      razorpayKeyId: env.razorpayKeyId,
      metaPixelId: (process.env.META_PIXEL_ID || '1077444722079267').trim(),
      storageMode: supaCfg.isConfigured ? 'supabase_signed' : 'inline_fallback'
    });
    return;
  }

  // 3. Creator / Promo Coupon Validator
  if (pathname === '/api/coupon' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 64 * 1024);
      const result = await resolveCoupon(body.code, body.amountInr, {
        supaCfg,
        callDarpanBackend
      });
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Coupon check failed' });
    }
    return;
  }

  // 4. Razorpay Server-Side Order Creation + Coupon Amount Verification
  if (pathname === '/api/razorpay/order' && req.method === 'POST') {
    if (!env.razorpayKeyId || !env.razorpayKeySecret) {
      sendJson(res, 503, { ok: false, error: 'Razorpay API keys are not configured on server.' });
      return;
    }
    try {
      const body = await readJsonBody(req, 128 * 1024);
      let verifiedAmountInr = Math.round(Number(body.amountInr || 0));
      const baseAmountInr = Math.round(Number(body.baseAmountInr || verifiedAmountInr));
      const couponCode = String(body.couponCode || '').trim().toUpperCase();

      if (couponCode && baseAmountInr > 0) {
        try {
          const cData = await resolveCoupon(couponCode, baseAmountInr, {
            supaCfg,
            callDarpanBackend
          });
          if (cData.valid && cData.eligible) {
            verifiedAmountInr = Math.max(1, Number(cData.finalPayableInr || baseAmountInr));
          } else {
            verifiedAmountInr = baseAmountInr;
          }
        } catch (_) {}
      }

      if (!Number.isFinite(verifiedAmountInr) || verifiedAmountInr < 1) {
        sendJson(res, 400, { ok: false, error: 'Invalid order amount.' });
        return;
      }

      const amountPaise = verifiedAmountInr * 100;
      const authHeader = 'Basic ' + Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: String(body.receipt || `DRP-${Date.now()}`).slice(0, 40),
          notes: body.notes && typeof body.notes === 'object' ? body.notes : {}
        })
      });

      const rzpData = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !rzpData.id) {
        sendJson(res, 502, {
          ok: false,
          error: rzpData?.error?.description || 'Razorpay order creation failed.'
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        keyId: env.razorpayKeyId,
        razorpayOrderId: rzpData.id,
        amount: rzpData.amount,
        currency: rzpData.currency || 'INR',
        verifiedAmountInr
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Could not initialize payment' });
    }
    return;
  }

  // 5. Razorpay HMAC-SHA256 Signature Verification & Instant Order Save
  if (pathname === '/api/razorpay/verify' && req.method === 'POST') {
    if (!env.razorpayKeySecret) {
      sendJson(res, 503, { ok: false, error: 'Razorpay secret not configured.' });
      return;
    }
    try {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const rzpOrderId = String(body.razorpay_order_id || '');
      const rzpPaymentId = String(body.razorpay_payment_id || '');
      const rzpSignature = String(body.razorpay_signature || '');

      if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
        sendJson(res, 400, { ok: false, error: 'Missing Razorpay verification parameters.' });
        return;
      }

      const expectedSig = crypto
        .createHmac('sha256', env.razorpayKeySecret)
        .update(`${rzpOrderId}|${rzpPaymentId}`)
        .digest('hex');

      if (!safeEqualStrings(expectedSig, rzpSignature)) {
        sendJson(res, 400, { ok: false, error: 'Razorpay payment signature verification failed.' });
        return;
      }

      const draft = body.order && typeof body.order === 'object' ? body.order : {};
      const confirmedOrder = {
        ...draft,
        orderId: draft.orderId || `DRP-${Date.now().toString().slice(-5)}`,
        paymentId: rzpPaymentId,
        razorpayOrderId: rzpOrderId,
        paymentGateway: 'razorpay',
        paymentStatus: 'VERIFIED',
        paymentMode: 'prepaid'
      };

      if (supaCfg.isConfigured) {
        const saved = await callDarpanBackend('create_order', { order: confirmedOrder });
        sendJson(res, 200, { ok: true, orderId: saved.orderId, paymentId: rzpPaymentId });
        return;
      }

      const list = readFallbackOrders();
      list.unshift(confirmedOrder);
      writeFallbackOrders(list);
      sendJson(res, 200, { ok: true, orderId: confirmedOrder.orderId, paymentId: rzpPaymentId });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Verification failed' });
    }
    return;
  }

  // 6. Razorpay Server-to-Server Webhook (Rescues mobile UPI drops where browser closes mid-redirect)
  if (pathname === '/api/razorpay/webhook' && req.method === 'POST') {
    try {
      const rawBody = await readRawBody(req, 2 * 1024 * 1024);
      const headerSig = String(req.headers['x-razorpay-signature'] || '');
      if (!env.razorpayWebhookSecret || !headerSig) {
        sendJson(res, 401, { ok: false, error: 'Webhook signature missing' });
        return;
      }

      const expected = crypto
        .createHmac('sha256', env.razorpayWebhookSecret)
        .update(rawBody)
        .digest('hex');

      if (!safeEqualStrings(expected, headerSig)) {
        sendJson(res, 401, { ok: false, error: 'Invalid webhook signature' });
        return;
      }

      const event = JSON.parse(rawBody || '{}');
      if (event.event === 'payment.captured' && supaCfg.isConfigured) {
        const entity = event?.payload?.payment?.entity || {};
        const notes = entity.notes || {};
        const orderRef = String(notes.order_ref || '').trim();
        const paymentId = String(entity.id || '').trim();

        if (orderRef && paymentId) {
          const leadData = await callDarpanBackend('get_lead', { leadRef: orderRef }).catch(() => ({ lead: null }));
          const lead = leadData?.lead;
          const amountInr = Math.round(Number(entity.amount || 0) / 100);
          const rescuedOrder = {
            orderId: orderRef,
            paymentId,
            razorpayOrderId: String(entity.order_id || ''),
            paymentStatus: 'CAPTURED',
            paymentMode: 'prepaid',
            createdBy: 'Razorpay Webhook',
            customer: {
              name: lead?.customer_name || notes.customer_name || 'Customer',
              phone: lead?.customer_phone || notes.customer_phone || '',
              email: entity.email || '',
              address: 'Captured via UPI Webhook (Confirm full street on WhatsApp)',
              pincode: lead?.customer_pincode || notes.pincode || '',
              city: lead?.customer_city || '',
              state: lead?.customer_state || 'Bihar'
            },
            items: [
              {
                id: `ITEM-${Date.now()}`,
                title: lead?.items_summary || notes.item || 'Custom Frame Order',
                mouldingName: 'As Ordered',
                mountStyle: 'museum',
                qty: 1,
                unitPrice: amountInr,
                lineTotal: amountInr,
                uploadedPhotos: []
              }
            ],
            itemsSummary: lead?.items_summary || notes.item || 'Custom Frame Order',
            grandTotal: amountInr,
            payNow: amountInr,
            subtotal: amountInr,
            attributionChannel: lead?.attribution_channel || 'DIRECT',
            creatorCode: notes.coupon_code || ''
          };
          await callDarpanBackend('create_order', { order: rescuedOrder });
        }
      }

      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Webhook error' });
    }
    return;
  }

  // 7. Signed Photo & Lab QC Proof Upload Endpoint
  if (pathname === '/api/upload' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 25 * 1024 * 1024);
      const mode = String(body.mode || 'base64');
      const kind = body.kind === 'proof' ? 'proof' : 'customer';

      // Proof uploads require valid shopfloor PIN
      if (kind === 'proof') {
        const auth = authenticatePin(req, parsedUrl);
        if (!auth.ok) {
          sendJson(res, auth.statusCode, { ok: false, error: auth.error });
          return;
        }
      }

      if (mode === 'sign') {
        if (!supaCfg.isConfigured) {
          sendJson(res, 503, { ok: false, error: 'Supabase storage is not configured' });
          return;
        }
        const signed = await callDarpanBackend('create_signed_upload', {
          fileName: body.fileName || 'photo.jpg',
          contentType: body.contentType || 'image/jpeg',
          fileSize: Number(body.fileSize || 0),
          kind
        });
        sendJson(res, 200, {
          ok: true,
          mode: 'signed',
          bucket: signed.bucket,
          storagePath: signed.storagePath,
          signedUrl: signed.signedUrl,
          token: signed.token
        });
        return;
      }

      if (mode === 'confirm') {
        if (!supaCfg.isConfigured) {
          sendJson(res, 503, { ok: false, error: 'Supabase storage is not configured' });
          return;
        }
        const readSigned = await callDarpanBackend('create_signed_read', {
          storagePath: body.storagePath || '',
          expiresIn: 604800
        });
        sendJson(res, 200, {
          ok: true,
          storagePath: readSigned.storagePath,
          url: readSigned.signedUrl
        });
        return;
      }

      const dataUrl = body.dataUrl || '';
      const origName = (body.fileName || 'photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');

      if (!/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.test(dataUrl)) {
        sendJson(res, 400, { ok: false, error: 'Unsupported image format' });
        return;
      }

      if (supaCfg.isConfigured) {
        const uploaded = await callDarpanBackend('upload_base64', {
          fileName: origName,
          dataUrl,
          kind
        });
        sendJson(res, 201, {
          ok: true,
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          fileName: path.basename(uploaded.storagePath),
          bytes: uploaded.bytes
        });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        url: dataUrl,
        fileName: `PHOTO-${Date.now()}-${origName.slice(-24)}`
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Upload failed' });
    }
    return;
  }

  // 8. Abandoned Checkout Leads Capture (POST public, GET/PATCH Admin only)
  if (pathname === '/api/leads') {
    if (req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 128 * 1024);
        if (!supaCfg.isConfigured) {
          sendJson(res, 200, { ok: true, skipped: true });
          return;
        }
        const saved = await callDarpanBackend('upsert_lead', body);
        sendJson(res, 201, saved);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message || 'Lead capture failed' });
      }
      return;
    }

    const auth = authenticatePin(req, parsedUrl);
    if (!auth.ok) {
      sendJson(res, auth.statusCode, { ok: false, error: auth.error });
      return;
    }
    if (auth.role !== 'ADMIN') {
      sendJson(res, 403, { ok: false, error: 'Admin PIN required to view checkout leads.' });
      return;
    }

    if (req.method === 'GET') {
      try {
        const data = supaCfg.isConfigured ? await callDarpanBackend('list_leads') : { leads: [] };
        sendJson(res, 200, { ok: true, leads: data.leads || [] });
      } catch (err) {
        sendJson(res, 502, { ok: false, error: err.message || 'Failed to fetch leads' });
      }
      return;
    }

    if (req.method === 'PATCH') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const resData = await callDarpanBackend('update_lead', {
          leadRef: body.leadRef,
          status: body.status
        });
        sendJson(res, 200, resData);
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message || 'Failed to update lead' });
      }
      return;
    }
  }

  // 9. Protected ERP Workflow Mutation Endpoint (Role-Bound Server Enforcement)
  if (pathname === '/api/orders/workflow' && (req.method === 'POST' || req.method === 'PATCH')) {
    const auth = authenticatePin(req, parsedUrl);
    if (!auth.ok) {
      sendJson(res, auth.statusCode, { ok: false, error: auth.error });
      return;
    }
    try {
      const body = await readJsonBody(req, 512 * 1024);
      if (!supaCfg.isConfigured) {
        sendJson(res, 503, { ok: false, error: 'Supabase database is required for ERP workflow mutations.' });
        return;
      }

      const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};

      // Enforce strict station boundaries when using Tinku or Golden PINs
      if (auth.role === 'LAB') {
        if (patch.toggleStep && PACK_KEYS.has(patch.toggleStep.key)) {
          sendJson(res, 403, { ok: false, error: 'Lab PIN cannot check Golden Delivery steps.' });
          return;
        }
        if (patch.markDelivered || patch.awbNumber) {
          sendJson(res, 403, { ok: false, error: 'Delivery PIN or Admin PIN required for courier/delivery actions.' });
          return;
        }
      } else if (auth.role === 'DISPATCH') {
        if (patch.toggleStep && LAB_KEYS.has(patch.toggleStep.key)) {
          sendJson(res, 403, { ok: false, error: 'Delivery PIN cannot check Tinku Lab steps.' });
          return;
        }
        if (patch.proofPhotoPath) {
          sendJson(res, 403, { ok: false, error: 'Only Tinku (Lab) or Admin can attach frame proof photos.' });
          return;
        }
      }

      // Operator name is cryptographically bound to PIN for LAB/DISPATCH; ADMIN can act as selected station or Rajesh
      const verifiedOperator =
        auth.role === 'ADMIN' ? String(body.operator || auth.operator) : auth.operator;

      const result = await callDarpanBackend('update_order_workflow', {
        orderId: body.orderId,
        operator: verifiedOperator,
        patch
      });
      sendJson(res, 200, { ok: true, order: result.order, role: auth.role });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Workflow update failed' });
    }
    return;
  }

  // 10. Protected 14-Day Darkroom Photo Purge Endpoint (Admin Only)
  if (pathname === '/api/orders/purge-photos' && req.method === 'POST') {
    const auth = authenticatePin(req, parsedUrl);
    if (!auth.ok) {
      sendJson(res, auth.statusCode, { ok: false, error: auth.error });
      return;
    }
    if (auth.role !== 'ADMIN') {
      sendJson(res, 403, { ok: false, error: 'Only Admin PIN can permanently purge darkroom cloud photos.' });
      return;
    }
    try {
      const body = await readJsonBody(req, 128 * 1024);
      if (!supaCfg.isConfigured) {
        sendJson(res, 503, { ok: false, error: 'Supabase storage is not configured.' });
        return;
      }
      const result = await callDarpanBackend('purge_order_photos', {
        orderId: body.orderId,
        operator: auth.operator
      });
      sendJson(res, 200, { ok: true, purgedCount: result.purgedCount, order: result.order });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Photo purge failed' });
    }
    return;
  }

  // 11. Orders Collection Endpoint
  if (pathname === '/api/orders') {
    if (req.method === 'GET') {
      const auth = authenticatePin(req, parsedUrl);
      if (!auth.ok) {
        sendJson(res, auth.statusCode, { ok: false, error: auth.error });
        return;
      }

      if (supaCfg.isConfigured) {
        try {
          const [ordersRes, leadsRes] = await Promise.all([
            callDarpanBackend('list_orders', { limit: 250 }),
            auth.role === 'ADMIN' ? callDarpanBackend('list_leads').catch(() => ({ leads: [] })) : Promise.resolve({ leads: [] })
          ]);
          sendJson(res, 200, {
            ok: true,
            storage: 'supabase',
            role: auth.role,
            operator: auth.operator,
            studioWhatsApp: env.studioWhatsApp,
            studioGstin: env.studioGstin,
            orders: ordersRes.orders || [],
            leads: leadsRes.leads || []
          });
          return;
        } catch (err) {
          sendJson(res, 502, { ok: false, error: err.message || 'Failed to read orders from Supabase' });
          return;
        }
      }

      sendJson(res, 200, {
        ok: true,
        storage: 'local_fallback',
        role: auth.role,
        operator: auth.operator,
        studioWhatsApp: env.studioWhatsApp,
        studioGstin: env.studioGstin,
        orders: readFallbackOrders(),
        leads: []
      });
      return;
    }

    if (req.method === 'POST') {
      try {
        const order = await readJsonBody(req, 5 * 1024 * 1024);
        if (!order.paymentId) {
          sendJson(res, 400, { ok: false, error: 'Payment verification required before confirming order.' });
          return;
        }

        if (supaCfg.isConfigured) {
          const saved = await callDarpanBackend('create_order', { order });
          sendJson(res, 201, {
            ok: true,
            storage: 'supabase',
            orderId: saved.orderId,
            id: saved.id,
            createdAt: saved.createdAt,
            order: saved.order
          });
          return;
        }

        const orders = readFallbackOrders();
        orders.unshift(order);
        writeFallbackOrders(orders);
        sendJson(res, 201, { ok: true, storage: 'local_fallback', orderId: order.orderId });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message || 'Invalid order payload' });
      }
      return;
    }

    if (req.method === 'DELETE') {
      const auth = authenticatePin(req, parsedUrl);
      if (!auth.ok) {
        sendJson(res, auth.statusCode, { ok: false, error: auth.error });
        return;
      }
      if (auth.role !== 'ADMIN') {
        sendJson(res, 403, { ok: false, error: 'Admin PIN required to delete orders.' });
        return;
      }
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const orderId = body.orderId || parsedUrl.searchParams.get('orderId') || '';
        if (!orderId) {
          sendJson(res, 400, { ok: false, error: 'orderId is required' });
          return;
        }
        if (supaCfg.isConfigured) {
          const result = await callDarpanBackend('delete_order', { orderId });
          sendJson(res, 200, { ok: true, removedPhotos: result.removedPhotos });
          return;
        }
        sendJson(res, 400, { ok: false, error: 'Delete requires Supabase connection' });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err.message || 'Delete failed' });
      }
      return;
    }
  }

  sendJson(res, 404, { ok: false, error: 'Not Found' });
};
