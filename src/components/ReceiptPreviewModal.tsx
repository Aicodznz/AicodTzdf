import React from 'react';
import {
  CheckCircle2,
  Download,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  downloadOrderReceiptPdf,
  getReceiptVerificationCode,
} from '../lib/pdfGenerator';
import type {
  DeliveryRecord,
  GasOrder,
  Language,
  Station,
} from '../types/oilcom';
import { formatTimestamp, formatTzs, OilcomWordmark } from './OilcomBrand';

interface ReceiptPreviewModalProps {
  lang: Language;
  order: GasOrder | null;
  stations?: Station[];
  delivery?: DeliveryRecord;
  onClose: () => void;
}

export function ReceiptPreviewModal({
  lang,
  order,
  stations = [],
  delivery,
  onClose,
}: ReceiptPreviewModalProps) {
  if (!order) return null;

  const station = stations.find((s) => s.id === order.stationId);
  const stationName = station
    ? `${station.name} (${station.code})`
    : order.stationId || '';
  const attendantName = delivery?.driverName || order.attendantName || '';
  const createdAtLabel = formatTimestamp(order.createdAt);
  const verifyCode = getReceiptVerificationCode(order.orderNumber);

  const discount = Math.max(0, Number(order.discountTzs) || 0);
  const emergencyFee =
    order.isEmergency && Number.isFinite(order.emergencyFeeTzs)
      ? Math.max(0, Number(order.emergencyFeeTzs) || 0)
      : 0;
  const itemsSubtotal = Math.max(0, order.totalTzs + discount - emergencyFee);

  const handleDownloadPdf = () => {
    downloadOrderReceiptPdf(order, lang, {
      stationName: stationName || undefined,
      attendantName: attendantName || undefined,
      createdAtLabel,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0">
      <div
        id="oilcom-receipt-printable"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 overflow-hidden shadow-2xl my-auto print:shadow-none print:border print:border-neutral-300 print:max-w-none print:rounded-none"
      >
        {/* OILCOM Tri-Color Accent Bar */}
        <div className="h-1.5 grid grid-cols-3">
          <span className="bg-[#2563EB]" />
          <span className="bg-[#D92027]" />
          <span className="bg-[#F5B800]" />
        </div>

        {/* Branded Header */}
        <div className="bg-[#0B2A6F] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <OilcomWordmark className="h-8" />
            <p className="text-[11px] text-blue-100/80 mt-1">
              {lang === 'sw'
                ? 'Risiti Rasmi ya Kidijitali'
                : 'Official Digital Receipt'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'sw' ? 'Funga' : 'Close'}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer print:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="p-5 space-y-4 text-xs text-neutral-800 dark:text-neutral-200">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-dashed border-neutral-300 dark:border-blue-900">
            <div>
              <p className="text-[10.5px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-semibold">
                {lang === 'sw' ? 'Namba ya Risiti / Oda' : 'Receipt / Order #'}
              </p>
              <p className="font-mono-num font-extrabold text-base text-[#0B2A6F] dark:text-[#F5B800]">
                {order.orderNumber}
              </p>
              <p className="text-[11px] text-neutral-500 mt-0.5">{createdAtLabel}</p>
            </div>
            <div className="text-right">
              <span
                className={`inline-flex items-center gap-1 font-mono-num font-bold text-[11px] ${
                  order.paymentStatus === 'successful'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {order.paymentStatus.toUpperCase()}
              </span>
              <p className="text-[11px] text-neutral-500 uppercase mt-0.5 font-mono-num">
                {order.status}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11.5px]">
            <div>
              <p className="text-neutral-500 dark:text-neutral-400">
                {lang === 'sw' ? 'Mteja' : 'Customer'}
              </p>
              <p className="font-semibold text-neutral-900 dark:text-white">
                {order.customerName}
              </p>
              {order.customerPhone && (
                <p className="font-mono-num text-neutral-500">{order.customerPhone}</p>
              )}
            </div>
            <div>
              <p className="text-neutral-500 dark:text-neutral-400">
                {lang === 'sw' ? 'Huduma' : 'Service'}
              </p>
              <p className="font-semibold uppercase text-neutral-900 dark:text-white">
                {order.orderKind} · {order.fulfillmentType}
              </p>
              {order.isEmergency && (
                <p className="font-bold text-[#D92027] dark:text-red-400">
                  EMERGENCY ROAD RESCUE
                </p>
              )}
            </div>
            {stationName && (
              <div className="col-span-2">
                <p className="text-neutral-500 dark:text-neutral-400">
                  {lang === 'sw' ? 'Kituo / Wakala' : 'Station / Hub'}
                </p>
                <p className="font-semibold text-neutral-900 dark:text-white">
                  {stationName}
                </p>
              </div>
            )}
            <div className="col-span-2">
              <p className="text-neutral-500 dark:text-neutral-400">
                {lang === 'sw' ? 'Mahali / Anwani' : 'Destination'}
              </p>
              <p className="font-medium text-neutral-900 dark:text-white">
                {order.deliveryAddress}
              </p>
            </div>
            {order.vehicleDetails && (
              <div>
                <p className="text-neutral-500 dark:text-neutral-400">
                  {lang === 'sw' ? 'Gari' : 'Vehicle'}
                </p>
                <p className="font-semibold">{order.vehicleDetails}</p>
              </div>
            )}
            {attendantName && (
              <div>
                <p className="text-neutral-500 dark:text-neutral-400">
                  {lang === 'sw' ? 'Mhudumu / Dereva' : 'Attendant / Driver'}
                </p>
                <p className="font-semibold">{attendantName}</p>
              </div>
            )}
          </div>

          {/* Line Items */}
          <div className="rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950 p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold text-neutral-900 dark:text-white">
                {order.itemsSummary}
              </span>
              <span className="font-mono-num tabular-nums font-bold shrink-0">
                {formatTzs(itemsSubtotal)}
              </span>
            </div>

            {emergencyFee > 0 && (
              <div className="flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-300">
                <span>
                  {lang === 'sw' ? 'Ada ya Dharura Barabarani' : 'Emergency Dispatch Fee'}
                </span>
                <span className="font-mono-num tabular-nums">
                  {formatTzs(emergencyFee)}
                </span>
              </div>
            )}

            {discount > 0 && (
              <div className="flex items-center justify-between gap-2 text-[#D92027] dark:text-red-400 font-semibold">
                <span>
                  {lang === 'sw' ? 'Punguzo la Vocha' : 'Voucher Discount'}
                  {order.voucherCode ? ` (${order.voucherCode})` : ''}
                </span>
                <span className="font-mono-num tabular-nums">
                  -{formatTzs(discount)}
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-dashed border-neutral-300 dark:border-blue-900 flex items-center justify-between gap-2">
              <span className="font-display font-extrabold text-sm text-[#0B2A6F] dark:text-[#F5B800]">
                {lang === 'sw' ? 'JUMLA KUU' : 'TOTAL AMOUNT'}
              </span>
              <span className="font-mono-num tabular-nums font-extrabold text-base text-[#0B2A6F] dark:text-[#F5B800]">
                {formatTzs(order.totalTzs)}
              </span>
            </div>
          </div>

          {/* Payment Method & Verification Ref */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 pt-1">
            <span className="uppercase font-mono-num">
              {order.paymentMethod.replace(/_/g, ' ')}
            </span>
            <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800]">
              <ShieldCheck className="w-3.5 h-3.5" />
              {verifyCode}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 pb-5 grid grid-cols-2 gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#0B2A6F]/25 dark:border-blue-800 text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-neutral-50 dark:hover:bg-blue-950/40"
          >
            <Printer className="w-4 h-4" />
            <span>{lang === 'sw' ? 'Chapisha' : 'Print'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#F5B800]" />
            <span>{lang === 'sw' ? 'Pakua PDF' : 'Download PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
