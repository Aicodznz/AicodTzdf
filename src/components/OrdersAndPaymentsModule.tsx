import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  Phone,
  QrCode,
  ShieldAlert,
  Smartphone,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { t } from '../i18n/translations';
import {
  cancelCustomerOrder,
  settleSandboxPaymentInFirestore,
  submitOrderReview,
} from '../lib/firestoreActions';
import type {
  DeliveryRecord,
  GasOrder,
  Language,
  OilcomUser,
  OrderReview,
  OrderStatus,
  PaymentRecord,
  Promotion,
  Station,
  SystemSettings,
  UserRole,
} from '../types/oilcom';
import { formatTimestamp, formatTzs } from './OilcomBrand';
import { OrderTrackingMap } from './OrderTrackingMap';
import { ReceiptPreviewModal } from './ReceiptPreviewModal';
import { UssdPushPayModal, type UssdPushPresetOrder } from './UssdPushPayModal';

interface OrdersAndPaymentsModuleProps {
  lang: Language;
  effectiveRole: UserRole;
  user?: OilcomUser;
  orders: GasOrder[];
  payments: PaymentRecord[];
  deliveries: DeliveryRecord[];
  stations: Station[];
  reviews?: OrderReview[];
  settings?: SystemSettings;
  promotions?: Promotion[];
  googleMapsApiKey: string;
  initialPayQrToken?: string | null;
  onConsumePayQrToken?: () => void;
}

const STATUS_STEPS: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'dispatched',
  'delivered',
];

const STATUS_LABELS: Record<
  OrderStatus,
  { sw: string; en: string }
> = {
  pending: { sw: 'Subiri', en: 'Pending' },
  confirmed: { sw: 'Thibitishwa', en: 'Confirmed' },
  processing: { sw: 'Andaliwa', en: 'Prep' },
  dispatched: { sw: 'Njiani', en: 'On Way' },
  delivered: { sw: 'Imefika', en: 'Arrived' },
  cancelled: { sw: 'Imeghairiwa', en: 'Cancelled' },
};

