import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  MapPin,
  Package,
  Printer,
  QrCode,
  Radio,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { t } from '../i18n/translations';
import { verifySignedQr } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  completeOrderWithRewards,
  createNotification,
  makeId,
  upsertDeliveryLiveLocation,
} from '../lib/firestoreActions';
import type {
  AgentInventoryItem,
  AgentProfile,
  DeliveryRecord,
  GasOrder,
  Language,
  OilcomUser,
  OrderReview,
  OrderStatus,
  Product,
  Promotion,
  Station,
  StockMovement,
  SystemSettings,
  UserRole,
} from '../types/oilcom';
import { formatTimestamp, formatTzs } from './OilcomBrand';
import { OrderTrackingMap } from './OrderTrackingMap';
import { QrCameraScannerModal } from './QrCameraScannerModal';
import { ReceiptPreviewModal } from './ReceiptPreviewModal';
import { StaffPaymentQrPanel } from './StaffPaymentQrPanel';

interface AgentPortalModuleProps {
  lang: Language;
  user: OilcomUser;
  effectiveRole: UserRole;
  agentProfile: AgentProfile | null;
  orders: GasOrder[];
  deliveries: DeliveryRecord[];
  inventory: AgentInventoryItem[];
  movements: StockMovement[];
  stations: Station[];
  products: Product[];
  reviews?: OrderReview[];
  settings: SystemSettings;
  promotions?: Promotion[];
  googleMapsApiKey?: string;
}

