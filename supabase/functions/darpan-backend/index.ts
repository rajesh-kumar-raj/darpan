import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const BUCKET_ID = "customer-prints";
const MAX_UPLOAD_BYTES = 47185920; // 45 MiB
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const CHECKLIST_STEPS = [
  { key: "lab_photo_ok", label: "Verify Photo & 300-DPI", station: "LAB", owner: "Tinku (Lab)" },
  { key: "lab_printed", label: "Silver-Halide Lab Print", station: "LAB", owner: "Tinku (Lab)" },
  { key: "lab_framed", label: "Assemble Frame & 2mm Acrylic", station: "LAB", owner: "Tinku (Lab)" },
  { key: "lab_proof_ok", label: "Approve WhatsApp Frame Proof", station: "LAB", owner: "Tinku (Lab)" },
  { key: "pack_armored", label: "Pack 6-Layer Drop Armor", station: "DISPATCH", owner: "Golden (Dispatch)" },
  { key: "pack_weighed_labeled", label: "Weigh Parcel & Stick DRP Slip", station: "DISPATCH", owner: "Golden (Dispatch)" },
  { key: "pack_awb_bound", label: "Book Courier & Bind AWB", station: "DISPATCH", owner: "Golden (Dispatch)" },
  { key: "pack_dispatched", label: "Hand to Courier & Send Tracking", station: "DISPATCH", owner: "Golden (Dispatch)" },
] as const;

type StepKey = typeof CHECKLIST_STEPS[number]["key"];
type ChecklistEntry = { done: boolean; at?: string; by?: string };
type ChecklistMap = Partial<Record<StepKey, ChecklistEntry>>;
type ActivityItem = { at: string; by: string; text: string };

function getAdminKey(): string {
  const rawSecretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (rawSecretKeys) {
    try {
      const parsed = JSON.parse(rawSecretKeys);
      if (parsed && typeof parsed.default === "string" && parsed.default) {
        return parsed.default;
      }
      const first = Object.values(parsed || {}).find((v) => typeof v === "string" && v.length > 0);
      if (typeof first === "string") return first;
    } catch (_) {}
  }
  const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacyKey) return legacyKey;
  throw new Error("Missing admin key in Edge Function environment");
}

function createAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  if (!url) throw new Error("Missing SUPABASE_URL");
  return createClient(url, getAdminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function buildStoragePath(fileName: string, contentType: string, kind = "customer"): string {
  const extMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const ext = extMap[contentType] || "jpg";
  const cleanBase = String(fileName || "photo")
    .replace(/\.[a-zA-Z0-9]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(-28) || "photo";
  const day = new Date().toISOString().slice(0, 10);
  const rand = crypto.randomUUID().slice(0, 8);
  const folder = kind === "proof" ? "proofs" : "uploads";
  const prefix = kind === "proof" ? "PROOF" : "PHOTO";
  return `${folder}/${day}/${prefix}-${Date.now()}-${rand}-${cleanBase}.${ext}`;
}

function isValidStoragePath(sp: string): boolean {
  return sp.startsWith("uploads/") || sp.startsWith("proofs/");
}

function isRealCustomerPhoto(ph: Record<string, unknown>, parentItem?: Record<string, unknown>): boolean {
  if (!ph || typeof ph !== "object") return false;
  if (parentItem && parentItem.hasCustomerUploads === false) return false;
  const sp = typeof ph.storagePath === "string" ? ph.storagePath : "";
  if (sp.startsWith("uploads/")) return true;
  if (ph.isCustomerUpload === true) return true;
  const url = typeof ph.url === "string" ? ph.url : "";
  if (!url) return false;
  if (url.includes("images.unsplash.com")) return false;
  if (url.startsWith("/walls/") || url.startsWith("/v2/") || url.startsWith("/v3/") || url.startsWith("./")) {
    return false;
  }
  return true;
}

function inferExpectedPhotoCount(item: Record<string, unknown>): number {
  const explicit = Number(item.expectedPhotoCount || 0);
  if (explicit >= 1 && explicit <= 20) return explicit;
  const pack = String(item.pack || "").toLowerCase();
  const title = String(item.title || "").toLowerCase();
  if (pack === "gallery6" || title.includes("set of 6")) return 6;
  if (pack === "trio" || title.includes("set of 3")) return 3;
  return 1;
}

function buildTrackingUrl(courier: string, awb: string, existing?: string | null): string {
  const cleanCustom = String(existing || "").trim();
  if (cleanCustom && /^https?:\/\//i.test(cleanCustom)) return cleanCustom;
  const cleanAwb = encodeURIComponent(awb.trim());
  if (!cleanAwb) return "";
  const c = courier.toLowerCase();
  if (c.includes("delhivery")) return `https://www.delhivery.com/track/package/${cleanAwb}`;
  if (c.includes("blue")) return `https://www.bluedart.com/tracking?trackNumbers=${cleanAwb}`;
  if (c.includes("xpress")) return `https://www.xpressbees.com/shipment/tracking?awbNo=${cleanAwb}`;
  if (c.includes("india post") || c.includes("speed post")) {
    return "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx";
  }
  return `https://shiprocket.co/tracking/${cleanAwb}`;
}

function deriveStages(
  checklist: ChecklistMap,
  deliveredAt: string | null,
  currentErpStage: string
): { erpStage: string; fulfillmentStatus: string } {
  if (currentErpStage === "CANCELLED") {
    return { erpStage: "CANCELLED", fulfillmentStatus: "CANCELLED" };
  }
  if (currentErpStage === "ISSUE_HOLD") {
    return {
      erpStage: "ISSUE_HOLD",
      fulfillmentStatus: deliveredAt ? "DELIVERED" : checklist.pack_dispatched?.done ? "SHIPPED" : "NEW",
    };
  }
  if (deliveredAt) {
    return { erpStage: "DELIVERED", fulfillmentStatus: "DELIVERED" };
  }
  if (checklist.pack_dispatched?.done) {
    return { erpStage: "IN_TRANSIT", fulfillmentStatus: "SHIPPED" };
  }
  const allLabDone =
    Boolean(checklist.lab_photo_ok?.done) &&
    Boolean(checklist.lab_printed?.done) &&
    Boolean(checklist.lab_framed?.done) &&
    Boolean(checklist.lab_proof_ok?.done);

  if (allLabDone) {
    const anyPackStarted =
      Boolean(checklist.pack_armored?.done) ||
      Boolean(checklist.pack_weighed_labeled?.done) ||
      Boolean(checklist.pack_awb_bound?.done);
    return {
      erpStage: anyPackStarted ? "PACKED_READY" : "READY_TO_PACK",
      fulfillmentStatus: "APPROVED",
    };
  }

  if (checklist.lab_framed?.done) {
    return { erpStage: "PROOF_PENDING", fulfillmentStatus: "PROOF_SENT" };
  }
  if (checklist.lab_photo_ok?.done || checklist.lab_printed?.done) {
    return { erpStage: "IN_LAB", fulfillmentStatus: "PRINTED" };
  }
  return { erpStage: "NEW_ORDER", fulfillmentStatus: "NEW" };
}

function computeNextStepInfo(r: Record<string, unknown>, checklist: ChecklistMap) {
  const stage = String(r.erp_stage || "NEW_ORDER");
  if (stage === "CANCELLED") {
    return { key: "cancelled", label: "Order Cancelled", station: "CLOSED", owner: "None", requiresAwb: false };
  }
  if (stage === "ISSUE_HOLD") {
    return { key: "resolve_issue", label: "Resolve Flagged Issue", station: "ISSUES", owner: "Rajesh / Ops", requiresAwb: false };
  }
  for (const step of CHECKLIST_STEPS) {
    if (!checklist[step.key]?.done) {
      return {
        key: step.key,
        label: step.label,
        station: step.station,
        owner: step.owner,
        requiresAwb: step.key === "pack_awb_bound" || step.key === "pack_dispatched",
      };
    }
  }
  if (!r.delivered_at) {
    return { key: "mark_delivered", label: "Confirm Customer Delivery", station: "TRANSIT", owner: "Golden (Dispatch)", requiresAwb: false };
  }
  if (!r.wall_nudge_sent_at) {
    return { key: "wall_nudge", label: "Send Wall-Shot Cashback Nudge", station: "DELIVERED", owner: "Rajesh (CMO)", requiresAwb: false };
  }
  return { key: "completed", label: "Completed", station: "DELIVERED", owner: "Done", requiresAwb: false };
}

function formatOrderRow(r: Record<string, unknown>, signedMap: Map<string, string>) {
  const rawItems = Array.isArray(r.items) ? r.items : [];
  let totalExpectedPhotos = 0;
  let totalRealUploadedPhotos = 0;

  const items = rawItems.map((item: Record<string, unknown>) => {
    const expectedCount = inferExpectedPhotoCount(item);
    totalExpectedPhotos += expectedCount;

    const rawPhotos = Array.isArray(item.uploadedPhotos) ? item.uploadedPhotos : [];
    const realPhotos = rawPhotos
      .filter((ph: Record<string, unknown>) => isRealCustomerPhoto(ph, item))
      .map((ph: Record<string, unknown>) => {
        const sp = typeof ph.storagePath === "string" ? ph.storagePath : "";
        const freshUrl = sp && signedMap.has(sp) ? signedMap.get(sp)! : String(ph.url || "");
        return { ...ph, isCustomerUpload: true, url: freshUrl };
      });

    totalRealUploadedPhotos += realPhotos.length;

    const sizeStr = String(item.size || "").toLowerCase();
    const titleStr = String(item.title || "").toLowerCase();
    const requiresGorakhpurLab =
      sizeStr === "12x18" ||
      sizeStr === "16x24" ||
      titleStr.includes("12\"×18\"") ||
      titleStr.includes("16\"×24\"") ||
      titleStr.includes("12x18") ||
      titleStr.includes("16x24");

    return {
      ...item,
      expectedPhotoCount: expectedCount,
      uploadedCount: realPhotos.length,
      requiresGorakhpurLab,
      uploadedPhotos: realPhotos,
      photoSrc: realPhotos[0]?.url || "",
    };
  });

  const checklist = ((r.checklist && typeof r.checklist === "object") ? r.checklist : {}) as ChecklistMap;
  const labDoneCount = CHECKLIST_STEPS.slice(0, 4).filter((s) => checklist[s.key]?.done).length;
  const packDoneCount = CHECKLIST_STEPS.slice(4, 8).filter((s) => checklist[s.key]?.done).length;
  const nextStep = computeNextStepInfo(r, checklist);

  const proofPath = typeof r.proof_photo_path === "string" ? r.proof_photo_path : "";
  const proofPhotoUrl = proofPath && signedMap.has(proofPath) ? signedMap.get(proofPath)! : "";
  const invoiceNumber =
    typeof r.invoice_number === "string" && r.invoice_number
      ? r.invoice_number
      : `DCL/26-27/${String(r.id || 1).padStart(4, "0")}`;

  const payloadObj = (r.order_payload && typeof r.order_payload === "object")
    ? (r.order_payload as Record<string, unknown>)
    : {};
  const giftWrap = Boolean(r.gift_wrap || payloadObj.giftWrap);
  const extraStrips = Boolean(r.extra_strips || payloadObj.extraStrips);

  return {
    id: r.id,
    orderId: r.order_id,
    invoiceNumber,
    createdAt: new Date(String(r.created_at)).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }),
    createdAtIso: r.created_at,
    updatedAtIso: r.updated_at,
    paymentId: r.payment_id,
    razorpayOrderId: r.razorpay_order_id || "",
    paymentStatus: r.payment_status,
    paymentMode: r.payment_mode,
    fulfillmentStatus: r.fulfillment_status,
    erpStage: r.erp_stage || "NEW_ORDER",
    checklist,
    labDoneCount,
    packDoneCount,
    nextStep,
    expectedPhotoCount: totalExpectedPhotos || 1,
    realUploadedCount: totalRealUploadedPhotos,
    giftWrap,
    extraStrips,
    proofPhotoPath: proofPath,
    proofPhotoUrl,
    courierPartner: r.courier_partner || "",
    awbNumber: r.awb_number || "",
    trackingUrl: r.tracking_url || "",
    actualWeightKg: r.actual_weight_kg !== null && r.actual_weight_kg !== undefined ? Number(r.actual_weight_kg) : null,
    labCompletedAt: r.lab_completed_at || null,
    packedAt: r.packed_at || null,
    shippedAt: r.shipped_at || null,
    deliveredAt: r.delivered_at || null,
    printsPurgedAt: r.prints_purged_at || null,
    wallNudgeSentAt: r.wall_nudge_sent_at || null,
    issueType: r.issue_type || null,
    issueNotes: r.issue_notes || "",
    internalNotes: r.internal_notes || "",
    activityLog: Array.isArray(r.activity_log) ? r.activity_log : [],
    attributionChannel: r.attribution_channel,
    creatorCode: r.creator_code,
    customer: {
      name: r.customer_name,
      phone: r.customer_phone,
      email: r.customer_email || "",
      address: r.customer_address,
      city: r.customer_city,
      state: r.customer_state,
      pincode: r.customer_pincode,
    },
    items,
    itemsSummary: r.items_summary,
    photoPaths: r.photo_paths || [],
    avgDpi: r.avg_dpi,
    boxDimension: r.box_dimension,
    chargeableKg: Number(r.chargeable_kg || 0),
    recommendedCourier: r.recommended_courier,
    subtotal: Number(r.subtotal || 0),
    shipping: Number(r.shipping_fee || 0),
    discount: Number(r.discount_amount || 0),
    grandTotal: Number(r.grand_total || 0),
    payNow: Number(r.pay_now || 0),
    payOnDelivery: Number(r.pay_on_delivery ?? 0),
  };
}

async function signPathsForRows(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  rows: Record<string, unknown>[]
): Promise<Map<string, string>> {
  const allPaths = new Set<string>();
  for (const r of rows) {
    if (typeof r.proof_photo_path === "string" && isValidStoragePath(r.proof_photo_path)) {
      allPaths.add(r.proof_photo_path);
    }
    if (r.prints_purged_at) continue;
    const pList = Array.isArray(r.photo_paths) ? r.photo_paths : [];
    for (const p of pList) {
      if (typeof p === "string" && isValidStoragePath(p)) allPaths.add(p);
    }
    const items = Array.isArray(r.items) ? r.items : [];
    for (const item of items) {
      const photos = Array.isArray(item?.uploadedPhotos) ? item.uploadedPhotos : [];
      for (const ph of photos) {
        if (typeof ph?.storagePath === "string" && isValidStoragePath(ph.storagePath)) {
          allPaths.add(ph.storagePath);
        }
      }
    }
  }

  const signedMap = new Map<string, string>();
  const pathList = Array.from(allPaths);
  if (pathList.length > 0) {
    const { data: signedList } = await supabaseAdmin.storage
      .from(BUCKET_ID)
      .createSignedUrls(pathList, 604800);
    for (const entry of signedList || []) {
      if (entry.path && entry.signedUrl) {
        signedMap.set(entry.path, entry.signedUrl);
      }
    }
  }
  return signedMap;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const providedToken = req.headers.get("x-darpan-token") || "";
  if (providedToken.length < 32) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = createAdminClient();
  } catch (err) {
    return jsonResponse({ ok: false, error: (err as Error).message }, 500);
  }

  const tokenHash = await sha256Hex(providedToken);
  const { data: isValidToken, error: authErr } = await supabaseAdmin.rpc(
    "verify_backend_token_hash",
    { p_hash: tokenHash }
  );

  if (authErr || !isValidToken) {
    return jsonResponse({ ok: false, error: "Invalid backend token" }, 401);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = await req.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const action = String(payload.action || "");

  if (action === "health") {
    const { count, error } = await supabaseAdmin
      .from("orders")
      .select("id", { count: "exact", head: true });
    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    return jsonResponse({
      ok: true,
      service: "darpan-backend",
      version: 5,
      region: Deno.env.get("SB_REGION") || "ap-south-1",
      bucket: BUCKET_ID,
      ordersCount: count ?? 0,
    });
  }

  if (action === "create_signed_upload") {
    const fileName = String(payload.fileName || "photo.jpg");
    const contentType = String(payload.contentType || "image/jpeg").toLowerCase();
    const fileSize = Number(payload.fileSize || 0);
    const kind = payload.kind === "proof" ? "proof" : "customer";

    const normalizedType = contentType === "image/jpg" ? "image/jpeg" : contentType;
    if (!ALLOWED_MIME.has(normalizedType)) {
      return jsonResponse({ ok: false, error: "Unsupported image type. Use JPG, PNG, or WebP." }, 400);
    }
    if (fileSize > MAX_UPLOAD_BYTES) {
      return jsonResponse({ ok: false, error: "Image exceeds 45 MB limit." }, 400);
    }

    const storagePath = buildStoragePath(fileName, normalizedType, kind);
    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_ID)
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return jsonResponse({ ok: false, error: error?.message || "Failed to sign upload URL" }, 500);
    }

    return jsonResponse({
      ok: true,
      bucket: BUCKET_ID,
      storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    });
  }

  if (action === "create_signed_read") {
    const storagePath = String(payload.storagePath || "");
    const expiresIn = Math.min(Math.max(Number(payload.expiresIn || 604800), 60), 2592000);
    if (!isValidStoragePath(storagePath)) {
      return jsonResponse({ ok: false, error: "Invalid storage path" }, 400);
    }

    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_ID)
      .createSignedUrl(storagePath, expiresIn);

    if (error || !data) {
      return jsonResponse({ ok: false, error: error?.message || "Failed to sign read URL" }, 500);
    }

    return jsonResponse({
      ok: true,
      storagePath,
      signedUrl: data.signedUrl,
    });
  }

  if (action === "upload_base64") {
    const fileName = String(payload.fileName || "photo.jpg");
    const dataUrl = String(payload.dataUrl || "");
    const kind = payload.kind === "proof" ? "proof" : "customer";
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      return jsonResponse({ ok: false, error: "Unsupported base64 image format" }, 400);
    }
    const ext = match[1].toLowerCase();
    const contentType = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
    const binaryStr = atob(match[2]);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    if (bytes.byteLength > MAX_UPLOAD_BYTES) {
      return jsonResponse({ ok: false, error: "Image exceeds 45 MB limit" }, 400);
    }

    const storagePath = buildStoragePath(fileName, contentType, kind);
    const { error: upErr } = await supabaseAdmin.storage
      .from(BUCKET_ID)
      .upload(storagePath, bytes, { contentType, upsert: false });

    if (upErr) {
      return jsonResponse({ ok: false, error: upErr.message }, 500);
    }

    const { data: signed } = await supabaseAdmin.storage
      .from(BUCKET_ID)
      .createSignedUrl(storagePath, 604800);

    return jsonResponse({
      ok: true,
      bucket: BUCKET_ID,
      storagePath,
      url: signed?.signedUrl || "",
      bytes: bytes.byteLength,
    });
  }

  if (action === "validate_coupon") {
    const code = String(payload.code || "").trim().toUpperCase();
    if (!code) return jsonResponse({ ok: true, valid: false });

    const { data, error } = await supabaseAdmin
      .from("creator_codes")
      .select("code, creator_name, discount_pct")
      .eq("code", code)
      .eq("is_active", true)
      .maybeSingle();

    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    if (!data) return jsonResponse({ ok: true, valid: false });

    const pct = Number(data.discount_pct || 0);
    return jsonResponse({
      ok: true,
      valid: true,
      code: data.code,
      creatorName: data.creator_name,
      discountPct: pct,
      discountType: "percent",
      discountValue: pct,
      minOrderInr: 999,
      maxDiscountInr: 1000,
      channel: code.startsWith("QR") ? "QR_REPEAT" : "CREATOR",
      label: `${pct}% Creator Privilege`,
    });
  }

  if (action === "upsert_lead") {
    const leadRef = String(payload.leadRef || "").trim();
    const customer = (payload.customer && typeof payload.customer === "object" ? payload.customer : {}) as Record<string, unknown>;
    const phone = String(customer.phone || "").replace(/\D/g, "").slice(-10);
    if (!leadRef || phone.length < 10) {
      return jsonResponse({ ok: false, error: "Valid leadRef and 10-digit phone required" }, 400);
    }

    const row = {
      lead_ref: leadRef,
      customer_name: String(customer.name || "Visitor").trim(),
      customer_phone: phone,
      customer_pincode: customer.pincode ? String(customer.pincode).trim() : null,
      customer_city: customer.city ? String(customer.city).trim() : null,
      customer_state: customer.state ? String(customer.state).trim() : null,
      items_summary: String(payload.itemsSummary || "").trim(),
      amount: Number(payload.amount || 0),
      attribution_channel: String(payload.attributionChannel || "DIRECT").toUpperCase(),
      status: "ABANDONED",
    };

    const { error } = await supabaseAdmin
      .from("checkout_leads")
      .upsert(row, { onConflict: "lead_ref" });

    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    return jsonResponse({ ok: true, leadRef }, 201);
  }

  if (action === "list_leads") {
    const { data, error } = await supabaseAdmin
      .from("checkout_leads")
      .select("*")
      .in("status", ["ABANDONED", "CONTACTED"])
      .order("created_at", { ascending: false })
      .limit(150);

    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    const leads = (data || []).map((l) => ({
      id: l.id,
      leadRef: l.lead_ref,
      name: l.customer_name,
      phone: l.customer_phone,
      pincode: l.customer_pincode || "",
      city: l.customer_city || "",
      state: l.customer_state || "",
      itemsSummary: l.items_summary,
      amount: Number(l.amount || 0),
      attributionChannel: l.attribution_channel,
      status: l.status,
      contactedAt: l.contacted_at,
      createdAtIso: l.created_at,
      createdAt: new Date(String(l.created_at)).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }),
    }));
    return jsonResponse({ ok: true, leads });
  }

  if (action === "update_lead") {
    const leadRef = String(payload.leadRef || "").trim();
    const status = String(payload.status || "").toUpperCase();
    if (!leadRef || !["CONTACTED", "DISMISSED", "CONVERTED"].includes(status)) {
      return jsonResponse({ ok: false, error: "Valid leadRef and status required" }, 400);
    }
    const nowIso = new Date().toISOString();
    const patchObj: Record<string, unknown> = { status };
    if (status === "CONTACTED") patchObj.contacted_at = nowIso;
    if (status === "CONVERTED") patchObj.converted_at = nowIso;

    const { error } = await supabaseAdmin
      .from("checkout_leads")
      .update(patchObj)
      .eq("lead_ref", leadRef);

    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    return jsonResponse({ ok: true, leadRef, status });
  }

  if (action === "get_lead") {
    const leadRef = String(payload.leadRef || "").trim();
    if (!leadRef) return jsonResponse({ ok: false, error: "leadRef required" }, 400);
    const { data, error } = await supabaseAdmin
      .from("checkout_leads")
      .select("*")
      .eq("lead_ref", leadRef)
      .maybeSingle();
    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    return jsonResponse({ ok: true, lead: data || null });
  }

  if (action === "create_order") {
    const order = (payload.order || {}) as Record<string, unknown>;
    const orderId = String(order.orderId || "").trim();
    const paymentId = String(order.paymentId || "").trim();
    if (!orderId || !paymentId) {
      return jsonResponse({ ok: false, error: "orderId and paymentId are required" }, 400);
    }

    const customer = (order.customer || {}) as Record<string, unknown>;
    const items = Array.isArray(order.items) ? order.items : [];

    const photoPathsSet = new Set<string>();
    const sanitizedItems = items.map((rawItem) => {
      const item = { ...(rawItem as Record<string, unknown>) };
      const expectedCount = inferExpectedPhotoCount(item);
      const photos = Array.isArray(item.uploadedPhotos) ? item.uploadedPhotos : [];
      const cleanPhotos = photos
        .filter((rawPhoto) => isRealCustomerPhoto(rawPhoto as Record<string, unknown>, item))
        .map((rawPhoto) => {
          const p = { ...(rawPhoto as Record<string, unknown>), isCustomerUpload: true };
          const sp = typeof p.storagePath === "string" ? p.storagePath : "";
          if (sp.startsWith("uploads/")) {
            photoPathsSet.add(sp);
          }
          if (typeof p.url === "string" && p.url.startsWith("data:image/") && sp) {
            p.url = "";
          }
          return p;
        });

      item.expectedPhotoCount = expectedCount;
      item.uploadedCount = cleanPhotos.length;
      item.hasCustomerUploads = cleanPhotos.length > 0;
      item.uploadedPhotos = cleanPhotos;
      item.photoSrc = cleanPhotos[0] ? String((cleanPhotos[0] as Record<string, unknown>).url || "") : "";
      return item;
    });

    const allowedChannels = new Set(["PAID", "CREATOR", "SEO_UTILITY", "QR_REPEAT", "DIRECT"]);
    const rawChannel = String(order.attributionChannel || "DIRECT").toUpperCase();
    const attributionChannel = allowedChannels.has(rawChannel) ? rawChannel : "DIRECT";
    const creatorCode = order.creatorCode ? String(order.creatorCode).trim().toUpperCase() : null;
    const giftWrap = Boolean(order.giftWrap);
    const extraStrips = Boolean(order.extraStrips);
    const nowIso = new Date().toISOString();

    const cleanPhone = String(customer.phone || "").replace(/\D/g, "").slice(-10);

    const row = {
      order_id: orderId,
      payment_id: paymentId,
      razorpay_order_id: order.razorpayOrderId ? String(order.razorpayOrderId) : null,
      payment_status: String(order.paymentStatus || "VERIFIED").toUpperCase(),
      payment_mode: order.paymentMode === "cod" ? "cod" : "prepaid",
      customer_name: String(customer.name || "Customer"),
      customer_phone: cleanPhone,
      customer_email: customer.email ? String(customer.email) : null,
      customer_address: String(customer.address || ""),
      customer_city: String(customer.city || ""),
      customer_state: String(customer.state || ""),
      customer_pincode: String(customer.pincode || ""),
      items: sanitizedItems,
      items_summary: String(order.itemsSummary || ""),
      photo_paths: Array.from(photoPathsSet),
      avg_dpi: order.avgDpi ? Number(order.avgDpi) : null,
      box_dimension: order.boxDimension ? String(order.boxDimension) : null,
      chargeable_kg: order.chargeableKg ? Number(order.chargeableKg) : null,
      recommended_courier: order.recommendedCourier ? String(order.recommendedCourier) : null,
      subtotal: Number(order.subtotal ?? order.grandTotal ?? 0),
      shipping_fee: Number(order.shipping ?? 0),
      discount_amount: Number(order.discount ?? 0),
      grand_total: Number(order.grandTotal ?? 0),
      pay_now: Number(order.payNow ?? order.grandTotal ?? 0),
      pay_on_delivery: Number(order.payOnDelivery ?? 0),
      gift_wrap: giftWrap,
      extra_strips: extraStrips,
      creator_code: creatorCode,
      attribution_channel: creatorCode && attributionChannel === "DIRECT" ? "CREATOR" : attributionChannel,
      utm_source: order.utmSource ? String(order.utmSource) : null,
      utm_medium: order.utmMedium ? String(order.utmMedium) : null,
      utm_campaign: order.utmCampaign ? String(order.utmCampaign) : null,
      erp_stage: "NEW_ORDER",
      fulfillment_status: "NEW",
      checklist: {},
      internal_notes: order.internalNotes ? String(order.internalNotes) : null,
      activity_log: [
        {
          at: nowIso,
          by: order.createdBy ? String(order.createdBy) : "Storefront",
          text: `Order confirmed (Paid Rs.${Number(order.grandTotal ?? 0).toLocaleString("en-IN")}${giftWrap ? " + Gift Wrap" : ""}${extraStrips ? " + Extra 3M Strips" : ""}) -> Queued for Tinku (Lab)`,
        },
      ],
      order_payload: { ...order, giftWrap, extraStrips, items: sanitizedItems },
    };

    const { data, error } = await supabaseAdmin
      .from("orders")
      .upsert(row, { onConflict: "order_id" })
      .select("*")
      .single();

    if (error) {
      return jsonResponse({ ok: false, error: error.message }, 500);
    }

    const invNo = data.invoice_number || `DCL/26-27/${String(data.id).padStart(4, "0")}`;
    if (!data.invoice_number) {
      await supabaseAdmin.from("orders").update({ invoice_number: invNo }).eq("id", data.id);
      data.invoice_number = invNo;
    }

    await supabaseAdmin
      .from("checkout_leads")
      .update({ status: "CONVERTED", converted_at: nowIso })
      .eq("lead_ref", orderId);
    if (cleanPhone.length === 10) {
      await supabaseAdmin
        .from("checkout_leads")
        .update({ status: "CONVERTED", converted_at: nowIso })
        .eq("customer_phone", cleanPhone)
        .eq("status", "ABANDONED");
    }

    if (creatorCode) {
      await supabaseAdmin.rpc("increment_creator_code_usage", { p_code: creatorCode });
    }

    const signedMap = await signPathsForRows(supabaseAdmin, [data]);
    return jsonResponse({
      ok: true,
      id: data.id,
      orderId: data.order_id,
      createdAt: data.created_at,
      order: formatOrderRow(data, signedMap),
    }, 201);
  }

  if (action === "update_order_workflow") {
    const orderId = String(payload.orderId || "").trim();
    const operator = String(payload.operator || "Studio Staff").trim().slice(0, 60);
    const patch = ((payload.patch && typeof payload.patch === "object") ? payload.patch : {}) as Record<string, unknown>;

    if (!orderId) {
      return jsonResponse({ ok: false, error: "orderId is required" }, 400);
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();

    if (fetchErr) return jsonResponse({ ok: false, error: fetchErr.message }, 500);
    if (!existing) return jsonResponse({ ok: false, error: `Order ${orderId} not found` }, 404);

    const nowIso = new Date().toISOString();
    const checklist: ChecklistMap = {
      ...((existing.checklist && typeof existing.checklist === "object") ? existing.checklist : {}),
    };
    const activityLog: ActivityItem[] = Array.isArray(existing.activity_log)
      ? [...existing.activity_log]
      : [];
    const addLog = (text: string) => {
      activityLog.unshift({ at: nowIso, by: operator, text });
      if (activityLog.length > 60) activityLog.length = 60;
    };

    let currentErpStage = String(existing.erp_stage || "NEW_ORDER");
    let courierPartner = existing.courier_partner ? String(existing.courier_partner) : "";
    let awbNumber = existing.awb_number ? String(existing.awb_number) : "";
    let trackingUrl = existing.tracking_url ? String(existing.tracking_url) : "";
    let actualWeightKg: number | null =
      existing.actual_weight_kg !== null && existing.actual_weight_kg !== undefined
        ? Number(existing.actual_weight_kg)
        : null;
    let proofPhotoPath: string | null = existing.proof_photo_path || null;
    let labCompletedAt: string | null = existing.lab_completed_at || null;
    let packedAt: string | null = existing.packed_at || null;
    let shippedAt: string | null = existing.shipped_at || null;
    let deliveredAt: string | null = existing.delivered_at || null;
    let wallNudgeSentAt: string | null = existing.wall_nudge_sent_at || null;
    let issueType: string | null = existing.issue_type || null;
    let issueNotes: string | null = existing.issue_notes || null;
    let internalNotes: string | null = existing.internal_notes || null;

    if (typeof patch.proofPhotoPath === "string" && isValidStoragePath(patch.proofPhotoPath)) {
      proofPhotoPath = patch.proofPhotoPath;
      addLog("Attached pre-pack finished-frame QC photo proof");
    }

    if (typeof patch.courierPartner === "string") {
      courierPartner = patch.courierPartner.trim();
    }
    if (typeof patch.awbNumber === "string") {
      const nextAwb = patch.awbNumber.trim();
      if (nextAwb && nextAwb !== awbNumber) {
        addLog(`Bound AWB ${nextAwb}${courierPartner ? ` (${courierPartner})` : ""}`);
      }
      awbNumber = nextAwb;
    }
    if (typeof patch.trackingUrl === "string") {
      trackingUrl = patch.trackingUrl.trim();
    }
    if (awbNumber) {
      trackingUrl = buildTrackingUrl(courierPartner || String(existing.recommended_courier || ""), awbNumber, patch.trackingUrl as string | undefined);
    }
    if (patch.actualWeightKg !== undefined) {
      const w = Number(patch.actualWeightKg);
      actualWeightKg = Number.isFinite(w) && w > 0 ? Math.round(w * 100) / 100 : null;
    }
    if (typeof patch.internalNotes === "string") {
      internalNotes = patch.internalNotes.trim();
    }

    if (patch.flagIssue && typeof patch.flagIssue === "object") {
      const fi = patch.flagIssue as Record<string, unknown>;
      const validIssues = new Set(["TRANSIT_BREAKAGE_P3", "LAB_DEFECT_P2", "COURIER_NDR_DELAY", "PHOTO_HOLD"]);
      const rawType = String(fi.issueType || "PHOTO_HOLD").toUpperCase();
      issueType = validIssues.has(rawType) ? rawType : "PHOTO_HOLD";
      issueNotes = String(fi.issueNotes || "").trim();
      currentErpStage = "ISSUE_HOLD";
      addLog(`Flagged issue [${issueType}]${issueNotes ? `: ${issueNotes}` : ""}`);
    }

    if (patch.resolveIssue && typeof patch.resolveIssue === "object") {
      const ri = patch.resolveIssue as Record<string, unknown>;
      const mode = String(ri.mode || "resume");
      if (mode === "reprint_replacement") {
        for (const step of CHECKLIST_STEPS.slice(1)) {
          delete checklist[step.key];
        }
        awbNumber = "";
        trackingUrl = "";
        labCompletedAt = null;
        packedAt = null;
        shippedAt = null;
        deliveredAt = null;
        currentErpStage = "IN_LAB";
        addLog("Triggered 24-Hr Free Replacement -> Reset queue to Tinku (Lab)");
      } else {
        currentErpStage = "NEW_ORDER";
        addLog("Issue resolved -> Resumed normal pipeline");
      }
    }

    if (patch.cancelOrder && typeof patch.cancelOrder === "object") {
      const co = patch.cancelOrder as Record<string, unknown>;
      const reason = String(co.reason || "").trim();
      currentErpStage = "CANCELLED";
      addLog(`Order cancelled${reason ? `: ${reason}` : ""}`);
    }

    const applyStepToggle = (stepKeyRaw: string, done: boolean): string | null => {
      const idx = CHECKLIST_STEPS.findIndex((s) => s.key === stepKeyRaw);
      if (idx === -1) return `Unknown checklist step: ${stepKeyRaw}`;
      const stepDef = CHECKLIST_STEPS[idx];

      if (currentErpStage === "ISSUE_HOLD" || currentErpStage === "CANCELLED") {
        return `Resolve hold status before updating checklist.`;
      }

      if (done) {
        for (let i = 0; i < idx; i++) {
          const prev = CHECKLIST_STEPS[i];
          if (!checklist[prev.key]?.done) {
            return `Dependency locked: Complete "${prev.label}" first.`;
          }
        }
        if ((stepDef.key === "pack_awb_bound" || stepDef.key === "pack_dispatched") && awbNumber.length < 3) {
          return "Enter Courier Partner and AWB / Tracking Number before completing this step.";
        }
        if ((stepDef.key === "pack_awb_bound" || stepDef.key === "pack_dispatched") && !courierPartner) {
          courierPartner = String(existing.recommended_courier || "Delhivery");
          trackingUrl = buildTrackingUrl(courierPartner, awbNumber, trackingUrl);
        }
        checklist[stepDef.key] = { done: true, at: nowIso, by: operator };
        addLog(`Completed: ${stepDef.label}`);
      } else {
        if (deliveredAt) {
          return "Order is already marked Delivered.";
        }
        for (let i = idx + 1; i < CHECKLIST_STEPS.length; i++) {
          const next = CHECKLIST_STEPS[i];
          if (checklist[next.key]?.done) {
            return `Uncheck "${next.label}" first before reverting "${stepDef.label}".`;
          }
        }
        delete checklist[stepDef.key];
        addLog(`Reopened: ${stepDef.label}`);
      }
      return null;
    };

    if (patch.toggleStep && typeof patch.toggleStep === "object") {
      const ts = patch.toggleStep as Record<string, unknown>;
      const errMsg = applyStepToggle(String(ts.key || ""), Boolean(ts.done));
      if (errMsg) return jsonResponse({ ok: false, error: errMsg }, 400);
    }

    if (patch.completeNextStep === true) {
      if (currentErpStage === "ISSUE_HOLD" || currentErpStage === "CANCELLED") {
        return jsonResponse({ ok: false, error: "Order is on hold or cancelled." }, 400);
      }
      const nextUnchecked = CHECKLIST_STEPS.find((s) => !checklist[s.key]?.done);
      if (nextUnchecked) {
        const errMsg = applyStepToggle(nextUnchecked.key, true);
        if (errMsg) return jsonResponse({ ok: false, error: errMsg }, 400);
      } else if (!deliveredAt) {
        deliveredAt = nowIso;
        addLog("Marked parcel Delivered to customer");
      }
    }

    if (patch.markDelivered === true) {
      if (!checklist.pack_dispatched?.done) {
        return jsonResponse({ ok: false, error: "Complete all Lab and Dispatch steps before marking Delivered." }, 400);
      }
      if (!deliveredAt) {
        deliveredAt = nowIso;
        if (currentErpStage === "ISSUE_HOLD") currentErpStage = "DELIVERED";
        addLog("Marked parcel Delivered to customer");
      }
    }

    if (patch.markWallNudgeSent === true && !wallNudgeSentAt) {
      wallNudgeSentAt = nowIso;
      addLog("Sent WhatsApp living-room wall-shot reward nudge");
    }

    const allLabDone = CHECKLIST_STEPS.slice(0, 4).every((s) => checklist[s.key]?.done);
    labCompletedAt = allLabDone ? (labCompletedAt || nowIso) : null;

    const anyPackDone = CHECKLIST_STEPS.slice(4, 7).some((s) => checklist[s.key]?.done);
    packedAt = anyPackDone ? (packedAt || nowIso) : null;

    const isDispatched = Boolean(checklist.pack_dispatched?.done);
    shippedAt = isDispatched ? (shippedAt || nowIso) : null;

    const { erpStage, fulfillmentStatus } = deriveStages(checklist, deliveredAt, currentErpStage);

    const updateFields = {
      erp_stage: erpStage,
      fulfillment_status: fulfillmentStatus,
      checklist,
      proof_photo_path: proofPhotoPath,
      courier_partner: courierPartner || null,
      awb_number: awbNumber || null,
      tracking_url: trackingUrl || null,
      actual_weight_kg: actualWeightKg,
      lab_completed_at: labCompletedAt,
      packed_at: packedAt,
      shipped_at: shippedAt,
      delivered_at: deliveredAt,
      wall_nudge_sent_at: wallNudgeSentAt,
      issue_type: issueType,
      issue_notes: issueNotes,
      internal_notes: internalNotes,
      activity_log: activityLog,
    };

    const { data: updated, error: upErr } = await supabaseAdmin
      .from("orders")
      .update(updateFields)
      .eq("order_id", orderId)
      .select("*")
      .single();

    if (upErr) return jsonResponse({ ok: false, error: upErr.message }, 500);

    const signedMap = await signPathsForRows(supabaseAdmin, [updated]);
    return jsonResponse({
      ok: true,
      order: formatOrderRow(updated, signedMap),
    });
  }

  if (action === "purge_order_photos") {
    const orderId = String(payload.orderId || "").trim();
    const operator = String(payload.operator || "Studio Staff").trim().slice(0, 60);
    if (!orderId) return jsonResponse({ ok: false, error: "orderId required" }, 400);

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();

    if (fetchErr) return jsonResponse({ ok: false, error: fetchErr.message }, 500);
    if (!existing) return jsonResponse({ ok: false, error: "Order not found" }, 404);

    const paths = (Array.isArray(existing.photo_paths) ? existing.photo_paths : []).filter(
      (p: unknown): p is string => typeof p === "string" && p.startsWith("uploads/")
    );

    if (paths.length > 0) {
      await supabaseAdmin.storage.from(BUCKET_ID).remove(paths);
    }

    const nowIso = new Date().toISOString();
    const activityLog: ActivityItem[] = Array.isArray(existing.activity_log)
      ? [...existing.activity_log]
      : [];
    activityLog.unshift({
      at: nowIso,
      by: operator,
      text: `Darkroom privacy purge executed (${paths.length} original photo file(s) deleted from storage)`,
    });

    const cleanedItems = (Array.isArray(existing.items) ? existing.items : []).map((it: Record<string, unknown>) => ({
      ...it,
      photoSrc: "",
      uploadedPhotos: [],
    }));

    const { data: updated, error: upErr } = await supabaseAdmin
      .from("orders")
      .update({
        prints_purged_at: nowIso,
        items: cleanedItems,
        activity_log: activityLog,
      })
      .eq("order_id", orderId)
      .select("*")
      .single();

    if (upErr) return jsonResponse({ ok: false, error: upErr.message }, 500);
    const signedMap = await signPathsForRows(supabaseAdmin, [updated]);
    return jsonResponse({
      ok: true,
      purgedCount: paths.length,
      order: formatOrderRow(updated, signedMap),
    });
  }

  if (action === "delete_order") {
    const orderId = String(payload.orderId || "").trim();
    const extraPaths = Array.isArray(payload.extraStoragePaths)
      ? payload.extraStoragePaths.filter((p): p is string => typeof p === "string" && isValidStoragePath(p))
      : [];
    if (!orderId && extraPaths.length === 0) {
      return jsonResponse({ ok: false, error: "orderId or extraStoragePaths required" }, 400);
    }

    const pathsToRemove = new Set<string>(extraPaths);
    if (orderId) {
      const { data: existing } = await supabaseAdmin
        .from("orders")
        .select("photo_paths, proof_photo_path")
        .eq("order_id", orderId)
        .maybeSingle();
      for (const p of (existing?.photo_paths || [])) {
        if (typeof p === "string" && isValidStoragePath(p)) pathsToRemove.add(p);
      }
      if (typeof existing?.proof_photo_path === "string" && isValidStoragePath(existing.proof_photo_path)) {
        pathsToRemove.add(existing.proof_photo_path);
      }
      await supabaseAdmin.from("orders").delete().eq("order_id", orderId);
    }

    if (pathsToRemove.size > 0) {
      await supabaseAdmin.storage.from(BUCKET_ID).remove(Array.from(pathsToRemove));
    }

    return jsonResponse({ ok: true, removedPhotos: pathsToRemove.size });
  }

  if (action === "list_orders") {
    const limit = Math.min(Math.max(Number(payload.limit || 250), 1), 1000);
    const { data: rows, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return jsonResponse({ ok: false, error: error.message }, 500);
    }

    const safeRows = (rows || []) as Record<string, unknown>[];
    const signedMap = await signPathsForRows(supabaseAdmin, safeRows);
    const orders = safeRows.map((r) => formatOrderRow(r, signedMap));

    return jsonResponse({ ok: true, orders });
  }

  return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400);
});