export function OrdersAndPaymentsModule({
  lang,
  effectiveRole,
  user,
  orders,
  payments,
  deliveries,
  stations,
  reviews = [],
  settings,
  promotions = [],
  googleMapsApiKey,
  initialPayQrToken,
  onConsumePayQrToken,
}: OrdersAndPaymentsModuleProps) {
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<GasOrder | null>(null);
  const [ussdModalOpen, setUssdModalOpen] = useState(false);
  const [ussdPresetOrder, setUssdPresetOrder] = useState<UssdPushPresetOrder | null>(null);
  const [ussdQrToken, setUssdQrToken] = useState<string | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<string, { rating: number; comment: string }>
  >({});
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (initialPayQrToken) {
      setUssdPresetOrder(null);
      setUssdQrToken(initialPayQrToken);
      setUssdModalOpen(true);
      onConsumePayQrToken?.();
    }
  }, [initialPayQrToken, onConsumePayQrToken]);

  const activeCount = orders.filter(
    (o) => !['delivered', 'cancelled'].includes(o.status)
  ).length;
  const completedCount = orders.filter((o) =>
    ['delivered', 'cancelled'].includes(o.status)
  ).length;

  const filteredOrders = orders.filter((o) => {
    if (filter === 'active') {
      return !['delivered', 'cancelled'].includes(o.status);
    }
    if (filter === 'completed') {
      return ['delivered', 'cancelled'].includes(o.status);
    }
    return true;
  });

  const handleCancel = async (order: GasOrder) => {
    setBusyId(order.id);
    setFeedback('');
    try {
      await cancelCustomerOrder(
        order.id,
        lang === 'sw' ? 'Imeghairiwa na mteja' : 'Cancelled by customer'
      );
      setFeedback(
        lang === 'sw'
          ? `Oda ${order.orderNumber} imeghairiwa.`
          : `Order ${order.orderNumber} cancelled.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Cancel failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminSandboxSettle = async (
    pay: PaymentRecord,
    status: 'successful' | 'failed' | 'refunded'
  ) => {
    setBusyId(pay.id);
    setFeedback('');
    try {
      const res = await settleSandboxPaymentInFirestore({
        paymentId: pay.id,
        orderId: pay.orderId,
        orderKind: pay.orderType === 'fuel' ? 'fuel' : 'gas',
        newStatus: status,
        verified: status === 'successful',
        settings,
        promotions,
      });
      setFeedback(
        res.pointsAwarded > 0
          ? `Sandbox payment ${pay.sandboxRef} marked ${status} (+${res.pointsAwarded} OILCOM pts credited).`
          : `Sandbox payment ${pay.sandboxRef} marked ${status}.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewSubmit = async (order: GasOrder) => {
    const draft = reviewDrafts[order.id] || { rating: 5, comment: '' };
    const matchedStation = stations.find((s) => s.id === order.stationId);
    setBusyId(`rev_${order.id}`);
    setFeedback('');
    try {
      await submitOrderReview({
        order,
        rating: draft.rating,
        comment: draft.comment,
        stationName: matchedStation?.name,
      });
      setFeedback(
        lang === 'sw'
          ? `Asante! Tathmini yako ya nyota ${draft.rating}/5 kwa oda ${order.orderNumber} imepokelewa.`
          : `Thank you! Your ${draft.rating}/5 rating for order ${order.orderNumber} was saved.`
      );
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : lang === 'sw'
            ? 'Imeshindwa kutuma tathmini.'
            : 'Failed to submit review.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-neutral-900 dark:text-white">
            {t(lang, 'navOrders')}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            {lang === 'sw'
              ? 'Fuatilia hali ya oda zako za mafuta/gesi na miamala ya malipo ya Sandbox.'
              : 'Track live order fulfilment and Sandbox payment verification statuses.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          {user && (
            <button
              type="button"
              onClick={() => {
                setUssdPresetOrder(null);
                setUssdQrToken(null);
                setUssdModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-[#F5B800]" />
              <span>{lang === 'sw' ? 'Scan QR ya Malipo (USSD)' : 'Scan Payment QR (USSD)'}</span>
            </button>
          )}

          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-blue-950/60 w-full sm:w-auto">
            {(['all', 'active', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800] shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {tab === 'all'
                  ? `${lang === 'sw' ? 'Zote' : 'All'} (${orders.length})`
                  : tab === 'active'
                    ? `${lang === 'sw' ? 'Hivi Sasa' : 'Active'} (${activeCount})`
                    : `${lang === 'sw' ? 'Kamili' : 'Done'} (${completedCount})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {/* Orders List */}
      <div className="space-y-3 sm:space-y-4">
        {filteredOrders.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-8 sm:p-10 text-center text-sm text-neutral-500">
            {t(lang, 'noResults')}
          </div>
        ) : (
          filteredOrders.map((order) => {
            const delivery = deliveries.find((d) => d.orderId === order.id);
            const activeStepIdx = STATUS_STEPS.indexOf(order.status);
            const canCancel =
              order.status === 'pending' || order.status === 'confirmed';

            return (
              <div
                key={order.id}
                className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-3.5"
              >
                <div className="flex flex-col min-[420px]:flex-row items-start justify-between gap-2 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono-num text-[11px] sm:text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] flex flex-wrap items-center gap-1.5">
                      {order.isEmergency && (
                        <span className="inline-flex items-center gap-1 text-[#D92027] dark:text-red-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          EMERGENCY FUEL ·
                        </span>
                      )}
                      <span>
                        {order.orderNumber} · {order.orderKind.toUpperCase()} ·{' '}
                        {order.fulfillmentType.toUpperCase()}
                      </span>
                    </p>
                    <h3 className="font-display font-bold text-sm sm:text-base text-neutral-900 dark:text-white mt-0.5 leading-snug">
                      {order.itemsSummary}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-snug">
                      {order.deliveryAddress} · {formatTimestamp(order.createdAt)}
                      {order.vehicleDetails ? ` · ${order.vehicleDetails}` : ''}
                      {order.attendantName
                        ? ` · ${lang === 'sw' ? 'Mhudumu:' : 'Attendant:'} ${order.attendantName}`
                        : ''}
                    </p>
                  </div>

                  <div className="min-[420px]:text-right shrink-0">
                    <p className="font-mono-num text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white whitespace-nowrap">
                      {formatTzs(order.totalTzs)}
                    </p>
                    {order.discountTzs && order.discountTzs > 0 ? (
                      <p className="text-[10.5px] font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
                        {order.voucherCode || 'VOUCHER'} · -{formatTzs(order.discountTzs)}
                      </p>
                    ) : null}
                    <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
                    </p>
                    {order.rewardsAwarded && (order.rewardsPointsAwarded || 0) > 0 && (
                      <p className="font-mono-num text-[11px] font-bold text-[#0B2A6F] dark:text-[#F5B800] whitespace-nowrap mt-0.5">
                        +{order.rewardsPointsAwarded} {lang === 'sw' ? 'pointi' : 'pts'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress Timeline */}
                {order.status === 'cancelled' ? (
                  <div className="flex items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>
                      CANCELLED {order.cancelReason ? `— ${order.cancelReason}` : ''}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2 pt-0.5">
                    {STATUS_STEPS.map((st, idx) => {
                      const done = activeStepIdx >= idx;
                      return (
                        <div key={st} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              done
                                ? 'bg-[#F5B800]'
                                : 'bg-neutral-200 dark:bg-blue-950'
                            }`}
                          />
                          <p
                            className={`text-[9.5px] sm:text-[11px] font-medium text-center leading-tight ${
                              done
                                ? 'text-neutral-900 dark:text-white'
                                : 'text-neutral-400'
                            }`}
                          >
                            {lang === 'sw' ? STATUS_LABELS[st].sw : STATUS_LABELS[st].en}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {delivery && (
                  <div className="p-2.5 sm:p-3 rounded-xl bg-neutral-50 dark:bg-blue-950/40 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200 min-w-0">
                      <Truck className="w-4 h-4 text-[#F5B800] shrink-0" />
                      <span className="truncate">
                        {delivery.driverName} ({delivery.vehiclePlate || 'OILCOM'})
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-[11px] font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                        {delivery.status.toUpperCase()}
                        {delivery.etaMinutes ? ` · ETA ${delivery.etaMinutes}m` : ''}
                      </span>
                      {delivery.driverPhone && (
                        <a
                          href={`tel:${delivery.driverPhone}`}
                          className="px-2 py-1 rounded-lg bg-[#0B2A6F] text-[#F5B800] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{lang === 'sw' ? 'Piga' : 'Call'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-0.5">
                  {user &&
                    order.status !== 'cancelled' &&
                    order.paymentStatus === 'pending' &&
                    (order.paymentMethod === 'mpesa' ||
                      order.paymentMethod === 'mixx_by_yas' ||
                      order.paymentMethod === 'airtel_money') && (
                      <button
                        type="button"
                        onClick={() => {
                          const st = stations.find((s) => s.id === order.stationId);
                          setUssdQrToken(null);
                          setUssdPresetOrder({
                            orderId: order.id,
                            orderNumber: order.orderNumber,
                            orderType: order.orderKind,
                            amountTzs: order.totalTzs,
                            stationName: st?.name || 'OILCOM Station',
                            provider: order.paymentMethod as 'mpesa' | 'mixx_by_yas' | 'airtel_money',
                            phone: order.customerPhone || user.phone,
                            description: order.itemsSummary,
                          });
                          setUssdModalOpen(true);
                        }}
                        className="min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 py-2 rounded-xl bg-[#F5B800] hover:bg-[#e5ab00] text-[#071A4A] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'sw' ? 'Lipa USSD Push' : 'Pay USSD Push'}</span>
                      </button>
                    )}

                  {order.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() =>
                        setTrackingOrderId(
                          trackingOrderId === order.id ? null : order.id
                        )
                      }
                      className="min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 py-2 rounded-xl border border-[#0B2A6F]/20 dark:border-blue-900 bg-neutral-50 dark:bg-blue-950/40 text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {trackingOrderId === order.id
                          ? lang === 'sw'
                            ? 'Funga Ramani'
                            : 'Hide Map'
                          : lang === 'sw'
                            ? 'Fuatilia Ramani'
                            : 'Track Map'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setReceiptOrder(order)}
                    className={`${
                      order.status === 'cancelled' ? 'col-span-2 sm:col-span-1' : ''
                    } min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap`}
                  >
                    <FileText className="w-3.5 h-3.5 text-[#F5B800] shrink-0" />
                    <span>{lang === 'sw' ? 'Risiti' : 'Receipt'}</span>
                  </button>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleCancel(order)}
                      className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 py-2 rounded-xl border border-red-200 dark:border-red-900 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'sw' ? 'Ghairi Oda' : 'Cancel Order'}
                    </button>
                  )}
                </div>

                {trackingOrderId === order.id && order.status !== 'cancelled' && (
                  <OrderTrackingMap
                    lang={lang}
                    order={order}
                    delivery={delivery}
                    stations={stations}
                    googleMapsApiKey={googleMapsApiKey}
                  />
                )}

                {/* Customer Service Rating & Review (Delivered Orders) */}
                {order.status === 'delivered' && (() => {
                  const existingReview = reviews.find((r) => r.orderId === order.id);
                  const draft = reviewDrafts[order.id] || { rating: 5, comment: '' };
                  const isSubmittingReview = busyId === `rev_${order.id}`;

                  if (existingReview) {
                    return (
                      <div className="pt-3 border-t border-neutral-100 dark:border-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                              {lang === 'sw' ? 'Tathmini Yako:' : 'Your Rating:'}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  className={`w-3.5 h-3.5 ${
                                    star <= existingReview.rating
                                      ? 'text-[#F5B800] fill-[#F5B800]'
                                      : 'text-neutral-300 dark:text-neutral-600'
                                  }`}
                                />
                              ))}
                            </span>
                            <span className="font-mono-num font-bold text-neutral-900 dark:text-white">
                              {existingReview.rating}/5
                            </span>
                          </div>
                          {existingReview.comment && (
                            <p className="text-neutral-600 dark:text-neutral-400">
                              “{existingReview.comment}”
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] text-neutral-400 whitespace-nowrap shrink-0">
                          {lang === 'sw' ? 'Asante kwa maoni' : 'Review recorded'}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div className="pt-3 border-t border-neutral-100 dark:border-blue-950 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                          {lang === 'sw'
                            ? 'Kadiria Huduma ya Oda Hii:'
                            : 'Rate Service for This Order:'}
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              aria-label={`Rate ${star} stars`}
                              onClick={() =>
                                setReviewDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    rating: star,
                                    comment: prev[order.id]?.comment ?? '',
                                  },
                                }))
                              }
                              className="p-1 rounded-md hover:bg-neutral-100 dark:hover:bg-blue-950/60 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 transition-colors ${
                                  star <= draft.rating
                                    ? 'text-[#F5B800] fill-[#F5B800]'
                                    : 'text-neutral-300 dark:text-neutral-600'
                                }`}
                              />
                            </button>
                          ))}
                          <span className="ml-1 font-mono-num text-xs font-bold text-neutral-700 dark:text-neutral-300">
                            {draft.rating}/5
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={400}
                          value={draft.comment}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({
                              ...prev,
                              [order.id]: {
                                rating: prev[order.id]?.rating ?? 5,
                                comment: e.target.value,
                              },
                            }))
                          }
                          placeholder={
                            lang === 'sw'
                              ? 'Andika maoni mafupi kuhusu huduma (hiari)...'
                              : 'Share brief feedback about delivery or service (optional)...'
                          }
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={isSubmittingReview}
                          onClick={() => handleReviewSubmit(order)}
                          className="px-4 py-2 rounded-xl bg-[#F5B800] hover:bg-[#e5ab00] text-[#071A4A] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          {isSubmittingReview
                            ? t(lang, 'loading')
                            : lang === 'sw'
                              ? 'Tuma Tathmini'
                              : 'Submit Review'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {/* Payments & Sandbox Architecture */}
      <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 mb-3 sm:mb-4">
          <h2 className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#F5B800] shrink-0" />
            {lang === 'sw' ? 'Historia ya Malipo (Sandbox)' : 'Payments Ledger (Sandbox)'}
          </h2>
          <span className="text-[11px] sm:text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{t(lang, 'sandboxNotice')}</span>
          </span>
        </div>

        {payments.length === 0 ? (
          <p className="text-xs text-neutral-500 py-6 text-center">
            {lang === 'sw' ? 'Hakuna miamala ya malipo.' : 'No payment records yet.'}
          </p>
        ) : (
          <>
            {/* Mobile Compact Ledger Cards (no horizontal clipping) */}
            <div className="md:hidden divide-y divide-neutral-100 dark:divide-blue-950">
              {payments.map((pay) => (
                <div key={pay.id} className="py-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-num font-bold text-neutral-900 dark:text-white truncate">
                        {pay.sandboxRef}
                      </p>
                      <p className="text-[11px] text-neutral-500 uppercase mt-0.5">
                        {pay.provider.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <p className="font-mono-num font-extrabold text-sm text-neutral-900 dark:text-white shrink-0">
                      {formatTzs(pay.amountTzs)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-neutral-800 dark:text-neutral-200">
                      {pay.status === 'successful' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      {pay.status}
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                      Callback: {pay.callbackVerified ? 'Verified' : 'Awaiting'}
                    </span>
                  </div>
                  {(effectiveRole === 'admin' || effectiveRole === 'agent') &&
                    pay.status === 'pending' && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyId === pay.id}
                          onClick={() => handleAdminSandboxSettle(pay, 'successful')}
                          className="py-1.5 px-2.5 rounded-lg bg-blue-700 text-white font-semibold text-center cursor-pointer"
                        >
                          Verify Success
                        </button>
                        <button
                          type="button"
                          disabled={busyId === pay.id}
                          onClick={() => handleAdminSandboxSettle(pay, 'failed')}
                          className="py-1.5 px-2.5 rounded-lg bg-red-600 text-white font-semibold text-center cursor-pointer"
                        >
                          Mark Failed
                        </button>
                      </div>
                    )}
                </div>
              ))}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-blue-950 text-neutral-500">
                    <th className="py-2.5 pr-4">Sandbox Ref</th>
                    <th className="py-2.5 pr-4">Provider</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Callback</th>
                    {(effectiveRole === 'admin' || effectiveRole === 'agent') && (
                      <th className="py-2.5 text-right">Reconcile (Sandbox)</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-blue-950">
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 pr-4 font-mono-num font-semibold">
                        {pay.sandboxRef}
                      </td>
                      <td className="py-3 pr-4 uppercase">{pay.provider.replace(/_/g, ' ')}</td>
                      <td className="py-3 pr-4 font-mono-num">
                        {formatTzs(pay.amountTzs)}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1 font-medium">
                          {pay.status === 'successful' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-amber-500" />
                          )}
                          {pay.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {pay.callbackVerified ? 'Verified' : 'Awaiting'}
                      </td>
                      {(effectiveRole === 'admin' || effectiveRole === 'agent') && (
                        <td className="py-3 text-right space-x-2 whitespace-nowrap">
                          {pay.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === pay.id}
                                onClick={() => handleAdminSandboxSettle(pay, 'successful')}
                                className="px-2.5 py-1 rounded-lg bg-blue-700 text-white font-medium cursor-pointer"
                              >
                                Verify Success
                              </button>
                              <button
                                type="button"
                                disabled={busyId === pay.id}
                                onClick={() => handleAdminSandboxSettle(pay, 'failed')}
                                className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-medium cursor-pointer"
                              >
                                Mark Failed
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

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

      {user && (
        <UssdPushPayModal
          lang={lang}
          open={ussdModalOpen}
          user={user}
          initialQrToken={ussdQrToken}
          presetOrder={ussdPresetOrder}
          onClose={() => {
            setUssdModalOpen(false);
            setUssdQrToken(null);
            setUssdPresetOrder(null);
          }}
          onPaymentLogged={(ref) => {
            setFeedback(
              lang === 'sw'
                ? `Malipo ya QR/USSD Push (${ref}) yamehifadhiwa kwenye Sandbox.`
                : `QR/USSD Push transaction (${ref}) logged in Sandbox.`
            );
          }}
        />
      )}
    </div>
  );
}
