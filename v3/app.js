/**
 * DARPAN COLOR LAB v3 · Paid-Ads Conversion-Engineered Configurator (Local Preview)
 * Isolated in /v3/ while reusing /api/upload, /api/orders, /api/config, and /v2/ visual assets.
 */

(() => {
  'use strict';

  let STUDIO_WHATSAPP_NUMBER = '918106511911';
  let RAZORPAY_KEY_ID = '';

  const trackMetaEvent = (eventName, params = {}, options = undefined) => {
    try {
      if (typeof window.fbq === 'function') {
        if (options) {
          window.fbq('track', eventName, params, options);
        } else {
          window.fbq('track', eventName, params);
        }
      }
    } catch (_) {}
  };

  const DEFAULT_SAMPLE_PHOTOS = [
    {
      url: './samples/sample-1-wedding.jpg',
      name: 'Wedding_Portrait.jpg',
      w: 2400,
      h: 3200
    },
    {
      url: './samples/sample-2-couple.jpg',
      name: 'Couple_Portrait.jpg',
      w: 2400,
      h: 3200
    },
    {
      url: './samples/sample-3-parents.jpg',
      name: 'Parents_Anniversary.jpg',
      w: 2400,
      h: 3200
    },
    {
      url: './samples/sample-4-mom-baby.jpg',
      name: 'Mother_And_Child.jpg',
      w: 2400,
      h: 3200
    },
    {
      url: './samples/sample-5-dad-kid.jpg',
      name: 'Father_And_Son.jpg',
      w: 2400,
      h: 3200
    },
    {
      url: './samples/sample-6-family.jpg',
      name: 'Family_Picnic.jpg',
      w: 2400,
      h: 3200
    }
  ];

  // Dynamic Paid-Ads Intent Presets (Meta & Google Ads URL ?intent= matching)
  const AD_INTENT_PRESETS = {
    default: {
      eyebrow: '24–36h Dispatch',
      headline: 'Custom Photo Frames',
      subheadline: '100-yr chemical prints · 2mm acrylic · No-nail 3M mount.',
      pack: 'trio',
      size: '8x12',
      moulding: 'black',
      mountStyle: 'museum',
      filter: 'none',
      wallColor: 'alabaster',
      giftWrap: false
    },
    wall: {
      eyebrow: 'Wall Gallery · ₹100 OFF + Free Delivery',
      headline: 'Style Blank Walls in 60s',
      subheadline: 'Set of 3 lab prints · No-nail 3M strips · WhatsApp proof.',
      pack: 'trio',
      size: '12x18',
      moulding: 'teak',
      mountStyle: 'museum',
      filter: 'none',
      wallColor: 'stone',
      giftWrap: false
    },
    gift: {
      eyebrow: 'Gift Ready · Ships in 24h',
      headline: 'Custom Framed Photo Gifts',
      subheadline: 'Custom caption · 100-yr lab paper · Gift wrap option.',
      pack: 'single',
      size: '8x12',
      moulding: 'gold',
      mountStyle: 'polaroid',
      filter: 'none',
      wallColor: 'alabaster',
      giftWrap: true
    },
    restore: {
      eyebrow: 'Free Lab Photo Repair + 100-Yr Print',
      headline: 'Frame & Restore Old Family Photos',
      subheadline: 'Free repair on 1, 3, or 6 photos · Approve WhatsApp preview first.',
      pack: 'single',
      size: '12x18',
      moulding: 'walnut',
      mountStyle: 'ivory',
      filter: 'none',
      wallColor: 'stone',
      giftWrap: false,
      freeRepair: true
    }
  };

  // =========================================================================
  // 1. MODERN WEB GUIDANCE MANDATORY FALLBACKS
  // =========================================================================

  let supportsDisplayTransition;
  const canTransitionDisplay = () => {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  };

  const supportsTopLayerExit = () =>
    window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay();

  const closeTopLayer = async (element) => {
    if (!element || !element.open) return;
    if (!supportsTopLayerExit()) {
      element.setAttribute('data-closing', '');
      const animations = element.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 2000))
        ]);
      }
      if (!element.hasAttribute('data-closing')) return;
      element.removeAttribute('data-closing');
    }
    element.close();
  };

  const initDialogLightDismissFallback = () => {
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeTopLayer(dialog);
      });
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        dialog.addEventListener('click', (event) => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          const isDialogContent =
            rect.top <= event.clientY &&
            event.clientY <= rect.top + rect.height &&
            rect.left <= event.clientX &&
            event.clientX <= rect.left + rect.width;
          if (isDialogContent) return;
          closeTopLayer(dialog);
        });
      }
    });

    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dlg = document.getElementById(btn.getAttribute('data-close-dialog'));
        if (dlg && dlg.open) closeTopLayer(dlg);
      });
    });
  };

  const UserInvalidFallback = (() => {
    const dirtyState = new WeakMap();

    const updateState = (input) => {
      const isValid = input.checkValidity();
      input.classList.toggle('user-invalid-fallback', !isValid);
      input.classList.toggle('user-valid-fallback', isValid);
      if (!isValid) {
        input.setAttribute('aria-invalid', 'true');
      } else {
        input.removeAttribute('aria-invalid');
      }
    };

    const handleEvent = (event) => {
      const input = event.target;
      if (event.type === 'reset') {
        const controls = input.elements || [];
        for (const control of controls) {
          dirtyState.delete(control);
          control.classList.remove('user-invalid-fallback', 'user-valid-fallback');
          control.removeAttribute('aria-invalid');
        }
        return;
      }
      if (!input || !input.checkValidity) return;

      if (event.type === 'input' || event.type === 'change') {
        const s = dirtyState.get(input) || { hasInteracted: false, hasBlurred: false };
        s.hasInteracted = true;
        dirtyState.set(input, s);
        if (s.hasBlurred) updateState(input);
      } else if (event.type === 'blur') {
        const s = dirtyState.get(input) || { hasInteracted: false, hasBlurred: false };
        s.hasBlurred = true;
        dirtyState.set(input, s);
        if (s.hasInteracted) updateState(input);
      }
    };

    const init = (root = document) => {
      if (CSS.supports('selector(:user-invalid)')) return;
      root.addEventListener('blur', handleEvent, true);
      root.addEventListener('input', handleEvent);
      root.addEventListener('change', handleEvent);
      root.addEventListener('reset', handleEvent, true);
    };

    return { init };
  })();

  const initAriaInvalidSync = () => {
    const syncAria = (el) => {
      if (!el || typeof el.matches !== 'function') return;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
        try {
          el.setAttribute('aria-invalid', el.matches(':user-invalid') ? 'true' : 'false');
        } catch (_) {}
      }
    };
    document.addEventListener('blur', (e) => syncAria(e.target), true);
    document.addEventListener('input', (e) => {
      if (e.target?.hasAttribute?.('aria-invalid')) syncAria(e.target);
    });
  };

  const selectRadioOption = (clickedBtn, selectorWithinGroup) => {
    const group = clickedBtn.closest('[role="radiogroup"]') || document;
    group.querySelectorAll(selectorWithinGroup).forEach((btn) => {
      btn.classList.remove('active');
      btn.setAttribute('aria-checked', 'false');
    });
    clickedBtn.classList.add('active');
    clickedBtn.setAttribute('aria-checked', 'true');
  };

  // =========================================================================
  // 2. CONFIGURATOR STATE & TRANSPARENT PRICING
  // =========================================================================

  const state = {
    slots: DEFAULT_SAMPLE_PHOTOS.map((item) => ({
      ...item,
      isCustomerUpload: false,
      zoom: 100,
      posX: 50,
      posY: 50
    })),
    activeSlotIndex: 0,
    photoHandoff: 'upload', // 'upload' | 'whatsapp_later'
    freePhotoRepair: false,
    showCropTip: false,
    adIntent: 'default',
    pack: 'trio',
    slotCount: 3,
    size: '8x12',
    singlePrice: 699,
    trioPrice: 1399,
    gallery6Price: 1699,
    widthIn: 8,
    heightIn: 12,
    mountHardwareDesc: 'Table + Wall',
    orientation: 'portrait',
    moulding: 'black',
    mouldingName: 'Matte Black',
    mouldingPrice: 0,
    mountStyle: 'museum',
    mountPrice: 0,
    captionTitle: 'Forever & Always · 12.11.2026',
    paperFinish: 'Anti-Glare Matte Lustre',
    colorFilter: 'none',
    wallColor: 'alabaster',
    appliedCoupon: null,
    couponDrawerOpen: false
  };

  const COUPON_STORAGE_KEY = 'darpan_v3_active_coupon_v1';

  const evaluateAppliedCoupon = (rawBasePayableInr) => {
    const basePayable = Math.max(0, Math.round(Number(rawBasePayableInr || 0)));
    const rule = state.appliedCoupon;
    if (!rule || !rule.code) {
      return {
        active: false,
        eligible: false,
        code: '',
        discountAmountInr: 0,
        finalPayableInr: basePayable,
        channel: '',
        label: '',
        reason: ''
      };
    }

    const minOrder = Math.max(0, Number(rule.minOrderInr || 0));
    if (basePayable > 0 && basePayable < minOrder) {
      const shortfall = minOrder - basePayable;
      return {
        active: true,
        eligible: false,
        code: rule.code,
        discountAmountInr: 0,
        finalPayableInr: basePayable,
        channel: rule.channel || '',
        label: rule.label || '',
        reason: `Valid on ₹${minOrder.toLocaleString('en-IN')}+ (add ₹${shortfall.toLocaleString('en-IN')})`
      };
    }

    const rawDiscount =
      rule.discountType === 'flat'
        ? Number(rule.discountValue || 0)
        : Math.round((basePayable * Number(rule.discountValue || 0)) / 100);
    const maxCap = Number(rule.maxDiscountInr || 0);
    const discountAmountInr = Math.min(
      maxCap > 0 ? maxCap : rawDiscount,
      rawDiscount,
      Math.max(0, basePayable - 1)
    );

    return {
      active: true,
      eligible: true,
      code: rule.code,
      discountAmountInr,
      finalPayableInr: Math.max(1, basePayable - discountAmountInr),
      channel: rule.channel || '',
      label: rule.label || '',
      reason: ''
    };
  };

  const PACK_LABELS = {
    single: 'Single Frame',
    trio: 'Set of 3 Frames',
    gallery6: 'Set of 6 Wall Gallery'
  };

  const SIZE_PREFIX_LABELS = {
    '6x8': '',
    '8x12': 'A4 · ',
    '12x18': 'Large · ',
    '16x24': 'Statement · '
  };

  const FILTER_CSS = {
    none: 'none',
    bw: 'grayscale(100%) contrast(1.08)',
    vintage: 'sepia(30%) contrast(1.04) brightness(1.02)'
  };

  const getShipmentSpec = (size, pack) => {
    const specs = {
      '6x8': { box: '9x11x1.75 in', slabKg: 1.0 },
      '8x12': { box: '11x15x1.75 in', slabKg: 1.0 },
      '12x18': { box: '15x21x2.3 in', slabKg: 2.5 },
      '16x24': { box: '19x27x2.5 in', slabKg: 4.5 }
    };
    const base = specs[size] || specs['8x12'];
    if (pack === 'trio') {
      return {
        box: size === '12x18' ? '15x21x4.2 in' : '11x15x4.25 in',
        slabKg: size === '12x18' ? 4.5 : 2.5
      };
    }
    if (pack === 'gallery6') return { box: '15x21x5.5 in', slabKg: 6.0 };
    return base;
  };

  const calculateCurrentPrice = () => {
    const singleUnit = state.singlePrice + state.mouldingPrice + state.mountPrice;
    let total = singleUnit;
    let compare = singleUnit;

    if (state.pack === 'trio') {
      total = state.trioPrice + state.mouldingPrice * 2 + state.mountPrice * 2;
      compare = singleUnit * 3;
    } else if (state.pack === 'gallery6') {
      total = state.gallery6Price + state.mouldingPrice * 3 + state.mountPrice * 3;
      compare = singleUnit * 6;
    }

    const instantLaunchDiscount = total >= 999 ? 100 : 0;
    const listedPayable = total - instantLaunchDiscount;
    const couponEval = evaluateAppliedCoupon(listedPayable);
    const couponDiscount = couponEval.eligible ? couponEval.discountAmountInr : 0;
    const netPayable = couponEval.finalPayableInr;
    const totalSavings = Math.max(0, compare - netPayable);

    return {
      totalPrice: total,
      listedPayable,
      netPayable,
      instantLaunchDiscount,
      couponDiscount,
      couponEval,
      comparePrice: compare,
      rupeeSavings: Math.max(0, compare - total),
      totalSavings
    };
  };

  const calculateActiveSlotDpi = () => {
    const slot = state.slots[state.activeSlotIndex] || state.slots[0];
    const wIn = state.orientation === 'landscape' ? state.heightIn : state.widthIn;
    const hIn = state.orientation === 'landscape' ? state.widthIn : state.heightIn;
    return Math.min(Math.round(slot.w / wIn), Math.round(slot.h / hIn));
  };

  // =========================================================================
  // 3. RENDER PHOTO DOCK, DRAG-TO-PAN GALLERY WALL & SIZE PER-FRAME SUBS
  // =========================================================================

  const updateSizeTileSubtitles = () => {
    document.querySelectorAll('.size-tile').forEach((tile) => {
      const subEl = tile.querySelector('[data-size-sub]');
      if (!subEl) return;

      const sPrice = parseInt(tile.getAttribute('data-single-price') || '699', 10);
      const tPrice = parseInt(tile.getAttribute('data-trio-price') || '1399', 10);
      const gPrice = parseInt(tile.getAttribute('data-gallery6-price') || '1699', 10);

      if (state.pack === 'single') {
        subEl.textContent = `₹${sPrice.toLocaleString('en-IN')}`;
      } else if (state.pack === 'trio') {
        subEl.textContent = `₹${Math.floor(tPrice / 3).toLocaleString('en-IN')}/ea`;
      } else {
        subEl.textContent = `₹${Math.floor(gPrice / 6).toLocaleString('en-IN')}/ea`;
      }
    });
  };

  const renderPhotoControls = () => {
    const hint = document.getElementById('slotCounterHint');
    const waPane = document.getElementById('whatsappLaterPane');
    const waBtn = document.getElementById('waLaterToggleBtn');
    const uploadLabel = document.getElementById('uploadFileName');
    const dropzone = document.getElementById('uploadDropzone');
    const stagePill = document.getElementById('stageSlotUploadBtn');

    const isWa = state.photoHandoff === 'whatsapp_later';
    const uploadedCount = state.slots.slice(0, state.slotCount).filter((s) => s.isCustomerUpload).length;
    const activeSlot = state.slots[state.activeSlotIndex] || state.slots[0];

    if (waPane) waPane.hidden = !isWa;
    if (waBtn) {
      waBtn.setAttribute('aria-pressed', isWa ? 'true' : 'false');
      waBtn.textContent = isWa ? '✓ WhatsApp Later' : '💬 WhatsApp Later';
    }
    if (dropzone) {
      dropzone.classList.toggle('is-muted', isWa);
    }

    if (uploadLabel) {
      if (state.slotCount === 1) {
        uploadLabel.textContent = uploadedCount > 0 ? '✓ Change Photo' : 'Upload Photo';
      } else if (uploadedCount === 0) {
        uploadLabel.textContent = `Upload Photos (0/${state.slotCount})`;
      } else if (uploadedCount < state.slotCount) {
        uploadLabel.textContent = `Add Photos (${uploadedCount}/${state.slotCount})`;
      } else {
        uploadLabel.textContent = `✓ ${uploadedCount}/${state.slotCount} Photos Ready`;
      }
    }

    if (hint) {
      if (isWa) {
        hint.textContent = 'Send post-checkout ✓';
      } else if (state.slotCount > 1) {
        hint.textContent =
          uploadedCount > 0
            ? `Frame #${state.activeSlotIndex + 1} · ${uploadedCount}/${state.slotCount} ready`
            : 'Tap any frame on wall';
      } else {
        hint.textContent = uploadedCount > 0 ? 'Uploaded ✓ · Drag to crop' : 'Tap frame on wall';
      }
    }

    if (stagePill) {
      if (state.slotCount === 1) {
        stagePill.textContent = activeSlot.isCustomerUpload ? '📷 Change Photo' : '📷 Upload Photo';
      } else {
        const num = state.activeSlotIndex + 1;
        stagePill.textContent = activeSlot.isCustomerUpload
          ? `📷 Change #${num}`
          : `📷 Upload #${num}`;
      }
    }
  };

  const attachViewportCropDrag = (viewportEl, slotIndex) => {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let originPosX = 50;
    let originPosY = 50;

    viewportEl.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const slot = state.slots[slotIndex];
      originPosX = slot.posX ?? 50;
      originPosY = slot.posY ?? 50;
      try {
        viewportEl.setPointerCapture(e.pointerId);
      } catch (_) {}
    });

    viewportEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      if (!moved) return;

      if (state.activeSlotIndex !== slotIndex) {
        state.activeSlotIndex = slotIndex;
      }

      const rect = viewportEl.getBoundingClientRect();
      const slot = state.slots[slotIndex];
      const sensitivity = 100 / Math.max(28, Math.min(rect.width, rect.height));
      slot.posX = Math.max(0, Math.min(100, Math.round(originPosX - dx * sensitivity)));
      slot.posY = Math.max(0, Math.min(100, Math.round(originPosY - dy * sensitivity)));

      const img = viewportEl.querySelector('img');
      if (img) {
        img.style.objectPosition = `${slot.posX}% ${slot.posY}%`;
        img.style.transformOrigin = `${slot.posX}% ${slot.posY}%`;
      }
      state.showCropTip = true;
      const tip = document.getElementById('dragCropTip');
      if (tip) tip.hidden = false;
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        viewportEl.releasePointerCapture(e.pointerId);
      } catch (_) {}
      if (moved) {
        viewportEl.dataset.justDragged = '1';
        setTimeout(() => {
          delete viewportEl.dataset.justDragged;
        }, 80);
        e.stopPropagation();
      }
    };

    viewportEl.addEventListener('pointerup', finishDrag);
    viewportEl.addEventListener('pointercancel', finishDrag);
  };

  // Architectural calibration of 1152x1640 room stage photo:
  // - Full 3-seater Indian wooden sofa (x=127..1025 = 898px) = 84 inches (7.0 ft):
  //   * 3 seat cushions (230.7px each) = 21.6" each (64.7" seating) + two 6.6" wood/bolster arms
  //   * 4 square throw pillows (~171px) = 16" x 16" standard cushion covers
  //   * Wall skirting / baseboard (41px) = 3.85" (~4" standard skirting)
  // - Sofa back cushion top = y 1328px (312px from bottom of 1640px scene).
  const ROOM_SCENE_W = 1152;
  const ROOM_SCENE_H = 1640;
  const SOFA_SCENE_PX = 898;
  const SOFA_REAL_IN = 84;
  const PX_PER_INCH = SOFA_SCENE_PX / SOFA_REAL_IN; // 10.6905 px per real physical inch
  const SOFA_CUSHION_TOP_Y = 1328;
  const SOFA_CUSHION_FROM_BOTTOM = ROOM_SCENE_H - SOFA_CUSHION_TOP_Y; // 312px

  const WALL_ROOM_IMAGES = {
    alabaster: './rooms/stage-alabaster.jpg',
    stone: './rooms/stage-stone.jpg',
    sage: './rooms/stage-sage.jpg',
    obsidian: './rooms/stage-obsidian.jpg'
  };

  const computePhysicalGalleryGeometry = () => {
    // Nominal frame/acrylic glazing dimensions in inches (e.g. 6x8, 8x12, 12x18, 16x24)
    let glazingWIn = state.widthIn;
    let glazingHIn = state.heightIn;
    if (state.orientation === 'landscape') {
      glazingWIn = state.heightIn;
      glazingHIn = state.widthIn;
    } else if (state.orientation === 'square') {
      const sq = state.widthIn; // e.g. 8x8, 12x12, 16x16 square cut
      glazingWIn = sq;
      glazingHIn = sq;
    }

    // In real framing, the mat border sits INSIDE the nominal glazing size (outer frame size stays constant!)
    const baseMatSideIn =
      state.widthIn <= 6 ? 0.55 : state.widthIn <= 8 ? 0.75 : state.widthIn <= 12 ? 1.0 : 1.25;
    const matSideIn =
      state.mountStyle === 'fullbleed'
        ? 0
        : state.mountStyle === 'polaroid'
          ? baseMatSideIn * 0.75
          : baseMatSideIn;
    const polaroidCaptionBandIn = state.mountStyle === 'polaroid' ? Math.max(0.75, baseMatSideIn * 1.1) : 0;

    // Visible inner photo opening inside the mat
    const printWIn = Math.max(2, glazingWIn - matSideIn * 2);
    const printHIn = Math.max(2, glazingHIn - matSideIn * 2 - polaroidCaptionBandIn);

    // Solid moulding stick profile around the glazing (0.5" = 13mm on 6x8 up to 0.8" = 20mm on 16x24)
    const mouldingSideIn =
      state.widthIn <= 6 ? 0.5 : state.widthIn <= 8 ? 0.58 : state.widthIn <= 12 ? 0.68 : 0.78;

    const outerFrameWIn = glazingWIn + mouldingSideIn * 2;
    const outerFrameHIn = glazingHIn + mouldingSideIn * 2;

    const cols = state.pack === 'trio' || state.pack === 'gallery6' ? 3 : 1;
    const rows = state.pack === 'gallery6' ? 2 : 1;

    const colGapIn = state.widthIn <= 8 ? 2.0 : state.widthIn <= 12 ? 2.25 : 2.5;
    const rowGapIn = rows > 1 ? 2.0 : 0;

    const totalGalleryWIn = outerFrameWIn * cols + colGapIn * (cols - 1);
    const totalGalleryHIn = outerFrameHIn * rows + rowGapIn * (rows - 1);

    // Eye-level gallery hang height above the 7-ft sofa cushions (8" for single/trio, 6.5" for 2-row Set of 6)
    const hangAboveSofaIn = rows > 1 ? 6.5 : 8.5;

    return {
      printWIn,
      printHIn,
      matSideIn,
      polaroidCaptionBandIn,
      mouldingSideIn,
      outerFrameWIn,
      outerFrameHIn,
      cols,
      rows,
      colGapIn,
      rowGapIn,
      totalGalleryWIn,
      totalGalleryHIn,
      hangAboveSofaIn
    };
  };

  const positionRoomCamera = (geom) => {
    const viewport = document.getElementById('roomCameraViewport');
    const scene = document.getElementById('roomScene');
    if (!viewport || !scene) return;

    const vw = viewport.clientWidth || 640;
    const vh = viewport.clientHeight || 520;
    const isCompactStage = vh < 380; // mobile sticky stage (~274px tall)

    // Baseline camera window in 1152x1640 scene coordinates:
    // Stays 100% FIXED across 6x8, 8x12, 12x18 (and 16x24 on desktop!) so the sofa never shifts while frames grow 1:1.
    // Only zooms back smoothly when an oversized gallery (e.g. Set of 6 12x18/16x24 or 3x Landscape 16x24) exceeds the baseline frame!
    const yBottomBase = isCompactStage ? 1552 : 1636;
    const yTopBase = isCompactStage ? 805 : 755;
    const xSpanBase = isCompactStage ? 1056 : 1070;

    const galleryWScenePx = geom.totalGalleryWIn * PX_PER_INCH;
    const galleryTopSceneY =
      SOFA_CUSHION_TOP_Y - (geom.hangAboveSofaIn + geom.totalGalleryHIn) * PX_PER_INCH;

    const approxBaseScale = Math.min(vw / xSpanBase, vh / (yBottomBase - yTopBase));
    const topHudScenePad = (isCompactStage ? 38 : 58) / Math.max(0.18, approxBaseScale);

    const reqTopY = Math.max(12, Math.min(yTopBase, galleryTopSceneY - topHudScenePad));
    const reqXSpan = Math.min(ROOM_SCENE_W, Math.max(xSpanBase, galleryWScenePx + 54));
    const reqYSpan = yBottomBase - reqTopY;

    let scale = Math.min(vw / reqXSpan, vh / reqYSpan);

    // Guarantee edge-to-edge full-bleed photo coverage whenever the gallery fits horizontally inside coverScale
    const coverScale = Math.max(vw / ROOM_SCENE_W, vh / ROOM_SCENE_H);
    if (
      (galleryWScenePx + 28) * coverScale <= vw &&
      (yBottomBase - galleryTopSceneY + topHudScenePad * 0.85) * coverScale <= vh
    ) {
      scale = Math.max(scale, coverScale);
    }

    const tx = (vw - ROOM_SCENE_W * scale) / 2;
    // Anchor bottom of visible window so sofa + rug always sit grounded at the bottom of the stage (zero bottom beige band!)
    let ty = vh - yBottomBase * scale;
    if (ROOM_SCENE_H * scale >= vh) {
      ty = Math.min(0, Math.max(vh - ROOM_SCENE_H * scale, ty));
    }

    scene.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${scale.toFixed(4)})`;
  };

  const renderGalleryWall = () => {
    const stage = document.getElementById('galleryWallStage');
    if (!stage) return;

    const geom = computePhysicalGalleryGeometry();

    stage.setAttribute('data-pack-layout', state.pack);
    stage.setAttribute('data-size-scale', state.size);

    // Apply exact 1:1 physical-inch pixel dimensions inside the 1152x1280 scene
    const vpWPx = geom.printWIn * PX_PER_INCH;
    const vpHPx = geom.printHIn * PX_PER_INCH;
    const matPx = geom.matSideIn * PX_PER_INCH;
    const mouldPx = Math.max(4, geom.mouldingSideIn * PX_PER_INCH);
    const colGapPx = geom.colGapIn * PX_PER_INCH;
    const rowGapPx = geom.rowGapIn * PX_PER_INCH;
    const hangBottomPx = SOFA_CUSHION_FROM_BOTTOM + geom.hangAboveSofaIn * PX_PER_INCH;

    stage.style.setProperty('--vp-w-px', `${vpWPx.toFixed(1)}px`);
    stage.style.setProperty('--vp-h-px', `${vpHPx.toFixed(1)}px`);
    stage.style.setProperty('--mat-px', `${matPx.toFixed(1)}px`);
    stage.style.setProperty('--polaroid-pad-px', `${matPx.toFixed(1)}px`);
    stage.style.setProperty('--polaroid-bot-px', `${Math.max(6, matPx * 0.65).toFixed(1)}px`);
    stage.style.setProperty('--moulding-px', `${mouldPx.toFixed(1)}px`);
    stage.style.setProperty('--gallery-gap-px', `${colGapPx.toFixed(1)}px`);
    stage.style.setProperty('--gallery-row-gap-px', `${rowGapPx.toFixed(1)}px`);
    stage.style.setProperty('--hang-bottom-px', `${hangBottomPx.toFixed(1)}px`);
    stage.style.setProperty('--caption-px', `${Math.max(10, Math.min(16, vpWPx * 0.095)).toFixed(1)}px`);

    const isCaption = state.mountStyle === 'polaroid';

    stage.innerHTML = Array.from({ length: state.slotCount }, (_, idx) => {
      const slot = state.slots[idx];
      const isSelected = state.slotCount > 1 && idx === state.activeSlotIndex;
      const isActive = idx === state.activeSlotIndex;
      const scale = (slot.zoom || 100) / 100;
      const posX = slot.posX ?? 50;
      const posY = slot.posY ?? 50;
      const filterCss = FILTER_CSS[state.colorFilter] || 'none';

      return `
        <div
          class="frame-node moulding-${state.moulding} mount-${state.mountStyle} orient-${state.orientation} ${isSelected ? 'selected-slot' : ''}"
          data-frame-slot="${idx}"
          title="Tap to upload or change Frame #${idx + 1}"
        >
          ${state.slotCount > 1 ? `<span class="slot-pill ${slot.isCustomerUpload ? 'is-uploaded' : ''}">${slot.isCustomerUpload ? '✓ ' : ''}#${idx + 1}</span>` : ''}
          <div class="frame-mat">
            <div class="frame-sheen" aria-hidden="true"></div>
            <div class="frame-viewport" style="${isActive ? 'cursor:grab;' : ''}">
              <img
                src="${slot.url}"
                alt="Frame ${idx + 1} preview"
                style="filter:${filterCss}; transform:scale(${scale}); object-position:${posX}% ${posY}%; transform-origin:${posX}% ${posY}%;"
              >
            </div>
            ${isCaption ? `<div class="frame-caption">${escapeHtml(state.captionTitle)}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    stage.querySelectorAll('[data-frame-slot]').forEach((el) => {
      const idx = parseInt(el.getAttribute('data-frame-slot') || '0', 10);
      const viewport = el.querySelector('.frame-viewport');
      if (viewport) attachViewportCropDrag(viewport, idx);

      el.addEventListener('click', () => {
        if (viewport?.dataset.justDragged === '1') return;
        const wasAlreadyActive = state.activeSlotIndex === idx;
        const slot = state.slots[idx];
        state.activeSlotIndex = idx;
        syncZoomSlider();
        updateStudioUI();

        // Direct-on-preview upload: tapping any un-uploaded frame (or tapping the active frame again) opens single-slot photo picker!
        if (!slot.isCustomerUpload || wasAlreadyActive || state.slotCount === 1) {
          state.photoHandoff = 'upload';
          document.getElementById('singleSlotFileInput')?.click();
        }
      });
    });

    positionRoomCamera(geom);
    return geom;
  };

  const syncZoomSlider = () => {
    const slot = state.slots[state.activeSlotIndex] || state.slots[0];
    const zoomRange = document.getElementById('zoomRange');
    const zoomVal = document.getElementById('zoomVal');
    const valStr = String(slot.zoom || 100);
    if (zoomRange) {
      zoomRange.value = valStr;
      zoomRange.style.setProperty('--attr-min', zoomRange.min || '100');
      zoomRange.style.setProperty('--attr-max', zoomRange.max || '180');
      zoomRange.style.setProperty('--control-value', valStr);
      zoomRange.setAttribute('aria-valuetext', `${valStr}%`);
    }
    if (zoomVal) zoomVal.textContent = `${valStr}%`;
  };

  const updateStudioUI = () => {
    const roomStage = document.getElementById('roomStage');
    if (roomStage) roomStage.setAttribute('data-wall', state.wallColor);
    const roomBg = document.getElementById('roomSceneBg');
    const targetSrc = WALL_ROOM_IMAGES[state.wallColor] || WALL_ROOM_IMAGES.alabaster;
    if (roomBg && roomBg.getAttribute('src') !== targetSrc) {
      roomBg.setAttribute('src', targetSrc);
    }

    updateSizeTileSubtitles();
    renderPhotoControls();
    const geom = renderGalleryWall();

    const captionBox = document.getElementById('customCaptionControls');
    if (captionBox) captionBox.hidden = state.mountStyle !== 'polaroid';

    // DPI Pill
    const dpi = calculateActiveSlotDpi();
    const dpiDot = document.getElementById('dpiDot');
    const dpiText = document.getElementById('dpiText');
    if (dpiDot && dpiText) {
      dpiDot.className = 'status-dot';
      if (state.freePhotoRepair) {
        dpiDot.classList.add('good');
        dpiText.textContent = '✨ Free Repair + Proof';
      } else if (state.photoHandoff === 'whatsapp_later') {
        dpiDot.classList.add('good');
        dpiText.textContent = 'WhatsApp DPI Check';
      } else if (dpi >= 200) {
        dpiDot.classList.add('good');
        dpiText.textContent = `${dpi} DPI · Sharp`;
      } else if (dpi >= 140) {
        dpiDot.classList.add('warn');
        dpiText.textContent = `${dpi} DPI · Good`;
      } else {
        dpiDot.classList.add('low');
        dpiText.textContent = `${dpi} DPI · Free Enhance`;
      }
    }

    // Bottom Canvas Spec (with live real-wall span vs 7-ft sofa)
    const specSummary = document.getElementById('stageSpecSummary');
    if (specSummary && geom) {
      const spanIn = Math.round(geom.totalGalleryWIn);
      const sofaPct = Math.round((geom.totalGalleryWIn / SOFA_REAL_IN) * 100);
      specSummary.textContent = `${state.slotCount} × ${state.widthIn}"×${state.heightIn}" · ${spanIn}" (${sofaPct}% sofa)`;
    }

    // Inspector Hints & Price Dock (Transparent Net Launch Pricing)
    const pricing = calculateCurrentPrice();
    const packHint = document.getElementById('packSavingHint');
    const mountHint = document.getElementById('mountTypeHint');
    const mouldLabel = document.getElementById('selectedMouldingLabel');
    const totalEl = document.getElementById('liveTotalPrice');
    const compareEl = document.getElementById('liveComparePrice');
    const saveEl = document.getElementById('liveSavingsBadge');
    const dockCouponEl = document.getElementById('dockCouponChip');
    const shipNote = document.getElementById('liveShippingNote');
    const nudge = document.getElementById('aovUpsellAlert');

    if (packHint) {
      packHint.textContent =
        pricing.totalSavings > 0
          ? `Save ₹${pricing.totalSavings.toLocaleString('en-IN')}`
          : '1 Frame';
    }
    if (mountHint) mountHint.textContent = state.mountHardwareDesc;
    if (mouldLabel) mouldLabel.textContent = state.mouldingName;
    if (totalEl) totalEl.textContent = `₹${pricing.netPayable.toLocaleString('en-IN')}`;

    if (compareEl && saveEl) {
      if (pricing.totalSavings > 0) {
        compareEl.hidden = false;
        saveEl.hidden = false;
        compareEl.textContent = `₹${pricing.comparePrice.toLocaleString('en-IN')}`;
        saveEl.textContent = `Save ₹${pricing.totalSavings.toLocaleString('en-IN')}`;
      } else {
        compareEl.hidden = true;
        saveEl.hidden = true;
      }
    }

    if (dockCouponEl) {
      if (pricing.couponEval.active && pricing.couponEval.eligible) {
        dockCouponEl.hidden = false;
        dockCouponEl.className = 'dock-coupon-chip';
        dockCouponEl.textContent = `🏷️ ${pricing.couponEval.code} (-₹${pricing.couponDiscount.toLocaleString('en-IN')}) ✕`;
      } else if (pricing.couponEval.active && !pricing.couponEval.eligible) {
        dockCouponEl.hidden = false;
        dockCouponEl.className = 'dock-coupon-chip is-warn';
        dockCouponEl.textContent = `🏷️ ${pricing.couponEval.code} (₹${state.appliedCoupon.minOrderInr}+) ✕`;
      } else {
        dockCouponEl.hidden = true;
      }
    }

    if (document.getElementById('checkoutDialog')?.open) {
      renderExpressCheckoutSheet();
    }

    const isLowAov = pricing.totalPrice < 999;
    if (nudge) nudge.hidden = !isLowAov;
    if (shipNote) {
      shipNote.textContent = isLowAov
        ? '+₹99 shipping · Free at ₹999+'
        : 'Free shipping · WhatsApp frame proof';
    }

    // Sync Floating Below-the-Fold Conversion Bar
    const floatTitle = document.getElementById('floatingConfigTitle');
    const floatPrice = document.getElementById('floatingConfigPrice');
    if (floatTitle) {
      floatTitle.textContent = `${PACK_LABELS[state.pack]} (${state.widthIn}"×${state.heightIn}") · ${state.mouldingName}`;
    }
    if (floatPrice) {
      floatPrice.textContent = isLowAov
        ? `₹${pricing.netPayable.toLocaleString('en-IN')} · +₹99 Delivery`
        : `₹${pricing.netPayable.toLocaleString('en-IN')} · Free Delivery`;
    }
  };

  // =========================================================================
  // 4. REAL PHOTO UPLOAD TO SERVER (/api/upload)
  // =========================================================================

  const readImageDimensions = (file) =>
    new Promise((resolve) => {
      const blobUrl = URL.createObjectURL(file);
      const probe = new Image();
      probe.onload = () => {
        const w = probe.naturalWidth || 2000;
        const h = probe.naturalHeight || 2600;
        resolve({ w, h, blobUrl });
      };
      probe.onerror = () => resolve({ w: 2000, h: 2600, blobUrl });
      probe.src = blobUrl;
    });

  const fileToDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const uploadSingleFileToServer = async (file) => {
    const { w, h, blobUrl } = await readImageDimensions(file);
    const contentType = file.type === 'image/jpg' ? 'image/jpeg' : file.type || 'image/jpeg';

    // 1. Direct browser-to-Supabase Storage signed upload (bypasses Vercel 4.5 MB limit)
    try {
      const signRes = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'sign',
          fileName: file.name,
          contentType,
          fileSize: file.size
        })
      });

      if (signRes.ok) {
        const signed = await signRes.json();
        if (signed.ok && signed.signedUrl && signed.storagePath) {
          const putRes = await fetch(signed.signedUrl, {
            method: 'PUT',
            headers: { 'Content-Type': contentType },
            body: file
          });

          if (putRes.ok) {
            let finalUrl = blobUrl;
            try {
              const confirmRes = await fetch('/api/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: 'confirm', storagePath: signed.storagePath })
              });
              if (confirmRes.ok) {
                const confirmed = await confirmRes.json();
                if (confirmed.ok && confirmed.url) {
                  URL.revokeObjectURL(blobUrl);
                  finalUrl = confirmed.url;
                }
              }
            } catch (_) {}

            return {
              url: finalUrl,
              storagePath: signed.storagePath,
              name: file.name,
              w,
              h,
              isCustomerUpload: true
            };
          }
        }
      }
    } catch (_) {}

    // 2. Fallback to base64 upload if signed upload is unavailable
    let finalUrl = blobUrl;
    let storagePath = '';
    try {
      const dataUrl = await fileToDataUrl(file);
      finalUrl = dataUrl;
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, dataUrl })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.url) {
          URL.revokeObjectURL(blobUrl);
          finalUrl = data.url;
          storagePath = data.storagePath || '';
        }
      }
    } catch (_) {}

    return {
      url: finalUrl,
      storagePath,
      name: file.name,
      w,
      h,
      isCustomerUpload: true
    };
  };

  const handleFilesSelected = async (fileList, forceTargetSlot = false) => {
    const validFiles = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!validFiles.length) return;

    state.photoHandoff = 'upload';
    const label = document.getElementById('uploadFileName');
    if (label) label.textContent = `Uploading ${validFiles.length}...`;

    const results = await Promise.all(validFiles.slice(0, 6).map(uploadSingleFileToServer));

    if (forceTargetSlot || results.length === 1) {
      const targetIdx = state.activeSlotIndex;
      state.slots[targetIdx] = {
        ...state.slots[targetIdx],
        ...results[0],
        zoom: 100,
        posX: 50,
        posY: 50
      };
      // Auto-advance to next un-uploaded slot if available so multi-frame setup flows effortlessly
      if (state.slotCount > 1) {
        const nextEmpty = state.slots
          .slice(0, state.slotCount)
          .findIndex((s, idx) => idx > targetIdx && !s.isCustomerUpload);
        if (nextEmpty !== -1) state.activeSlotIndex = nextEmpty;
      }
    } else {
      results.forEach((res, i) => {
        if (i < state.slots.length) {
          state.slots[i] = { ...state.slots[i], ...res, zoom: 100, posX: 50, posY: 50 };
        }
      });
      state.activeSlotIndex = 0;
    }

    state.showCropTip = true;
    syncZoomSlider();
    updateStudioUI();
    showToast(`Uploaded ${results.length} photo(s) · drag inside frame to crop`);
  };

  // =========================================================================
  // 5. AD-INTENT PERSONALIZATION & INLINE PIN DELIVERY ESTIMATOR
  // =========================================================================

  const applyAdIntent = (intentKey, fromSimulatorClick = false) => {
    const preset = AD_INTENT_PRESETS[intentKey] || AD_INTENT_PRESETS.default;
    state.adIntent = AD_INTENT_PRESETS[intentKey] ? intentKey : 'default';

    document.querySelectorAll('.ad-sim-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-ad-intent') === state.adIntent);
    });

    const eyebrowEl = document.getElementById('heroEyebrowBadge');
    const headlineEl = document.getElementById('heroHeadline');
    const subheadlineEl = document.getElementById('heroSubheadline');
    if (eyebrowEl) eyebrowEl.textContent = preset.eyebrow;
    if (headlineEl) headlineEl.textContent = preset.headline;
    if (subheadlineEl) subheadlineEl.textContent = preset.subheadline;

    document.querySelector(`.seg-btn[data-pack="${preset.pack}"]`)?.click();
    document.querySelector(`.size-tile[data-size="${preset.size}"]`)?.click();
    document.querySelector(`.color-circle[data-moulding="${preset.moulding}"]`)?.click();
    document.querySelector(`[data-mount-style="${preset.mountStyle}"]`)?.click();
    document.querySelector(`[data-filter="${preset.filter}"]`)?.click();
    document.querySelector(`.wall-dot[data-wall-color="${preset.wallColor}"]`)?.click();

    const giftWrapCheck = document.getElementById('addonGiftWrap');
    if (giftWrapCheck) giftWrapCheck.checked = Boolean(preset.giftWrap);

    const repairCheck = document.getElementById('freePhotoRepairCheck');
    if (repairCheck) {
      repairCheck.checked = Boolean(preset.freeRepair);
      state.freePhotoRepair = Boolean(preset.freeRepair);
    }
    updateStudioUI();

    if (fromSimulatorClick) {
      try {
        const nextUrl =
          state.adIntent === 'default' ? window.location.pathname : `${window.location.pathname}?intent=${state.adIntent}`;
        window.history.replaceState(null, '', nextUrl);
      } catch (_) {}
      showToast(`Ad Landing View: ${preset.headline}`);
    }
  };

  const computeDeliveryWindow = (pin) => {
    const prefix2 = pin.slice(0, 2);
    let minDays = 4;
    let maxDays = 6;
    if (pin.startsWith('841')) {
      minDays = 1;
      maxDays = 2;
    } else if (['80', '81', '82', '83', '84', '85', '22', '27', '21', '70', '71'].includes(prefix2)) {
      minDays = 2;
      maxDays = 4;
    } else if (['11', '12', '20', '40', '56', '50', '60'].includes(prefix2)) {
      minDays = 3;
      maxDays = 5;
    }

    const prefixMap = {
      '11': { city: 'New Delhi', state: 'Delhi' },
      '12': { city: 'Gurugram', state: 'Haryana' },
      '20': { city: 'Noida', state: 'Uttar Pradesh' },
      '22': { city: 'Lucknow', state: 'Uttar Pradesh' },
      '27': { city: 'Gorakhpur', state: 'Uttar Pradesh' },
      '40': { city: 'Mumbai', state: 'Maharashtra' },
      '56': { city: 'Bengaluru', state: 'Karnataka' },
      '70': { city: 'Kolkata', state: 'West Bengal' },
      '80': { city: 'Patna', state: 'Bihar' },
      '83': { city: 'Ranchi', state: 'Jharkhand' },
      '84': { city: pin === '841428' ? 'Gopalganj' : 'Muzaffarpur', state: 'Bihar' }
    };

    const fmt = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    const d1 = new Date();
    d1.setDate(d1.getDate() + minDays);
    const d2 = new Date();
    d2.setDate(d2.getDate() + maxDays);

    return {
      minDays,
      maxDays,
      rangeText: `${fmt(d1)} – ${fmt(d2)}`,
      fallbackGeo: prefixMap[prefix2] || null
    };
  };

  const handleQuickPinCheck = async () => {
    const quickInput = document.getElementById('quickPinInput');
    const etaDisplay = document.getElementById('inlineEtaDisplay');
    if (!quickInput || !etaDisplay) return;

    const pin = quickInput.value.replace(/\D/g, '').slice(0, 6);
    quickInput.value = pin;

    if (!/^[1-8][0-9]{5}$/.test(pin)) {
      showToast('Enter a valid 6-digit Indian PIN code');
      quickInput.focus();
      return;
    }

    const est = computeDeliveryWindow(pin);
    let cityLabel = est.fallbackGeo?.city || `PIN ${pin}`;
    etaDisplay.innerHTML = `🚚 Delivers <strong>${escapeHtml(est.rangeText)}</strong> to <strong>${escapeHtml(cityLabel)}</strong>`;

    // Pre-fill checkout PIN so customer never types PIN twice
    const checkoutPin = document.getElementById('customerPincode');
    if (checkoutPin) {
      checkoutPin.value = pin;
      lookupPincodeAndAutoFill(pin).then((resolvedCity) => {
        if (resolvedCity) {
          etaDisplay.innerHTML = `🚚 Delivers <strong>${escapeHtml(est.rangeText)}</strong> to <strong>${escapeHtml(resolvedCity)}</strong>`;
        }
      });
    }
  };

  // =========================================================================
  // 6. BIND STUDIO CONTROLS & SCROLL FLOATING BAR
  // =========================================================================

  const bindControls = () => {
    // Simulator Bar for Paid-Ads Intents
    document.querySelectorAll('.ad-sim-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyAdIntent(btn.getAttribute('data-ad-intent') || 'default', true);
      });
    });

    // Step 1 Slim Photo Bar (WhatsApp Later Toggle + Free Repair Toggle + Direct Wall Upload Pill)
    const freeRepairCheck = document.getElementById('freePhotoRepairCheck');
    if (freeRepairCheck) {
      freeRepairCheck.addEventListener('change', () => {
        state.freePhotoRepair = freeRepairCheck.checked;
        updateStudioUI();
      });
    }

    const waLaterBtn = document.getElementById('waLaterToggleBtn');
    if (waLaterBtn) {
      waLaterBtn.addEventListener('click', () => {
        state.photoHandoff = state.photoHandoff === 'whatsapp_later' ? 'upload' : 'whatsapp_later';
        updateStudioUI();
      });
    }

    const stageUploadBtn = document.getElementById('stageSlotUploadBtn');
    const singleFileInput = document.getElementById('singleSlotFileInput');
    if (stageUploadBtn) {
      stageUploadBtn.addEventListener('click', () => {
        state.photoHandoff = 'upload';
        singleFileInput?.click();
      });
    }
    if (singleFileInput) {
      singleFileInput.addEventListener('change', (e) => {
        if (e.target.files?.length) handleFilesSelected(e.target.files, true);
        singleFileInput.value = '';
      });
    }

    document.querySelectorAll('.wall-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '.wall-dot');
        state.wallColor = btn.getAttribute('data-wall-color') || 'alabaster';
        updateStudioUI();
      });
    });

    const fileInput = document.getElementById('photoFileInput');
    const dropzone = document.getElementById('uploadDropzone');

    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        if (e.target.files?.length) handleFilesSelected(e.target.files, false);
        fileInput.value = '';
      });
    }
    if (dropzone) {
      dropzone.addEventListener('click', () => {
        if (state.photoHandoff === 'whatsapp_later') {
          state.photoHandoff = 'upload';
          updateStudioUI();
        }
      });
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files, false);
      });
    }

    document.querySelectorAll('.sample-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.sample-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        const slot = state.slots[state.activeSlotIndex];
        slot.url = chip.getAttribute('data-sample');
        slot.w = parseInt(chip.getAttribute('data-w') || '2400', 10);
        slot.h = parseInt(chip.getAttribute('data-h') || '3000', 10);
        slot.posX = 50;
        slot.posY = 50;
        state.showCropTip = true;
        updateStudioUI();
      });
    });

    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '.seg-btn');
        state.pack = btn.getAttribute('data-pack') || 'single';
        state.slotCount = parseInt(btn.getAttribute('data-slots') || '1', 10);
        if (state.activeSlotIndex >= state.slotCount) state.activeSlotIndex = 0;
        updateStudioUI();
      });
    });

    const quickUpgrade = document.getElementById('quickUpgradeTrioBtn');
    if (quickUpgrade) {
      quickUpgrade.addEventListener('click', () => {
        document.querySelector('.seg-btn[data-pack="trio"]')?.click();
      });
    }

    document.querySelectorAll('.size-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        selectRadioOption(tile, '.size-tile');
        state.size = tile.getAttribute('data-size') || '8x12';
        state.singlePrice = parseInt(tile.getAttribute('data-single-price') || '699', 10);
        state.trioPrice = parseInt(tile.getAttribute('data-trio-price') || '1399', 10);
        state.gallery6Price = parseInt(tile.getAttribute('data-gallery6-price') || '1699', 10);
        state.widthIn = parseFloat(tile.getAttribute('data-w-in') || '8');
        state.heightIn = parseFloat(tile.getAttribute('data-h-in') || '12');
        state.mountHardwareDesc = tile.getAttribute('data-mount') || 'Wall Mount';
        updateStudioUI();
      });
    });

    document.querySelectorAll('.color-circle').forEach((circle) => {
      circle.addEventListener('click', () => {
        selectRadioOption(circle, '.color-circle');
        state.moulding = circle.getAttribute('data-moulding') || 'black';
        state.mouldingName = circle.getAttribute('data-moulding-name') || 'Matte Black';
        state.mouldingPrice = parseInt(circle.getAttribute('data-moulding-price') || '0', 10);
        updateStudioUI();
      });
    });

    document.querySelectorAll('[data-mount-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '[data-mount-style]');
        state.mountStyle = btn.getAttribute('data-mount-style') || 'museum';
        state.mountPrice = parseInt(btn.getAttribute('data-mount-price') || '0', 10);
        updateStudioUI();
      });
    });

    document.querySelectorAll('[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '[data-orient]');
        state.orientation = btn.getAttribute('data-orient') || 'portrait';
        updateStudioUI();
      });
    });

    const captionInput = document.getElementById('captionTitleInput');
    if (captionInput) {
      captionInput.addEventListener('input', () => {
        state.captionTitle = captionInput.value;
        updateStudioUI();
      });
    }

    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '[data-filter]');
        state.colorFilter = btn.getAttribute('data-filter') || 'none';
        updateStudioUI();
      });
    });

    document.querySelectorAll('[data-finish]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRadioOption(btn, '[data-finish]');
        state.paperFinish = btn.getAttribute('data-finish') || 'Anti-Glare Matte Lustre';
        updateStudioUI();
      });
    });

    const zoomRange = document.getElementById('zoomRange');
    const resetBtn = document.getElementById('resetCropBtn');

    if (zoomRange) {
      zoomRange.addEventListener('input', () => {
        state.slots[state.activeSlotIndex].zoom = parseInt(zoomRange.value, 10);
        state.showCropTip = true;
        syncZoomSlider();
        updateStudioUI();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const slot = state.slots[state.activeSlotIndex];
        slot.zoom = 100;
        slot.posX = 50;
        slot.posY = 50;
        syncZoomSlider();
        updateStudioUI();
      });
    }

    // Inline PIN Delivery Estimator
    const quickPinInput = document.getElementById('quickPinInput');
    const quickPinBtn = document.getElementById('quickPinCheckBtn');
    if (quickPinBtn) quickPinBtn.addEventListener('click', handleQuickPinCheck);
    if (quickPinInput) {
      quickPinInput.addEventListener('input', () => {
        const clean = quickPinInput.value.replace(/\D/g, '').slice(0, 6);
        quickPinInput.value = clean;
        if (/^[1-8][0-9]{5}$/.test(clean)) handleQuickPinCheck();
      });
      quickPinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleQuickPinCheck();
        }
      });
    }

    // Scroll-Triggered Floating Conversion Bar for Below-the-Fold Ad Readers
    const studioTop = document.getElementById('studioTopSection');
    const floatingBar = document.getElementById('floatingScrollCta');
    if (studioTop && floatingBar && 'IntersectionObserver' in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          floatingBar.hidden = entry.isIntersecting;
        },
        { threshold: 0.06 }
      );
      obs.observe(studioTop);
    }

    document.getElementById('scrollBackToStudioBtn')?.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('floatingQuickOrderBtn')?.addEventListener('click', () => {
      document.getElementById('directCheckoutBtn')?.click();
    });
  };

  // =========================================================================
  // 7. DIRECT EXPRESS CHECKOUT, RAZORPAY SDK & WHATSAPP PHOTO HANDOFF
  // =========================================================================

  const ORDERS_STORAGE_KEY = 'darpan_studio_orders_v2';
  const LEADS_STORAGE_KEY = 'darpan_abandoned_leads_v3';

  let pendingOrderDraft = null;
  let razorpayScriptPromise = null;

  const ensureRazorpaySdk = () => {
    if (window.Razorpay) return Promise.resolve(true);
    if (razorpayScriptPromise) return razorpayScriptPromise;
    razorpayScriptPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.async = true;
      s.onload = () => resolve(Boolean(window.Razorpay));
      s.onerror = () => {
        razorpayScriptPromise = null;
        resolve(false);
      };
      document.head.appendChild(s);
    });
    return razorpayScriptPromise;
  };

  const buildCurrentOrderItem = () => {
    const pricing = calculateCurrentPrice();
    const shipSpec = getShipmentSpec(state.size, state.pack);
    const activeSlots = state.slots.slice(0, state.slotCount);
    const customerPhotos =
      state.photoHandoff === 'whatsapp_later'
        ? []
        : activeSlots
            .map((s, idx) => ({
              url: s.url,
              storagePath: s.storagePath || '',
              name: s.name,
              slotNumber: idx + 1,
              isCustomerUpload: Boolean(s.isCustomerUpload),
              zoom: s.zoom || 100,
              posX: s.posX ?? 50,
              posY: s.posY ?? 50
            }))
            .filter((p) => p.isCustomerUpload || Boolean(p.storagePath));
    const uploadedCount = customerPhotos.length;

    return {
      id: `ITEM-${Date.now()}`,
      title: `${PACK_LABELS[state.pack]} (${state.widthIn}"×${state.heightIn}")`,
      pack: state.pack,
      size: state.size,
      orientation: state.orientation,
      mouldingName: state.mouldingName,
      mountStyle: state.mountStyle,
      captionTitle: state.mountStyle === 'polaroid' ? state.captionTitle : '',
      paperFinish: state.paperFinish,
      colorFilter: state.colorFilter,
      photoHandoff: state.photoHandoff,
      freePhotoRepair: Boolean(state.freePhotoRepair),
      expectedPhotoCount: state.slotCount,
      hasCustomerUploads: uploadedCount > 0,
      uploadedCount,
      noNailStrips: true,
      uploadedPhotos: customerPhotos,
      photoSrc: activeSlots[state.activeSlotIndex]?.url || activeSlots[0].url,
      dpi: calculateActiveSlotDpi(),
      qty: 1,
      unitPrice: pricing.totalPrice,
      lineTotal: pricing.totalPrice,
      shipSpec
    };
  };

  const calculateExpressFinancials = (item) => {
    const giftWrap = Boolean(document.getElementById('addonGiftWrap')?.checked);
    const extraStrips = Boolean(document.getElementById('addonExtraStrips')?.checked);
    const gift = giftWrap ? 99 : 0;
    const strips = extraStrips ? 69 : 0;
    const subtotal = item.lineTotal + gift + strips;
    const shipping = subtotal > 0 && subtotal < 999 ? 99 : 0;
    const launchDiscount = subtotal >= 999 ? 100 : 0;
    const basePayable = Math.max(0, subtotal + shipping - launchDiscount);
    const couponEval = evaluateAppliedCoupon(basePayable);
    const couponDiscount = couponEval.eligible ? couponEval.discountAmountInr : 0;
    const couponCode = couponEval.eligible ? couponEval.code : '';
    const discount = launchDiscount + couponDiscount;
    const grandTotal = Math.max(1, basePayable - couponDiscount);

    return {
      giftWrap,
      extraStrips,
      subtotal,
      shipping,
      launchDiscount,
      basePayable,
      couponCode,
      couponDiscount,
      couponEval,
      discount,
      grandTotal,
      payNow: grandTotal,
      payOnDelivery: 0
    };
  };

  const renderExpressCheckoutSheet = () => {
    const card = document.getElementById('expressOrderCard');
    const submitBtn = document.getElementById('submitOrderBtn');
    const toggleBtn = document.getElementById('couponToggleBtn');
    const drawerPane = document.getElementById('couponDrawerPane');
    const appliedBar = document.getElementById('couponAppliedBar');
    const appliedText = document.getElementById('couponAppliedText');
    const item = buildCurrentOrderItem();
    const bill = calculateExpressFinancials(item);

    if (card) {
      const photoNote =
        item.photoHandoff === 'whatsapp_later' || !item.hasCustomerUploads
          ? '💬 Photos on WhatsApp'
          : `✓ ${item.uploadedCount}/${state.slotCount} photo(s)`;
      const repairBadge = item.freePhotoRepair ? ' · ✨ Free Repair' : '';
      const shipLabel = bill.shipping === 0 ? 'Free Shipping' : `+₹${bill.shipping} Shipping`;
      const priceHtml =
        bill.couponDiscount > 0
          ? `<strong><s class="express-order-strike">₹${bill.basePayable.toLocaleString('en-IN')}</s>₹${bill.grandTotal.toLocaleString('en-IN')}</strong><span>-₹${bill.couponDiscount.toLocaleString('en-IN')} (${escapeHtml(bill.couponCode)}) · ${shipLabel}</span>`
          : `<strong>₹${bill.grandTotal.toLocaleString('en-IN')}</strong><span>${shipLabel}</span>`;

      card.innerHTML = `
        <div class="express-order-left">
          <img src="${item.photoSrc}" alt="${escapeHtml(item.title)}" class="express-order-thumb">
          <div>
            <strong class="express-order-title">${escapeHtml(item.title)}</strong>
            <span class="express-order-meta">${escapeHtml(item.mouldingName)} · ${photoNote}${repairBadge}</span>
          </div>
        </div>
        <div class="express-order-price">
          ${priceHtml}
        </div>
      `;
    }

    if (toggleBtn && drawerPane && appliedBar && appliedText) {
      if (bill.couponEval.active && bill.couponEval.eligible) {
        toggleBtn.hidden = true;
        toggleBtn.setAttribute('aria-expanded', 'false');
        drawerPane.hidden = true;
        appliedBar.hidden = false;
        appliedBar.className = 'coupon-applied-bar';
        appliedText.textContent = `✓ ${bill.couponEval.code} applied · Saved ₹${bill.couponDiscount.toLocaleString('en-IN')}`;
      } else if (bill.couponEval.active && !bill.couponEval.eligible) {
        toggleBtn.hidden = true;
        toggleBtn.setAttribute('aria-expanded', 'false');
        drawerPane.hidden = true;
        appliedBar.hidden = false;
        appliedBar.className = 'coupon-applied-bar is-min-warn';
        appliedText.textContent = `🏷️ ${bill.couponEval.code} · ${bill.couponEval.reason}`;
      } else {
        appliedBar.hidden = true;
        if (state.couponDrawerOpen) {
          toggleBtn.hidden = true;
          toggleBtn.setAttribute('aria-expanded', 'true');
          drawerPane.hidden = false;
        } else {
          toggleBtn.hidden = false;
          toggleBtn.setAttribute('aria-expanded', 'false');
          drawerPane.hidden = true;
        }
      }
    }

    if (submitBtn) {
      submitBtn.textContent = `Pay ₹${bill.grandTotal.toLocaleString('en-IN')} via Razorpay →`;
    }
  };

  const removeAppliedCoupon = (silent = false) => {
    const prevCode = state.appliedCoupon?.code || '';
    state.appliedCoupon = null;
    state.couponDrawerOpen = false;
    try {
      sessionStorage.removeItem(COUPON_STORAGE_KEY);
    } catch (_) {}
    const input = document.getElementById('couponCodeInput');
    const feedback = document.getElementById('couponFeedbackMsg');
    if (input) {
      input.value = '';
      input.removeAttribute('aria-invalid');
    }
    if (feedback) {
      feedback.hidden = true;
      feedback.textContent = '';
      feedback.classList.remove('is-error');
    }
    updateStudioUI();
    renderExpressCheckoutSheet();
    if (!silent && prevCode) {
      showToast(`Removed code ${prevCode}`);
    }
  };

  const applyCouponFromServer = async (rawCode, { fromUrl = false } = {}) => {
    const cleanCode = String(rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const input = document.getElementById('couponCodeInput');
    const applyBtn = document.getElementById('couponApplyBtn');
    const feedback = document.getElementById('couponFeedbackMsg');

    const setCouponError = (msg) => {
      if (!fromUrl) {
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        }
        if (feedback) {
          feedback.hidden = false;
          feedback.classList.add('is-error');
          feedback.textContent = msg;
        }
      } else {
        showToast(msg);
      }
    };

    if (!cleanCode) {
      setCouponError('Enter a valid creator or promo code.');
      return false;
    }

    const checkoutOpen = Boolean(document.getElementById('checkoutDialog')?.open);
    const baseAmount = checkoutOpen
      ? calculateExpressFinancials(buildCurrentOrderItem()).basePayable
      : calculateCurrentPrice().listedPayable;

    if (applyBtn) {
      applyBtn.disabled = true;
      applyBtn.textContent = 'Checking...';
    }

    try {
      const res = await fetch('/api/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode, amountInr: baseAmount })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok || !data.valid) {
        setCouponError(data.error || `Code "${cleanCode}" is invalid or expired.`);
        return false;
      }

      state.appliedCoupon = {
        code: data.code,
        discountType: data.discountType === 'flat' ? 'flat' : 'percent',
        discountValue: Number(data.discountValue ?? data.discountPct ?? 0),
        minOrderInr: Number(data.minOrderInr || 0),
        maxDiscountInr: Number(data.maxDiscountInr || 1000),
        channel: String(data.channel || 'CREATOR').toUpperCase(),
        creatorName: String(data.creatorName || ''),
        label: String(data.label || '')
      };
      state.couponDrawerOpen = false;

      try {
        sessionStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(state.appliedCoupon));
      } catch (_) {}

      if (input) {
        input.value = '';
        input.removeAttribute('aria-invalid');
      }
      if (feedback) {
        feedback.hidden = true;
        feedback.textContent = '';
        feedback.classList.remove('is-error');
      }

      updateStudioUI();
      renderExpressCheckoutSheet();

      const liveEval = evaluateAppliedCoupon(baseAmount);
      if (liveEval.eligible) {
        showToast(`🏷️ ${data.code} applied · Saved ₹${liveEval.discountAmountInr.toLocaleString('en-IN')}`);
      } else {
        showToast(`🏷️ ${data.code} added · ${liveEval.reason}`);
      }
      return true;
    } catch (_) {
      setCouponError('Could not verify code right now. Please retry.');
      return false;
    } finally {
      if (applyBtn) {
        applyBtn.disabled = false;
        applyBtn.textContent = 'Apply';
      }
    }
  };

  const lookupPincodeAndAutoFill = async (pin) => {
    const cityInput = document.getElementById('customerCity');
    const stateSelect = document.getElementById('customerState');
    const pinStatus = document.getElementById('pincodeServiceStatus');
    const est = computeDeliveryWindow(pin);

    if (est.fallbackGeo) {
      if (cityInput && !cityInput.value) cityInput.value = est.fallbackGeo.city;
      if (stateSelect) stateSelect.value = est.fallbackGeo.state;
    }

    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
      if (res.ok) {
        const data = await res.json();
        const po = data?.[0]?.PostOffice?.[0];
        if (po) {
          if (cityInput && po.District) cityInput.value = po.District;
          if (stateSelect && po.State) {
            const opt = Array.from(stateSelect.options).find(
              (o) => o.value.toLowerCase() === po.State.toLowerCase()
            );
            if (opt) stateSelect.value = opt.value;
          }
        }
      }
    } catch (_) {}

    const resolvedCity = cityInput?.value || pin;
    if (pinStatus) {
      pinStatus.hidden = false;
      pinStatus.textContent = `🚚 Estimated Delivery: ${est.rangeText} to ${resolvedCity}`;
    }
    return resolvedCity;
  };

  const bindCheckoutAndPolicies = () => {
    const checkoutDialog = document.getElementById('checkoutDialog');
    const pgDialog = document.getElementById('paymentGatewayDialog');
    const successDialog = document.getElementById('orderSuccessDialog');
    const checkoutForm = document.getElementById('checkoutForm');

    const finalizeConfirmedOrder = async (paymentId, extraFields = {}, alreadyPersistedOnServer = false) => {
      if (!pendingOrderDraft) return;
      const confirmed = {
        ...pendingOrderDraft,
        ...extraFields,
        paymentId,
        paymentStatus: 'VERIFIED'
      };
      const needsWhatsAppPhotos = confirmed.items.some(
        (i) => i.photoHandoff === 'whatsapp_later' || !i.hasCustomerUploads
      );

      try {
        const list = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
        list.unshift(confirmed);
        localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(list));
      } catch (_) {}

      trackMetaEvent(
        'Purchase',
        {
          content_name: confirmed.itemsSummary,
          content_category: 'Custom Photo Frames',
          content_type: 'product',
          content_ids: (confirmed.items || []).map((i) => `${i.pack}_${i.size}_${i.mouldingName}`),
          num_items: (confirmed.items || []).length || 1,
          value: Number(confirmed.grandTotal) || 0,
          currency: 'INR',
          order_id: confirmed.orderId
        },
        { eventID: confirmed.orderId }
      );

      if (!alreadyPersistedOnServer) {
        try {
          await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(confirmed)
          });
        } catch (_) {}
      }

      pendingOrderDraft = null;
      checkoutForm?.reset();
      if (pgDialog?.open) pgDialog.close();
      if (checkoutDialog?.open) checkoutDialog.close();

      const hasFreeRepair = confirmed.items.some((i) => i.freePhotoRepair);
      const repairTag = hasFreeRepair ? ' + ✨ Free Lab Photo Repair' : '';

      const detailsBox = document.getElementById('orderSuccessDetails');
      const waLink = document.getElementById('postOrderWhatsAppLink');
      if (detailsBox && waLink && successDialog) {
        const waText = needsWhatsAppPhotos
          ? `Hi Darpan Color Lab! Order ID: ${confirmed.orderId} (${confirmed.itemsSummary}${repairTag} · Paid ₹${confirmed.grandTotal}). Sending photo(s) below for crop & frame proof!`
          : `Hi Darpan Color Lab! Order ID: ${confirmed.orderId} (${confirmed.itemsSummary}${repairTag} · Paid ₹${confirmed.grandTotal}). Please send my finished-frame WhatsApp proof before dispatch!`;

        detailsBox.innerHTML = needsWhatsAppPhotos
          ? `<strong>Order ID: ${escapeHtml(confirmed.orderId)} · Paid ₹${confirmed.grandTotal.toLocaleString('en-IN')}</strong><p style="margin-top:0.4rem;"><strong>Next:</strong> Tap below to send your photo(s) on WhatsApp for crop &amp; frame approval.</p>`
          : `<strong>Order ID: ${escapeHtml(confirmed.orderId)} · Paid ₹${confirmed.grandTotal.toLocaleString('en-IN')}</strong><p style="margin-top:0.4rem;">Payment ID: <code>${escapeHtml(confirmed.paymentId || '')}</code> · Queued for silver-halide printing. Tap below for your WhatsApp frame proof.</p>`;

        waLink.href = `https://wa.me/${STUDIO_WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}`;
        waLink.textContent = needsWhatsAppPhotos
          ? '💬 Send Photos on WhatsApp Now →'
          : '💬 Get Frame Proof & Tracking on WhatsApp →';
        successDialog.showModal();
      } else {
        showToast(`🎉 Order ${confirmed.orderId} Confirmed!`);
      }
    };

    document.getElementById('directCheckoutBtn')?.addEventListener('click', () => {
      renderExpressCheckoutSheet();
      const item = buildCurrentOrderItem();
      const bill = calculateExpressFinancials(item);
      trackMetaEvent('InitiateCheckout', {
        content_name: item.title,
        content_category: 'Custom Photo Frames',
        content_ids: [`${item.pack}_${item.size}_${item.mouldingName}`],
        content_type: 'product',
        num_items: 1,
        value: Number(bill.payNow) || 0,
        currency: 'INR'
      });
      checkoutDialog?.showModal();
    });

    document.getElementById('orderOnWhatsAppBtn')?.addEventListener('click', () => {
      const pricing = calculateCurrentPrice();
      const title = `${PACK_LABELS[state.pack]} (${state.widthIn}"×${state.heightIn}")`;
      trackMetaEvent('Contact', {
        content_name: title,
        value: Number(pricing.netPayable) || 0,
        currency: 'INR'
      });
      const repairNote = state.freePhotoRepair ? ' + Free Photo Repair' : '';
      const couponNote =
        pricing.couponDiscount > 0 ? ` · Code ${pricing.couponEval.code} (-₹${pricing.couponDiscount})` : '';
      const msg = `Hi Darpan Color Lab! I want to order: ${title} in ${state.mouldingName} (${state.mountStyle}${repairNote})${couponNote} · Net ₹${pricing.netPayable}. Sharing my photo(s) below!`;
      window.open(`https://wa.me/${STUDIO_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    });

    document.getElementById('dockCouponChip')?.addEventListener('click', () => removeAppliedCoupon(false));
    document.getElementById('couponRemoveBtn')?.addEventListener('click', () => removeAppliedCoupon(false));

    document.getElementById('couponToggleBtn')?.addEventListener('click', () => {
      state.couponDrawerOpen = true;
      renderExpressCheckoutSheet();
      document.getElementById('couponCodeInput')?.focus();
    });

    document.getElementById('couponCloseDrawerBtn')?.addEventListener('click', () => {
      state.couponDrawerOpen = false;
      const input = document.getElementById('couponCodeInput');
      const feedback = document.getElementById('couponFeedbackMsg');
      if (input) input.removeAttribute('aria-invalid');
      if (feedback) {
        feedback.hidden = true;
        feedback.classList.remove('is-error');
      }
      renderExpressCheckoutSheet();
    });

    const couponInput = document.getElementById('couponCodeInput');
    if (couponInput) {
      couponInput.addEventListener('input', () => {
        couponInput.removeAttribute('aria-invalid');
        const feedback = document.getElementById('couponFeedbackMsg');
        if (feedback && feedback.classList.contains('is-error')) {
          feedback.hidden = true;
          feedback.textContent = '';
          feedback.classList.remove('is-error');
        }
      });

      couponInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          applyCouponFromServer(couponInput.value, { fromUrl: false });
        }
      });
    }

    document.getElementById('couponApplyBtn')?.addEventListener('click', () => {
      applyCouponFromServer(document.getElementById('couponCodeInput')?.value || '', { fromUrl: false });
    });

    ['addonGiftWrap', 'addonExtraStrips'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', renderExpressCheckoutSheet);
    });

    const pinInput = document.getElementById('customerPincode');
    if (pinInput) {
      pinInput.addEventListener('input', () => {
        const pin = pinInput.value.replace(/\D/g, '').slice(0, 6);
        pinInput.value = pin;
        if (/^[1-8][0-9]{5}$/.test(pin)) lookupPincodeAndAutoFill(pin);
      });
    }

    const phoneInput = document.getElementById('customerPhone');
    if (phoneInput) {
      phoneInput.addEventListener('blur', () => {
        const d = phoneInput.value.replace(/\D/g, '');
        if (d.length === 12 && d.startsWith('91')) phoneInput.value = d.slice(2);
        else if (d.length === 11 && d.startsWith('0')) phoneInput.value = d.slice(1);
        else if (d.length === 10) phoneInput.value = d;
      });
    }

    if (checkoutForm) {
      UserInvalidFallback.init(checkoutForm);
      checkoutForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!checkoutForm.checkValidity()) {
          checkoutForm.reportValidity();
          return;
        }

        const currentItem = buildCurrentOrderItem();
        const bill = calculateExpressFinancials(currentItem);
        const pin = document.getElementById('customerPincode').value.trim();
        const custName = document.getElementById('customerName').value.trim();
        const custPhone = document.getElementById('customerPhone').value.replace(/\D/g, '').slice(-10);
        const urlParams = new URLSearchParams(window.location.search);
        const utmSource = urlParams.get('utm_source') || '';
        const utmMedium = urlParams.get('utm_medium') || '';
        const utmCampaign = urlParams.get('utm_campaign') || '';
        const qrRef = urlParams.get('qr') || urlParams.get('ref') || '';
        let attributionChannel = 'DIRECT';
        if (bill.couponCode && bill.couponEval.channel === 'CREATOR') attributionChannel = 'CREATOR';
        else if (bill.couponCode && bill.couponEval.channel === 'QR_REPEAT') attributionChannel = 'QR_REPEAT';
        else if (qrRef) attributionChannel = 'QR_REPEAT';
        else if (/creator|influencer|affiliate/i.test(utmMedium) || /creator/i.test(utmSource)) attributionChannel = 'CREATOR';
        else if (utmSource || utmMedium || urlParams.get('fbclid') || urlParams.get('gclid')) attributionChannel = 'PAID';

        const addonSuffix = [
          bill.giftWrap ? 'Gift Wrap' : '',
          bill.extraStrips ? '+8 3M Strips' : ''
        ]
          .filter(Boolean)
          .join(' + ');

        pendingOrderDraft = {
          orderId: `DRP-${Math.floor(10000 + Math.random() * 90000)}`,
          createdAt: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
          customer: {
            name: custName,
            phone: custPhone,
            email: '',
            address: document.getElementById('customerAddress').value.trim(),
            pincode: pin,
            city: document.getElementById('customerCity').value.trim(),
            state: document.getElementById('customerState').value
          },
          items: [currentItem],
          itemsSummary: `1× ${currentItem.title} [${currentItem.mouldingName}]${addonSuffix ? ` + ${addonSuffix}` : ''}`,
          avgDpi: currentItem.dpi,
          boxDimension: currentItem.shipSpec.box,
          chargeableKg: currentItem.shipSpec.slabKg,
          recommendedCourier:
            pin.startsWith('8') || pin.startsWith('2')
              ? 'Delhivery One Surface'
              : 'Shiprocket (Blue Dart / Delhivery)',
          paymentMode: 'prepaid',
          giftWrap: bill.giftWrap,
          extraStrips: bill.extraStrips,
          subtotal: bill.subtotal,
          shipping: bill.shipping,
          launchDiscount: bill.launchDiscount,
          couponCode: bill.couponCode,
          couponDiscount: bill.couponDiscount,
          creatorCode: bill.couponCode || '',
          discount: bill.discount,
          grandTotal: bill.grandTotal,
          payNow: bill.payNow,
          payOnDelivery: 0,
          attributionChannel,
          utmSource,
          utmMedium,
          utmCampaign
        };

        // Pre-Razorpay WhatsApp recovery lead capture (Browser + Supabase cloud sync)
        try {
          const leads = JSON.parse(localStorage.getItem(LEADS_STORAGE_KEY) || '[]');
          leads.unshift({
            orderId: pendingOrderDraft.orderId,
            createdAt: pendingOrderDraft.createdAt,
            name: custName,
            phone: custPhone,
            pincode: pin,
            item: pendingOrderDraft.itemsSummary,
            amount: bill.payNow
          });
          localStorage.setItem(LEADS_STORAGE_KEY, JSON.stringify(leads.slice(0, 100)));
        } catch (_) {}

        fetch('/api/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            leadRef: pendingOrderDraft.orderId,
            customer: pendingOrderDraft.customer,
            itemsSummary: pendingOrderDraft.itemsSummary,
            amount: bill.payNow,
            attributionChannel
          })
        }).catch(() => {});

        trackMetaEvent(
          'Lead',
          {
            content_name: pendingOrderDraft.itemsSummary,
            value: Number(bill.payNow) || 0,
            currency: 'INR'
          },
          { eventID: `LEAD-${pendingOrderDraft.orderId}` }
        );

        // Re-check server config dynamically in case Razorpay keys were just added to .env.local
        if (!RAZORPAY_KEY_ID) {
          await loadServerConfig();
        }

        // Launch official Razorpay Checkout SDK with server-side Order ID + HMAC-SHA256 verification
        if (RAZORPAY_KEY_ID) {
          const submitBtn = document.getElementById('submitOrderBtn');
          const origBtnLabel = submitBtn ? submitBtn.textContent : 'Pay & Confirm Order →';
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Opening Razorpay Checkout...';
          }

          try {
            const [sdkReady, orderRes] = await Promise.all([
              ensureRazorpaySdk(),
              fetch('/api/razorpay/order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  baseAmountInr: bill.basePayable,
                  amountInr: bill.payNow,
                  couponCode: bill.couponCode,
                  receipt: pendingOrderDraft.orderId,
                  notes: {
                    order_ref: pendingOrderDraft.orderId,
                    customer_name: custName,
                    customer_phone: custPhone,
                    pincode: pin,
                    item: pendingOrderDraft.itemsSummary,
                    coupon_code: bill.couponCode || ''
                  }
                })
              })
            ]);

            const rzpOrderData = await orderRes.json().catch(() => ({}));
            if (!sdkReady || !window.Razorpay || !orderRes.ok || !rzpOrderData.ok) {
              throw new Error(rzpOrderData.error || 'Could not initialize Razorpay Checkout.');
            }

            if (Number(rzpOrderData.verifiedAmountInr) > 0 && pendingOrderDraft) {
              pendingOrderDraft.grandTotal = Number(rzpOrderData.verifiedAmountInr);
              pendingOrderDraft.payNow = Number(rzpOrderData.verifiedAmountInr);
            }

            if (checkoutDialog?.open) checkoutDialog.close();

            const rzp = new window.Razorpay({
              key: rzpOrderData.keyId || RAZORPAY_KEY_ID,
              amount: rzpOrderData.amount,
              currency: rzpOrderData.currency || 'INR',
              name: 'Darpan Color Lab',
              description: `${currentItem.title} · ${currentItem.mouldingName}`,
              order_id: rzpOrderData.razorpayOrderId,
              prefill: {
                name: custName,
                contact: `+91${custPhone}`
              },
              notes: {
                order_ref: pendingOrderDraft.orderId,
                pincode: pin
              },
              theme: { color: '#141413' },
              modal: {
                ondismiss: () => {
                  if (pendingOrderDraft && checkoutDialog && !checkoutDialog.open) {
                    checkoutDialog.showModal();
                  }
                }
              },
              handler: async (response) => {
                try {
                  const verifyRes = await fetch('/api/razorpay/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      razorpay_order_id: response.razorpay_order_id,
                      razorpay_payment_id: response.razorpay_payment_id,
                      razorpay_signature: response.razorpay_signature,
                      order: pendingOrderDraft
                    })
                  });
                  const verifyData = await verifyRes.json().catch(() => ({}));
                  if (!verifyRes.ok || !verifyData.ok) {
                    throw new Error(verifyData.error || 'Signature verification failed.');
                  }
                  await finalizeConfirmedOrder(
                    response.razorpay_payment_id,
                    {
                      razorpayOrderId: response.razorpay_order_id,
                      paymentGateway: 'razorpay'
                    },
                    true
                  );
                } catch (verifyErr) {
                  showToast(verifyErr.message || 'Payment verification error. Contact WhatsApp support.');
                  if (checkoutDialog && !checkoutDialog.open) checkoutDialog.showModal();
                }
              }
            });

            rzp.on('payment.failed', (failEvt) => {
              showToast(failEvt?.error?.description || 'Payment failed. Please retry.');
            });

            rzp.open();
          } catch (err) {
            showToast(err.message || 'Could not start Razorpay Checkout.');
          } finally {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = origBtnLabel;
            }
          }
          return;
        }

        // Local preview Razorpay simulation sheet (when RAZORPAY_KEY_ID is not set yet)
        document.getElementById('pgOrderSubtitle').textContent = `Darpan Color Lab · ${pendingOrderDraft.orderId}`;
        document.getElementById('pgAmountDisplay').textContent = `₹${bill.payNow.toLocaleString('en-IN')}`;
        document.getElementById('pgModeNote').textContent =
          bill.couponDiscount > 0
            ? `UPI · GPay · PhonePe · Cards (${bill.couponCode}: -₹${bill.couponDiscount} Applied)`
            : bill.launchDiscount > 0
              ? 'UPI · GPay · PhonePe · Cards (₹100 Launch Offer Applied)'
              : 'UPI · GPay · PhonePe · Cards';
        const payBtn = document.getElementById('confirmPaymentSuccessBtn');
        if (payBtn) payBtn.textContent = `✓ Pay ₹${bill.payNow.toLocaleString('en-IN')} Now`;
        pgDialog?.showModal();
      });
    }

    document.getElementById('confirmPaymentSuccessBtn')?.addEventListener('click', () => {
      const paymentId = `pay_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
      finalizeConfirmedOrder(paymentId);
    });


    // Interactive Customer Room Setups (Ribbon + Masonry Grid)
    const applyWallPresetFromShot = (shotBtn) => {
      const pack = shotBtn.getAttribute('data-preset-pack');
      const size = shotBtn.getAttribute('data-preset-size');
      const moulding = shotBtn.getAttribute('data-preset-moulding');
      const wallTag = shotBtn.getAttribute('data-wall-tag') || 'Customer Wall Setup';

      if (pack) document.querySelector(`.seg-btn[data-pack="${pack}"]`)?.click();
      if (size) document.querySelector(`.size-tile[data-size="${size}"]`)?.click();
      if (moulding) document.querySelector(`.color-circle[data-moulding="${moulding}"]`)?.click();

      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`✨ Loaded "${wallTag}" · upload photos or WhatsApp later`);
    };

    document.querySelectorAll('#customerRibbonTrack .customer-wall-shot').forEach((shotBtn) => {
      shotBtn.addEventListener('click', () => applyWallPresetFromShot(shotBtn));
    });

    const viewRibbonBtn = document.getElementById('viewRibbonModeBtn');
    const viewGridBtn = document.getElementById('viewGridModeBtn');
    const ribbonViewport = document.getElementById('customerRibbonViewport');
    const masonryGrid = document.getElementById('wallsMasonryGrid');

    if (viewRibbonBtn && viewGridBtn && ribbonViewport && masonryGrid) {
      viewRibbonBtn.addEventListener('click', () => {
        viewRibbonBtn.classList.add('active');
        viewGridBtn.classList.remove('active');
        ribbonViewport.hidden = false;
        masonryGrid.hidden = true;
      });

      viewGridBtn.addEventListener('click', () => {
        viewGridBtn.classList.add('active');
        viewRibbonBtn.classList.remove('active');
        ribbonViewport.hidden = true;
        masonryGrid.hidden = false;

        if (!masonryGrid.children.length) {
          const uniqueShots = document.querySelectorAll(
            '#customerRibbonTrack .customer-wall-shot:not([aria-hidden="true"])'
          );
          uniqueShots.forEach((shot) => {
            const clone = shot.cloneNode(true);
            clone.classList.remove('tall');
            clone.addEventListener('click', () => applyWallPresetFromShot(clone));
            masonryGrid.appendChild(clone);
          });
        }
      });
    }

    document.getElementById('shareMyWallBtn')?.addEventListener('click', () => {
      const msg =
        'Hi Darpan Color Lab! Here is a photo of the frame wall I built at home (claiming my ₹100 wall showcase cashback):';
      window.open(`https://wa.me/${STUDIO_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    });
  };

  const loadServerConfig = async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.studioWhatsApp) STUDIO_WHATSAPP_NUMBER = cfg.studioWhatsApp;
        if (cfg.razorpayKeyId) RAZORPAY_KEY_ID = cfg.razorpayKeyId;
      }
    } catch (_) {}
  };

  const escapeHtml = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const showToast = (msg) => {
    const stack = document.getElementById('toastContainer');
    if (!stack) return;
    const t = document.createElement('div');
    t.className = 'toast-msg';
    t.textContent = msg;
    stack.appendChild(t);
    setTimeout(() => t.remove(), 3400);
  };

  document.addEventListener('DOMContentLoaded', () => {
    initDialogLightDismissFallback();
    initAriaInvalidSync();
    loadServerConfig();
    bindControls();
    bindCheckoutAndPolicies();
    syncZoomSlider();

    const params = new URLSearchParams(window.location.search);
    const urlCoupon = params.get('code') || params.get('coupon') || params.get('promo') || '';
    if (!urlCoupon) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(COUPON_STORAGE_KEY) || 'null');
        if (cached && cached.code) {
          state.appliedCoupon = cached;
        }
      } catch (_) {}
    }

    const urlIntent = params.get('intent');
    if (urlIntent && AD_INTENT_PRESETS[urlIntent]) {
      applyAdIntent(urlIntent, false);
    } else {
      updateStudioUI();
    }

    const initPricing = calculateCurrentPrice();
    trackMetaEvent('ViewContent', {
      content_name: `${PACK_LABELS[state.pack]} (${state.widthIn}"×${state.heightIn}")`,
      content_category: 'Custom Photo Frames',
      content_ids: [`${state.pack}_${state.size}_${state.mouldingName}`],
      content_type: 'product',
      value: Number(initPricing.netPayable) || 0,
      currency: 'INR'
    });

    if (urlCoupon) {
      applyCouponFromServer(urlCoupon, { fromUrl: true });
    }

    const camViewport = document.getElementById('roomCameraViewport');
    if (camViewport && 'ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        positionRoomCamera(computePhysicalGalleryGeometry());
      });
      ro.observe(camViewport);
    } else {
      window.addEventListener('resize', () => {
        positionRoomCamera(computePhysicalGalleryGeometry());
      });
    }
  });
})();
