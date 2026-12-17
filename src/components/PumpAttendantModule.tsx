import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Fuel,
  MapPin,
  Navigation,
  Phone,
  QrCode,
  Radio,
  Search,
  Truck,
  UserCheck,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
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
  DeliveryRecord,
  GasOrder,
  Language,
  OilcomUser,
  OrderStatus,
  Promotion,
  Station,
  SystemSettings,
  UserRole,
} from '../types/oilcom';
import { formatTimestamp, formatTzs } from './OilcomBrand';
import { OrderTrackingMap } from './OrderTrackingMap';
import { QrCameraScannerModal } from './QrCameraScannerModal';
import { ReceiptPreviewModal } from './ReceiptPreviewModal';
import { StaffPaymentQrPanel } from './StaffPaymentQrPanel';

interface PumpAttendantModuleProps {
  lang: Language;
  user: OilcomUser;
  effectiveRole: UserRole;
  stations: Station[];
  orders: GasOrder[];
  deliveries: DeliveryRecord[];
  settings: SystemSettings;
  promotions?: Promotion[];
  googleMapsApiKey?: string;
}

export function PumpAttendantModule({
  lang,
  user,
  effectiveRole,
  stations,
  orders,
  deliveries,
  settings,
  promotions = [],
  googleMapsApiKey = '',
}: PumpAttendantModuleProps) {
  const isAllowed =
    effectiveRole === 'pump_attendant' || effectiveRole === 'admin';

  const myStations = useMemo(() => {
    if (effectiveRole === 'admin') {
      if (user.assignedStationId) {
        const match = stations.filter((s) => s.id === user.assignedStationId);
        if (match.length > 0) return match;
      }
      return stations;
    }
    return stations.filter(
      (s) =>
        (Boolean(user.assignedStationId) && s.id === user.assignedStationId) ||
        Boolean(s.attendantUids?.includes(user.uid))
    );
  }, [stations, user.uid, user.assignedStationId, effectiveRole]);

  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const activeStation = useMemo(() => {
    if (selectedStationId) {
      const found = myStations.find((s) => s.id === selectedStationId);
      if (found) return found;
    }
    return myStations[0] || null;
  }, [myStations, selectedStationId]);

  const [tab, setTab] = useState<'queue' | 'voucher' | 'qr'>('queue');
  const [filterKind, setFilterKind] = useState<'all' | 'emergency' | 'active'>('all');
  const [riderName, setRiderName] = useState(user.fullName || '');
  const [riderPhone, setRiderPhone] = useState(user.phone || '+255 712 000 000');
  const [vehiclePlate, setVehiclePlate] = useState('OIL-EMG-01');
  const [etaMinutes, setEtaMinutes] = useState(20);
  const [voucherQuery, setVoucherQuery] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState(40000);
  const [qrResult, setQrResult] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<GasOrder | null>(null);
  const [sharingOrderId, setSharingOrderId] = useState<string | null>(null);
  const [gpsStatusMsg, setGpsStatusMsg] = useState('');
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
          : `Live GPS sharing stopped for ${order.orderNumber}.`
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
            driverName: riderName.trim() || user.fullName || 'OILCOM Rider',
            driverPhone: riderPhone.trim() || user.phone || '+255 700 000 000',
            vehiclePlate: vehiclePlate.trim() || 'OIL-EMG-01',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            etaMinutes,
            isAdmin: effectiveRole === 'admin',
          });
          setGpsStatusMsg(
            lang === 'sw'
              ? `LIVE GPS (${currentOrder.orderNumber}): ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
              : `LIVE GPS (${currentOrder.orderNumber}): ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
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
            ? `Imeshindwa kupata GPS (${err.message}). Hakikisha ruhusa ya Location imewashwa.`
            : `GPS error (${err.message}). Please allow Location permission.`
        );
        stopGpsSharing();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  const stationOrders = useMemo(() => {
    if (!activeStation) return [];
    return orders.filter(
      (o) =>
        o.stationId === activeStation.id ||
        o.attendantUid === user.uid ||
        Boolean(o.stationAttendantUids?.includes(user.uid))
    );
  }, [orders, activeStation, user.uid]);

  const activeEmergencyOrders = useMemo(
    () =>
      stationOrders.filter(
        (o) =>
          Boolean(o.isEmergency) &&
          !['delivered', 'cancelled'].includes(o.status)
      ),
    [stationOrders]
  );

  const activeQueueCount = useMemo(
    () =>
      stationOrders.filter(
        (o) => !['delivered', 'cancelled'].includes(o.status)
      ).length,
    [stationOrders]
  );

  const completedCount = useMemo(
    () => stationOrders.filter((o) => o.status === 'delivered').length,
    [stationOrders]
  );

  const filteredQueue = useMemo(() => {
    return stationOrders.filter((o) => {
      if (filterKind === 'emergency') return Boolean(o.isEmergency);
      if (filterKind === 'active') {
        return !['delivered', 'cancelled'].includes(o.status);
      }
      return true;
    });
  }, [stationOrders, filterKind]);

  const matchedVoucherOrder = useMemo(() => {
    const clean = voucherQuery.trim().toUpperCase();
    if (!clean) return null;
    return (
      stationOrders.find((o) => o.orderNumber.toUpperCase() === clean) || null
    );
  }, [stationOrders, voucherQuery]);

  if (!isAllowed) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-6 text-center space-y-2">
        <p className="font-display font-bold text-base text-neutral-900 dark:text-white">
          {lang === 'sw'
            ? 'Dashibodi ya Mhudumu wa Pampu Pekee'
            : 'Pump Attendant Access Only'}
        </p>
        <p className="text-xs text-neutral-500">
          {lang === 'sw'
            ? 'Ukurasa huu unapatikana kwa wahudumu wa pampu walioidhinishwa na Admin pekee.'
            : 'This workspace is restricted to Admin-provisioned Pump Attendants.'}
        </p>
      </div>
    );
  }

  if (!activeStation) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-6 sm:p-8 text-center space-y-3">
        <Fuel className="w-10 h-10 text-[#F5B800] mx-auto" />
        <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
          {lang === 'sw'
            ? 'Bado Hujapangiwa Kituo cha Pampu'
            : 'No Station Assigned Yet'}
        </h2>
        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
          {lang === 'sw'
            ? 'Tafadhali wasiliana na Admin Mkuu akupangie kituo chako cha OILCOM ili upokee oda za pampu, vocha za mafuta na maombi ya dharura barabarani.'
            : 'Please contact Central Admin to bind your account to an OILCOM station so you can process forecourt vouchers, QR rewards, and Emergency Fuel Deliveries.'}
        </p>
      </div>
    );
  }

  const handleOrderTransition = async (order: GasOrder, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    setFeedback('');
    try {
      const existingDel =
        nextStatus === 'delivered'
          ? deliveries.find((d) => d.orderId === order.id && d.status !== 'delivered')
          : undefined;

      if (nextStatus === 'delivered' && sharingOrderId === order.id) {
        stopGpsSharing();
      }

      const res = await completeOrderWithRewards({
        order,
        nextStatus,
        extraOrderUpdates: {
          attendantUid: order.attendantUid || user.uid,
          attendantName: order.attendantName || user.fullName,
        },
        deliveryCreate:
          nextStatus === 'dispatched' && order.fulfillmentType === 'delivery'
            ? {
                id: makeId('del'),
                data: {
                  orderId: order.id,
                  orderNumber: order.orderNumber,
                  customerId: order.customerId,
                  agentUid: user.uid,
                  driverName: (riderName.trim() || user.fullName || 'OILCOM Rider').slice(0, 100),
                  driverPhone: (riderPhone.trim() || user.phone || '+255 700 000 000').slice(0, 32),
                  vehiclePlate: (vehiclePlate.trim() || 'OIL-EMG-01').slice(0, 24),
                  status: 'en_route',
                  etaMinutes: Math.max(5, Number(etaMinutes) || 20),
                },
              }
            : undefined,
        deliveryCompleteId: existingDel?.id,
        settings,
        promotions,
        actorUid: user.uid,
        sourceLabel: activeStation.name,
        notifyCustomer: {
          titleSw: order.isEmergency
            ? `Dharura ${order.orderNumber}: ${nextStatus.toUpperCase()}`
            : `Oda ${order.orderNumber}: ${nextStatus.toUpperCase()}`,
          titleEn: order.isEmergency
            ? `Emergency Fuel ${order.orderNumber}: ${nextStatus.toUpperCase()}`
            : `Order ${order.orderNumber}: ${nextStatus.toUpperCase()}`,
          bodySw: `${activeStation.name} (${user.fullName}) imesasisha huduma yako kuwa ${nextStatus}.`,
          bodyEn: `${activeStation.name} (${user.fullName}) updated your order to ${nextStatus}.`,
        },
      });

      const ptsNote =
        res.pointsAwarded > 0
          ? lang === 'sw'
            ? ` (+${res.pointsAwarded} pointi kwa mteja)`
            : ` (+${res.pointsAwarded} pts awarded to customer)`
          : '';

      setFeedback(
        lang === 'sw'
          ? `Oda ${order.orderNumber} imesasishwa kuwa ${nextStatus.toUpperCase()}.${ptsNote}`
          : `Order ${order.orderNumber} updated to ${nextStatus.toUpperCase()}.${ptsNote}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `gas_orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyCustomerQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrResult('');
    if (!qrInput.trim()) return;
    setQrBusy(true);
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
        description: `${activeStation.name} (Pump): QR purchase (${formatTzs(purchaseAmount)})`,
        stationId: activeStation.id,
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
        bodySw: `Ununuzi wa pampu wa ${formatTzs(purchaseAmount)} katika ${activeStation.name} umethibitishwa.`,
        bodyEn: `Pump purchase of ${formatTzs(purchaseAmount)} at ${activeStation.name} verified.`,
        category: 'rewards',
      });

      setQrResult(
        lang === 'sw'
          ? `Imethibitishwa! Pointi +${res.pointsAwarded} zimewekwa kwa ${res.customerCode}.`
          : `Verified! +${res.pointsAwarded} pts credited to ${res.customerCode}.`
      );
      setQrInput('');
    } catch (err) {
      setQrResult(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setQrBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B2A6F] text-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-num text-[11px] font-bold uppercase text-[#F5B800]">
            {activeStation.code} · {lang === 'sw' ? 'MHUDUMU WA PAMPU' : 'PUMP ATTENDANT'}
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold mt-0.5 truncate">
            {activeStation.name}
          </h1>
          <p className="text-xs text-blue-100/80 truncate mt-0.5 font-mono-num">
            Petrol: {formatTzs(activeStation.petrolPriceTzs ?? 3150)}/L · Diesel:{' '}
            {formatTzs(activeStation.dieselPriceTzs ?? 3040)}/L ·{' '}
            {activeStation.pumpsCount ?? 6} Pumps
          </p>
        </div>

        {myStations.length > 1 && (
          <select
            value={activeStation.id}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white shrink-0"
          >
            {myStations.map((s) => (
              <option key={s.id} value={s.id} className="text-neutral-900">
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        )}
      </div>

      {(feedback || gpsStatusMsg) && (
        <div className="space-y-2">
          {feedback && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
          {gpsStatusMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center gap-2 font-mono-num">
              <Radio className={`w-4 h-4 shrink-0 ${sharingOrderId ? 'animate-pulse text-[#D92027]' : ''}`} />
              <span>{gpsStatusMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-neutral-500">
            {lang === 'sw' ? 'Dharura Barabarani' : 'Emergency Queue'}
          </p>
          <p
            className={`font-mono-num tabular-nums text-lg sm:text-xl font-extrabold mt-0.5 ${
              activeEmergencyOrders.length > 0
                ? 'text-[#D92027] dark:text-red-400'
                : 'text-neutral-900 dark:text-white'
            }`}
          >
            {activeEmergencyOrders.length}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-neutral-500">
            {lang === 'sw' ? 'Oda Zinazosubiri' : 'Active Forecourt'}
          </p>
          <p className="font-mono-num tabular-nums text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-white mt-0.5">
            {activeQueueCount}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-neutral-500">
            {lang === 'sw' ? 'Zilizokamilika' : 'Completed'}
          </p>
          <p className="font-mono-num tabular-nums text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-white mt-0.5">
            {completedCount}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-neutral-500">
            {lang === 'sw' ? 'Hali ya Kituo' : 'Station Status'}
          </p>
          <p className="font-mono-num text-lg sm:text-xl font-extrabold text-[#0B2A6F] dark:text-[#F5B800] mt-0.5 uppercase">
            {activeStation.open24Hours ? '24/7' : activeStation.status}
          </p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-blue-950/60 w-full sm:w-fit overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            [
              'queue',
              `${lang === 'sw' ? 'Foleni & Dharura' : 'Forecourt & Emergency'} (${activeQueueCount})`,
              Truck,
            ],
            [
              'voucher',
              lang === 'sw' ? 'Thibitisha Vocha ya Pampu' : 'Verify Fuel Voucher',
              Search,
            ],
            [
              'qr',
              lang === 'sw' ? 'Skana QR (Rewards)' : 'QR Rewards',
              QrCode,
            ],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              tab === k
                ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800]'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Tab 1: Forecourt & Emergency Dispatch Queue */}
      {tab === 'queue' && (
        <div className="space-y-4">
          {/* Emergency Dispatch Rider Defaults */}
          <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                <span>
                  {lang === 'sw'
                    ? 'Taarifa za Mpeleka Mafuta wa Dharura'
                    : 'Emergency Fuel Rider Dispatch Details'}
                </span>
              </p>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#091022]">
                {(
                  [
                    ['all', lang === 'sw' ? 'Zote' : 'All'],
                    ['emergency', lang === 'sw' ? 'Dharura' : 'Emergency'],
                    ['active', lang === 'sw' ? 'Hivi Sasa' : 'Active'],
                  ] as const
                ).map(([fk, fl]) => (
                  <button
                    key={fk}
                    type="button"
                    onClick={() => setFilterKind(fk)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      filterKind === fk
                        ? 'bg-white dark:bg-[#0E172E] text-[#0B2A6F] dark:text-[#F5B800]'
                        : 'text-neutral-500'
                    }`}
                  >
                    {fl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-2">
              <input
                type="text"
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
                placeholder={lang === 'sw' ? 'Jina la Mhudumu/Dereva' : 'Rider Name'}
                className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
              />
              <input
                type="tel"
                value={riderPhone}
                onChange={(e) => setRiderPhone(e.target.value)}
                placeholder="+255 7XX..."
                className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder="OIL-EMG-01"
                className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
              <input
                type="number"
                min={5}
                max={180}
                value={etaMinutes}
                onChange={(e) => setEtaMinutes(Number(e.target.value))}
                placeholder="ETA (min)"
                className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num"
              />
            </div>
          </div>

          {filteredQueue.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-8 sm:p-10 text-center text-xs sm:text-sm text-neutral-500">
              {lang === 'sw'
                ? 'Hakuna oda za pampu au dharura kwenye kituo hiki kwa sasa.'
                : 'No forecourt or emergency fuel orders at this station right now.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQueue.map((ord) => {
                const isEmg = Boolean(ord.isEmergency);
                const isDone = ord.status === 'delivered' || ord.status === 'cancelled';
                const hasGps =
                  typeof ord.gpsLat === 'number' && typeof ord.gpsLng === 'number';

                return (
                  <div
                    key={ord.id}
                    className={`rounded-2xl bg-white dark:bg-[#0E172E] border p-4 sm:p-5 space-y-3 ${
                      isEmg && !isDone
                        ? 'border-[#D92027] dark:border-red-500/80'
                        : 'border-neutral-200 dark:border-blue-950'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num font-bold">
                          {isEmg && (
                            <span className="inline-flex items-center gap-1 text-[#D92027] dark:text-red-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              EMERGENCY FUEL
                            </span>
                          )}
                          <span className="text-[#0B2A6F] dark:text-[#F5B800]">
                            {ord.orderNumber} · {ord.orderKind.toUpperCase()} ·{' '}
                            {ord.fulfillmentType.toUpperCase()} · {ord.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="font-display font-bold text-sm sm:text-base text-neutral-900 dark:text-white">
                          {ord.customerName} — {ord.itemsSummary}
                        </p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#F5B800] shrink-0" />
                          <span className="truncate">{ord.deliveryAddress}</span>
                          <span>· {formatTimestamp(ord.createdAt)}</span>
                        </p>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <p className="font-mono-num tabular-nums text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white">
                          {formatTzs(ord.totalTzs)}
                        </p>
                        <p className="text-[11px] font-mono-num text-neutral-500">
                          {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus}
                        </p>
                      </div>
                    </div>

                    {(isEmg || ord.attendantName) && (
                      <div className="rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200/80 dark:border-blue-950 p-3 text-xs space-y-1">
                        {ord.vehicleDetails && (
                          <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                            {lang === 'sw' ? 'Gari:' : 'Vehicle:'} {ord.vehicleDetails}
                          </p>
                        )}
                        {ord.emergencyNotes && (
                          <p className="text-neutral-600 dark:text-neutral-400">
                            {lang === 'sw' ? 'Maelezo:' : 'Notes:'} {ord.emergencyNotes}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 pt-0.5">
                          {ord.customerPhone && (
                            <a
                              href={`tel:${ord.customerPhone}`}
                              className="inline-flex items-center gap-1 font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800] hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              {ord.customerPhone}
                            </a>
                          )}
                          {hasGps && (
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${ord.gpsLat},${ord.gpsLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-[#D92027] dark:text-red-400 hover:underline"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              {lang === 'sw' ? 'Fungua GPS Google Maps' : 'Navigate GPS'} (
                              {ord.gpsLat?.toFixed(4)}, {ord.gpsLng?.toFixed(4)})
                            </a>
                          )}
                          {ord.attendantName && (
                            <span className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300">
                              <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-[#F5B800]" />
                              {lang === 'sw' ? 'Mhudumu:' : 'Attendant:'} {ord.attendantName}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 pt-1">
                      {ord.status !== 'cancelled' && (
                        <>
                          {ord.fulfillmentType === 'delivery' && !isDone && (
                            <button
                              type="button"
                              onClick={() => toggleLiveGpsSharing(ord)}
                              className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                                sharingOrderId === ord.id
                                  ? 'bg-[#D92027] text-white'
                                  : 'border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-[#D92027] dark:text-red-300'
                              }`}
                            >
                              <Radio className={`w-3.5 h-3.5 ${sharingOrderId === ord.id ? 'animate-pulse' : ''}`} />
                              <span>
                                {sharingOrderId === ord.id
                                  ? lang === 'sw'
                                    ? 'Zima GPS Live'
                                    : 'Stop Live GPS'
                                  : lang === 'sw'
                                    ? 'Shiriki GPS Live'
                                    : 'Share Live GPS'}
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
                            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-[#0B2A6F]/25 dark:border-blue-900 bg-neutral-50 dark:bg-blue-950/40 text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              {trackingOrderId === ord.id
                                ? lang === 'sw'
                                  ? 'Funga Ramani'
                                  : 'Hide Map'
                                : lang === 'sw'
                                  ? 'Ramani Live'
                                  : 'Live Map'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-700 dark:text-neutral-200 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#0B2A6F] dark:text-[#F5B800]" />
                            <span>{lang === 'sw' ? 'Risiti' : 'Receipt'}</span>
                          </button>
                        </>
                      )}

                      {!isDone && (
                        <>
                          {ord.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => handleOrderTransition(ord, 'confirmed')}
                              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {lang === 'sw' ? 'Pokea & Thibitisha' : 'Claim & Confirm'}
                            </button>
                          )}
                          {ord.status === 'confirmed' && (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => handleOrderTransition(ord, 'processing')}
                              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {lang === 'sw'
                                ? 'Andaa Mafuta Kwenye Pampu'
                                : 'Prepare Fuel at Pump'}
                            </button>
                          )}
                          {(ord.status === 'confirmed' || ord.status === 'processing') && (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => handleOrderTransition(ord, 'dispatched')}
                              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-[#F5B800] text-[#071A4A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                            >
                              {ord.fulfillmentType === 'delivery'
                                ? lang === 'sw'
                                  ? 'Tuma Dereva wa Dharura'
                                  : 'Dispatch Delivery'
                                : lang === 'sw'
                                  ? 'Tayari Kwenye Pampu'
                                  : 'Ready at Pump'}
                            </button>
                          )}
                          {ord.status === 'dispatched' && (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => handleOrderTransition(ord, 'delivered')}
                              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {lang === 'sw'
                                ? 'Kamilisha & Lipa'
                                : 'Complete & Mark Paid'}
                            </button>
                          )}
                        </>
                      )}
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
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Quick Pump Voucher Lookup */}
      {tab === 'voucher' && (
        <div className="max-w-xl rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-4">
          <h3 className="font-display font-bold text-base sm:text-lg flex items-center gap-2 text-neutral-900 dark:text-white">
            <Search className="w-5 h-5 text-[#F5B800]" />
            {lang === 'sw'
              ? 'Thibitisha Vocha ya Mafuta Kituoni'
              : 'Verify Prepaid Pump Voucher'}
          </h3>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            {lang === 'sw'
              ? 'Ingiza namba ya oda ya mteja aliyelipia mafuta (mfano OIL-123456) ili kujaza mafuta pampuni na kukamilisha oda.'
              : 'Enter the customer prepaid fuel order number (e.g. OIL-123456) to verify and complete pump fueling.'}
          </p>
          <input
            type="text"
            value={voucherQuery}
            onChange={(e) => setVoucherQuery(e.target.value.toUpperCase())}
            placeholder="OIL-XXXXXX"
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm font-mono-num uppercase text-neutral-900 dark:text-white"
          />

          {voucherQuery.trim() && !matchedVoucherOrder && (
            <p className="text-xs text-neutral-500 py-3">
              {lang === 'sw'
                ? 'Hakuna oda yenye namba hii kwenye kituo hiki.'
                : 'No matching order found at this station.'}
            </p>
          )}

          {matchedVoucherOrder && (
            <div className="rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800]">
                  {matchedVoucherOrder.orderNumber} ·{' '}
                  {matchedVoucherOrder.status.toUpperCase()}
                </span>
                <span className="font-mono-num font-extrabold text-sm">
                  {formatTzs(matchedVoucherOrder.totalTzs)}
                </span>
              </div>
              <p className="font-semibold text-sm text-neutral-900 dark:text-white">
                {matchedVoucherOrder.customerName} — {matchedVoucherOrder.itemsSummary}
              </p>
              <p className="text-neutral-500">
                {matchedVoucherOrder.paymentMethod.toUpperCase()} ·{' '}
                {matchedVoucherOrder.paymentStatus}
              </p>
              <div className="flex flex-wrap gap-2">
                {matchedVoucherOrder.status !== 'delivered' &&
                  matchedVoucherOrder.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={busyId === matchedVoucherOrder.id}
                      onClick={() =>
                        handleOrderTransition(matchedVoucherOrder, 'delivered')
                      }
                      className="flex-1 py-2.5 rounded-xl bg-[#F5B800] text-[#071A4A] font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {lang === 'sw'
                        ? 'Thibitisha Ujazaji & Kamilisha Oda'
                        : 'Confirm Fuel Dispensed & Complete'}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setReceiptOrder(matchedVoucherOrder)}
                  className="px-4 py-2.5 rounded-xl bg-[#0B2A6F] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#F5B800]" />
                  <span>{lang === 'sw' ? 'Risiti' : 'Receipt'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Pump Attendant QR Rewards Scanner & USSD Push QR */}
      {tab === 'qr' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          <StaffPaymentQrPanel
            lang={lang}
            stationId={activeStation.id}
            stationName={activeStation.name}
            defaultOrderType="fuel"
            pendingOrders={stationOrders}
          />

          <form
            onSubmit={handleVerifyCustomerQr}
            className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-3.5 sm:space-y-4"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base sm:text-lg flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#F5B800] shrink-0" />
              {lang === 'sw'
                ? 'Skana ya QR ya Pampu (OILCOM Rewards)'
                : 'Forecourt QR Rewards Scanner'}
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
              ? `Scan msimbo wa QR wa mteja baada ya kujaza mafuta katika ${activeStation.name} ili kumpa pointi halisi za OILCOM Rewards.`
              : `Scan a customer QR code after refueling at ${activeStation.name} to award verified OILCOM Rewards points.`}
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
            disabled={qrBusy}
            className="w-full py-3 rounded-xl bg-[#F5B800] text-[#071A4A] font-bold text-sm cursor-pointer disabled:opacity-60"
          >
            {qrBusy
              ? t(lang, 'loading')
              : lang === 'sw'
                ? 'Thibitisha QR & Toa Pointi'
                : 'Verify QR & Award Points'}
          </button>
          {qrResult && (
            <div className="p-3 rounded-xl bg-neutral-100 dark:bg-blue-950/60 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F5B800] shrink-0" />
              <span>{qrResult}</span>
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
