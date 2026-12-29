const fs = require('fs');
const path = require('path');

function loadLocalEnv() {
  const candidates = [
    path.resolve(__dirname, '..', '.env.local'),
    path.resolve(__dirname, '..', '.env'),
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env')
  ];
  for (const envPath of candidates) {
    try {
      if (!fs.existsSync(envPath)) continue;
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
        if (val) process.env[key] = val;
      }
      break;
    } catch (_) {}
  }
}

loadLocalEnv();

function getSupabaseConfig() {
  if (!process.env.SUPABASE_URL || !process.env.DARPAN_BACKEND_TOKEN) {
    loadLocalEnv();
  }
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || '';
  const backendToken = process.env.DARPAN_BACKEND_TOKEN || '';
  return {
    supabaseUrl,
    publishableKey,
    backendToken,
    isConfigured: Boolean(supabaseUrl && publishableKey && backendToken)
  };
}

function getRazorpayConfig() {
  loadLocalEnv();
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return {
    keyId,
    keySecret,
    mode: keyId.startsWith('rzp_live_') ? 'live' : keyId.startsWith('rzp_test_') ? 'test' : 'none',
    isConfigured: Boolean(keyId && keySecret)
  };
}

async function callDarpanBackend(action, payload = {}) {
  const cfg = getSupabaseConfig();
  if (!cfg.isConfigured) {
    throw new Error('Supabase backend environment variables are not configured');
  }

  const endpoint = `${cfg.supabaseUrl}/functions/v1/darpan-backend`;
  const headers = {
    'Content-Type': 'application/json',
    apikey: cfg.publishableKey,
    'x-darpan-token': cfg.backendToken
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, ...payload })
  });

  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    throw new Error(`Supabase Edge Function returned HTTP ${res.status}`);
  }

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Supabase request failed (${res.status})`);
  }

  return data;
}

module.exports = {
  loadLocalEnv,
  getSupabaseConfig,
  getRazorpayConfig,
  callDarpanBackend
};
