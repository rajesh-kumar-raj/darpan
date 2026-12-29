(() => {
  const SESSION_PIN_KEY = 'darpan_erp_pin_v1';
  const OPERATOR_KEY = 'darpan_erp_operator_v1';
  const AUTO_SYNC_MS = 30000;

  const STAGE_META = {
    NEW_ORDER: { label: '● Lab Queue', group: 'LAB' },
    IN_LAB: { label: '◐ In Framing', group: 'LAB' },
    PROOF_PENDING: { label: '◔ Proof Pending', group: 'LAB' },
    READY_TO_PACK: { label: '◆ Ready to Pack', group: 'DISPATCH' },
    PACKED_READY: { label: '▣ Packed · Need AWB', group: 'DISPATCH' },
    IN_TRANSIT: { label: '➤ In Transit', group: 'TRANSIT' },
    DELIVERED: { label: '✓ Delivered', group: 'DELIVERED' },
    ISSUE_HOLD: { label: '⚠ Issue Hold', group: 'ISSUES' },
    CANCELLED: { label: '✕ Cancelled', group: 'ISSUES' }
  };

  const LAB_STEPS = [
    { key: 'lab_photo_ok', label: '1. Photo & 300-DPI Verified' },
    { key: 'lab_printed', label: '2. Silver-Halide Lab Printed' },
    { key: 'lab_framed', label: '3. Frame + 2mm Acrylic Assembled' },
    { key: 'lab_proof_ok', label: '4. WhatsApp Frame Proof Approved' }
  ];

  const PACK_STEPS = [
    { key: 'pack_armored', label: '5. 6-Layer Drop Armor Packed' },
    { key: 'pack_weighed_labeled', label: '6. Scale Weighed & DRP Box Slip Affixed' },
    { key: 'pack_awb_bound', label: '7. Courier Booked & AWB Assigned' },
    { key: 'pack_dispatched', label: '8. Handed to Courier & Tracking Sent' }
  ];

  const ALL_STEP_KEYS = [...LAB_STEPS, ...PACK_STEPS].map((s) => s.key);

  const SHORT_BTN_LABELS = {
    lab_photo_ok: '✓ Photo OK',
    lab_printed: '✓ Printed',
    lab_framed: '✓ Framed',
    lab_proof_ok: '✓ Proof OK',
    pack_armored: '✓ 6-Layer Packed',
    pack_weighed_labeled: '✓ Weighed',
    pack_awb_bound: 'Bind AWB →',
    pack_dispatched: 'Dispatch →',
    mark_delivered: '✓ Delivered',
    wall_nudge: '💬 Wall Nudge',
    resolve_issue: 'Resolve →'
  };

  const ISSUE_LABELS = {
    TRANSIT_BREAKAGE_P3: 'Transit Breakage (Golden)',
    LAB_DEFECT_P2: 'Lab Defect (Tinku)',
    COURIER_NDR_DELAY: 'Courier NDR / Delay',
    PHOTO_HOLD: 'Customer Photo Hold'
  };

  const FILTER_CSS_MAP = {
    none: 'none',
    bw: 'grayscale(100%) contrast(1.08)',
    vintage: 'sepia(30%) contrast(1.04) brightness(1.02)'
  };

  const FILTER_NAME_MAP = {
    bw: '◐ B&W Print',
    vintage: '◑ Vintage Sepia'
  };

  function normalizeOperatorName(raw) {
    if (!raw || raw.includes('Rajesh')) return 'Rajesh (Founder)';
    if (raw.includes('Partner 2') || raw.includes('Tinku')) return 'Tinku (Lab)';
    if (raw.includes('Partner 3') || raw.includes('Golden')) return 'Golden (Dispatch)';
    return 'Rajesh (Founder)';
  }

  let currentPin = '';
  let currentRole = 'ADMIN'; // 'ADMIN' | 'LAB' | 'DISPATCH'
  let currentOperator = normalizeOperatorName(localStorage.getItem(OPERATOR_KEY));
  let studioWhatsApp = '918106511911';
  let studioGstin = '';
  let orders = [];
  let leads = [];
  let activeFilter = 'ALL';
  let searchQuery = '';
  let activeDrawerOrderId = null;
  let syncTimerId = null;

  const $ = (id) => document.getElementById(id);

  const escapeHtml = (val) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function showToast(msg, isError = false) {
    const region = $('erpToastRegion');
    if (!region) return;
    const el = document.createElement('div');
    el.className = `erp-toast${isError ? ' is-error' : ''}`;
    el.textContent = msg;
    region.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function formatShortTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata'
      });
    } catch (_) {
      return String(iso);
    }
  }

  // P1 #7: Live 48-Hr Dispatch SLA & In-Transit NDR Watch Calculator
  function computeSlaStatus(o) {
    if (o.erpStage === 'DELIVERED') {
      return { text: 'Delivered', cls: 'sla-ok', isBreach: false };
    }
    if (o.erpStage === 'CANCELLED') {
      return { text: 'Cancelled', cls: '', isBreach: false };
    }
    const now = Date.now();
    if (o.erpStage === 'IN_TRANSIT') {
      const shipMs = o.shippedAt ? new Date(o.shippedAt).getTime() : new Date(o.createdAtIso || now).getTime();
      const days = Math.max(0, Math.floor((now - shipMs) / 86400000));
      if (days >= 5) {
        return { text: `Transit ${days}d · ⚠ Check NDR`, cls: 'sla-warn', isBreach: true };
      }
      return { text: `Transit ${days}d`, cls: 'sla-ok', isBreach: false };
    }

    const createdMs = o.createdAtIso ? new Date(o.createdAtIso).getTime() : now;
    const hours = Math.max(0, Math.floor((now - createdMs) / 3600000));
    if (hours >= 48) {
      return { text: `${hours}h · ⚠ >48h SLA`, cls: 'sla-breach', isBreach: true };
    }
    if (hours >= 24) {
      return { text: `${hours}h · Ship Today`, cls: 'sla-warn', isBreach: false };
    }
    return { text: `${hours}h · On Track`, cls: 'sla-ok', isBreach: false };
  }

  function initDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }

  function isRealPhotoClient(ph, item) {
    if (!ph || typeof ph !== 'object') return false;
    if (item && item.hasCustomerUploads === false) return false;
    if (ph.storagePath && String(ph.storagePath).startsWith('uploads/')) return true;
    if (ph.isCustomerUpload === true) return true;
    const u = String(ph.url || '');
    if (!u || u.includes('images.unsplash.com') || u.startsWith('/walls/') || u.startsWith('/v2/') || u.startsWith('/v3/')) {
      return false;
    }
    return true;
  }

  function normalizeClientOrder(o) {
    const checklist = o.checklist && typeof o.checklist === 'object' ? o.checklist : {};
    const labDoneCount = LAB_STEPS.filter((s) => checklist[s.key]?.done).length;
    const packDoneCount = PACK_STEPS.filter((s) => checklist[s.key]?.done).length;
    const erpStage = o.erpStage || (o.deliveredAt ? 'DELIVERED' : 'NEW_ORDER');

    let expectedTotal = 0;
    let uploadedTotal = 0;
    const cleanItems = (o.items || []).map((it) => {
      const exp =
        Number(it.expectedPhotoCount || 0) ||
        (String(it.pack || '').toLowerCase() === 'gallery6' || String(it.title || '').includes('Set of 6')
          ? 6
          : String(it.pack || '').toLowerCase() === 'trio' || String(it.title || '').includes('Set of 3')
            ? 3
            : 1);
      const realPhotos = (it.uploadedPhotos || []).filter((p) => isRealPhotoClient(p, it));
      expectedTotal += exp;
      uploadedTotal += realPhotos.length;
      return { ...it, expectedPhotoCount: exp, uploadedCount: realPhotos.length, uploadedPhotos: realPhotos };
    });

    let nextStep = o.nextStep;
    if (!nextStep) {
      const firstUnchecked = [...LAB_STEPS, ...PACK_STEPS].find((s) => !checklist[s.key]?.done);
      nextStep = firstUnchecked
        ? {
            key: firstUnchecked.key,
            label: firstUnchecked.label,
            owner: LAB_STEPS.some((l) => l.key === firstUnchecked.key) ? 'Tinku (Lab)' : 'Golden (Dispatch)',
            requiresAwb: firstUnchecked.key === 'pack_awb_bound' || firstUnchecked.key === 'pack_dispatched'
          }
        : { key: 'completed', label: 'Completed', owner: 'Done', requiresAwb: false };
    }
    return {
      ...o,
      items: cleanItems,
      expectedPhotoCount: o.expectedPhotoCount ?? (expectedTotal || 1),
      realUploadedCount: o.realUploadedCount ?? uploadedTotal,
      erpStage,
      checklist,
      labDoneCount,
      packDoneCount,
      nextStep
    };
  }

  function buildCustomerWaUrl(order, kind) {
    const phoneRaw = String(order.customer?.phone || '').replace(/\D/g, '').slice(-10);
    const phone = phoneRaw.length === 10 ? `91${phoneRaw}` : studioWhatsApp;
    const name = order.customer?.name || 'there';
    const missingCount = Math.max(1, (order.expectedPhotoCount || 1) - (order.realUploadedCount || 0));
    let text = '';

    if (kind === 'request_photo') {
      text = `Hi ${name}! Darpan Color Lab here for Order ${order.orderId} (${order.itemsSummary}). Please reply with your ${missingCount} original photo(s) as Document/HD so Tinku can start silver-halide printing.`;
    } else if (kind === 'send_proof') {
      text = `Hi ${name}! Your framed order ${order.orderId} (${order.itemsSummary}) is ready at Darpan Color Lab. Sharing your finished frame proof here. Reply OK to clear it for 6-layer armored dispatch!`;
    } else if (kind === 'send_tracking') {
      const courier = order.courierPartner || order.recommendedCourier || 'Courier';
      const awb = order.awbNumber ? ` (AWB: ${order.awbNumber})` : '';
      const track = order.trackingUrl ? ` Track here: ${order.trackingUrl}` : '';
      text = `Hi ${name}! Your Darpan Color Lab order ${order.orderId} is packed in 6-layer drop armor and shipped via ${courier}${awb}.${track}`;
    } else if (kind === 'wall_nudge') {
      text = `Hi ${name}! Hope your Darpan frames (${order.orderId}) look great on your wall. Reply with a quick wall photo to claim your Rs.100 showcase reward!`;
    } else {
      text = `Hi ${name}! Updating you on your Darpan Color Lab Order ${order.orderId}.`;
    }

    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  function applyRolePermissionsUI() {
    const isAdmin = currentRole === 'ADMIN';
    const lockBadge = $('lockedRoleBadge');
    const opWrap = $('adminOperatorWrap');
    const leadsTab = $('leadsFilterTab');
    const purgeBtn = $('purgePhotosBtn');

    if (isAdmin) {
      lockBadge.hidden = true;
      opWrap.hidden = false;
      leadsTab.hidden = false;
      if (purgeBtn) purgeBtn.hidden = false;
    } else {
      lockBadge.hidden = false;
      lockBadge.textContent = currentRole === 'LAB' ? 'Tinku · Lab PIN' : 'Golden · Delivery PIN';
      opWrap.hidden = true;
      leadsTab.hidden = true;
      if (purgeBtn) purgeBtn.hidden = true;
    }
  }

  function startAutoSync() {
    if (syncTimerId) clearInterval(syncTimerId);
    $('liveSyncIndicator').hidden = false;
    syncTimerId = setInterval(() => {
      if (currentPin && !document.hidden) {
        fetchOrders(currentPin, true);
      }
    }, AUTO_SYNC_MS);
  }

  function stopAutoSync() {
    if (syncTimerId) clearInterval(syncTimerId);
    syncTimerId = null;
    $('liveSyncIndicator').hidden = true;
  }

  async function fetchOrders(pin, silent = false) {
    try {
      const res = await fetch('/api/orders', {
        headers: { 'x-admin-pin': pin }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Invalid PIN.');
      }

      const isFirstUnlock = !currentPin;
      currentPin = pin;
      currentRole = data.role || 'ADMIN';
      if (currentRole !== 'ADMIN') {
        currentOperator = data.operator;
      } else {
        currentOperator = normalizeOperatorName($('activeOperatorSelect')?.value || currentOperator);
      }

      sessionStorage.setItem(SESSION_PIN_KEY, pin);
      if (data.studioWhatsApp) studioWhatsApp = data.studioWhatsApp;
      if (data.studioGstin !== undefined) studioGstin = data.studioGstin || '';

      orders = (data.orders || []).map(normalizeClientOrder);
      leads = data.leads || [];

      const storageEl = $('kpiStorageStatus');
      if (storageEl) {
        const isSupa = data.storage === 'supabase';
        storageEl.textContent = isSupa ? 'Supabase Mumbai' : 'Local Fallback';
        storageEl.classList.toggle('is-warn', !isSupa);
      }

      $('adminLoginBox').hidden = true;
      $('adminDashboard').hidden = false;
      $('topbarControls').hidden = false;

      applyRolePermissionsUI();
      startAutoSync();

      if (isFirstUnlock) {
        if (currentRole === 'LAB') setFilter('LAB');
        else if (currentRole === 'DISPATCH') setFilter('DISPATCH');
        else setFilter(activeFilter || 'ALL');
      } else {
        renderAll();
      }

      // Refresh open drawer only if user is not actively typing in a drawer input
      const activeTag = document.activeElement?.tagName || '';
      const typingInDrawer = $('orderDrawer')?.open && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag);
      if (activeDrawerOrderId && $('orderDrawer')?.open && !typingInDrawer) {
        const fresh = orders.find((x) => x.orderId === activeDrawerOrderId);
        if (fresh) renderDrawer(fresh);
      }

      if (!silent) showToast(`Unlocked as ${data.operator || currentOperator}`);
      return true;
    } catch (err) {
      if (!silent) {
        const errEl = $('adminAuthError');
        if (errEl) {
          errEl.textContent = err.message || 'Invalid PIN. Check and retry.';
          errEl.hidden = false;
        }
        $('adminPinInput')?.setAttribute('aria-invalid', 'true');
      }
      return false;
    }
  }

  async function mutateWorkflow(orderId, patch, successToast) {
    try {
      const res = await fetch('/api/orders/workflow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': currentPin
        },
        body: JSON.stringify({
          orderId,
          operator: currentOperator,
          patch
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Update failed');
      }
      const updated = normalizeClientOrder(data.order);
      orders = orders.map((o) => (o.orderId === orderId ? updated : o));
      renderAll();
      if (activeDrawerOrderId === orderId && $('orderDrawer')?.open) {
        renderDrawer(updated);
      }
      if (successToast) showToast(successToast);
      return updated;
    } catch (err) {
      showToast(err.message || 'Could not update order', true);
      return null;
    }
  }

  function setFilter(nextFilter) {
    activeFilter = nextFilter;
    document.querySelectorAll('[data-stage-filter]').forEach((card) => {
      card.classList.toggle('is-active', card.getAttribute('data-stage-filter') === nextFilter);
    });
    document.querySelectorAll('[data-tab-filter]').forEach((tab) => {
      tab.classList.toggle('is-active', tab.getAttribute('data-tab-filter') === nextFilter);
    });
    renderAll();
  }

  function getFilteredOrders() {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const group = STAGE_META[o.erpStage]?.group || 'LAB';
      if (activeFilter === 'ISSUES') {
        const sla = computeSlaStatus(o);
        if (group !== 'ISSUES' && !sla.isBreach) return false;
      } else if (activeFilter !== 'ALL' && activeFilter !== 'LEADS' && group !== activeFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        o.orderId,
        o.invoiceNumber,
        o.paymentId,
        o.awbNumber,
        o.courierPartner,
        o.customer?.name,
        o.customer?.phone,
        o.customer?.pincode,
        o.customer?.city,
        o.itemsSummary
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderKpis() {
    const activeOrders = orders.filter((o) => o.erpStage !== 'CANCELLED');
    const labCount = orders.filter((o) => STAGE_META[o.erpStage]?.group === 'LAB').length;
    const dispCount = orders.filter((o) => STAGE_META[o.erpStage]?.group === 'DISPATCH').length;
    const transitCount = orders.filter((o) => o.erpStage === 'IN_TRANSIT').length;
    const delivCount = orders.filter((o) => o.erpStage === 'DELIVERED').length;
    const issuesOrSlaCount = orders.filter(
      (o) => STAGE_META[o.erpStage]?.group === 'ISSUES' || computeSlaStatus(o).isBreach
    ).length;

    const gross = activeOrders.reduce((s, o) => s + Number(o.grandTotal || 0), 0);
    const collected = activeOrders.reduce((s, o) => s + Number(o.payNow || 0), 0);
    const breakageCount = orders.filter((o) => o.issueType === 'TRANSIT_BREAKAGE_P3').length;
    const shippedTotal = transitCount + delivCount + breakageCount;
    const dmgPct = shippedTotal > 0 ? ((breakageCount / shippedTotal) * 100).toFixed(1) : '0.0';
    const isAdmin = currentRole === 'ADMIN';

    $('kpiTotalOrders').textContent = `${activeOrders.length} / 50`;
    $('kpiTotalRevenue').textContent = isAdmin ? `₹${gross.toLocaleString('en-IN')}` : 'Prepaid';
    $('kpiPilotBar').style.inlineSize = `${Math.min(100, (activeOrders.length / 50) * 100)}%`;

    $('kpiLabCount').textContent = String(labCount);
    $('kpiDispatchCount').textContent = String(dispCount);
    $('kpiTransitCount').textContent = String(transitCount);
    $('kpiDeliveredCount').textContent = String(delivCount);
    $('kpiCollectedNow').textContent = isAdmin ? `₹${collected.toLocaleString('en-IN')} Paid` : `${delivCount} Closed`;
    $('kpiDamageRate').textContent = `${dmgPct}% Breakage`;

    $('kpiIssuesCount').textContent = String(issuesOrSlaCount);
    $('kpiIssuesSub').textContent = issuesOrSlaCount > 0 ? 'Hold / >48h SLA' : 'All Clear';
    $('kpiIssuesCard')?.classList.toggle('has-alert', issuesOrSlaCount > 0);

    $('tabCountAll').textContent = String(orders.length);
    $('tabCountLab').textContent = String(labCount);
    $('tabCountDispatch').textContent = String(dispCount);
    $('tabCountTransit').textContent = String(transitCount);
    $('tabCountDelivered').textContent = String(delivCount);
    $('tabCountIssues').textContent = String(issuesOrSlaCount);
    $('tabCountLeads').textContent = String(leads.length);
  }

  function renderSpecBadges(o) {
    const badges = [];
    if (o.giftWrap) badges.push(`<span class="spec-tag is-addon">🎁 Gift Wrap</span>`);
    if (o.extraStrips) badges.push(`<span class="spec-tag is-addon">🧲 +8 3M Strips</span>`);

    for (const it of o.items || []) {
      if (it.requiresGorakhpurLab) {
        badges.push(`<span class="spec-tag is-gorakhpur">🏭 Gorakhpur 12×18+</span>`);
      }
      if (it.freePhotoRepair) {
        badges.push(`<span class="spec-tag is-repair">✨ Photo Repair</span>`);
      }
      if (it.orientation) {
        badges.push(`<span class="spec-tag">${it.orientation === 'landscape' ? '↔ Landscape' : '↕ Portrait'}</span>`);
      }
      if (it.colorFilter && it.colorFilter !== 'none' && FILTER_NAME_MAP[it.colorFilter]) {
        badges.push(`<span class="spec-tag is-repair">${escapeHtml(FILTER_NAME_MAP[it.colorFilter])}</span>`);
      }
      if (it.paperFinish && !String(it.paperFinish).includes('Matte')) {
        badges.push(`<span class="spec-tag">${escapeHtml(it.paperFinish)}</span>`);
      }
    }
    return badges.length ? `<div class="badge-row">${badges.join('')}</div>` : '';
  }

  function renderPhotoChips(o) {
    if (o.printsPurgedAt) {
      return `<span class="photo-chip is-muted">🔒 Purged 14d</span>`;
    }
    const allPhotos = (o.items || []).flatMap((it) => it.uploadedPhotos || []).filter((p) => p && p.url);
    const expected = o.expectedPhotoCount || 1;
    const missing = Math.max(0, expected - allPhotos.length);
    const chips = allPhotos.map(
      (p, idx) =>
        `<a href="${escapeHtml(p.url)}" download="${escapeHtml(p.name || `${o.orderId}-${idx + 1}.jpg`)}" target="_blank" rel="noopener" class="photo-chip">⬇ Photo #${p.slotNumber || idx + 1}</a>`
    );

    if (missing > 0) {
      const label = allPhotos.length === 0 ? `💬 Ask ${expected} Photo${expected > 1 ? 's' : ''}` : `⚠ ${missing}/${expected} Pending · 💬 Ask`;
      chips.push(
        `<a href="${buildCustomerWaUrl(o, 'request_photo')}" target="_blank" rel="noopener" class="photo-chip ${allPhotos.length === 0 ? '' : 'is-missing'}">${label}</a>`
      );
    }
    if (o.proofPhotoUrl) {
      chips.push(`<a href="${escapeHtml(o.proofPhotoUrl)}" target="_blank" rel="noopener" class="photo-chip is-proof">✓ QC Proof</a>`);
    }
    return chips.join('');
  }

  function renderProgressSegments(o) {
    const dots = ALL_STEP_KEYS.map((key, idx) => {
      const done = Boolean(o.checklist?.[key]?.done);
      const cls = done ? (idx < 4 ? 'seg-dot done-lab' : 'seg-dot done-pack') : 'seg-dot';
      return `<span class="${cls}"></span>`;
    }).join('');
    return `
      <div class="seg-meter" aria-hidden="true">${dots}</div>
      <span class="row-sub">Lab ${o.labDoneCount}/4 · Pack ${o.packDoneCount}/4</span>
    `;
  }

  function renderLeadsTable() {
    const ordersTable = $('ordersTable');
    const leadsTable = $('leadsTable');
    const emptyEl = $('emptyQueueState');
    const tbody = $('leadsTableBody');
    ordersTable.hidden = true;

    const q = searchQuery.trim().toLowerCase();
    const filteredLeads = leads.filter((l) => {
      if (!q) return true;
      return [l.leadRef, l.name, l.phone, l.pincode, l.city, l.itemsSummary].join(' ').toLowerCase().includes(q);
    });

    if (!filteredLeads.length) {
      leadsTable.hidden = true;
      emptyEl.hidden = false;
      $('emptyQueueTitle').textContent = 'No abandoned checkouts right now';
      $('emptyQueueHint').textContent = 'Visitors who fill Name & WhatsApp before Razorpay drop-off appear here automatically.';
      return;
    }

    leadsTable.hidden = false;
    emptyEl.hidden = true;

    tbody.innerHTML = filteredLeads
      .map((l) => {
        const msg = `Hi ${l.name}! Rajesh from Darpan Color Lab here. Saw you were customizing ${l.itemsSummary} (Rs.${Number(l.amount || 0).toLocaleString('en-IN')}). Need help with photo upload or sizing? Reply here and we can process it directly!`;
        const waUrl = `https://wa.me/91${escapeHtml(l.phone)}?text=${encodeURIComponent(msg)}`;
        return `
          <tr>
            <th scope="row">
              <strong class="mono-id">${escapeHtml(l.leadRef)}</strong>
              <span class="row-sub">${escapeHtml(l.createdAt)}</span>
            </th>
            <td>
              <strong>${escapeHtml(l.name)}</strong>
              <span class="row-sub">📱 ${escapeHtml(l.phone)}</span>
            </td>
            <td>
              <strong>${escapeHtml(l.city || 'India')}${l.state ? `, ${escapeHtml(l.state)}` : ''}</strong>
              <span class="row-sub mono-id">${escapeHtml(l.pincode)}</span>
            </td>
            <td>
              <strong>${escapeHtml(l.itemsSummary)}</strong>
              <span class="channel-chip">${escapeHtml(l.attributionChannel || 'DIRECT')}</span>
            </td>
            <td><strong>₹${Number(l.amount || 0).toLocaleString('en-IN')}</strong></td>
            <td>
              <span class="stage-badge ${l.status === 'CONTACTED' ? 'stage-IN_LAB' : 'stage-NEW_ORDER'}">${escapeHtml(l.status)}</span>
            </td>
            <td>
              <div class="next-cell-actions">
                <a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-wa btn-xs" data-contact-lead="${escapeHtml(l.leadRef)}">💬 Recover</a>
                <button type="button" class="btn btn-ghost btn-xs" data-dismiss-lead="${escapeHtml(l.leadRef)}">Dismiss</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderTable() {
    if (activeFilter === 'LEADS') {
      renderLeadsTable();
      return;
    }

    $('leadsTable').hidden = true;
    const tbody = $('ordersTableBody');
    const emptyEl = $('emptyQueueState');
    const tableEl = $('ordersTable');
    const filtered = getFilteredOrders();

    if (!filtered.length) {
      tbody.innerHTML = '';
      tableEl.hidden = true;
      emptyEl.hidden = false;
      $('emptyQueueTitle').textContent = 'No orders in this station';
      $('emptyQueueHint').textContent = 'Switch station tabs above or log a new order.';
      return;
    }

    tableEl.hidden = false;
    emptyEl.hidden = true;
    const isAdmin = currentRole === 'ADMIN';

    tbody.innerHTML = filtered
      .map((o) => {
        const meta = STAGE_META[o.erpStage] || STAGE_META.NEW_ORDER;
        const sla = computeSlaStatus(o);
        const nextKey = o.nextStep?.key || 'completed';
        const btnText = SHORT_BTN_LABELS[nextKey] || 'Open →';

        const isLabStep = LAB_STEPS.some((s) => s.key === nextKey);
        const isPackStep = PACK_STEPS.some((s) => s.key === nextKey);
        const roleCanQuickTick =
          isAdmin || (currentRole === 'LAB' && isLabStep) || (currentRole === 'DISPATCH' && (isPackStep || nextKey === 'mark_delivered'));

        const isDirectTick =
          roleCanQuickTick &&
          ALL_STEP_KEYS.includes(nextKey) &&
          !o.nextStep?.requiresAwb &&
          o.erpStage !== 'ISSUE_HOLD' &&
          o.erpStage !== 'CANCELLED';

        let quickBtnHtml = '';
        if (isDirectTick) {
          quickBtnHtml = `<button type="button" class="btn btn-dark btn-xs" data-quick-step="${escapeHtml(nextKey)}" data-order-id="${escapeHtml(o.orderId)}">${escapeHtml(btnText)}</button>`;
        } else if (nextKey === 'mark_delivered' && roleCanQuickTick) {
          quickBtnHtml = `<button type="button" class="btn btn-dark btn-xs" data-quick-deliver="${escapeHtml(o.orderId)}">✓ Delivered</button>`;
        } else if (nextKey !== 'completed' && nextKey !== 'cancelled') {
          quickBtnHtml = `<button type="button" class="btn btn-dark btn-xs" data-open-drawer="${escapeHtml(o.orderId)}">${escapeHtml(btnText)}</button>`;
        }

        const courierLine = o.awbNumber
          ? `<strong>${escapeHtml(o.courierPartner || 'Courier')}</strong><span class="row-sub">AWB: <a href="${escapeHtml(o.trackingUrl || '#')}" target="_blank" rel="noopener" class="mono-id">${escapeHtml(o.awbNumber)}</a></span>`
          : `<strong>${escapeHtml(o.boxDimension || 'Box B')}</strong><span class="row-sub">${escapeHtml(o.chargeableKg || 1.8)} kg · ${escapeHtml(o.recommendedCourier || 'Delhivery')}</span>`;

        const waPhone = String(o.customer?.phone || '').replace(/\D/g, '').slice(-10);
        const priceSpan = isAdmin ? ` · ₹${Number(o.grandTotal || 0).toLocaleString('en-IN')}` : '';

        return `
          <tr data-row-order="${escapeHtml(o.orderId)}">
            <th scope="row">
              <div style="display:flex; align-items:center; gap:0.35rem;">
                <button type="button" class="row-id-btn" data-open-drawer="${escapeHtml(o.orderId)}">${escapeHtml(o.orderId)}</button>
                <button type="button" class="icon-chip" data-copy-id="${escapeHtml(o.orderId)}" aria-label="Copy ${escapeHtml(o.orderId)}">Copy</button>
              </div>
              <span class="row-sub">${escapeHtml(o.createdAt)}${priceSpan}</span>
              <div class="badge-row">
                <span class="sla-chip ${sla.cls}">${escapeHtml(sla.text)}</span>
                <span class="channel-chip">${escapeHtml(o.attributionChannel || 'DIRECT')}${o.creatorCode ? ` · ${escapeHtml(o.creatorCode)}` : ''}</span>
              </div>
            </th>
            <td>
              <strong>${escapeHtml(o.customer?.name || 'Customer')}</strong>
              <span class="row-sub">${escapeHtml(o.customer?.city || '')}, ${escapeHtml(o.customer?.state || '')} · <strong class="mono-id">${escapeHtml(o.customer?.pincode || '')}</strong></span>
              <span class="row-sub"><a href="https://wa.me/91${escapeHtml(waPhone)}" target="_blank" rel="noopener">📱 ${escapeHtml(o.customer?.phone || '')}</a></span>
            </td>
            <td>
              <strong>${escapeHtml(o.itemsSummary || (o.items?.[0]?.title ?? 'Custom Frame'))}</strong>
              ${renderSpecBadges(o)}
              <div>${renderPhotoChips(o)}</div>
            </td>
            <td>${renderProgressSegments(o)}</td>
            <td>
              <span class="stage-badge stage-${escapeHtml(o.erpStage)}">${escapeHtml(meta.label)}</span>
              ${o.issueType && o.erpStage === 'ISSUE_HOLD' ? `<span class="row-sub" style="color:var(--crimson); font-weight:600;">${escapeHtml(ISSUE_LABELS[o.issueType] || o.issueType)}</span>` : ''}
            </td>
            <td>
              ${courierLine}
              <div class="doc-chip-row">
                <button type="button" class="icon-chip" data-print-slip="${escapeHtml(o.orderId)}">🖨 4"×6"</button>
                <button type="button" class="icon-chip" data-print-gst="${escapeHtml(o.orderId)}">🧾 GST</button>
              </div>
            </td>
            <td>
              <span class="row-sub" style="margin-block-end:0.25rem; font-weight:600; color:var(--ink-secondary);">${escapeHtml(o.nextStep?.label || 'Done')}</span>
              <div class="next-cell-actions">
                ${quickBtnHtml}
                <button type="button" class="btn btn-outline btn-xs" data-open-drawer="${escapeHtml(o.orderId)}">Manage</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderKpis();
    renderTable();
  }

  function openDrawer(orderId, focusAwb = false) {
    const order = orders.find((o) => o.orderId === orderId);
    if (!order) return;
    activeDrawerOrderId = orderId;
    renderDrawer(order);
    const dialog = $('orderDrawer');
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    if (focusAwb) {
      setTimeout(() => $('drawerAwbInput')?.focus(), 60);
    }
  }

  function renderDrawer(o) {
    const meta = STAGE_META[o.erpStage] || STAGE_META.NEW_ORDER;
    const sla = computeSlaStatus(o);
    const isAdmin = currentRole === 'ADMIN';

    $('drawerOrderIdTitle').textContent = o.orderId;
    const badge = $('drawerStageBadge');
    badge.className = `stage-badge stage-${o.erpStage}`;
    badge.textContent = meta.label;

    const slaEl = $('drawerSlaBadge');
    slaEl.className = `sla-chip ${sla.cls}`;
    slaEl.textContent = sla.text;

    const payText = isAdmin
      ? `Paid ₹${Number(o.grandTotal || 0).toLocaleString('en-IN')} (${o.paymentId || 'PREPAID'})`
      : `Prepaid (${o.paymentId || 'VERIFIED'})`;
    $('drawerMetaLine').textContent = `${o.createdAt} · ${payText} · Inv ${o.invoiceNumber || o.orderId}`;

    // Add-ons Alert Banner for Golden & Tinku
    const addonBanner = $('drawerAddonBanner');
    const addonAlerts = [];
    if (o.giftWrap) addonAlerts.push('🎁 PACK WITH GIFT WRAP + PRINTED NOTE');
    if (o.extraStrips) addonAlerts.push('🧲 INCLUDE EXTRA 8-PACK 3M STRIPS');
    if ((o.items || []).some((it) => it.requiresGorakhpurLab)) {
      addonAlerts.push('🏭 ORDER 12×18+ PRINT FROM GORAKHPUR LAB');
    }
    if (addonAlerts.length) {
      addonBanner.hidden = false;
      addonBanner.textContent = addonAlerts.join('  ·  ');
    } else {
      addonBanner.hidden = true;
    }

    // 5-Node Stepper
    const nodes = [
      { title: '1. Paid', done: true, sub: formatShortTime(o.createdAtIso) || 'Verified' },
      { title: '2. Tinku 4/4', done: o.labDoneCount === 4, active: o.labDoneCount < 4 && o.erpStage !== 'CANCELLED', sub: o.labCompletedAt ? formatShortTime(o.labCompletedAt) : `${o.labDoneCount}/4 done` },
      { title: '3. Golden', done: o.packDoneCount >= 3, active: o.labDoneCount === 4 && o.packDoneCount < 3, sub: o.awbNumber ? `AWB ${o.awbNumber}` : `${o.packDoneCount}/4 done` },
      { title: '4. Transit', done: Boolean(o.shippedAt), active: o.erpStage === 'IN_TRANSIT', sub: o.shippedAt ? formatShortTime(o.shippedAt) : 'Pending' },
      { title: '5. Delivered', done: Boolean(o.deliveredAt), active: false, sub: o.deliveredAt ? formatShortTime(o.deliveredAt) : 'Pending' }
    ];
    $('drawerStepper').innerHTML = nodes
      .map(
        (n) => `
        <li class="step-node${n.done ? ' is-done' : n.active ? ' is-current' : ''}">
          <strong>${escapeHtml(n.title)}</strong>
          <span>${escapeHtml(n.sub)}</span>
        </li>`
      )
      .join('');

    // Next Dependency Callout
    const nextBar = $('drawerNextBar');
    const waBtn = $('drawerContextWaBtn');
    const advBtn = $('drawerPrimaryAdvanceBtn');
    nextBar.className = 'next-action-bar';
    if (o.erpStage === 'ISSUE_HOLD' || o.erpStage === 'CANCELLED') nextBar.classList.add('is-hold');
    else if (o.erpStage === 'DELIVERED') nextBar.classList.add('is-complete');

    $('drawerNextOwner').textContent = o.nextStep?.owner || 'Station';
    $('drawerNextLabel').textContent = `Next: ${o.nextStep?.label || 'Completed'}`;

    const nextKey = o.nextStep?.key || 'completed';
    const missingPhotos = (o.expectedPhotoCount || 1) > (o.realUploadedCount || 0);

    if (missingPhotos && o.labDoneCount === 0) {
      waBtn.hidden = false;
      waBtn.href = buildCustomerWaUrl(o, 'request_photo');
      waBtn.textContent = '💬 Ask Missing Photo';
    } else if (nextKey === 'lab_framed' || nextKey === 'lab_proof_ok') {
      waBtn.hidden = false;
      waBtn.href = buildCustomerWaUrl(o, 'send_proof');
      waBtn.textContent = '💬 Send Proof';
    } else if (nextKey === 'pack_dispatched' || nextKey === 'mark_delivered') {
      waBtn.hidden = false;
      waBtn.href = buildCustomerWaUrl(o, 'send_tracking');
      waBtn.textContent = '💬 Send Tracking';
    } else if (nextKey === 'wall_nudge' || o.erpStage === 'DELIVERED') {
      waBtn.hidden = false;
      waBtn.href = buildCustomerWaUrl(o, 'wall_nudge');
      waBtn.textContent = '💬 ₹100 Wall Nudge';
    } else {
      waBtn.hidden = true;
    }

    const isLabStep = LAB_STEPS.some((s) => s.key === nextKey);
    const isPackStep = PACK_STEPS.some((s) => s.key === nextKey);
    const canAdvanceRole =
      isAdmin ||
      (currentRole === 'LAB' && isLabStep) ||
      (currentRole === 'DISPATCH' && (isPackStep || nextKey === 'mark_delivered'));

    if (nextKey === 'completed' || nextKey === 'cancelled' || !canAdvanceRole) {
      advBtn.hidden = true;
    } else if (nextKey === 'resolve_issue') {
      advBtn.hidden = false;
      advBtn.textContent = 'Open Issue Controls ↓';
    } else {
      advBtn.hidden = false;
      advBtn.textContent = SHORT_BTN_LABELS[nextKey] || 'Complete Step →';
    }

    // Customer & Recipe Box (shows orientation, finish, filter, repair, crop zoom/pan)
    $('drawerCustomerBox').innerHTML = `
      <strong>${escapeHtml(o.customer?.name || '')}</strong>
      <span class="row-sub">📱 ${escapeHtml(o.customer?.phone || '')}${o.customer?.email ? ` · ${escapeHtml(o.customer.email)}` : ''}</span>
      <span class="row-sub" style="margin-block-start:0.3rem; color:var(--ink);">${escapeHtml(o.customer?.address || '')}, ${escapeHtml(o.customer?.city || '')}, ${escapeHtml(o.customer?.state || '')} - <strong class="mono-id">${escapeHtml(o.customer?.pincode || '')}</strong></span>
      <span class="row-sub" style="margin-block-start:0.3rem;">Box: <strong>${escapeHtml(o.boxDimension || 'Standard')}</strong> · Slab: <strong>${escapeHtml(o.chargeableKg || 1.8)} kg</strong></span>
    `;

    $('drawerItemsBox').innerHTML = (o.items || [])
      .map((it) => {
        const photos = (it.uploadedPhotos || []).filter((p) => p && p.url);
        const exp = it.expectedPhotoCount || 1;
        const missing = Math.max(0, exp - photos.length);
        const filterCss = FILTER_CSS_MAP[it.colorFilter] || 'none';
        const orientLabel = it.orientation === 'landscape' ? '↔ Landscape' : '↕ Portrait';
        const finishLabel = it.paperFinish || 'Anti-Glare Matte Lustre';
        const filterLabel = FILTER_NAME_MAP[it.colorFilter] ? ` · ${FILTER_NAME_MAP[it.colorFilter]}` : '';
        const repairLabel = it.freePhotoRepair ? ' · ✨ Free Photo Repair' : '';

        let thumbsHtml = '';
        if (o.printsPurgedAt) {
          thumbsHtml = `<span class="photo-chip is-muted">🔒 Cloud Print Files Purged</span>`;
        } else {
          const cards = photos.map((p, idx) => {
            const zoom = Number(p.zoom || 100);
            const posX = Number(p.posX ?? 50);
            const posY = Number(p.posY ?? 50);
            const cropNote = zoom !== 100 || posX !== 50 || posY !== 50 ? ` (${zoom}% crop)` : '';
            return `
              <a href="${escapeHtml(p.url)}" download="${escapeHtml(p.name || `${o.orderId}-${idx + 1}.jpg`)}" target="_blank" rel="noopener" class="print-file-card">
                <span class="crop-thumb-frame">
                  <img src="${escapeHtml(p.url)}" alt="Print ${idx + 1}" style="filter:${filterCss}; transform:scale(${zoom / 100}); object-position:${posX}% ${posY}%; transform-origin:${posX}% ${posY}%;" loading="lazy">
                </span>
                <span>⬇ Slot #${p.slotNumber || idx + 1}${escapeHtml(cropNote)}</span>
              </a>
            `;
          });
          if (missing > 0) {
            cards.push(
              `<a href="${buildCustomerWaUrl(o, 'request_photo')}" target="_blank" rel="noopener" class="photo-chip is-missing">⚠ ${missing}/${exp} Missing · 💬 Ask Customer</a>`
            );
          }
          thumbsHtml = `<div class="print-thumb-row">${cards.join('')}</div>`;
        }

        return `
          <div style="margin-block-end:0.5rem;">
            <strong>${escapeHtml(it.qty || 1)}× ${escapeHtml(it.title || 'Custom Frame')}</strong>
            <span class="row-sub">${escapeHtml(it.mouldingName || '')} · ${escapeHtml(it.mountStyle || 'museum')} · <strong>${escapeHtml(orientLabel)}</strong></span>
            <span class="row-sub">${escapeHtml(finishLabel)}${escapeHtml(filterLabel)}${escapeHtml(repairLabel)} · ${escapeHtml(it.dpi || o.avgDpi || 300)} DPI</span>
            ${it.captionTitle ? `<span class="row-sub">Caption: "${escapeHtml(it.captionTitle)}"</span>` : ''}
            ${thumbsHtml}
          </div>
        `;
      })
      .join('');

    // Gate 1: Tinku Lab Checklist + Pre-Pack Proof Photo Bar
    const labCounter = $('drawerLabCounter');
    labCounter.textContent = `${o.labDoneCount} / 4`;
    labCounter.classList.toggle('is-done', o.labDoneCount === 4);

    const labRoleLocked = currentRole === 'DISPATCH';
    $('drawerLabChecklist').innerHTML = LAB_STEPS.map((step, idx) => {
      const entry = o.checklist?.[step.key];
      const isDone = Boolean(entry?.done);
      const prevDone = idx === 0 ? true : Boolean(o.checklist?.[LAB_STEPS[idx - 1].key]?.done);
      const nextDone =
        idx < 3
          ? Boolean(o.checklist?.[LAB_STEPS[idx + 1].key]?.done)
          : Boolean(o.checklist?.[PACK_STEPS[0].key]?.done);
      const isLocked =
        labRoleLocked ||
        (!isDone && !prevDone) ||
        (isDone && nextDone) ||
        o.erpStage === 'ISSUE_HOLD' ||
        o.erpStage === 'CANCELLED' ||
        Boolean(o.deliveredAt);
      const isNext = !isDone && prevDone && !labRoleLocked && o.erpStage !== 'ISSUE_HOLD' && o.erpStage !== 'CANCELLED';

      return `
        <li class="check-row${isDone ? ' is-done' : isNext ? ' is-next' : isLocked ? ' is-locked' : ''}">
          <div class="check-left">
            <input type="checkbox" id="chk_${step.key}" data-step-toggle="${step.key}" ${isDone ? 'checked' : ''} ${isLocked ? 'disabled' : ''}>
            <label for="chk_${step.key}">${escapeHtml(step.label)}</label>
          </div>
          <span class="check-stamp">${isDone ? `${escapeHtml(entry.by || 'Tinku')} · ${escapeHtml(formatShortTime(entry.at))}` : isNext ? 'Next up' : ''}</span>
        </li>
      `;
    }).join('');

    const proofBar = document.querySelector('.qc-proof-bar');
    const proofViewLink = $('drawerViewProofLink');
    const proofUploadLabel = $('drawerProofUploadLabel');
    const proofStatusBox = $('drawerProofStatusBox');
    if (o.proofPhotoUrl) {
      proofBar?.classList.add('has-proof');
      proofViewLink.hidden = false;
      proofViewLink.href = o.proofPhotoUrl;
      proofStatusBox.innerHTML = `<strong style="color:var(--emerald);">✓ Pre-Pack QC Frame Photo Saved</strong><span class="field-hint">Verified scratch-free before handover to Golden</span>`;
      proofUploadLabel.textContent = '📷 Replace';
    } else {
      proofBar?.classList.remove('has-proof');
      proofViewLink.hidden = true;
      proofStatusBox.innerHTML = `<strong>Pre-Pack QC Frame Photo</strong><span class="field-hint">Snap finished frame before handover to Golden</span>`;
      proofUploadLabel.textContent = '📷 Attach Proof';
    }
    proofUploadLabel.hidden = currentRole === 'DISPATCH';

    // Gate 2: Golden Pack & Delivery Checklist
    const labComplete = o.labDoneCount === 4;
    $('drawerPackLockNotice').hidden = labComplete;
    const packCounter = $('drawerPackCounter');
    packCounter.textContent = `${o.packDoneCount} / 4`;
    packCounter.classList.toggle('is-done', o.packDoneCount === 4);

    const courierSel = $('drawerCourierSelect');
    const recCourier = o.courierPartner || (String(o.recommendedCourier || '').includes('Blue') ? 'Blue Dart' : 'Delhivery');
    if (Array.from(courierSel.options).some((opt) => opt.value === recCourier)) {
      courierSel.value = recCourier;
    }
    $('drawerWeightInput').value = o.actualWeightKg ?? '';
    $('drawerSlabHint').textContent = `Slab max: ${o.chargeableKg || 2.0} kg${o.actualWeightKg && o.chargeableKg && o.actualWeightKg > o.chargeableKg ? ' · ⚠ Over slab' : ''}`;
    $('drawerAwbInput').value = o.awbNumber || '';
    $('drawerAwbError').hidden = true;

    const trackLink = $('drawerTrackLink');
    if (o.awbNumber && o.trackingUrl) {
      trackLink.hidden = false;
      trackLink.href = o.trackingUrl;
    } else {
      trackLink.hidden = true;
    }

    const packRoleLocked = currentRole === 'LAB';
    $('drawerPackChecklist').innerHTML = PACK_STEPS.map((step, idx) => {
      const entry = o.checklist?.[step.key];
      const isDone = Boolean(entry?.done);
      const prevDone = idx === 0 ? labComplete : Boolean(o.checklist?.[PACK_STEPS[idx - 1].key]?.done);
      const nextDone = idx < 3 ? Boolean(o.checklist?.[PACK_STEPS[idx + 1].key]?.done) : Boolean(o.deliveredAt);
      const isLocked =
        packRoleLocked ||
        (!isDone && !prevDone) ||
        (isDone && nextDone) ||
        o.erpStage === 'ISSUE_HOLD' ||
        o.erpStage === 'CANCELLED' ||
        Boolean(o.deliveredAt);
      const isNext = !isDone && prevDone && !packRoleLocked && o.erpStage !== 'ISSUE_HOLD' && o.erpStage !== 'CANCELLED';

      return `
        <li class="check-row${isDone ? ' is-done' : isNext ? ' is-next' : isLocked ? ' is-locked' : ''}">
          <div class="check-left">
            <input type="checkbox" id="chk_${step.key}" data-step-toggle="${step.key}" ${isDone ? 'checked' : ''} ${isLocked ? 'disabled' : ''}>
            <label for="chk_${step.key}">${escapeHtml(step.label)}</label>
          </div>
          <span class="check-stamp">${isDone ? `${escapeHtml(entry.by || 'Golden')} · ${escapeHtml(formatShortTime(entry.at))}` : isNext ? 'Next up' : ''}</span>
        </li>
      `;
    }).join('');

    // Gate 3: Closure & Exceptions
    const delivStamp = $('drawerDeliveryTimestamp');
    delivStamp.textContent = o.deliveredAt ? `Delivered ${formatShortTime(o.deliveredAt)}` : o.erpStage === 'IN_TRANSIT' ? 'On Road' : 'Not Shipped';
    delivStamp.classList.toggle('is-done', Boolean(o.deliveredAt));

    const closureBox = $('drawerClosureActions');
    if (o.erpStage === 'IN_TRANSIT' && currentRole !== 'LAB') {
      closureBox.innerHTML = `
        <button type="button" class="btn btn-dark btn-sm" id="drawerMarkDeliveredBtn">✓ Confirm Customer Delivery</button>
        <a href="${buildCustomerWaUrl(o, 'send_tracking')}" target="_blank" rel="noopener" class="btn btn-wa btn-sm">💬 WhatsApp Tracking</a>
      `;
    } else if (o.erpStage === 'DELIVERED') {
      closureBox.innerHTML = `
        <a href="${buildCustomerWaUrl(o, 'wall_nudge')}" target="_blank" rel="noopener" class="btn btn-wa btn-sm" id="drawerWallNudgeLink">💬 Send ₹100 Wall-Shot Nudge${o.wallNudgeSentAt ? ' (Sent ✓)' : ''}</a>
      `;
    } else {
      closureBox.innerHTML = `<span class="field-hint">Delivery confirmation unlocks automatically once Step 8 (Courier Handoff) is checked.</span>`;
    }

    if (o.issueType) $('issueTypeSelect').value = o.issueType;
    $('issueNotesInput').value = o.issueNotes || '';
    $('internalNotesInput').value = o.internalNotes || '';
    $('triggerReprintBtn').hidden = o.erpStage !== 'ISSUE_HOLD';
    $('resumeIssueBtn').hidden = o.erpStage !== 'ISSUE_HOLD';
    if (o.erpStage === 'ISSUE_HOLD') {
      $('drawerIssueDetails').open = true;
    }

    const purgeBtn = $('purgePhotosBtn');
    purgeBtn.hidden = !isAdmin;
    purgeBtn.disabled = Boolean(o.printsPurgedAt);
    purgeBtn.textContent = o.printsPurgedAt ? '🔒 Photos Already Purged' : '🔒 Purge Cloud Photos (14d Rule)';

    const logs = Array.isArray(o.activityLog) ? o.activityLog : [];
    $('drawerLogCount').textContent = String(logs.length);
    $('drawerAuditList').innerHTML = logs.length
      ? logs
          .map(
            (l) => `
          <li>
            <strong>${escapeHtml(l.text || '')}</strong>
            <span class="audit-meta">${escapeHtml(l.by || 'System')} · ${escapeHtml(formatShortTime(l.at))}</span>
          </li>`
          )
          .join('')
      : `<li>No workflow events recorded yet.</li>`;
  }

  function buildSingleThermalSlipHtml(o, addBreak = false) {
    const addons = [
      o.giftWrap ? '🎁 GIFT WRAP + NOTE' : '',
      o.extraStrips ? '🧲 +8 EXTRA 3M STRIPS' : ''
    ].filter(Boolean);

    return `
      <article class="thermal-card${addBreak ? ' page-break' : ''}">
        <div class="ps-top">
          <span class="ps-brand">DARPAN COLOR LAB</span>
          <span class="ps-pay">${o.payOnDelivery > 0 ? `COD ₹${o.payOnDelivery}` : 'PREPAID'}</span>
        </div>
        <div class="ps-order-id">${escapeHtml(o.orderId)}</div>
        <div class="ps-section">
          <div class="ps-cap">Deliver To</div>
          <div style="font-size:10.5pt; font-weight:800; margin-top:0.8mm;">${escapeHtml(o.customer?.name || '')}</div>
          <div>Ph: <strong>+91 ${escapeHtml(o.customer?.phone || '')}</strong></div>
          <div style="margin-top:0.8mm;">${escapeHtml(o.customer?.address || '')}</div>
          <div>${escapeHtml(o.customer?.city || '')}, ${escapeHtml(o.customer?.state || '')}</div>
          <div class="ps-pin">PIN: ${escapeHtml(o.customer?.pincode || '')}</div>
        </div>
        <div class="ps-section">
          <div class="ps-cap">Courier &amp; Box Spec</div>
          <div>Courier: <strong>${escapeHtml(o.courierPartner || o.recommendedCourier || 'Delhivery')}</strong></div>
          <div>AWB: <strong style="font-family:monospace;">${escapeHtml(o.awbNumber || '____________________')}</strong></div>
          <div>Box: ${escapeHtml(o.boxDimension || 'Box B')} · Wt: <strong>${escapeHtml(o.actualWeightKg || o.chargeableKg || 1.8)} kg</strong></div>
        </div>
        <div class="ps-section" style="border-bottom:none; margin-bottom:0; padding-bottom:0;">
          <div class="ps-cap">Pack Contents (${escapeHtml(o.createdAt)})</div>
          <div><strong>${escapeHtml(o.itemsSummary || 'Custom Archival Frame')}</strong></div>
          ${addons.length ? `<div class="ps-addons">${escapeHtml(addons.join(' · '))}</div>` : ''}
          <div style="font-size:7.5pt; margin-top:1.5mm;">From: Darpan Color Lab, Jangaliya More, Main Rd, Gopalganj, Bihar 841428 · +91 81065 11911</div>
          <div class="ps-fragile">FRAGILE · 2MM OPTICAL ACRYLIC · DO NOT BEND</div>
        </div>
      </article>
    `;
  }

  function printDispatchSlips(orderList) {
    if (!orderList.length) {
      showToast('No orders to print', true);
      return;
    }
    const sheet = $('printSlipSheet');
    sheet.innerHTML = orderList
      .map((o, idx) => buildSingleThermalSlipHtml(o, idx < orderList.length - 1))
      .join('');
    window.print();
  }

  // P3 #12: 1-Click GST Tax Invoice Generator (CGST 9% + SGST 9% Intra-Bihar vs IGST 18% Inter-State)
  function printGstInvoice(orderId) {
    const o = orders.find((x) => x.orderId === orderId);
    if (!o) return;
    const total = Number(o.grandTotal || 0);
    const taxable = total / 1.18;
    const totalGst = total - taxable;
    const pin = String(o.customer?.pincode || '');
    const stateStr = String(o.customer?.state || '').toLowerCase();
    const isIntraBihar = stateStr === 'bihar' || /^8[0-5]/.test(pin);

    const taxRowsHtml = isIntraBihar
      ? `
        <tr><td>CGST (9%)</td><td style="text-align:right;">₹${(totalGst / 2).toFixed(2)}</td></tr>
        <tr><td>SGST (9%)</td><td style="text-align:right;">₹${(totalGst / 2).toFixed(2)}</td></tr>
      `
      : `<tr><td>IGST (18%)</td><td style="text-align:right;">₹${totalGst.toFixed(2)}</td></tr>`;

    const sheet = $('printSlipSheet');
    sheet.innerHTML = `
      <article class="gst-invoice-box">
        <div class="gst-head">
          <div>
            <strong style="font-size:13pt;">DARPAN COLOR LAB</strong><br>
            <span>Jangaliya More, Main Road, Gopalganj, Bihar - 841428</span><br>
            <span>Phone: +91 81065 11911 · State: Bihar (Code: 10)</span><br>
            <span><strong>GSTIN:</strong> ${escapeHtml(studioGstin || 'Pending Pilot Regular GSTIN Sync')}</span>
          </div>
          <div style="text-align:right;">
            <strong style="font-size:12pt;">TAX INVOICE</strong><br>
            <span>Invoice No: <strong>${escapeHtml(o.invoiceNumber || o.orderId)}</strong></span><br>
            <span>Order Ref: <strong>${escapeHtml(o.orderId)}</strong></span><br>
            <span>Date: ${escapeHtml(o.createdAt)}</span>
          </div>
        </div>

        <div class="gst-grid-2">
          <div>
            <strong>Billed &amp; Shipped To:</strong><br>
            <strong>${escapeHtml(o.customer?.name || '')}</strong><br>
            ${escapeHtml(o.customer?.address || '')}<br>
            ${escapeHtml(o.customer?.city || '')}, ${escapeHtml(o.customer?.state || '')} - <strong>${escapeHtml(o.customer?.pincode || '')}</strong><br>
            Mobile: +91 ${escapeHtml(o.customer?.phone || '')}
          </div>
          <div>
            <strong>Payment &amp; Dispatch Details:</strong><br>
            Payment Status: <strong>PREPAID (${escapeHtml(o.paymentId || 'VERIFIED')})</strong><br>
            Place of Supply: <strong>${escapeHtml(o.customer?.state || 'Bihar')}</strong> (${isIntraBihar ? 'Intra-State CGST+SGST' : 'Inter-State IGST'})<br>
            Courier: ${escapeHtml(o.courierPartner || o.recommendedCourier || 'Surface Courier')}${o.awbNumber ? ` · AWB: ${escapeHtml(o.awbNumber)}` : ''}
          </div>
        </div>

        <table class="gst-table">
          <thead>
            <tr>
              <th>Description of Goods</th>
              <th>HSN</th>
              <th>Qty</th>
              <th>Taxable Value</th>
              <th>GST (18%)</th>
              <th>Total (INR)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${escapeHtml(o.itemsSummary || 'Custom Framed Silver-Halide Photograph')}</strong>
                ${o.creatorCode ? `<br><small>Promo Code Applied: ${escapeHtml(o.creatorCode)}</small>` : ''}
              </td>
              <td>4414</td>
              <td>1</td>
              <td>₹${taxable.toFixed(2)}</td>
              <td>₹${totalGst.toFixed(2)}</td>
              <td><strong>₹${total.toFixed(2)}</strong></td>
            </tr>
          </tbody>
        </table>

        <table class="gst-totals">
          <tbody>
            <tr><td>Taxable Amount</td><td style="text-align:right;">₹${taxable.toFixed(2)}</td></tr>
            ${taxRowsHtml}
            <tr><td>Shipping (6-Layer Armored)</td><td style="text-align:right;">Included</td></tr>
            <tr><td>Grand Total (GST Inclusive)</td><td style="text-align:right;">₹${total.toFixed(2)}</td></tr>
          </tbody>
        </table>

        <div style="margin-top:6mm; font-size:8pt; border-top:1px solid #000; padding-top:2.5mm; display:flex; justify-content:space-between;">
          <span>Computer generated tax invoice · Subject to Gopalganj jurisdiction.</span>
          <strong>For Darpan Color Lab · Authorized Signatory</strong>
        </div>
      </article>
    `;
    window.print();
  }

  async function uploadProofPhoto(file, orderId) {
    const label = $('drawerProofUploadLabel');
    const origText = label.textContent;
    label.textContent = 'Uploading...';
    const contentType = file.type === 'image/jpg' ? 'image/jpeg' : file.type || 'image/jpeg';

    try {
      const signRes = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': currentPin
        },
        body: JSON.stringify({
          mode: 'sign',
          kind: 'proof',
          fileName: `${orderId}-${file.name}`,
          contentType,
          fileSize: file.size
        })
      });
      const signed = await signRes.json();
      if (!signRes.ok || !signed.ok) throw new Error(signed.error || 'Could not sign proof upload');

      const putRes = await fetch(signed.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: file
      });
      if (!putRes.ok) throw new Error('Cloud storage upload failed');

      await mutateWorkflow(orderId, { proofPhotoPath: signed.storagePath }, 'Saved pre-pack QC frame proof');
    } catch (err) {
      showToast(err.message || 'Proof upload failed', true);
    } finally {
      label.textContent = origText;
    }
  }

  function exportShiprocketCsv() {
    const targetList = getFilteredOrders();
    if (!targetList.length) {
      showToast('No orders in current view to export', true);
      return;
    }
    const headers = [
      'Order ID',
      'Invoice No',
      'Order Date',
      'ERP Stage',
      'Customer Name',
      'Phone',
      'Email',
      'Address',
      'City',
      'State',
      'Pincode',
      'Payment Mode',
      'Order Total',
      'Gift Wrap',
      'Extra 3M Strips',
      'Box Dimension',
      'Weight (kg)',
      'Courier Partner',
      'AWB Number',
      'Items Summary',
      'Customer Photo URLs'
    ];
    const rows = targetList.map((o) => {
      const urls = (o.items || [])
        .flatMap((i) => (i.uploadedPhotos || []).map((p) => p.url))
        .filter(Boolean)
        .join(' | ');
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      return [
        o.orderId,
        q(o.invoiceNumber),
        q(o.createdAt),
        o.erpStage,
        q(o.customer?.name),
        o.customer?.phone || '',
        q(o.customer?.email),
        q(o.customer?.address),
        q(o.customer?.city),
        q(o.customer?.state),
        o.customer?.pincode || '',
        o.paymentMode === 'cod' ? 'COD' : 'Prepaid',
        o.grandTotal || 0,
        o.giftWrap ? 'YES' : 'NO',
        o.extraStrips ? 'YES' : 'NO',
        q(o.boxDimension),
        o.actualWeightKg || o.chargeableKg || 1.8,
        q(o.courierPartner || o.recommendedCourier),
        q(o.awbNumber),
        q(o.itemsSummary),
        q(urls)
      ].join(',');
    });
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Darpan_ERP_${activeFilter}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    showToast(`Exported ${targetList.length} order(s) to CSV`);
  }

  function copyText(text, label) {
    navigator.clipboard?.writeText(text).then(
      () => showToast(`Copied ${label}`),
      () => showToast('Copy failed', true)
    );
  }

  function bindEvents() {
    initDialogLightDismissFallback();

    const opSelect = $('activeOperatorSelect');
    if (opSelect) opSelect.value = currentOperator;

    opSelect?.addEventListener('change', () => {
      if (currentRole !== 'ADMIN') return;
      currentOperator = opSelect.value;
      localStorage.setItem(OPERATOR_KEY, currentOperator);
      if (currentOperator.includes('Tinku')) setFilter('LAB');
      else if (currentOperator.includes('Golden')) setFilter('DISPATCH');
      showToast(`Acting as: ${currentOperator}`);
    });

    // Show / hide PIN toggle
    $('togglePinVisBtn')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const input = $('adminPinInput');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.textContent = show ? 'Hide' : 'Show';
    });

    $('adminPinInput')?.addEventListener('input', () => {
      $('adminAuthError').hidden = true;
      $('adminPinInput').removeAttribute('aria-invalid');
    });

    // Login Form
    $('adminPinForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      $('adminAuthError').hidden = true;
      const pinVal = $('adminPinInput').value.trim();
      if (!pinVal) {
        $('adminAuthError').textContent = 'Enter your 6-digit PIN.';
        $('adminAuthError').hidden = false;
        $('adminPinInput').focus();
        return;
      }
      await fetchOrders(pinVal, false);
    });

    // Lock Session
    $('lockSessionBtn')?.addEventListener('click', () => {
      sessionStorage.removeItem(SESSION_PIN_KEY);
      stopAutoSync();
      currentPin = '';
      $('adminPinInput').value = '';
      $('adminDashboard').hidden = true;
      $('topbarControls').hidden = true;
      $('adminLoginBox').hidden = false;
    });

    $('refreshOrdersBtn')?.addEventListener('click', () => {
      if (currentPin) fetchOrders(currentPin, false);
    });

    // Tab visibility auto-refresh
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && currentPin) {
        fetchOrders(currentPin, true);
      }
    });

    // Batch 4x6 Thermal Print (prints current filtered queue, or Ready-to-Pack if on All)
    $('batchPrintSlipsBtn')?.addEventListener('click', () => {
      if (activeFilter === 'LEADS') return;
      const readyOnly = orders.filter((o) => STAGE_META[o.erpStage]?.group === 'DISPATCH');
      const target = activeFilter === 'ALL' && readyOnly.length > 0 ? readyOnly : getFilteredOrders();
      printDispatchSlips(target);
    });

    $('exportCsvBtn')?.addEventListener('click', exportShiprocketCsv);

    // KPI Cards & Filter Pills
    document.querySelectorAll('[data-stage-filter]').forEach((btn) => {
      btn.addEventListener('click', () => setFilter(btn.getAttribute('data-stage-filter') || 'ALL'));
    });
    document.querySelectorAll('[data-tab-filter]').forEach((btn) => {
      btn.addEventListener('click', () => setFilter(btn.getAttribute('data-tab-filter') || 'ALL'));
    });

    // Instant Search + '/' shortcut
    $('queueSearchForm')?.addEventListener('submit', (e) => e.preventDefault());
    $('queueSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      renderTable();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) {
        e.preventDefault();
        $('queueSearchInput')?.focus();
      }
    });

    // Abandoned Leads Recovery Actions
    $('leadsTableBody')?.addEventListener('click', async (e) => {
      const contactLink = e.target.closest('[data-contact-lead]');
      if (contactLink) {
        const leadRef = contactLink.getAttribute('data-contact-lead');
        await fetch('/api/leads', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-admin-pin': currentPin },
          body: JSON.stringify({ leadRef, status: 'CONTACTED' })
        }).catch(() => {});
        fetchOrders(currentPin, true);
        return;
      }

      const dismissBtn = e.target.closest('[data-dismiss-lead]');
      if (dismissBtn) {
        const leadRef = dismissBtn.getAttribute('data-dismiss-lead');
        await fetch('/api/leads', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-admin-pin': currentPin },
          body: JSON.stringify({ leadRef, status: 'DISMISSED' })
        }).catch(() => {});
        leads = leads.filter((l) => l.leadRef !== leadRef);
        renderAll();
        showToast(`Dismissed ${leadRef}`);
      }
    });

    // Delegated Orders Table Actions
    $('ordersTableBody')?.addEventListener('click', async (e) => {
      const copyBtn = e.target.closest('[data-copy-id]');
      if (copyBtn) {
        copyText(copyBtn.getAttribute('data-copy-id'), copyBtn.getAttribute('data-copy-id'));
        return;
      }

      const printBtn = e.target.closest('[data-print-slip]');
      if (printBtn) {
        const ord = orders.find((x) => x.orderId === printBtn.getAttribute('data-print-slip'));
        if (ord) printDispatchSlips([ord]);
        return;
      }

      const gstBtn = e.target.closest('[data-print-gst]');
      if (gstBtn) {
        printGstInvoice(gstBtn.getAttribute('data-print-gst'));
        return;
      }

      const quickStepBtn = e.target.closest('[data-quick-step]');
      if (quickStepBtn) {
        const orderId = quickStepBtn.getAttribute('data-order-id');
        const stepKey = quickStepBtn.getAttribute('data-quick-step');
        quickStepBtn.disabled = true;
        await mutateWorkflow(orderId, { toggleStep: { key: stepKey, done: true } }, `${orderId}: Step completed`);
        return;
      }

      const quickDeliverBtn = e.target.closest('[data-quick-deliver]');
      if (quickDeliverBtn) {
        const orderId = quickDeliverBtn.getAttribute('data-quick-deliver');
        quickDeliverBtn.disabled = true;
        await mutateWorkflow(orderId, { markDelivered: true }, `${orderId}: Marked Delivered`);
        return;
      }

      const openBtn = e.target.closest('[data-open-drawer]');
      if (openBtn) {
        const orderId = openBtn.getAttribute('data-open-drawer');
        const ord = orders.find((x) => x.orderId === orderId);
        openDrawer(orderId, Boolean(ord?.nextStep?.requiresAwb));
      }
    });

    // Drawer Controls
    $('drawerCopyIdBtn')?.addEventListener('click', () => {
      if (activeDrawerOrderId) copyText(activeDrawerOrderId, activeDrawerOrderId);
    });

    $('drawerCopyAddressBtn')?.addEventListener('click', () => {
      const o = orders.find((x) => x.orderId === activeDrawerOrderId);
      if (!o) return;
      const block = `${o.orderId} | ${o.customer?.name}\nPh: +91 ${o.customer?.phone}\n${o.customer?.address}, ${o.customer?.city}, ${o.customer?.state} - ${o.customer?.pincode}`;
      copyText(block, 'Ship-To Address');
    });

    $('drawerPrintSlipBtn')?.addEventListener('click', () => {
      const ord = orders.find((x) => x.orderId === activeDrawerOrderId);
      if (ord) printDispatchSlips([ord]);
    });

    $('drawerPrintGstBtn')?.addEventListener('click', () => {
      if (activeDrawerOrderId) printGstInvoice(activeDrawerOrderId);
    });

    $('drawerProofFileInput')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file && activeDrawerOrderId) {
        uploadProofPhoto(file, activeDrawerOrderId);
      }
      e.target.value = '';
    });

    $('drawerPrimaryAdvanceBtn')?.addEventListener('click', async () => {
      const o = orders.find((x) => x.orderId === activeDrawerOrderId);
      if (!o) return;
      const nextKey = o.nextStep?.key;

      if (nextKey === 'resolve_issue') {
        $('drawerIssueDetails').open = true;
        $('drawerIssueDetails').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (nextKey === 'wall_nudge') {
        window.open(buildCustomerWaUrl(o, 'wall_nudge'), '_blank', 'noopener');
        await mutateWorkflow(o.orderId, { markWallNudgeSent: true }, 'Wall-shot nudge logged');
        return;
      }

      if (o.nextStep?.requiresAwb) {
        const awb = $('drawerAwbInput').value.trim();
        if (awb.length < 3) {
          $('drawerAwbError').hidden = false;
          $('drawerAwbInput').setAttribute('aria-invalid', 'true');
          $('drawerAwbInput').focus();
          return;
        }
        await mutateWorkflow(
          o.orderId,
          {
            courierPartner: $('drawerCourierSelect').value,
            actualWeightKg: $('drawerWeightInput').value.trim() || undefined,
            awbNumber: awb,
            completeNextStep: true
          },
          `${o.orderId}: ${o.nextStep.label}`
        );
        return;
      }

      await mutateWorkflow(
        o.orderId,
        {
          actualWeightKg: $('drawerWeightInput').value.trim() || undefined,
          completeNextStep: true
        },
        `${o.orderId}: Advanced`
      );
    });

    $('orderDrawer')?.addEventListener('change', async (e) => {
      const chk = e.target.closest('[data-step-toggle]');
      if (!chk || !activeDrawerOrderId) return;
      const stepKey = chk.getAttribute('data-step-toggle');
      const done = chk.checked;

      if (done && (stepKey === 'pack_awb_bound' || stepKey === 'pack_dispatched')) {
        const awb = $('drawerAwbInput').value.trim();
        if (awb.length < 3) {
          chk.checked = false;
          $('drawerAwbError').hidden = false;
          $('drawerAwbInput').setAttribute('aria-invalid', 'true');
          $('drawerAwbInput').focus();
          return;
        }
      }

      const updated = await mutateWorkflow(
        activeDrawerOrderId,
        {
          courierPartner: $('drawerCourierSelect').value,
          actualWeightKg: $('drawerWeightInput').value.trim() || undefined,
          awbNumber: $('drawerAwbInput').value.trim() || undefined,
          toggleStep: { key: stepKey, done }
        },
        done ? 'Checklist updated' : 'Step reopened'
      );
      if (!updated) {
        chk.checked = !done;
      }
    });

    $('drawerAwbInput')?.addEventListener('input', () => {
      $('drawerAwbError').hidden = true;
      $('drawerAwbInput').removeAttribute('aria-invalid');
    });

    $('drawerLogisticsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeDrawerOrderId) return;
      const awb = $('drawerAwbInput').value.trim();
      await mutateWorkflow(
        activeDrawerOrderId,
        {
          courierPartner: $('drawerCourierSelect').value,
          actualWeightKg: $('drawerWeightInput').value.trim() || null,
          awbNumber: awb
        },
        awb ? `Saved AWB ${awb}` : 'Saved parcel details'
      );
    });

    $('drawerClosureActions')?.addEventListener('click', async (e) => {
      if (e.target.closest('#drawerMarkDeliveredBtn') && activeDrawerOrderId) {
        await mutateWorkflow(activeDrawerOrderId, { markDelivered: true }, `${activeDrawerOrderId}: Delivered`);
      }
      if (e.target.closest('#drawerWallNudgeLink') && activeDrawerOrderId) {
        await mutateWorkflow(activeDrawerOrderId, { markWallNudgeSent: true });
      }
    });

    $('drawerIssueForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeDrawerOrderId) return;
      await mutateWorkflow(
        activeDrawerOrderId,
        {
          flagIssue: {
            issueType: $('issueTypeSelect').value,
            issueNotes: $('issueNotesInput').value.trim()
          }
        },
        'Order placed on Issue Hold'
      );
    });

    $('triggerReprintBtn')?.addEventListener('click', async () => {
      if (!activeDrawerOrderId) return;
      await mutateWorkflow(
        activeDrawerOrderId,
        { resolveIssue: { mode: 'reprint_replacement' } },
        '24h Replacement triggered: Reset to Tinku (Lab)'
      );
    });

    $('resumeIssueBtn')?.addEventListener('click', async () => {
      if (!activeDrawerOrderId) return;
      await mutateWorkflow(activeDrawerOrderId, { resolveIssue: { mode: 'resume' } }, 'Order resumed');
    });

    $('drawerNotesForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeDrawerOrderId) return;
      await mutateWorkflow(
        activeDrawerOrderId,
        { internalNotes: $('internalNotesInput').value.trim() },
        'Shopfloor note saved'
      );
    });

    $('purgePhotosBtn')?.addEventListener('click', async () => {
      if (!activeDrawerOrderId) return;
      try {
        const res = await fetch('/api/orders/purge-photos', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-pin': currentPin
          },
          body: JSON.stringify({ orderId: activeDrawerOrderId })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Purge failed');
        const updated = normalizeClientOrder(data.order);
        orders = orders.map((o) => (o.orderId === activeDrawerOrderId ? updated : o));
        renderAll();
        renderDrawer(updated);
        showToast(`Purged ${data.purgedCount} cloud photo file(s)`);
      } catch (err) {
        showToast(err.message || 'Purge failed', true);
      }
    });

    // + Add Manual / WhatsApp Order Modal
    const newOrderModal = $('newOrderDialog');
    $('openNewOrderBtn')?.addEventListener('click', () => {
      $('moFormError').hidden = true;
      newOrderModal?.showModal();
    });
    $('cancelNewOrderBtn')?.addEventListener('click', () => newOrderModal?.close());

    $('moPack')?.addEventListener('change', (e) => {
      const opt = e.target.selectedOptions?.[0];
      if (opt?.dataset.price) $('moAmount').value = opt.dataset.price;
    });

    $('moPin')?.addEventListener('input', async (e) => {
      const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
      e.target.value = pin;
      if (/^[1-8][0-9]{5}$/.test(pin)) {
        try {
          const r = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
          const d = await r.json();
          const po = d?.[0]?.PostOffice?.[0];
          if (po) {
            if (po.District) $('moCity').value = po.District;
            if (po.State) $('moState').value = po.State;
          }
        } catch (_) {}
      }
    });

    $('newOrderForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (!form.checkValidity()) {
        $('moFormError').hidden = false;
        form.querySelector(':invalid')?.focus();
        return;
      }

      const submitBtn = $('submitNewOrderBtn');
      submitBtn.disabled = true;
      try {
        const packOpt = $('moPack').selectedOptions[0];
        const title = $('moPack').value;
        const moulding = $('moMoulding').value;
        const amount = Number(String($('moAmount').value).replace(/[^\d.]/g, '')) || 0;
        const pin = $('moPin').value.trim();
        const giftWrap = Boolean($('moGiftWrap')?.checked);
        const extraStrips = Boolean($('moExtraStrips')?.checked);
        const freePhotoRepair = Boolean($('moFreeRepair')?.checked);
        const addonSuffix = [giftWrap ? 'Gift Wrap' : '', extraStrips ? '+8 3M Strips' : ''].filter(Boolean).join(' + ');

        const orderPayload = {
          orderId: `DRP-${Math.floor(10000 + Math.random() * 90000)}`,
          paymentId: $('moPayId').value.trim() || `WA_${Date.now()}`,
          paymentMode: 'prepaid',
          paymentStatus: 'VERIFIED',
          createdBy: currentOperator,
          attributionChannel: $('moChannel').value,
          giftWrap,
          extraStrips,
          customer: {
            name: $('moName').value.trim(),
            phone: $('moPhone').value.replace(/\D/g, '').slice(-10),
            email: '',
            address: $('moAddress').value.trim(),
            pincode: pin,
            city: $('moCity').value.trim(),
            state: $('moState').value.trim()
          },
          items: [
            {
              id: `ITEM-${Date.now()}`,
              title,
              size: packOpt?.dataset.size || '8x12',
              expectedPhotoCount: Number(packOpt?.dataset.slots || 3),
              orientation: 'portrait',
              mouldingName: moulding,
              mountStyle: 'museum',
              paperFinish: 'Anti-Glare Matte Lustre',
              colorFilter: 'none',
              freePhotoRepair,
              hasCustomerUploads: false,
              dpi: 300,
              qty: 1,
              unitPrice: amount,
              lineTotal: amount,
              uploadedPhotos: []
            }
          ],
          itemsSummary: `1× ${title} [${moulding}]${addonSuffix ? ` + ${addonSuffix}` : ''}`,
          avgDpi: 300,
          boxDimension: packOpt?.dataset.box || '36×26×9.5 cm',
          chargeableKg: Number(packOpt?.dataset.kg || 1.78),
          recommendedCourier: pin.startsWith('8') || pin.startsWith('2') ? 'Delhivery One Surface' : 'Blue Dart',
          subtotal: amount,
          shipping: 0,
          discount: 0,
          grandTotal: amount,
          payNow: amount,
          payOnDelivery: 0
        };

        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(orderPayload)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not create order');

        newOrderModal?.close();
        form.reset();
        $('moAmount').value = '2299';
        $('moPayId').value = 'UPI_WA_PAID';
        $('moState').value = 'Bihar';
        await fetchOrders(currentPin, true);
        showToast(`Created ${data.orderId} in Tinku's Lab Queue`);
      } catch (err) {
        showToast(err.message || 'Failed to create order', true);
      } finally {
        submitBtn.disabled = false;
      }
    });

    // Auto-restore active PIN session on reload
    const savedPin = sessionStorage.getItem(SESSION_PIN_KEY);
    if (savedPin) {
      fetchOrders(savedPin, true);
    }
  }

  document.addEventListener('DOMContentLoaded', bindEvents);
})();
