import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  auth,
  db,
  getProvisionerAuth,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { initiateSandboxPayment } from './api';
import { mergeSiteContent } from './siteContent';
import type {
  AgentProfile,
  BusinessAccount,
  DeliveryRecord,
  GasOrder,
  HomepageSlide,
  OilcomUser,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Promotion,
  ProvisionedRole,
  ReferralCodeRecord,
  RoleProvision,
  SiteContentConfig,
  Station,
  StationStaffRole,
  SystemSettings,
} from '../types/oilcom';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function writeAuditLog(params: {
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = makeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorId: uid,
      actorEmail: auth.currentUser?.email || '',
      action: params.action,
      targetCollection: params.targetCollection,
      targetId: params.targetId,
      summary: params.summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${logId}`);
  }
}

export async function createNotification(params: {
  userId: string;
  titleSw: string;
  titleEn: string;
  bodySw: string;
  bodyEn: string;
  category: 'order' | 'rewards' | 'business' | 'agent' | 'system';
}): Promise<void> {
  const notifId = makeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      userId: params.userId,
      titleSw: params.titleSw.slice(0, 120),
      titleEn: params.titleEn.slice(0, 120),
      bodySw: params.bodySw.slice(0, 300),
      bodyEn: params.bodyEn.slice(0, 300),
      category: params.category,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function sendAdminNotifications(params: {
  recipientUids: string[];
  audienceLabel: string;
  titleSw: string;
  titleEn?: string;
  bodySw: string;
  bodyEn?: string;
  category: 'order' | 'rewards' | 'business' | 'agent' | 'system';
}): Promise<{ sentCount: number }> {
  const cleanTitleSw = params.titleSw.trim().slice(0, 120);
  const cleanTitleEn = (params.titleEn?.trim() || cleanTitleSw).slice(0, 120);
  const cleanBodySw = params.bodySw.trim().slice(0, 300);
  const cleanBodyEn = (params.bodyEn?.trim() || cleanBodySw).slice(0, 300);

  if (!cleanTitleSw || !cleanBodySw) {
    throw new Error('Weka kichwa na ujumbe wa taarifa.');
  }

  const validIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;
  const uniqueUids = Array.from(
    new Set(params.recipientUids.map((u) => u.trim()).filter((u) => validIdRegex.test(u)))
  );

  if (uniqueUids.length === 0) {
    throw new Error('Hakuna mpokeaji aliyepatikana kwa chaguo hili.');
  }

  const chunkSize = 450;
  for (let start = 0; start < uniqueUids.length; start += chunkSize) {
    const chunk = uniqueUids.slice(start, start + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((uid, idx) => {
      const notifId = `${makeId('ntf')}_${start + idx}`;
      batch.set(doc(db, 'notifications', notifId), {
        userId: uid,
        titleSw: cleanTitleSw,
        titleEn: cleanTitleEn,
        bodySw: cleanBodySw,
        bodyEn: cleanBodyEn,
        category: params.category,
        read: false,
        createdAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'notifications');
    }
  }

  await writeAuditLog({
    action: 'ADMIN_BROADCAST_NOTIFICATION',
    targetCollection: 'notifications',
    targetId: uniqueUids.length === 1 ? uniqueUids[0] : 'batch',
    summary: `[${params.audienceLabel}] (${uniqueUids.length}) ${cleanTitleSw}`.slice(0, 300),
  });

  return { sentCount: uniqueUids.length };
}

export async function placeCustomerOrder(params: {
  customerId: string;
  customerName: string;
  customerPhone: string;
  agentId: string;
  stationId: string;
  stationManagerUid?: string;
  stationAttendantUids?: string[];
  orderKind: 'gas' | 'fuel';
  fulfillmentType: 'delivery' | 'pickup';
  isEmergency?: boolean;
  emergencyFeeTzs?: number;
  vehicleDetails?: string;
  gpsLat?: number;
  gpsLng?: number;
  emergencyNotes?: string;
  deliveryAddress: string;
  items: { productId: string; productName: string; quantity: number; unitPriceTzs: number }[];
  paymentMethod: PaymentProvider;
  paymentPhoneOrRef: string;
  voucherId?: string;
  voucherCode?: string;
  discountTzs?: number;
}): Promise<{
  orderId: string;
  orderNumber: string;
  paymentId: string;
  sandboxRef: string;
  callbackSignature: string;
  finalTotalTzs: number;
  appliedDiscountTzs: number;
}> {
  const orderId = makeId('ord');
  const orderNumber = `OIL-${Date.now().toString().slice(-6)}`;
  const itemsCount = params.items.reduce((acc, it) => acc + it.quantity, 0);
  const itemsSubtotalTzs = params.items.reduce(
    (acc, it) => acc + it.quantity * it.unitPriceTzs,
    0
  );
  const emergencyFeeTzs =
    params.isEmergency && Number.isFinite(params.emergencyFeeTzs)
      ? Math.max(0, Math.round(params.emergencyFeeTzs || 0))
      : 0;
  const subtotalTzs = itemsSubtotalTzs + emergencyFeeTzs;
  const appliedDiscountTzs = Math.min(
    subtotalTzs,
    Math.max(0, Math.round(params.discountTzs || 0))
  );
  const totalTzs = Math.max(0, subtotalTzs - appliedDiscountTzs);
  const itemsSummary = params.items
    .map((it) => `${it.quantity}x ${it.productName}`)
    .join(', ')
    .slice(0, 300);

  const validAttendantUids = (params.stationAttendantUids || [])
    .filter((uid) => /^[a-zA-Z0-9_\-]+$/.test(uid) && uid.length <= 128)
    .slice(0, 20);

  const sandbox = await initiateSandboxPayment(
    {
      orderId,
      provider: params.paymentMethod,
      amountTzs: totalTzs,
      phoneOrRef: params.paymentPhoneOrRef || params.customerPhone || 'CASH-DELIVERY',
    },
    `idem-${orderId}`
  );

  try {
    await setDoc(doc(db, 'gas_orders', orderId), {
      orderNumber,
      customerId: params.customerId,
      customerName: params.customerName.slice(0, 120),
      customerPhone: (params.customerPhone || '').slice(0, 32),
      agentId: params.agentId || '',
      stationId: params.stationId || '',
      stationManagerUid: params.stationManagerUid || '',
      ...(validAttendantUids.length > 0
        ? { stationAttendantUids: validAttendantUids }
        : {}),
      orderKind: params.orderKind,
      fulfillmentType: params.fulfillmentType,
      ...(params.isEmergency
        ? {
            isEmergency: true,
            emergencyFeeTzs,
            vehicleDetails: (params.vehicleDetails || '').trim().slice(0, 140),
            emergencyNotes: (params.emergencyNotes || '').trim().slice(0, 240),
            ...(typeof params.gpsLat === 'number' &&
            Number.isFinite(params.gpsLat) &&
            params.gpsLat >= -90 &&
            params.gpsLat <= 90
              ? { gpsLat: Number(params.gpsLat.toFixed(6)) }
              : {}),
            ...(typeof params.gpsLng === 'number' &&
            Number.isFinite(params.gpsLng) &&
            params.gpsLng >= -180 &&
            params.gpsLng <= 180
              ? { gpsLng: Number(params.gpsLng.toFixed(6)) }
              : {}),
          }
        : {}),
      deliveryAddress: params.deliveryAddress.slice(0, 240),
      itemsSummary,
      itemsCount,
      totalTzs,
      ...(params.voucherId && appliedDiscountTzs > 0
        ? {
            voucherId: params.voucherId.slice(0, 128),
            voucherCode: (params.voucherCode || '').slice(0, 32),
            discountTzs: appliedDiscountTzs,
          }
        : {}),
      paymentMethod: params.paymentMethod,
      paymentStatus: 'pending',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gas_orders/${orderId}`);
  }

  for (const item of params.items) {
    const itemId = makeId('itm');
    try {
      await setDoc(doc(db, 'order_items', itemId), {
        orderId,
        orderType: 'gas',
        customerId: params.customerId,
        productId: item.productId,
        productName: item.productName.slice(0, 140),
        quantity: item.quantity,
        unitPriceTzs: item.unitPriceTzs,
        subtotalTzs: item.quantity * item.unitPriceTzs,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `order_items/${itemId}`);
    }
  }

  if (params.voucherId && appliedDiscountTzs > 0) {
    try {
      await updateDoc(doc(db, 'vouchers', params.voucherId), {
        status: 'used',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `vouchers/${params.voucherId}`);
    }
  }

  const paymentId = makeId('pay');
  try {
    await setDoc(doc(db, 'payments', paymentId), {
      orderId,
      orderType: params.orderKind,
      userId: params.customerId,
      provider: params.paymentMethod,
      amountTzs: totalTzs,
      phoneOrRef: (params.paymentPhoneOrRef || 'COD').slice(0, 80),
      sandboxRef: sandbox.sandboxRef,
      mode: 'SANDBOX_TEST',
      status: 'pending',
      callbackVerified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
  }

  await createNotification({
    userId: params.customerId,
    titleSw: `Oda ${orderNumber} Imepokelewa`,
    titleEn: `Order ${orderNumber} Placed`,
    bodySw: `${itemsSummary} — Malipo ya Sandbox (${sandbox.sandboxRef}) yanasubiri uthibitisho.`,
    bodyEn: `${itemsSummary} — Sandbox payment (${sandbox.sandboxRef}) is pending verification.`,
    category: 'order',
  });

  return {
    orderId,
    orderNumber,
    paymentId,
    sandboxRef: sandbox.sandboxRef,
    callbackSignature: sandbox.callbackSignature,
    finalTotalTzs: totalTzs,
    appliedDiscountTzs,
  };
}

export async function cancelCustomerOrder(
  orderId: string,
  reason: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'gas_orders', orderId), {
      status: 'cancelled' as OrderStatus,
      cancelReason: reason.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gas_orders/${orderId}`);
  }
}

export async function submitRewardRedemption(params: {
  userId: string;
  customerCode: string;
  pointsCost: number;
  title: string;
  discountTzs: number;
  canApproveDirectly: boolean;
}): Promise<void> {
  const txId = makeId('rtx');
  const voucherId = makeId('vch');
  const promoCode = `OILV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

  if (params.canApproveDirectly) {
    const accRef = doc(db, 'rewards_accounts', params.userId);
    const snap = await getDoc(accRef);
    if (!snap.exists()) throw new Error('Rewards account not found.');
    const cur = snap.data() as { pointsBalance: number; lifetimePoints: number };
    if (cur.pointsBalance < params.pointsCost) {
      throw new Error('Pointi hazitoshi / Insufficient points.');
    }
    const nextBalance = cur.pointsBalance - params.pointsCost;
    const tier =
      cur.lifetimePoints >= 5000
        ? 'Camel VIP'
        : cur.lifetimePoints >= 2000
          ? 'Gold'
          : cur.lifetimePoints >= 500
            ? 'Silver'
            : 'Bronze';

    try {
      await updateDoc(accRef, {
        pointsBalance: nextBalance,
        tier,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'rewards_transactions', txId), {
        userId: params.userId,
        customerCode: params.customerCode,
        type: 'redeem_approved',
        points: params.pointsCost,
        description: `Voucher: ${params.title}`,
        status: 'completed',
        processedBy: auth.currentUser?.uid || 'system',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'vouchers', voucherId), {
        userId: params.userId,
        promoCode,
        title: params.title,
        pointsCost: params.pointsCost,
        discountTzs: params.discountTzs,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rewards_accounts/${params.userId}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'rewards_transactions', txId), {
        userId: params.userId,
        customerCode: params.customerCode,
        type: 'redeem_request',
        points: params.pointsCost,
        description: `Redemption request: ${params.title}`,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'vouchers', voucherId), {
        userId: params.userId,
        promoCode,
        title: params.title,
        pointsCost: params.pointsCost,
        discountTzs: params.discountTzs,
        status: 'pending_approval',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rewards_transactions/${txId}`);
    }
  }

  await createNotification({
    userId: params.userId,
    titleSw: params.canApproveDirectly ? 'Vocha Imewashwa!' : 'Ombi la Kukomboa Pointi Limetumwa',
    titleEn: params.canApproveDirectly ? 'Voucher Activated!' : 'Redemption Request Submitted',
    bodySw: `${params.title} (${promoCode}) — ${params.pointsCost} pointi.`,
    bodyEn: `${params.title} (${promoCode}) — ${params.pointsCost} points.`,
    category: 'rewards',
  });
}

export function computeTierForPoints(
  lifetimePoints: number
): 'Bronze' | 'Silver' | 'Gold' | 'Camel VIP' {
  if (lifetimePoints >= 5000) return 'Camel VIP';
  if (lifetimePoints >= 2000) return 'Gold';
  if (lifetimePoints >= 500) return 'Silver';
  return 'Bronze';
}

export function calculateOrderRewardPoints(params: {
  totalTzs: number;
  settings?: Pick<SystemSettings, 'pointsPer1000Tzs'>;
  promotions?: Promotion[];
}): { points: number; multiplier: number; promoTitleSw?: string; promoTitleEn?: string } {
  const rate = Math.max(0, Number(params.settings?.pointsPer1000Tzs ?? 10));
  const safeTotal = Math.max(0, Number(params.totalTzs || 0));
  const basePoints = Math.floor((safeTotal / 1000) * rate);
  if (basePoints <= 0) {
    return { points: 0, multiplier: 1 };
  }

  let bestMultiplier = 1;
  let bestPromo: Promotion | undefined;
  for (const promo of params.promotions || []) {
    if (promo.active === false) continue;
    const minSpend = Number(promo.minSpendTzs || 0);
    const mult = Number(promo.pointsMultiplier || 1);
    if (safeTotal >= minSpend && mult > bestMultiplier) {
      bestMultiplier = mult;
      bestPromo = promo;
    }
  }

  return {
    points: Math.max(0, Math.round(basePoints * bestMultiplier)),
    multiplier: bestMultiplier,
    promoTitleSw: bestPromo?.titleSw,
    promoTitleEn: bestPromo?.titleEn,
  };
}

async function resolveSettingsAndPromotions(
  settings?: SystemSettings,
  promotions?: Promotion[]
): Promise<{ settings: SystemSettings; promotions: Promotion[] }> {
  let resolvedSettings = settings;
  let resolvedPromotions = promotions;

  if (!resolvedSettings) {
    try {
      const sSnap = await getDoc(doc(db, 'system_settings', 'global'));
      if (sSnap.exists()) {
        resolvedSettings = sSnap.data() as SystemSettings;
      }
    } catch {
      // Fallback below
    }
  }
  if (!resolvedPromotions) {
    try {
      const pSnap = await getDocs(
        query(collection(db, 'promotions'), where('active', '==', true))
      );
      resolvedPromotions = pSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Promotion, 'id'>),
      }));
    } catch {
      resolvedPromotions = [];
    }
  }

  return {
    settings: resolvedSettings || {
      pointsPer1000Tzs: 10,
      pointRedemptionValueTzs: 10,
      gasCancelWindowMinutes: 30,
      sandboxModeEnabled: true,
    },
    promotions: resolvedPromotions || [],
  };
}

export async function completeOrderWithRewards(params: {
  order: GasOrder;
  nextStatus: OrderStatus;
  extraOrderUpdates?: Record<string, unknown>;
  deliveryCreate?: { id: string; data: Record<string, unknown> };
  deliveryCompleteId?: string;
  agentUpdate?: {
    agentId: string;
    totalSalesTzs: number;
    totalCommissionTzs: number;
  };
  settings?: SystemSettings;
  promotions?: Promotion[];
  actorUid?: string;
  sourceLabel?: string;
  notifyCustomer?: {
    titleSw: string;
    titleEn: string;
    bodySw: string;
    bodyEn: string;
  };
}): Promise<{ pointsAwarded: number }> {
  const { order, nextStatus, extraOrderUpdates } = params;
  const resolvedPaymentStatus =
    nextStatus === 'delivered'
      ? 'successful'
      : ((extraOrderUpdates?.paymentStatus as PaymentStatus | undefined) ??
        order.paymentStatus);

  const shouldTryCredit =
    !order.rewardsAwarded &&
    (nextStatus === 'delivered' || resolvedPaymentStatus === 'successful');

  let pointsAwarded = 0;
  let multiplier = 1;

  const batch = writeBatch(db);
  const orderPatch: Record<string, unknown> = {
    ...(extraOrderUpdates || {}),
    status: nextStatus,
    paymentStatus: resolvedPaymentStatus,
    updatedAt: serverTimestamp(),
  };

  if (shouldTryCredit) {
    const resolved = await resolveSettingsAndPromotions(
      params.settings,
      params.promotions
    );
    const calc = calculateOrderRewardPoints({
      totalTzs: order.totalTzs,
      settings: resolved.settings,
      promotions: resolved.promotions,
    });
    if (calc.points > 0) {
      const rtxId = `rtx_ord_${order.id}`.slice(0, 128);
      const [accSnap, rtxSnap] = await Promise.all([
        getDoc(doc(db, 'rewards_accounts', order.customerId)),
        getDoc(doc(db, 'rewards_transactions', rtxId)),
      ]);
      if (accSnap.exists() && !rtxSnap.exists()) {
        const accData = accSnap.data() as {
          customerCode?: string;
          lifetimePoints?: number;
        };
        const nextLife = (accData.lifetimePoints || 0) + calc.points;
        const nextTier = computeTierForPoints(nextLife);
        pointsAwarded = calc.points;
        multiplier = calc.multiplier;

        orderPatch.rewardsAwarded = true;
        orderPatch.rewardsPointsAwarded = pointsAwarded;

        batch.update(doc(db, 'rewards_accounts', order.customerId), {
          pointsBalance: increment(pointsAwarded),
          lifetimePoints: increment(pointsAwarded),
          tier: nextTier,
          updatedAt: serverTimestamp(),
        });

        const label = params.sourceLabel ? `${params.sourceLabel} · ` : '';
        const multTag = multiplier > 1 ? ` (${multiplier}x Promo)` : '';
        batch.set(doc(db, 'rewards_transactions', rtxId), {
          userId: order.customerId,
          customerCode:
            accData.customerCode ||
            `OIL-${order.customerId.slice(0, 6).toUpperCase()}`,
          type: 'earn',
          points: pointsAwarded,
          description: `${label}Order ${order.orderNumber}${multTag}`.slice(0, 200),
          ...(order.stationId ? { stationId: order.stationId.slice(0, 128) } : {}),
          status: 'completed',
          processedBy: (
            params.actorUid ||
            auth.currentUser?.uid ||
            'system'
          ).slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  batch.update(doc(db, 'gas_orders', order.id), orderPatch);

  if (params.deliveryCreate) {
    batch.set(doc(db, 'deliveries', params.deliveryCreate.id), {
      ...params.deliveryCreate.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (params.deliveryCompleteId) {
    batch.update(doc(db, 'deliveries', params.deliveryCompleteId), {
      status: 'delivered',
      updatedAt: serverTimestamp(),
    });
  }

  if (params.agentUpdate) {
    batch.update(doc(db, 'agents', params.agentUpdate.agentId), {
      totalSalesTzs: params.agentUpdate.totalSalesTzs,
      totalCommissionTzs: params.agentUpdate.totalCommissionTzs,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gas_orders/${order.id}`);
  }

  if (params.notifyCustomer) {
    await createNotification({
      userId: order.customerId,
      titleSw: params.notifyCustomer.titleSw,
      titleEn: params.notifyCustomer.titleEn,
      bodySw: params.notifyCustomer.bodySw,
      bodyEn: params.notifyCustomer.bodyEn,
      category: 'order',
    });
  }

  if (pointsAwarded > 0) {
    await createNotification({
      userId: order.customerId,
      titleSw: `Umepata Pointi +${pointsAwarded}!`,
      titleEn: `Earned +${pointsAwarded} OILCOM Points!`,
      bodySw: `Oda ${order.orderNumber} imeongeza pointi +${pointsAwarded}${multiplier > 1 ? ` (${multiplier}x Promo)` : ''} kwenye akaunti yako.`,
      bodyEn: `Order ${order.orderNumber} credited +${pointsAwarded} points${multiplier > 1 ? ` (${multiplier}x Promo)` : ''} to your rewards balance.`,
      category: 'rewards',
    });
  }

  return { pointsAwarded };
}

export async function settleSandboxPaymentInFirestore(params: {
  paymentId: string;
  orderId?: string;
  orderKind?: 'gas' | 'fuel';
  newStatus: PaymentStatus;
  verified: boolean;
  settings?: SystemSettings;
  promotions?: Promotion[];
}): Promise<{ pointsAwarded: number }> {
  let pointsAwarded = 0;
  let multiplier = 1;
  let customerIdForNotif = '';
  let orderNumberForNotif = '';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', params.paymentId), {
      status: params.newStatus,
      callbackVerified: params.verified,
      updatedAt: serverTimestamp(),
    });

    if (params.orderId && (params.orderKind === 'gas' || params.orderKind === 'fuel')) {
      const orderRef = doc(db, 'gas_orders', params.orderId);
      const orderPatch: Record<string, unknown> = {
        paymentStatus: params.newStatus,
        updatedAt: serverTimestamp(),
      };

      if (params.newStatus === 'successful') {
        const orderSnap = await getDoc(orderRef);
        if (orderSnap.exists()) {
          const ord = orderSnap.data() as Omit<GasOrder, 'id'>;
          if (!ord.rewardsAwarded) {
            const resolved = await resolveSettingsAndPromotions(
              params.settings,
              params.promotions
            );
            const calc = calculateOrderRewardPoints({
              totalTzs: ord.totalTzs,
              settings: resolved.settings,
              promotions: resolved.promotions,
            });
            if (calc.points > 0) {
              const rtxId = `rtx_ord_${params.orderId}`.slice(0, 128);
              const [accSnap, rtxSnap] = await Promise.all([
                getDoc(doc(db, 'rewards_accounts', ord.customerId)),
                getDoc(doc(db, 'rewards_transactions', rtxId)),
              ]);
              if (accSnap.exists() && !rtxSnap.exists()) {
                const accData = accSnap.data() as {
                  customerCode?: string;
                  lifetimePoints?: number;
                };
                const nextLife = (accData.lifetimePoints || 0) + calc.points;
                pointsAwarded = calc.points;
                multiplier = calc.multiplier;
                customerIdForNotif = ord.customerId;
                orderNumberForNotif = ord.orderNumber;

                orderPatch.rewardsAwarded = true;
                orderPatch.rewardsPointsAwarded = pointsAwarded;

                batch.update(doc(db, 'rewards_accounts', ord.customerId), {
                  pointsBalance: increment(pointsAwarded),
                  lifetimePoints: increment(pointsAwarded),
                  tier: computeTierForPoints(nextLife),
                  updatedAt: serverTimestamp(),
                });

                const multTag = multiplier > 1 ? ` (${multiplier}x Promo)` : '';
                batch.set(doc(db, 'rewards_transactions', rtxId), {
                  userId: ord.customerId,
                  customerCode:
                    accData.customerCode ||
                    `OIL-${ord.customerId.slice(0, 6).toUpperCase()}`,
                  type: 'earn',
                  points: pointsAwarded,
                  description: `Order ${ord.orderNumber}${multTag}`.slice(0, 200),
                  ...(ord.stationId ? { stationId: ord.stationId.slice(0, 128) } : {}),
                  status: 'completed',
                  processedBy: (auth.currentUser?.uid || 'system').slice(0, 128),
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }
      }

      batch.update(orderRef, orderPatch);
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${params.paymentId}`);
  }

  if (pointsAwarded > 0 && customerIdForNotif) {
    await createNotification({
      userId: customerIdForNotif,
      titleSw: `Umepata Pointi +${pointsAwarded}!`,
      titleEn: `Earned +${pointsAwarded} OILCOM Points!`,
      bodySw: `Malipo ya oda ${orderNumberForNotif} yamethibitishwa na umepewa pointi +${pointsAwarded}${multiplier > 1 ? ` (${multiplier}x Promo)` : ''}.`,
      bodyEn: `Payment for order ${orderNumberForNotif} settled — +${pointsAwarded} points${multiplier > 1 ? ` (${multiplier}x Promo)` : ''} credited.`,
      category: 'rewards',
    });
  }

  return { pointsAwarded };
}

export async function claimReferralCodeWithBonus(params: {
  userId: string;
  customerCode: string;
  referralCodeInput: string;
}): Promise<{ referrerUid: string; code: string; bonusPoints: number }> {
  const code = params.referralCodeInput.trim().toUpperCase().slice(0, 32);
  if (!/^[A-Z0-9\-]{4,32}$/.test(code)) {
    throw new Error('Weka msimbo sahihi (mfano CAMEL-XXXXX) / Enter a valid referral code.');
  }

  const refSnap = await getDoc(doc(db, 'referral_codes', code));
  if (!refSnap.exists()) {
    throw new Error('Msimbo wa mwaliko haujapatikana / Referral code not found.');
  }
  const refData = refSnap.data() as ReferralCodeRecord;
  if (refData.ownerUid === params.userId) {
    throw new Error('Huwezi kutumia msimbo wako mwenyewe / You cannot claim your own referral code.');
  }

  const [profSnap, myAccSnap, existingTxSnap] = await Promise.all([
    getDoc(doc(db, 'customer_profiles', params.userId)),
    getDoc(doc(db, 'rewards_accounts', params.userId)),
    getDoc(doc(db, 'rewards_transactions', `ref_in_${params.userId}`)),
  ]);

  if (profSnap.exists() && (profSnap.data() as { referredBy?: string }).referredBy) {
    throw new Error('Tayari umeshaunganisha msimbo wa mwaliko / Referral already claimed.');
  }
  if (existingTxSnap.exists()) {
    throw new Error('Bonasi ya mwaliko tayari imeshatolewa / Referral bonus already claimed.');
  }

  const curLife = (myAccSnap.data() as { lifetimePoints?: number } | undefined)?.lifetimePoints || 0;
  const nextTier = computeTierForPoints(curLife + 100);
  const myCustomerCode = params.customerCode || `OIL-${params.userId.slice(0, 6).toUpperCase()}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'customer_profiles', params.userId), {
    referredBy: code,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rewards_accounts', params.userId), {
    pointsBalance: increment(100),
    lifetimePoints: increment(100),
    tier: nextTier,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rewards_accounts', refData.ownerUid), {
    pointsBalance: increment(100),
    lifetimePoints: increment(100),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rewards_transactions', `ref_in_${params.userId}`), {
    userId: params.userId,
    customerCode: myCustomerCode,
    type: 'referral_bonus',
    points: 100,
    description: `Referral welcome bonus (${code})`.slice(0, 200),
    status: 'completed',
    processedBy: params.userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rewards_transactions', `ref_out_${params.userId}`), {
    userId: refData.ownerUid,
    customerCode: refData.customerCode || 'OILCOM',
    type: 'referral_bonus',
    points: 100,
    description: `Friend referral bonus (${myCustomerCode})`.slice(0, 200),
    status: 'completed',
    processedBy: params.userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `referral_codes/${code}`);
  }

  await Promise.all([
    createNotification({
      userId: params.userId,
      titleSw: 'Bonasi ya Mwaliko +100 Pointi!',
      titleEn: 'Referral Welcome Bonus +100 Pts!',
      bodySw: `Umeunganisha msimbo ${code} na kupata pointi +100 za OILCOM Rewards.`,
      bodyEn: `Linked code ${code} and earned +100 OILCOM Rewards points.`,
      category: 'rewards',
    }),
    createNotification({
      userId: refData.ownerUid,
      titleSw: 'Rafiki Amejiunga: +100 Pointi!',
      titleEn: 'Friend Joined: +100 Bonus Points!',
      bodySw: `Mteja ${myCustomerCode} ametumia msimbo wako ${code}. Umepata pointi +100!`,
      bodyEn: `Customer ${myCustomerCode} used your referral code ${code}. You earned +100 pts!`,
      category: 'rewards',
    }),
  ]);

  return { referrerUid: refData.ownerUid, code, bonusPoints: 100 };
}

export async function submitOrderReview(params: {
  order: GasOrder;
  rating: number;
  comment?: string;
  stationName?: string;
}): Promise<void> {
  const safeRating = Math.max(1, Math.min(5, Math.round(params.rating)));
  const cleanComment = (params.comment || '').trim().slice(0, 400);

  const payload: Record<string, unknown> = {
    orderId: params.order.id,
    orderNumber: params.order.orderNumber,
    customerId: params.order.customerId,
    customerName: (params.order.customerName || 'Mteja wa OILCOM').slice(0, 120),
    orderKind: params.order.orderKind,
    rating: safeRating,
    createdAt: serverTimestamp(),
  };

  if (params.order.stationId) payload.stationId = params.order.stationId.slice(0, 128);
  if (params.stationName) payload.stationName = params.stationName.slice(0, 120);
  if (params.order.stationManagerUid) {
    payload.stationManagerUid = params.order.stationManagerUid.slice(0, 128);
  }
  if (params.order.agentId) payload.agentId = params.order.agentId.slice(0, 128);
  if (params.order.attendantUid) {
    payload.attendantUid = params.order.attendantUid.slice(0, 128);
  }
  if (cleanComment) payload.comment = cleanComment;

  try {
    await setDoc(doc(db, 'order_reviews', params.order.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `order_reviews/${params.order.id}`);
  }
}

export async function provisionRoleAccount(params: {
  email: string;
  fullName: string;
  phone?: string;
  role: ProvisionedRole;
  assignedStationId?: string;
  assignedStationName?: string;
  region?: string;
  businessName?: string;
  licenseNumber?: string;
  tinNumber?: string;
  initialPassword?: string;
  existingUserUid?: string;
}): Promise<{
  provisionId: string;
  authCreated: boolean;
  authNote: string;
}> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('Admin authentication required.');
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  const cleanName = params.fullName.trim().slice(0, 120);
  const provisionId = await sha256Hex(cleanEmail);

  let createdAuthUid = params.existingUserUid || '';
  let authCreated = false;
  let authNote = '';

  if (params.initialPassword && params.initialPassword.length >= 6 && !createdAuthUid) {
    try {
      const secAuth = getProvisionerAuth();
      const cred = await createUserWithEmailAndPassword(
        secAuth,
        cleanEmail,
        params.initialPassword
      );
      await updateProfile(cred.user, { displayName: cleanName });
      createdAuthUid = cred.user.uid;
      authCreated = true;
      await signOut(secAuth);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        authNote = 'google_only';
      } else if (code === 'auth/email-already-in-use') {
        authNote = 'email_exists';
      } else {
        authNote = err instanceof Error ? err.message : 'auth_skipped';
      }
    }
  }

  const provRef = doc(db, 'role_provisions', provisionId);
  const existingProv = await getDoc(provRef);
  const isAlreadyActiveUid = Boolean(createdAuthUid);

  const provPayload = {
    email: cleanEmail,
    fullName: cleanName,
    phone: (params.phone || '').trim().slice(0, 32),
    role: params.role,
    assignedStationId: (params.assignedStationId || '').slice(0, 128),
    assignedStationName: (params.assignedStationName || '').slice(0, 120),
    region: (params.region || 'Dar es Salaam').trim().slice(0, 80),
    businessName: (params.businessName || cleanName).trim().slice(0, 140),
    licenseNumber: (params.licenseNumber || `OIL-LIC-${provisionId.slice(0, 6).toUpperCase()}`).trim().slice(0, 60),
    tinNumber: (params.tinNumber || '').trim().slice(0, 40),
    status: isAlreadyActiveUid ? 'claimed' : 'pending',
    claimedUid: createdAuthUid || '',
    createdBy: adminUid,
    createdAt: existingProv.exists()
      ? existingProv.data().createdAt
      : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(provRef, provPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `role_provisions/${provisionId}`);
  }

  if (createdAuthUid) {
    try {
      const targetUserRef = doc(db, 'users', createdAuthUid);
      const uSnap = await getDoc(targetUserRef);
      if (uSnap.exists()) {
        await updateDoc(targetUserRef, {
          role: params.role,
          assignedStationId: params.assignedStationId || '',
          provisionedBy: adminUid,
          provisionId,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(targetUserRef, {
          uid: createdAuthUid,
          fullName: cleanName,
          phone: (params.phone || '').trim().slice(0, 32),
          email: cleanEmail,
          role: params.role,
          assignedStationId: params.assignedStationId || '',
          provisionedBy: adminUid,
          provisionId,
          language: 'sw',
          status: 'active',
          photoUrl: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (params.role === 'agent') {
        await setDoc(doc(db, 'agents', createdAuthUid), {
          userId: createdAuthUid,
          businessName: provPayload.businessName,
          licenseNumber: provPayload.licenseNumber,
          stationId: params.assignedStationId || '',
          provisionId,
          region: provPayload.region,
          phone: provPayload.phone || '+255700000000',
          approvalStatus: 'approved',
          commissionRatePct: 5,
          totalSalesTzs: 0,
          totalCommissionTzs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (params.role === 'admin') {
        await setDoc(doc(db, 'admins', createdAuthUid), {
          uid: createdAuthUid,
          email: cleanEmail,
          provisionId,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${createdAuthUid}`);
    }
  }

  if (
    (params.role === 'station_manager' || params.role === 'gas_manager') &&
    params.assignedStationId
  ) {
    try {
      await updateDoc(doc(db, 'stations', params.assignedStationId), {
        managerUid: createdAuthUid || '',
        managerName: cleanName,
        managerEmail: cleanEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `stations/${params.assignedStationId}`
      );
    }
  }

  if (params.role === 'pump_attendant' && params.assignedStationId && createdAuthUid) {
    try {
      await updateDoc(doc(db, 'stations', params.assignedStationId), {
        attendantUids: arrayUnion(createdAuthUid),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `stations/${params.assignedStationId}`
      );
    }
  }

  await writeAuditLog({
    action: 'PROVISION_ROLE_ACCOUNT',
    targetCollection: 'role_provisions',
    targetId: provisionId,
    summary: `Provisioned ${cleanEmail} as ${params.role}${params.assignedStationName ? ` @ ${params.assignedStationName}` : ''}`,
  });

  return { provisionId, authCreated, authNote };
}

export async function addStationStaffMember(params: {
  stationId: string;
  stationName: string;
  managerUid?: string;
  fullName: string;
  phone: string;
  staffRole: StationStaffRole;
  shift: 'morning' | 'evening' | 'night';
}): Promise<string> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) throw new Error('Not signed in');
  const staffId = makeId('stf');
  try {
    await setDoc(doc(db, 'station_staff', staffId), {
      stationId: params.stationId,
      stationName: params.stationName.slice(0, 120),
      managerUid: params.managerUid || '',
      fullName: params.fullName.trim().slice(0, 120),
      phone: params.phone.trim().slice(0, 32),
      staffRole: params.staffRole,
      shift: params.shift,
      status: 'active',
      createdBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return staffId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `station_staff/${staffId}`);
  }
}

export async function updateStationStaffMember(
  staffId: string,
  updates: {
    fullName?: string;
    phone?: string;
    staffRole?: StationStaffRole;
    shift?: 'morning' | 'evening' | 'night';
    status?: 'active' | 'inactive';
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'station_staff', staffId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `station_staff/${staffId}`);
  }
}

export async function deleteStationStaffMember(staffId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'station_staff', staffId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `station_staff/${staffId}`);
  }
}

export interface CreateStationInput {
  name: string;
  code: string;
  stationKind: 'fuel' | 'gas' | 'both';
  city: string;
  region: string;
  address: string;
  lat: number;
  lng: number;
  open24Hours: boolean;
  hasLubricants?: boolean;
  petrolPriceTzs?: number;
  dieselPriceTzs?: number;
  pumpsCount?: number;
  lpg6kgStock?: number;
  lpg15kgStock?: number;
  lpg38kgStock?: number;
}

export async function createStationRecord(
  input: CreateStationInput
): Promise<Station> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Admin authentication required.');
  }

  const sid = makeId('stn');
  const rawName = input.name.trim().slice(0, 120);
  if (rawName.length < 2) {
    throw new Error('Station name must be at least 2 characters.');
  }

  const cleanedCode = input.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const finalCode =
    cleanedCode.length >= 2
      ? cleanedCode
      : `OIL-${Date.now().toString().slice(-5)}`;

  const cleanCity = (input.city.trim() || 'Dar es Salaam').slice(0, 80);
  const cleanRegion = (input.region.trim() || cleanCity).slice(0, 80);
  const cleanAddress = (
    input.address.trim() ||
    `${rawName}, ${cleanCity}`
  ).slice(0, 200);

  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const kind: 'fuel' | 'gas' | 'both' =
    input.stationKind === 'fuel' || input.stationKind === 'gas'
      ? input.stationKind
      : 'both';
  const hasFuel = kind === 'fuel' || kind === 'both';
  const hasGas = kind === 'gas' || kind === 'both';

  const stationData: Omit<Station, 'id'> = {
    name: rawName,
    code: finalCode,
    stationKind: kind,
    city: cleanCity.length >= 2 ? cleanCity : 'Dar es Salaam',
    region: cleanRegion.length >= 2 ? cleanRegion : 'Dar es Salaam',
    address: cleanAddress.length >= 2 ? cleanAddress : `${rawName}, Tanzania`,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    open24Hours: Boolean(input.open24Hours),
    hasGas,
    hasFuel,
    hasLubricants: Boolean(input.hasLubricants ?? true),
    petrolPriceTzs: hasFuel
      ? Math.max(0, Math.round(Number(input.petrolPriceTzs) || 0))
      : 0,
    dieselPriceTzs: hasFuel
      ? Math.max(0, Math.round(Number(input.dieselPriceTzs) || 0))
      : 0,
    pumpsCount: hasFuel
      ? Math.max(0, Math.round(Number(input.pumpsCount) || 0))
      : 0,
    lpg6kgStock: hasGas
      ? Math.max(0, Math.round(Number(input.lpg6kgStock) || 0))
      : 0,
    lpg15kgStock: hasGas
      ? Math.max(0, Math.round(Number(input.lpg15kgStock) || 0))
      : 0,
    lpg38kgStock: hasGas
      ? Math.max(0, Math.round(Number(input.lpg38kgStock) || 0))
      : 0,
    managerUid: '',
    managerName: '',
    managerEmail: '',
    isDemoData: false,
    status: 'active',
  };

  try {
    await setDoc(doc(db, 'stations', sid), {
      ...stationData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stations/${sid}`);
  }

  await writeAuditLog({
    action: 'CREATE_STATION_FROM_MAP',
    targetCollection: 'stations',
    targetId: sid,
    summary: `Added ${kind} station ${stationData.name} (${stationData.code}) @ ${stationData.lat},${stationData.lng}`,
  });

  return {
    id: sid,
    ...stationData,
  };
}

export function normalizeSlideImageInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/assets/') ||
    /^data:image\//i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function isValidSlideImageSource(
  raw: string,
  maxBytes = 680000
): boolean {
  const trimmed = normalizeSlideImageInput(raw);
  if (trimmed.length < 5 || trimmed.length > maxBytes) return false;
  if (trimmed.startsWith('/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function compressImageFileToDataUrl(
  file: File,
  maxBytes = 600000
): Promise<string> {
  const looksLikeImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
  if (!looksLikeImage) {
    throw new Error('Faili lazima liwe picha (JPG, PNG, WEBP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Imeshindwa kusoma picha: ${file.name}`));
      el.src = objectUrl;
    });

    const dimSteps =
      maxBytes <= 260000 ? [960, 720, 520, 380] : [1400, 1120, 880, 640];
    const qualitySteps = [0.85, 0.72, 0.58, 0.44, 0.34];

    for (const maxWidth of dimSteps) {
      const ratio = Math.min(1, maxWidth / Math.max(1, img.naturalWidth), 900 / Math.max(1, img.naturalHeight));
      const targetW = Math.max(1, Math.round(img.naturalWidth * ratio));
      const targetH = Math.max(1, Math.round(img.naturalHeight * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser canvas haipatikani kuchakata picha.');
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const q of qualitySteps) {
        const webpUrl = canvas.toDataURL('image/webp', q);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxBytes) {
          return webpUrl;
        }
        const jpgUrl = canvas.toDataURL('image/jpeg', q);
        if (jpgUrl.length <= maxBytes) {
          return jpgUrl;
        }
      }
    }

    throw new Error(`Picha "${file.name}" ni kubwa mno hata baada ya kupunguzwa ukubwa.`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function createHomepageSlide(input: {
  imageUrl: string;
  title?: string;
  caption?: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Ingia kama Admin kwanza.');

  const cleanUrl = normalizeSlideImageInput(input.imageUrl);
  if (!isValidSlideImageSource(cleanUrl)) {
    throw new Error('Weka linki sahihi ya picha (https://...) au pakia picha halali.');
  }

  const slideId = makeId('slide');
  const title = (input.title || '').trim().slice(0, 120);
  const caption = (input.caption || '').trim().slice(0, 200);
  const sortOrder = Math.max(0, Math.round(Number(input.sortOrder ?? Date.now() % 100000)));
  const active = input.active !== false;

  try {
    await setDoc(doc(db, 'homepage_slides', slideId), {
      title,
      caption,
      imageUrl: cleanUrl,
      sortOrder,
      active,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `homepage_slides/${slideId}`);
  }

  await writeAuditLog({
    action: 'CREATE_HOMEPAGE_SLIDE',
    targetCollection: 'homepage_slides',
    targetId: slideId,
    summary: `Added homepage slide ${title || slideId}`,
  });

  return slideId;
}

export async function updateHomepageSlide(
  slideId: string,
  patch: {
    title?: string;
    caption?: string;
    imageUrl?: string;
    sortOrder?: number;
    active?: boolean;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 120);
  if (patch.caption !== undefined) payload.caption = patch.caption.trim().slice(0, 200);
  if (patch.imageUrl !== undefined) {
    const cleanUrl = normalizeSlideImageInput(patch.imageUrl);
    if (!isValidSlideImageSource(cleanUrl)) {
      throw new Error('Linki au picha si sahihi.');
    }
    payload.imageUrl = cleanUrl;
  }
  if (patch.sortOrder !== undefined) {
    payload.sortOrder = Math.max(0, Math.round(Number(patch.sortOrder)));
  }
  if (patch.active !== undefined) {
    payload.active = Boolean(patch.active);
  }

  try {
    await updateDoc(doc(db, 'homepage_slides', slideId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `homepage_slides/${slideId}`);
  }

  await writeAuditLog({
    action: 'UPDATE_HOMEPAGE_SLIDE',
    targetCollection: 'homepage_slides',
    targetId: slideId,
    summary: `Updated homepage slide ${slideId}`,
  });
}

export async function deleteHomepageSlide(slideId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'homepage_slides', slideId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `homepage_slides/${slideId}`);
  }

  await writeAuditLog({
    action: 'DELETE_HOMEPAGE_SLIDE',
    targetCollection: 'homepage_slides',
    targetId: slideId,
    summary: `Removed homepage slide ${slideId}`,
  });
}

export async function swapHomepageSlideOrder(
  slideA: HomepageSlide,
  slideB: HomepageSlide
): Promise<void> {
  const orderA = slideA.sortOrder;
  const orderB = slideB.sortOrder === slideA.sortOrder ? slideA.sortOrder + 1 : slideB.sortOrder;
  try {
    await Promise.all([
      updateDoc(doc(db, 'homepage_slides', slideA.id), {
        sortOrder: orderB,
        updatedAt: serverTimestamp(),
      }),
      updateDoc(doc(db, 'homepage_slides', slideB.id), {
        sortOrder: orderA,
        updatedAt: serverTimestamp(),
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `homepage_slides/${slideA.id}`);
  }
}

export async function clearAllHomepageSlides(slides: HomepageSlide[]): Promise<void> {
  if (slides.length === 0) return;
  try {
    await Promise.all(
      slides.map((s) => deleteDoc(doc(db, 'homepage_slides', s.id)))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'homepage_slides');
  }
  await writeAuditLog({
    action: 'RESET_HOMEPAGE_SLIDES',
    targetCollection: 'homepage_slides',
    targetId: 'all',
    summary: `Cleared ${slides.length} custom homepage slides back to default banner`,
  });
}

export async function saveSiteContentConfig(
  rawConfig: Partial<SiteContentConfig>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Ingia kama Admin kwanza.');

  const clean = mergeSiteContent(rawConfig);

  for (const [label, src] of [
    ['Logo', clean.brand.logoUrl],
    ['Emblem', clean.brand.emblemUrl],
    ['About photo', clean.about.photoUrl],
  ] as const) {
    if (src) {
      const normalized = normalizeSlideImageInput(src);
      if (!isValidSlideImageSource(normalized, 255000)) {
        throw new Error(
          `${label} si sahihi au ni kubwa mno (>250KB). Tumia linki halali au pakia picha nyepesi.`
        );
      }
    }
  }

  const normalizedConfig = {
    brand: {
      ...clean.brand,
      logoUrl: clean.brand.logoUrl
        ? normalizeSlideImageInput(clean.brand.logoUrl).slice(0, 260000)
        : '',
      emblemUrl: clean.brand.emblemUrl
        ? normalizeSlideImageInput(clean.brand.emblemUrl).slice(0, 260000)
        : '',
    },
    hero: clean.hero,
    quickDock: clean.quickDock,
    about: {
      ...clean.about,
      photoUrl: clean.about.photoUrl
        ? normalizeSlideImageInput(clean.about.photoUrl).slice(0, 260000)
        : '',
    },
    pillars: clean.pillars,
    emergency: clean.emergency,
    cards: clean.cards,
    updatedBy: uid,
  };

  if (JSON.stringify(normalizedConfig).length > 900000) {
    throw new Error(
      'Ukubwa wa picha zote pamoja umezidi kikomo cha hifadhi. Punguza ukubwa au tumia linki za picha.'
    );
  }

  try {
    await setDoc(doc(db, 'site_content', 'homepage'), {
      ...normalizedConfig,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'site_content/homepage');
  }

  await writeAuditLog({
    action: 'UPDATE_SITE_CONTENT',
    targetCollection: 'site_content',
    targetId: 'homepage',
    summary: 'Updated OILCOM homepage brand, texts, cards, and layout configuration',
  });
}

export async function resetSiteContentConfig(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Ingia kama Admin kwanza.');
  try {
    await deleteDoc(doc(db, 'site_content', 'homepage'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'site_content/homepage');
  }
  await writeAuditLog({
    action: 'RESET_SITE_CONTENT',
    targetCollection: 'site_content',
    targetId: 'homepage',
    summary: 'Restored OILCOM homepage CMS content back to factory defaults',
  });
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'amytzee@gmail.com';

export function isProtectedAdminAccount(u: Pick<OilcomUser, 'uid' | 'email'>): boolean {
  const currentUid = auth.currentUser?.uid;
  if (currentUid && u.uid === currentUid) return true;
  if (u.email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  return false;
}

async function commitBatchOps(
  ops: ((batch: ReturnType<typeof writeBatch>) => void)[],
  errorPath: string
): Promise<void> {
  const chunkSize = 400;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((apply) => apply(batch));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, errorPath);
    }
  }
}

export async function adminBulkUpdateUsersStatus(params: {
  targetUsers: OilcomUser[];
  status: 'active' | 'suspended';
  agents: AgentProfile[];
}): Promise<{ updatedCount: number }> {
  const eligible = params.targetUsers.filter((u) => !isProtectedAdminAccount(u));
  if (eligible.length === 0) {
    throw new Error('Hakuna mhusika anayeruhusiwa kubadilishwa (huwezi kujibloku mwenyewe).');
  }

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  const agentIdSet = new Set<string>();
  params.agents.forEach((a) => {
    agentIdSet.add(a.id);
    if (a.userId) agentIdSet.add(a.userId);
  });

  eligible.forEach((u) => {
    ops.push((batch) =>
      batch.update(doc(db, 'users', u.uid), {
        status: params.status,
        updatedAt: serverTimestamp(),
      })
    );
    if (u.role === 'agent' || agentIdSet.has(u.uid)) {
      const matchingAgents = params.agents.filter(
        (a) => a.id === u.uid || a.userId === u.uid
      );
      matchingAgents.forEach((ag) => {
        ops.push((batch) =>
          batch.update(doc(db, 'agents', ag.id), {
            approvalStatus: params.status === 'suspended' ? 'suspended' : 'approved',
            updatedAt: serverTimestamp(),
          })
        );
      });
    }
  });

  await commitBatchOps(ops, 'users/bulk_status');

  await writeAuditLog({
    action: params.status === 'suspended' ? 'ADMIN_BLOCK_USERS' : 'ADMIN_UNBLOCK_USERS',
    targetCollection: 'users',
    targetId: eligible.length === 1 ? eligible[0].uid : 'batch',
    summary: `${params.status === 'suspended' ? 'Blocked' : 'Activated'} ${eligible.length} user(s): ${eligible
      .slice(0, 5)
      .map((u) => u.email)
      .join(', ')}`.slice(0, 300),
  });

  return { updatedCount: eligible.length };
}

export async function adminBulkDeleteUsers(params: {
  targetUsers: OilcomUser[];
  stations: Station[];
  agents: AgentProfile[];
  provisions: RoleProvision[];
  businesses: BusinessAccount[];
}): Promise<{ deletedCount: number }> {
  const eligible = params.targetUsers.filter((u) => !isProtectedAdminAccount(u));
  if (eligible.length === 0) {
    throw new Error('Hakuna mhusika anayeruhusiwa kufutwa (huwezi kujifuta mwenyewe).');
  }

  const deletedUidSet = new Set(eligible.map((u) => u.uid));
  const deletedEmailSet = new Set(
    eligible.map((u) => u.email.trim().toLowerCase()).filter(Boolean)
  );

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

  eligible.forEach((u) => {
    ops.push((batch) => batch.delete(doc(db, 'users', u.uid)));
    ops.push((batch) => batch.delete(doc(db, 'customer_profiles', u.uid)));
    ops.push((batch) => batch.delete(doc(db, 'rewards_accounts', u.uid)));
    if (u.role === 'admin') {
      ops.push((batch) => batch.delete(doc(db, 'admins', u.uid)));
    }
  });

  params.agents.forEach((ag) => {
    if (deletedUidSet.has(ag.id) || deletedUidSet.has(ag.userId)) {
      ops.push((batch) => batch.delete(doc(db, 'agents', ag.id)));
    }
  });

  params.provisions.forEach((p) => {
    const emailMatch = deletedEmailSet.has(p.email.trim().toLowerCase());
    const uidMatch = Boolean(p.claimedUid && deletedUidSet.has(p.claimedUid));
    if (emailMatch || uidMatch) {
      ops.push((batch) => batch.delete(doc(db, 'role_provisions', p.id)));
    }
  });

  params.businesses.forEach((b) => {
    if (deletedUidSet.has(b.ownerId)) {
      ops.push((batch) => batch.delete(doc(db, 'businesses', b.id)));
    }
  });

  params.stations.forEach((st) => {
    if (st.isDemoData) return;
    const managerDeleted = Boolean(st.managerUid && deletedUidSet.has(st.managerUid));
    const currentAttendants = Array.isArray(st.attendantUids) ? st.attendantUids : [];
    const filteredAttendants = currentAttendants.filter((uid) => !deletedUidSet.has(uid));
    const attendantsChanged = filteredAttendants.length !== currentAttendants.length;

    if (managerDeleted || attendantsChanged) {
      const stationUpdates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (managerDeleted) {
        stationUpdates.managerUid = '';
        stationUpdates.managerName = '';
        stationUpdates.managerEmail = '';
      }
      if (attendantsChanged) {
        stationUpdates.attendantUids = filteredAttendants;
      }
      ops.push((batch) => batch.update(doc(db, 'stations', st.id), stationUpdates));
    }
  });

  await commitBatchOps(ops, 'users/bulk_delete');

  await writeAuditLog({
    action: 'ADMIN_DELETE_USERS',
    targetCollection: 'users',
    targetId: eligible.length === 1 ? eligible[0].uid : 'batch',
    summary: `Deleted ${eligible.length} user(s): ${eligible
      .slice(0, 5)
      .map((u) => u.email)
      .join(', ')}`.slice(0, 300),
  });

  return { deletedCount: eligible.length };
}

export async function adminBulkUpdateProvisionsStatus(
  provisions: RoleProvision[],
  status: 'pending' | 'revoked'
): Promise<number> {
  if (provisions.length === 0) return 0;
  const ops = provisions.map((p) => (batch: ReturnType<typeof writeBatch>) => {
    batch.update(doc(db, 'role_provisions', p.id), {
      status,
      updatedAt: serverTimestamp(),
    });
  });
  await commitBatchOps(ops, 'role_provisions/bulk_status');
  await writeAuditLog({
    action: status === 'revoked' ? 'ADMIN_REVOKE_PROVISIONS' : 'ADMIN_RESTORE_PROVISIONS',
    targetCollection: 'role_provisions',
    targetId: provisions.length === 1 ? provisions[0].id : 'batch',
    summary: `${status === 'revoked' ? 'Blocked/revoked' : 'Restored'} ${provisions.length} provision(s)`,
  });
  return provisions.length;
}

export async function adminBulkDeleteProvisions(
  provisions: RoleProvision[]
): Promise<number> {
  if (provisions.length === 0) return 0;
  const ops = provisions.map((p) => (batch: ReturnType<typeof writeBatch>) => {
    batch.delete(doc(db, 'role_provisions', p.id));
  });
  await commitBatchOps(ops, 'role_provisions/bulk_delete');
  await writeAuditLog({
    action: 'ADMIN_DELETE_PROVISIONS',
    targetCollection: 'role_provisions',
    targetId: provisions.length === 1 ? provisions[0].id : 'batch',
    summary: `Deleted ${provisions.length} provision(s)`,
  });
  return provisions.length;
}

export async function adminBulkUpdateAgents(
  targetAgents: AgentProfile[],
  approvalStatus: 'approved' | 'suspended',
  existingUsers?: OilcomUser[]
): Promise<number> {
  if (targetAgents.length === 0) return 0;
  const userByUid = new Map<string, OilcomUser>();
  (existingUsers || []).forEach((u) => userByUid.set(u.uid, u));

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  targetAgents.forEach((ag) => {
    ops.push((batch) =>
      batch.update(doc(db, 'agents', ag.id), {
        approvalStatus,
        updatedAt: serverTimestamp(),
      })
    );
    const linkedUser = ag.userId ? userByUid.get(ag.userId) : undefined;
    if (linkedUser && !isProtectedAdminAccount(linkedUser)) {
      ops.push((batch) =>
        batch.update(doc(db, 'users', linkedUser.uid), {
          status: approvalStatus === 'suspended' ? 'suspended' : 'active',
          updatedAt: serverTimestamp(),
        })
      );
    }
  });
  await commitBatchOps(ops, 'agents/bulk_status');
  await writeAuditLog({
    action: approvalStatus === 'suspended' ? 'ADMIN_BLOCK_AGENTS' : 'ADMIN_APPROVE_AGENTS',
    targetCollection: 'agents',
    targetId: targetAgents.length === 1 ? targetAgents[0].id : 'batch',
    summary: `${approvalStatus === 'suspended' ? 'Blocked' : 'Approved'} ${targetAgents.length} agent(s)`,
  });
  return targetAgents.length;
}

export async function adminBulkDeleteAgents(
  targetAgents: AgentProfile[]
): Promise<number> {
  if (targetAgents.length === 0) return 0;
  const ops = targetAgents.map((ag) => (batch: ReturnType<typeof writeBatch>) => {
    batch.delete(doc(db, 'agents', ag.id));
  });
  await commitBatchOps(ops, 'agents/bulk_delete');
  await writeAuditLog({
    action: 'ADMIN_DELETE_AGENTS',
    targetCollection: 'agents',
    targetId: targetAgents.length === 1 ? targetAgents[0].id : 'batch',
    summary: `Deleted ${targetAgents.length} agent profile(s)`,
  });
  return targetAgents.length;
}

export async function adminBulkUpdateBusinesses(
  targetBusinesses: BusinessAccount[],
  approvalStatus: 'approved' | 'suspended'
): Promise<number> {
  if (targetBusinesses.length === 0) return 0;
  const ops = targetBusinesses.map((b) => (batch: ReturnType<typeof writeBatch>) => {
    batch.update(doc(db, 'businesses', b.id), {
      approvalStatus,
      creditLimitTzs: approvalStatus === 'approved' ? Math.max(b.creditLimitTzs || 0, 25000000) : 0,
      updatedAt: serverTimestamp(),
    });
  });
  await commitBatchOps(ops, 'businesses/bulk_status');
  await writeAuditLog({
    action: approvalStatus === 'suspended' ? 'ADMIN_BLOCK_BUSINESSES' : 'ADMIN_APPROVE_BUSINESSES',
    targetCollection: 'businesses',
    targetId: targetBusinesses.length === 1 ? targetBusinesses[0].id : 'batch',
    summary: `${approvalStatus === 'suspended' ? 'Blocked' : 'Approved'} ${targetBusinesses.length} business(es)`,
  });
  return targetBusinesses.length;
}

export async function adminBulkDeleteBusinesses(
  targetBusinesses: BusinessAccount[]
): Promise<number> {
  if (targetBusinesses.length === 0) return 0;
  const ops = targetBusinesses.map((b) => (batch: ReturnType<typeof writeBatch>) => {
    batch.delete(doc(db, 'businesses', b.id));
  });
  await commitBatchOps(ops, 'businesses/bulk_delete');
  await writeAuditLog({
    action: 'ADMIN_DELETE_BUSINESSES',
    targetCollection: 'businesses',
    targetId: targetBusinesses.length === 1 ? targetBusinesses[0].id : 'batch',
    summary: `Deleted ${targetBusinesses.length} business account(s)`,
  });
  return targetBusinesses.length;
}

export async function upsertDeliveryLiveLocation(params: {
  order: GasOrder;
  existingDelivery?: DeliveryRecord | null;
  driverUid: string;
  driverName: string;
  driverPhone?: string;
  vehiclePlate?: string;
  lat: number;
  lng: number;
  etaMinutes?: number;
  isAdmin?: boolean;
}): Promise<string> {
  const safeLat = Number(params.lat.toFixed(6));
  const safeLng = Number(params.lng.toFixed(6));
  const canUpdateExisting =
    params.existingDelivery &&
    params.existingDelivery.status !== 'delivered' &&
    (params.isAdmin || params.existingDelivery.agentUid === params.driverUid);

  if (canUpdateExisting && params.existingDelivery) {
    const patch: Record<string, unknown> = {
      driverLat: safeLat,
      driverLng: safeLng,
      updatedAt: serverTimestamp(),
    };
    if (typeof params.etaMinutes === 'number' && Number.isFinite(params.etaMinutes)) {
      patch.etaMinutes = Math.max(1, Math.round(params.etaMinutes));
    }
    try {
      await updateDoc(doc(db, 'deliveries', params.existingDelivery.id), patch);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `deliveries/${params.existingDelivery.id}`
      );
    }
    return params.existingDelivery.id;
  }

  const delId = makeId('del');
  try {
    await setDoc(doc(db, 'deliveries', delId), {
      orderId: params.order.id,
      orderNumber: params.order.orderNumber,
      customerId: params.order.customerId,
      agentUid: params.driverUid,
      driverName: (params.driverName.trim() || 'OILCOM Driver').slice(0, 100),
      driverPhone: (params.driverPhone || '').trim().slice(0, 32),
      vehiclePlate: (params.vehiclePlate || 'OILCOM').trim().slice(0, 24),
      status: 'en_route',
      etaMinutes: Math.max(1, Math.round(params.etaMinutes ?? 20)),
      driverLat: safeLat,
      driverLng: safeLng,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `deliveries/${delId}`);
  }
  return delId;
}

export async function recordQrUssdSandboxPayment(params: {
  userId: string;
  orderId?: string;
  orderNumber?: string;
  orderType: 'fuel' | 'gas';
  provider: 'mpesa' | 'airtel_money' | 'mixx_by_yas';
  amountTzs: number;
  phone: string;
  stationName?: string;
  sandboxRef: string;
  nonce: string;
}): Promise<{ paymentId: string }> {
  const paymentId = makeId('pay');
  const resolvedOrderId = (
    params.orderId?.trim() || `QRPAY-${params.nonce.slice(0, 10).toUpperCase()}`
  ).slice(0, 128);
  const phoneLabel = `${params.phone.trim()}${params.stationName ? ` · ${params.stationName}` : ''}`.slice(
    0,
    80
  );

  try {
    await setDoc(doc(db, 'payments', paymentId), {
      orderId: resolvedOrderId,
      orderType: params.orderType,
      userId: params.userId,
      provider: params.provider,
      amountTzs: Math.max(0, Math.round(params.amountTzs)),
      phoneOrRef: phoneLabel.length >= 3 ? phoneLabel : 'QR-USSD',
      sandboxRef: params.sandboxRef.slice(0, 80),
      mode: 'SANDBOX_TEST',
      status: 'pending',
      callbackVerified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
  }

  await createNotification({
    userId: params.userId,
    titleSw: `USSD Push Imekamilika (${params.sandboxRef})`,
    titleEn: `USSD Push PIN Confirmed (${params.sandboxRef})`,
    bodySw: `Ombi la QR TZS ${Math.round(params.amountTzs).toLocaleString()} (${params.provider.replace(/_/g, ' ').toUpperCase()}) limepokelewa kwenye Sandbox. Linasubiri uhakiki wa wakala/admin.`,
    bodyEn: `QR USSD Push for TZS ${Math.round(params.amountTzs).toLocaleString()} (${params.provider.replace(/_/g, ' ').toUpperCase()}) recorded in Sandbox and awaits final reconciliation.`,
    category: 'order',
  });

  return { paymentId };
}

export async function sendCustomerUssdPushRequest(params: {
  customerUid: string;
  customerCode: string;
  provider: 'mpesa' | 'airtel_money' | 'mixx_by_yas';
  phone: string;
  amountTzs: number;
  sandboxRef: string;
  stationName: string;
}): Promise<void> {
  const providerLabel =
    params.provider === 'mpesa'
      ? 'M-Pesa'
      : params.provider === 'mixx_by_yas'
        ? 'Mixx by Yas'
        : 'Airtel Money';

  await createNotification({
    userId: params.customerUid,
    titleSw: `Ombi la Malipo (USSD Push) · ${params.stationName}`,
    titleEn: `Payment Request (USSD Push) · ${params.stationName}`,
    bodySw: `USSD Push (${providerLabel}) ya TZS ${Math.round(params.amountTzs).toLocaleString()} imetumwa kwenda ${params.phone} (Ref: ${params.sandboxRef}) kwa mteja ${params.customerCode}.`,
    bodyEn: `${providerLabel} USSD Push for TZS ${Math.round(params.amountTzs).toLocaleString()} sent to ${params.phone} (Ref: ${params.sandboxRef}) for ${params.customerCode}.`,
    category: 'order',
  });
}