export function AgentPortalModule({
  lang,
  user,
  effectiveRole,
  agentProfile,
  orders,
  deliveries,
  inventory,
  movements,
  stations,
  products,
  reviews = [],
  settings,
  promotions = [],
  googleMapsApiKey = '',
}: AgentPortalModuleProps) {
  const [tab, setTab] = useState<'orders' | 'stock' | 'reports' | 'qr'>('orders');
  const [reportPeriod, setReportPeriod] = useState<'today' | '7d' | 'all'>('7d');
  const [etaMinutes, setEtaMinutes] = useState(25);
  const [qrInput, setQrInput] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState(54000);
  const [qrResult, setQrResult] = useState('');
  const [stockProdId, setStockProdId] = useState('');
  const [stockDelta, setStockDelta] = useState(10);
  const [stockNote, setStockNote] = useState('Restock delivery');
  const [driverName, setDriverName] = useState('Juma Bakari');
  const [vehiclePlate, setVehiclePlate] = useState('T 452 DKM');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<GasOrder | null>(null);
  const [sharingOrderId, setSharingOrderId] = useState<string | null>(null);
  const [gpsStatusMsg, setGpsStatusMsg] = useState('');
  const [feedback, setFeedback] = useState('');
  const watchIdRef = useRef<number | null>(null);
  const lastPushMsRef = useRef<number>(0);
  const deliveriesRef = useRef(deliveries);
  deliveriesRef.current = deliveries;
  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const stopGpsSharing = () => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.geolocation &&
      watchIdRef.current !== null
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    setSharingOrderId(null);
  };

  useEffect(() => {
    return () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.geolocation &&
        watchIdRef.current !== null
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const toggleLiveGpsSharing = (order: GasOrder) => {
    if (sharingOrderId === order.id) {
      stopGpsSharing();
      setGpsStatusMsg(
        lang === 'sw'
          ? `Utangazaji wa GPS kwa ${order.orderNumber} umesimamishwa.`
          : `Live GPS stopped for ${order.orderNumber}.`
      );
      return;
    }

    stopGpsSharing();
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusMsg(
        lang === 'sw'
          ? 'Kifaa hiki hakina huduma ya GPS.'
          : 'Geolocation is not supported on this device.'
      );
      return;
    }

    lastPushMsRef.current = 0;
    setSharingOrderId(order.id);
    setTrackingOrderId(order.id);
    setGpsStatusMsg(
      lang === 'sw'
        ? `Inatafuta GPS Live kwa ${order.orderNumber}...`
        : `Acquiring Live GPS signal for ${order.orderNumber}...`
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (lastPushMsRef.current > 0 && now - lastPushMsRef.current < 12000) {
          return;
        }
        lastPushMsRef.current = now;
        const currentOrder =
          ordersRef.current.find((o) => o.id === order.id) || order;
        if (
          currentOrder.status === 'delivered' ||
          currentOrder.status === 'cancelled'
        ) {
          stopGpsSharing();
          return;
        }
        const existingDel = deliveriesRef.current.find(
          (d) => d.orderId === order.id && d.status !== 'delivered'
        );
        try {
          await upsertDeliveryLiveLocation({
            order: currentOrder,
            existingDelivery: existingDel,
            driverUid: user.uid,
            driverName: driverName.trim() || user.fullName || 'OILCOM Rider',
            driverPhone: user.phone || '+255 700 000 000',
            vehiclePlate: vehiclePlate.trim() || 'OILCOM-01',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            etaMinutes,
            isAdmin: effectiveRole === 'admin',
          });
          setGpsStatusMsg(
            `LIVE GPS (${currentOrder.orderNumber}): ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
          );
        } catch (err) {
          setGpsStatusMsg(
            err instanceof Error ? err.message : 'GPS update failed.'
          );
        }
      },
      (err) => {
        setGpsStatusMsg(
          lang === 'sw'
            ? `Imeshindwa kupata GPS (${err.message}).`
            : `GPS error (${err.message}).`
        );
        stopGpsSharing();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  const gasProducts = products.filter((p) => p.roleScope === 'gas' || p.roleScope === 'all');

  const lowStockItems = useMemo(
    () => inventory.filter((item) => item.quantityOnHand <= (item.reorderLevel || 10)),
    [inventory]
  );

  const toMillis = (ts: unknown): number => {
    if (!ts) return 0;
    if (typeof ts === 'number') return ts;
    if (typeof ts === 'string') {
      const parsed = Date.parse(ts);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
    return 0;
  };

  const reportOrders = useMemo(() => {
    if (reportPeriod === 'all') return orders;
    const now = new Date();
    const cutoff =
      reportPeriod === 'today'
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
        : Date.now() - 7 * 24 * 60 * 60 * 1000;
    return orders.filter((o) => {
      const ms = toMillis(o.createdAt);
      return ms === 0 ? true : ms >= cutoff;
    });
  }, [orders, reportPeriod]);

  const handleOrderStatus = async (order: GasOrder, nextStatus: OrderStatus) => {
    setBusy(true);
    setFeedback('');
    try {
      const deliveryCreate =
        nextStatus === 'dispatched'
          ? {
              id: makeId('del'),
              data: {
                orderId: order.id,
                orderNumber: order.orderNumber,
                customerId: order.customerId,
                agentUid: user.uid,
                driverName: driverName.trim() || 'OILCOM Rider',
                driverPhone: user.phone || '+255 700 000 000',
                vehiclePlate: vehiclePlate.trim() || 'OILCOM-01',
                status: 'en_route',
                etaMinutes: Math.max(5, Number(etaMinutes) || 25),
              },
            }
          : undefined;

      if (nextStatus === 'delivered' && sharingOrderId === order.id) {
        stopGpsSharing();
      }

      const deliveryCompleteId =
        nextStatus === 'delivered'
          ? deliveries.find((d) => d.orderId === order.id && d.status !== 'delivered')?.id
          : undefined;

      const agentUpdate =
        nextStatus === 'delivered' && agentProfile
          ? {
              agentId: agentProfile.id,
              totalSalesTzs: (agentProfile.totalSalesTzs || 0) + order.totalTzs,
              totalCommissionTzs:
                (agentProfile.totalCommissionTzs || 0) +
                Math.round((order.totalTzs * (agentProfile.commissionRatePct || 4)) / 100),
            }
          : undefined;

      const res = await completeOrderWithRewards({
        order,
        nextStatus,
        extraOrderUpdates: {
          agentId: order.agentId || user.uid,
        },
        deliveryCreate,
        deliveryCompleteId,
        agentUpdate,
        settings,
        promotions,
        actorUid: user.uid,
        sourceLabel: agentProfile?.businessName || 'OILCOM Agent',
        notifyCustomer: {
          titleSw: `Oda ${order.orderNumber}: ${nextStatus.toUpperCase()}`,
          titleEn: `Order ${order.orderNumber}: ${nextStatus.toUpperCase()}`,
          bodySw: `Hali ya oda yako imesasishwa kuwa ${nextStatus}.`,
          bodyEn: `Your order status was updated to ${nextStatus}.`,
        },
      });

      setFeedback(
        res.pointsAwarded > 0
          ? `${order.orderNumber} -> ${nextStatus.toUpperCase()} (+${res.pointsAwarded} ${
              lang === 'sw' ? 'pointi za mteja' : 'customer pts'
            })`
          : `${order.orderNumber} -> ${nextStatus.toUpperCase()}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `gas_orders/${order.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCustomerQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrResult('');
    if (!qrInput.trim()) return;
    setBusy(true);
    try {
      const res = await verifySignedQr({
        qrToken: qrInput.trim(),
        amountTzs: purchaseAmount,
        pointsPer1000Tzs: settings.pointsPer1000Tzs,
      });

      const accRef = doc(db, 'rewards_accounts', res.customerUid);
      const snap = await getDoc(accRef);
      if (!snap.exists()) {
        throw new Error('Customer rewards account not found.');
      }
      const cur = snap.data() as {
        pointsBalance: number;
        lifetimePoints: number;
      };
      const nextBal = (cur.pointsBalance || 0) + res.pointsAwarded;
      const nextLife = (cur.lifetimePoints || 0) + res.pointsAwarded;
      const tier =
        nextLife >= 5000
          ? 'Camel VIP'
          : nextLife >= 2000
            ? 'Gold'
            : nextLife >= 500
              ? 'Silver'
              : 'Bronze';

      await updateDoc(accRef, {
        pointsBalance: nextBal,
        lifetimePoints: nextLife,
        tier,
        updatedAt: serverTimestamp(),
      });

      const txId = makeId('rtx');
      await setDoc(doc(db, 'rewards_transactions', txId), {
        userId: res.customerUid,
        customerCode: res.customerCode,
        type: 'earn',
        points: res.pointsAwarded,
        description: `Verified QR purchase (${formatTzs(purchaseAmount)})`,
        stationId: agentProfile?.stationId || 'station_demo_1',
        qrNonce: res.nonce,
        status: 'completed',
        processedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await createNotification({
        userId: res.customerUid,
        titleSw: `Umepata Pointi +${res.pointsAwarded}!`,
        titleEn: `Earned +${res.pointsAwarded} Points!`,
        bodySw: `Manunuzi ya ${formatTzs(purchaseAmount)} yamethibitishwa kwa QR.`,
        bodyEn: `QR purchase of ${formatTzs(purchaseAmount)} verified.`,
        category: 'rewards',
      });

      setQrResult(
        `Verified! +${res.pointsAwarded} pts credited to ${res.customerCode}.`
      );
      setQrInput('');
    } catch (err) {
      setQrResult(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStockUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = gasProducts.find((p) => p.id === (stockProdId || gasProducts[0]?.id));
    if (!prod) return;
    setBusy(true);
    const invId = `${user.uid}_${prod.id}`;
    const existingItem = inventory.find((i) => i.id === invId);
    const nextQty = Math.max(0, (existingItem?.quantityOnHand || 0) + stockDelta);

    try {
      await setDoc(doc(db, 'agent_inventory', invId), {
        agentUid: user.uid,
        productId: prod.id,
        productName: lang === 'sw' ? prod.nameSw : prod.nameEn,
        cylinderSizeKg: prod.sizeKg || 15,
        quantityOnHand: nextQty,
        reorderLevel: 10,
        updatedAt: serverTimestamp(),
      });

      const moveId = makeId('mov');
      await setDoc(doc(db, 'stock_movements', moveId), {
        agentUid: user.uid,
        productId: prod.id,
        productName: lang === 'sw' ? prod.nameSw : prod.nameEn,
        type: stockDelta >= 0 ? 'restock' : 'adjustment',
        quantityDelta: stockDelta,
        note: stockNote.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `agent_inventory/${invId}`);
    } finally {
      setBusy(false);
    }
  };

  if ((effectiveRole !== 'agent' && effectiveRole !== 'admin') || (!agentProfile && effectiveRole !== 'admin')) {
    return (
      <div className="max-w-xl mx-auto space-y-3.5 sm:space-y-5">
        <div className="rounded-2xl bg-[#0B2A6F] text-white p-5 sm:p-6">
          <h1 className="font-display text-xl sm:text-2xl font-bold flex items-center gap-2">
            <Store className="w-6 h-6 text-[#F5B800] shrink-0" />
            {t(lang, 'agentPortal')}
          </h1>
          <p className="text-xs sm:text-sm text-blue-100/80 mt-1">
            {lang === 'sw'
              ? 'Akaunti za Mawakala hutengenezwa na kuidhinishwa na Admin Mkuu pekee.'
              : 'Agent accounts are provisioned and approved strictly by Central Admin.'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-5 sm:p-6 text-xs sm:text-sm text-neutral-600 dark:text-neutral-300">
          {lang === 'sw'
            ? 'Ikiwa wewe ni wakala wa OILCOM Gas, tafadhali wasiliana na Admin Mkuu akusajili kupitia barua pepe yako ili upate ufikiaji wa dashibodi ya wakala.'
            : 'If you are an authorized OILCOM Gas dealer, please ask the Central Admin to provision your email for Agent access.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="rounded-2xl bg-[#0B2A6F] text-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="font-mono-num text-xs text-[#F5B800] truncate">
            {agentProfile
              ? `${agentProfile.licenseNumber} · ${agentProfile.approvalStatus.toUpperCase()}`
              : 'ADMIN AGENT OPERATIONS'}
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold mt-0.5 truncate">
            {agentProfile?.businessName || t(lang, 'agentPortal')}
          </h1>
        </div>
        <div className="grid grid-cols-2 gap-4 w-full sm:w-auto sm:flex sm:items-center sm:gap-6 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-white/10">
          <div>
            <p className="text-[11px] sm:text-xs opacity-75">Total Sales</p>
            <p className="font-mono-num text-base sm:text-lg font-bold text-[#F5B800]">
              {formatTzs(agentProfile?.totalSalesTzs || 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] sm:text-xs opacity-75">
              Commission ({agentProfile?.commissionRatePct ?? 4.5}%)
            </p>
            <p className="font-mono-num text-base sm:text-lg font-bold">
              {formatTzs(agentProfile?.totalCommissionTzs || 0)}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {lowStockItems.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-[#F5B800] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold text-amber-950 dark:text-amber-200">
                {lang === 'sw'
                  ? 'Tahadhari ya Hisa Chini (Low Stock)'
                  : 'Low Cylinder Stock Alert'}
              </p>
              <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                {lowStockItems
                  .map(
                    (i) =>
                      `${i.productName}: ${i.quantityOnHand} (min ${i.reorderLevel || 10})`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStockProdId(lowStockItems[0].productId);
              setTab('stock');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0B2A6F] text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'sw' ? 'Jaza Hisa' : 'Restock'}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-blue-950/60 w-full sm:w-fit">
        {(
          [
            ['orders', t(lang, 'incomingOrders')],
            ['stock', t(lang, 'inventoryStock')],
            ['reports', lang === 'sw' ? 'Ripoti & Maoni' : 'Sales & Reviews'],
            ['qr', t(lang, 'qrScanner')],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-2.5 sm:px-4 py-1.5 rounded-lg text-xs font-semibold text-center truncate cursor-pointer ${
              tab === k
                ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800]'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'orders' && (
        <div className="space-y-3 sm:space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Truck className="w-4 h-4 text-[#F5B800]" />
              <span className="text-xs font-semibold">Dispatch Rider Defaults:</span>
            </div>
            <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Driver Name"
                className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
              />
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder="Vehicle Plate"
                className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
              <input
                type="number"
                min={5}
                max={240}
                value={etaMinutes}
                onChange={(e) => setEtaMinutes(Number(e.target.value))}
                placeholder="ETA min"
                className="w-full sm:w-24 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
            </div>
          </div>

          {gpsStatusMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center gap-2 font-mono-num">
              <Radio className={`w-4 h-4 shrink-0 ${sharingOrderId ? 'animate-pulse text-[#D92027]' : ''}`} />
              <span>{gpsStatusMsg}</span>
            </div>
          )}

          {orders.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-8 sm:p-10 text-center text-sm text-neutral-500">
              {t(lang, 'noResults')}
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                    <div className="min-w-0">
                      <p className="font-mono-num text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800]">
                        {ord.orderNumber} · {ord.status.toUpperCase()}
                        {ord.rewardsAwarded && (ord.rewardsPointsAwarded || 0) > 0
                          ? ` · +${ord.rewardsPointsAwarded} pts`
                          : ''}
                      </p>
                      <p className="font-semibold text-sm text-neutral-900 dark:text-white mt-0.5 truncate">
                        {ord.customerName} — {ord.itemsSummary}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        {ord.deliveryAddress} · {formatTzs(ord.totalTzs)}
                      </p>
                      {(() => {
                        const ordRev = reviews.find((r) => r.orderId === ord.id);
                        if (!ordRev) return null;
                        return (
                          <p className="text-[11px] text-neutral-600 dark:text-neutral-300 flex items-center gap-1 mt-0.5">
                            <Star className="w-3 h-3 text-[#F5B800] fill-[#F5B800] shrink-0" />
                            <span className="font-mono-num font-bold">{ordRev.rating}/5</span>
                            {ordRev.comment ? <span className="truncate">· “{ordRev.comment}”</span> : null}
                          </p>
                        );
                      })()}
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto shrink-0">
                      {ord.status !== 'cancelled' && (
                        <>
                          {ord.fulfillmentType === 'delivery' &&
                            ord.status !== 'delivered' && (
                              <button
                                type="button"
                                onClick={() => toggleLiveGpsSharing(ord)}
                                className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                                  sharingOrderId === ord.id
                                    ? 'bg-[#D92027] text-white'
                                    : 'border border-red-200 dark:border-red-900 text-[#D92027] dark:text-red-300'
                                }`}
                              >
                                <Radio className={`w-3.5 h-3.5 ${sharingOrderId === ord.id ? 'animate-pulse' : ''}`} />
                                <span>
                                  {sharingOrderId === ord.id
                                    ? lang === 'sw'
                                      ? 'Zima GPS'
                                      : 'Stop GPS'
                                    : lang === 'sw'
                                      ? 'GPS Live'
                                      : 'Live GPS'}
                                </span>
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() =>
                              setTrackingOrderId(
                                trackingOrderId === ord.id ? null : ord.id
                              )
                            }
                            className="px-3 py-2 sm:py-1.5 rounded-lg border border-[#0B2A6F]/25 dark:border-blue-900 text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] flex items-center gap-1 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              {trackingOrderId === ord.id
                                ? lang === 'sw'
                                  ? 'Funga Ramani'
                                  : 'Hide Map'
                                : lang === 'sw'
                                  ? 'Ramani'
                                  : 'Map'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            className="px-3 py-2 sm:py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#0B2A6F] dark:text-[#F5B800]" />
                            <span>{lang === 'sw' ? 'Risiti' : 'Receipt'}</span>
                          </button>
                        </>
                      )}

                      {ord.status === 'pending' && (
                        <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleOrderStatus(ord, 'confirmed')}
                            className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold text-center cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleOrderStatus(ord, 'cancelled')}
                            className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold text-center cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {ord.status === 'confirmed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleOrderStatus(ord, 'processing')}
                          className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-[#0B2A6F] text-white text-xs font-semibold text-center cursor-pointer"
                        >
                          Prepare Stock
                        </button>
                      )}
                      {ord.status === 'processing' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleOrderStatus(ord, 'dispatched')}
                          className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-[#F5B800] text-[#071A4A] text-xs font-bold text-center cursor-pointer"
                        >
                          Dispatch Delivery
                        </button>
                      )}
                      {ord.status === 'dispatched' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleOrderStatus(ord, 'delivered')}
                          className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold text-center cursor-pointer"
                        >
                          Mark Delivered
                        </button>
                      )}
                    </div>
                  </div>

                  {trackingOrderId === ord.id && ord.status !== 'cancelled' && (
                    <OrderTrackingMap
                      lang={lang}
                      order={ord}
                      delivery={deliveries.find((d) => d.orderId === ord.id)}
                      stations={stations}
                      googleMapsApiKey={googleMapsApiKey}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'stock' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
          <form
            onSubmit={handleStockUpdate}
            className="min-w-0 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-3.5 sm:space-y-4"
          >
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <Package className="w-4 h-4 text-[#F5B800]" />
              {lang === 'sw' ? 'Sasisha Hisa za Mitungi' : 'Adjust Cylinder Inventory'}
            </h3>
            <select
              value={stockProdId || gasProducts[0]?.id || ''}
              onChange={(e) => setStockProdId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
            >
              {gasProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'sw' ? p.nameSw : p.nameEn}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                value={stockDelta}
                onChange={(e) => setStockDelta(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="Note"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#0B2A6F] text-white text-xs font-semibold cursor-pointer"
            >
              {t(lang, 'save')}
            </button>

            <div className="pt-3 border-t border-neutral-100 dark:border-blue-950 space-y-2">
              {inventory.map((item) => {
                const isLow = item.quantityOnHand <= (item.reorderLevel || 10);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between text-xs py-1 gap-2"
                  >
                    <span className="font-medium truncate">{item.productName}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-semibold ${
                          isLow
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {isLow
                          ? lang === 'sw'
                            ? 'Hisa Chini'
                            : 'Low Stock'
                          : lang === 'sw'
                            ? 'Inatosha'
                            : 'In Stock'}
                      </span>
                      <span className="font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800]">
                        {item.quantityOnHand} units
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </form>

          <div className="min-w-0 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
            <h3 className="font-display font-bold text-base mb-3">
              {lang === 'sw' ? 'Historia ya Hisa' : 'Stock Movement History'}
            </h3>
            {movements.length === 0 ? (
              <p className="text-xs text-neutral-500 py-8 text-center">{t(lang, 'noResults')}</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-blue-950">
                {movements.slice(0, 8).map((mv) => (
                  <div key={mv.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{mv.productName}</p>
                      <p className="text-neutral-500 truncate">
                        {mv.note} · {formatTimestamp(mv.createdAt)}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold shrink-0">
                      {mv.quantityDelta >= 0 ? `+${mv.quantityDelta}` : mv.quantityDelta}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (() => {
        const activeOrders = reportOrders.filter((o) => o.status !== 'cancelled');
        const deliveredOrders = activeOrders.filter((o) => o.status === 'delivered');
        const revTzs = activeOrders.reduce((s, o) => s + o.totalTzs, 0);
        const commRate = agentProfile?.commissionRatePct ?? 4.5;
        const estCommTzs = Math.round(
          (deliveredOrders.reduce((s, o) => s + o.totalTzs, 0) * commRate) / 100
        );
        const totalUnits = inventory.reduce((s, i) => s + i.quantityOnHand, 0);
        const avgRating =
          reviews.length > 0
            ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
            : '—';

        const handleDownloadCsv = () => {
          const rows = [
            ['OrderNumber', 'Customer', 'Status', 'PaymentStatus', 'TotalTZS', 'PointsAwarded', 'Date'],
            ...reportOrders.map((o) => [
              o.orderNumber,
              o.customerName,
              o.status,
              o.paymentStatus,
              String(o.totalTzs),
              String(o.rewardsPointsAwarded || 0),
              formatTimestamp(o.createdAt),
            ]),
          ];
          const csv = rows
            .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
            .join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `oilcom-agent-report-${reportPeriod}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-blue-950/60 w-fit">
                {(['today', '7d', 'all'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setReportPeriod(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      reportPeriod === p
                        ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800]'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    {p === 'today'
                      ? lang === 'sw'
                        ? 'Leo'
                        : 'Today'
                      : p === '7d'
                        ? lang === 'sw'
                          ? 'Siku 7'
                          : '7 Days'
                        : lang === 'sw'
                          ? 'Zote'
                          : 'All Time'}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="px-3.5 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#F5B800]" />
                  <span>{lang === 'sw' ? 'Pakua CSV' : 'Download CSV'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-800 dark:text-neutral-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{lang === 'sw' ? 'Chapisha Ripoti' : 'Print Report'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
                <p className="text-[11px] text-neutral-500">
                  {lang === 'sw' ? 'Mauzo ya Kipindi' : 'Period Revenue'}
                </p>
                <p className="font-mono-num text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white mt-0.5 truncate">
                  {formatTzs(revTzs)}
                </p>
                <p className="text-[11px] text-neutral-500 font-mono-num mt-0.5">
                  {deliveredOrders.length}/{activeOrders.length}{' '}
                  {lang === 'sw' ? 'zimefika' : 'delivered'}
                </p>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
                <p className="text-[11px] text-neutral-500">
                  {lang === 'sw' ? `Kamisheni (${commRate}%)` : `Commission (${commRate}%)`}
                </p>
                <p className="font-mono-num text-base sm:text-lg font-extrabold text-[#0B2A6F] dark:text-[#F5B800] mt-0.5 truncate">
                  {formatTzs(estCommTzs)}
                </p>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
                <p className="text-[11px] text-neutral-500">
                  {lang === 'sw' ? 'Mitungi Iliyopo' : 'Stock On Hand'}
                </p>
                <p className="font-mono-num text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white mt-0.5">
                  {totalUnits} units
                </p>
                <p className="text-[11px] text-neutral-500 font-mono-num mt-0.5">
                  {lowStockItems.length} {lang === 'sw' ? 'hisa chini' : 'low stock'}
                </p>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
                <p className="text-[11px] text-neutral-500">
                  {lang === 'sw' ? 'Ukadiriaji wa Wateja' : 'Service Rating'}
                </p>
                <p className="font-mono-num text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white mt-0.5 flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-[#F5B800] fill-[#F5B800]" />
                  <span>{avgRating} / 5</span>
                </p>
                <p className="text-[11px] text-neutral-500 font-mono-num mt-0.5">
                  {reviews.length} {lang === 'sw' ? 'maoni' : 'reviews'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-3">
              <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#F5B800] shrink-0" />
                <span>
                  {lang === 'sw' ? 'Maoni & Tathmini za Wateja' : 'Customer Reviews & Feedback'}
                </span>
              </h3>
              {reviews.length === 0 ? (
                <p className="text-xs text-neutral-500 py-8 text-center">
                  {lang === 'sw'
                    ? 'Bado hakuna tathmini za wateja kwenye oda zako.'
                    : 'No customer reviews submitted for your orders yet.'}
                </p>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-blue-950 text-xs">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-neutral-900 dark:text-white truncate">
                          {rev.customerName} · {rev.orderNumber}
                        </span>
                        <span className="font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800] inline-flex items-center gap-1 shrink-0">
                          <Star className="w-3.5 h-3.5 text-[#F5B800] fill-[#F5B800]" />
                          {rev.rating}/5
                        </span>
                      </div>
                      {rev.comment && (
                        <p className="text-neutral-600 dark:text-neutral-400">
                          “{rev.comment}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {tab === 'qr' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          <StaffPaymentQrPanel
            lang={lang}
            stationId={agentProfile?.stationId || ''}
            stationName={agentProfile?.businessName || user.fullName || 'OILCOM Agent'}
            defaultOrderType="gas"
            pendingOrders={orders}
          />

          <form
            onSubmit={handleVerifyCustomerQr}
            className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-3.5 sm:space-y-4"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base sm:text-lg flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#F5B800] shrink-0" />
              {t(lang, 'qrScanner')}
            </h3>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-[#F5B800]" />
              {lang === 'sw' ? 'Scan kwa Kamera' : 'Open Camera Scanner'}
            </button>
          </div>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            {lang === 'sw'
              ? 'Fungua kamera kuscan msimbo wa QR wa mteja au bandika token hapa chini ili kuthibitisha saini ya seva na kutoa pointi bila kurudiwa.'
              : 'Use the live camera scanner or paste the customer signed QR token below to validate HMAC signature, prevent replay, and award points.'}
          </p>
          <textarea
            rows={3}
            required
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="OILCOM-QR:eyJ2Ijox..."
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
          />
          <div>
            <label className="block text-xs font-semibold mb-1">
              {lang === 'sw' ? 'Kiasi cha Ununuzi (TZS)' : 'Eligible Purchase Amount (TZS)'}
            </label>
            <input
              type="number"
              min={1000}
              required
              value={purchaseAmount}
              onChange={(e) => setPurchaseAmount(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm text-neutral-900 dark:text-white font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[#F5B800] text-[#071A4A] font-bold text-sm cursor-pointer"
          >
            {busy ? t(lang, 'loading') : lang === 'sw' ? 'Thibitisha QR & Toa Pointi' : 'Verify QR & Award Points'}
          </button>
          {qrResult && (
            <div className="p-3 rounded-xl bg-neutral-100 dark:bg-blue-950/60 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F5B800] shrink-0" />
              {qrResult}
            </div>
          )}

          <QrCameraScannerModal
            lang={lang}
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onDetected={(decoded) => {
              setQrInput(decoded);
              setQrResult(
                lang === 'sw'
                  ? 'Msimbo wa QR umesomwa kwa kamera! Bofya "Thibitisha QR & Toa Pointi".'
                  : 'QR code captured by camera! Click "Verify QR & Award Points".'
              );
            }}
          />
          </form>
        </div>
      )}

      <ReceiptPreviewModal
        lang={lang}
        order={receiptOrder}
        stations={stations}
        delivery={
          receiptOrder
            ? deliveries.find((d) => d.orderId === receiptOrder.id)
            : undefined
        }
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  );
}
