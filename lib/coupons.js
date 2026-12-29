/**
 * Darpan Color Lab · Server-Side Coupon & Creator Attribution Engine
 * Supports live Supabase `public.creator_codes` rows + built-in launch, bundle,
 * living-room QR referral, and pilot micro-creator codes.
 */

const BUILTIN_COUPONS = {
  DARPAN10: {
    code: 'DARPAN10',
    discountType: 'percent',
    discountValue: 10,
    minOrderInr: 699,
    maxDiscountInr: 500,
    channel: 'DIRECT',
    creatorName: '',
    label: '10% Welcome Offer'
  },
  GALLERY15: {
    code: 'GALLERY15',
    discountType: 'percent',
    discountValue: 15,
    minOrderInr: 1999,
    maxDiscountInr: 750,
    channel: 'DIRECT',
    creatorName: '',
    label: '15% Gallery Set Offer'
  },
  HEIRLOOM300: {
    code: 'HEIRLOOM300',
    discountType: 'flat',
    discountValue: 300,
    minOrderInr: 2199,
    maxDiscountInr: 300,
    channel: 'DIRECT',
    creatorName: '',
    label: '₹300 OFF Heirloom Set'
  },
  WALL200: {
    code: 'WALL200',
    discountType: 'flat',
    discountValue: 200,
    minOrderInr: 1199,
    maxDiscountInr: 200,
    channel: 'QR_REPEAT',
    creatorName: '',
    label: '₹200 Wall QR Referral'
  },
  FRIEND200: {
    code: 'FRIEND200',
    discountType: 'flat',
    discountValue: 200,
    minOrderInr: 1199,
    maxDiscountInr: 200,
    channel: 'QR_REPEAT',
    creatorName: '',
    label: '₹200 Friend Referral'
  },
  PRIYA15: {
    code: 'PRIYA15',
    discountType: 'percent',
    discountValue: 15,
    minOrderInr: 999,
    maxDiscountInr: 600,
    channel: 'CREATOR',
    creatorName: 'Priya',
    label: '15% Creator Offer'
  },
  ANANYA15: {
    code: 'ANANYA15',
    discountType: 'percent',
    discountValue: 15,
    minOrderInr: 999,
    maxDiscountInr: 600,
    channel: 'CREATOR',
    creatorName: 'Ananya',
    label: '15% Creator Offer'
  },
  NEHA15: {
    code: 'NEHA15',
    discountType: 'percent',
    discountValue: 15,
    minOrderInr: 999,
    maxDiscountInr: 600,
    channel: 'CREATOR',
    creatorName: 'Neha',
    label: '15% Creator Offer'
  },
  CREATOR15: {
    code: 'CREATOR15',
    discountType: 'percent',
    discountValue: 15,
    minOrderInr: 999,
    maxDiscountInr: 600,
    channel: 'CREATOR',
    creatorName: 'Darpan Creator',
    label: '15% Creator Offer'
  },
  PARTNER20: {
    code: 'PARTNER20',
    discountType: 'percent',
    discountValue: 20,
    minOrderInr: 999,
    maxDiscountInr: 800,
    channel: 'CREATOR',
    creatorName: 'Partner VIP',
    label: '20% VIP Partner Offer'
  }
};

function sanitizeCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

function getExtraEnvCoupons() {
  const raw = process.env.EXTRA_COUPONS_JSON;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function normalizeDbCreatorCoupon(dbResult) {
  if (!dbResult || !dbResult.valid || !dbResult.code) return null;
  const pct = Math.max(0, Math.min(80, Number(dbResult.discountPct || 15)));
  const code = sanitizeCode(dbResult.code);
  const creatorName = String(dbResult.creatorName || '').trim();
  return {
    code,
    discountType: 'percent',
    discountValue: pct,
    minOrderInr: 699,
    maxDiscountInr: 800,
    channel: 'CREATOR',
    creatorName,
    label: creatorName ? `${pct}% ${creatorName} Offer` : `${pct}% Creator Offer`
  };
}

function lookupLocalCouponRule(rawCode) {
  const code = sanitizeCode(rawCode);
  if (!code) return null;
  const extra = getExtraEnvCoupons();
  const hit = extra[code] || BUILTIN_COUPONS[code];
  if (!hit) return null;
  return {
    code,
    discountType: hit.discountType === 'flat' ? 'flat' : 'percent',
    discountValue: Math.max(0, Number(hit.discountValue || 0)),
    minOrderInr: Math.max(0, Number(hit.minOrderInr || 0)),
    maxDiscountInr: Math.max(0, Number(hit.maxDiscountInr || 1000)),
    channel: String(hit.channel || 'DIRECT').toUpperCase(),
    creatorName: String(hit.creatorName || ''),
    label: String(hit.label || `${code} Offer`)
  };
}

function evaluateCouponRule(rule, rawBaseAmountInr) {
  if (!rule) {
    return {
      eligible: false,
      shortfallInr: 0,
      discountAmountInr: 0,
      finalPayableInr: Math.max(0, Math.round(Number(rawBaseAmountInr || 0))),
      reason: 'Invalid or expired code.'
    };
  }

  const baseAmount = Math.max(0, Math.round(Number(rawBaseAmountInr || 0)));
  if (baseAmount > 0 && baseAmount < rule.minOrderInr) {
    const shortfall = rule.minOrderInr - baseAmount;
    return {
      eligible: false,
      shortfallInr: shortfall,
      discountAmountInr: 0,
      finalPayableInr: baseAmount,
      reason: `Valid on orders ₹${rule.minOrderInr.toLocaleString('en-IN')}+ (add ₹${shortfall.toLocaleString('en-IN')} more).`
    };
  }

  if (baseAmount <= 0) {
    return {
      eligible: true,
      shortfallInr: 0,
      discountAmountInr: 0,
      finalPayableInr: 0,
      reason: ''
    };
  }

  const rawDiscount =
    rule.discountType === 'flat'
      ? rule.discountValue
      : Math.round((baseAmount * rule.discountValue) / 100);

  const cappedDiscount = Math.min(
    rule.maxDiscountInr > 0 ? rule.maxDiscountInr : rawDiscount,
    rawDiscount,
    Math.max(0, baseAmount - 1)
  );

  return {
    eligible: true,
    shortfallInr: 0,
    discountAmountInr: cappedDiscount,
    finalPayableInr: Math.max(1, baseAmount - cappedDiscount),
    reason: ''
  };
}

async function resolveCoupon(rawCode, baseAmountInr, { supaCfg, callDarpanBackend } = {}) {
  const code = sanitizeCode(rawCode);
  if (!code) {
    return { ok: true, valid: false, error: 'Enter a coupon code.' };
  }

  let rule = null;

  if (supaCfg?.isConfigured && typeof callDarpanBackend === 'function') {
    try {
      const dbResult = await callDarpanBackend('validate_coupon', { code });
      rule = normalizeDbCreatorCoupon(dbResult);
    } catch (_) {
      // Graceful fallback to built-in coupon catalog
    }
  }

  if (!rule) {
    rule = lookupLocalCouponRule(code);
  }

  if (!rule) {
    return {
      ok: true,
      valid: false,
      code,
      error: `Code "${code}" is invalid or expired.`
    };
  }

  const evaluation = evaluateCouponRule(rule, baseAmountInr);
  return {
    ok: true,
    valid: true,
    ...rule,
    discountPct: rule.discountType === 'percent' ? rule.discountValue : 0,
    ...evaluation
  };
}

module.exports = {
  BUILTIN_COUPONS,
  sanitizeCode,
  evaluateCouponRule,
  resolveCoupon
};
