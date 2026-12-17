import React, { useMemo, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  Send,
  Smartphone,
} from 'lucide-react';
import {
  initiateSandboxUssdPush,
  inspectCustomerQrForPayment,
  issuePaymentQr,
} from '../lib/api';
import { sendCustomerUssdPushRequest } from '../lib/firestoreActions';
import type { GasOrder, Language } from '../types/oilcom';
import { formatTzs } from './OilcomBrand';
import { QrCameraScannerModal } from './QrCameraScannerModal';

interface StaffPaymentQrPanelProps {
  lang: Language;
  stationId?: string;
  stationName: string;
  defaultOrderType?: 'fuel' | 'gas';
  pendingOrders: GasOrder[];
}

export function StaffPaymentQrPanel({
  lang,
  stationId = '',
  stationName,
  defaultOrderType = 'fuel',
  pendingOrders,
}: StaffPaymentQrPanelProps) {
  const [mode, setMode] = useState<'generate' | 'reverse'>('generate');

  // Mode A: Generate Merchant/Pump Payment QR
  const unpaidOrders = useMemo(
    () =>
      pendingOrders.filter(
        (o) => o.status !== 'cancelled' && o.paymentStatus === 'pending' && o.totalTzs >= 500
      ),
    [pendingOrders]
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [customAmount, setCustomAmount] = useState<number>(25000);
  const [description, setDescription] = useState<string>('');
  const [provider, setProvider] = useState<'mpesa' | 'mixx_by_yas' | 'airtel_money'>('mpesa');
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState('');
  const [issuedQr, setIssuedQr] = useState<{
    qrToken: string;
    qrUrl: string;
    amountTzs: number;
    label: string;
    expiresAt: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Mode B: Reverse QR USSD Push (Scan Customer QR -> Push Payment Request)
  const [scannerOpen, setScannerOpen] = useState(false);
  const [custQrInput, setCustQrInput] = useState('');
  const [custPhone, setCustPhone] = useState('0712 000 000');
  const [custAmount, setCustAmount] = useState<number>(30000);
  const [custProvider, setCustProvider] = useState<'mpesa' | 'mixx_by_yas' | 'airtel_money'>('mpesa');
  const [revBusy, setRevBusy] = useState(false);
  const [revResult, setRevResult] = useState('');
  const [revError, setRevError] = useState('');

  const selectedOrder = useMemo(
    () => unpaidOrders.find((o) => o.id === selectedOrderId) || null,
    [unpaidOrders, selectedOrderId]
  );

  const handleGeneratePaymentQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenBusy(true);
    setGenError('');
    setCopied(false);

    const amount = selectedOrder ? selectedOrder.totalTzs : customAmount;
    const desc = selectedOrder
      ? `${selectedOrder.orderNumber} · ${selectedOrder.itemsSummary}`
      : description.trim() ||
        (defaultOrderType === 'gas' ? 'O-GAS Purchase' : 'Fuel Pump Purchase');

    try {
      const res = await issuePaymentQr({
        amountTzs: amount,
        stationId,
        stationName,
        orderId: selectedOrder?.id || '',
        orderNumber: selectedOrder?.orderNumber || '',
        orderType: selectedOrder?.orderKind || defaultOrderType,
        provider,
        description: desc,
      });
      const qrUrl = `${window.location.origin}/?payqr=${encodeURIComponent(res.qrToken)}`;
      setIssuedQr({
        qrToken: res.qrToken,
        qrUrl,
        amountTzs: res.amountTzs,
        label: desc,
        expiresAt: res.expiresAt,
      });
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Failed to create Payment QR.');
    } finally {
      setGenBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!issuedQr) return;
    try {
      await navigator.clipboard.writeText(issuedQr.qrToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleReverseUssdPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevBusy(true);
    setRevError('');
    setRevResult('');
    try {
      const cust = await inspectCustomerQrForPayment(custQrInput);
      const session = await initiateSandboxUssdPush({
        provider: custProvider,
        phone: custPhone,
        amountTzs: custAmount,
        refCode: cust.customerCode,
        stationName,
      });
      await sendCustomerUssdPushRequest({
        customerUid: cust.customerUid,
        customerCode: cust.customerCode,
        provider: custProvider,
        phone: custPhone,
        amountTzs: custAmount,
        sandboxRef: session.sandboxRef,
        stationName,
      });
      setRevResult(
        lang === 'sw'
          ? `USSD Push (${session.carrierName} ${session.ussdCode}) ya ${formatTzs(
              custAmount
            )} imetumwa kwa ${cust.customerCode} (${custPhone}) · Ref: ${session.sandboxRef}.`
          : `${session.carrierName} (${session.ussdCode}) USSD Push for ${formatTzs(
              custAmount
            )} dispatched to ${cust.customerCode} (${custPhone}) · Ref: ${session.sandboxRef}.`
      );
    } catch (err) {
      setRevError(err instanceof Error ? err.message : 'Failed to push USSD request.');
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h3 className="font-display font-bold text-base sm:text-lg flex items-center gap-2 text-neutral-900 dark:text-white">
            <Smartphone className="w-5 h-5 text-[#F5B800] shrink-0" />
            <span>
              {lang === 'sw'
                ? 'Malipo ya QR → USSD Push (Sandbox)'
                : 'QR → USSD Push Payments (Sandbox)'}
            </span>
          </h3>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
            {lang === 'sw'
              ? 'Tengeneza QR ya kituo ili mteja ascani na kutumiwa USSD Push, au scani QR ya mteja umtumie ombi la malipo.'
              : 'Generate a station Payment QR for the customer to scan for USSD Push, or scan a customer QR to push a prompt.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-blue-950/60 w-fit shrink-0">
          <button
            type="button"
            onClick={() => setMode('generate')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
              mode === 'generate'
                ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800] shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {lang === 'sw' ? 'Tengeneza QR' : 'Generate QR'}
          </button>
          <button
            type="button"
            onClick={() => setMode('reverse')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
              mode === 'reverse'
                ? 'bg-white dark:bg-[#0E172E] text-neutral-900 dark:text-[#F5B800] shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {lang === 'sw' ? 'Scani QR ya Mteja' : 'Push to Customer QR'}
          </button>
        </div>
      </div>

      {mode === 'generate' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <form onSubmit={handleGeneratePaymentQr} className="space-y-3">
            {unpaidOrders.length > 0 && (
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                  {lang === 'sw' ? 'Chagua Oda Inayosubiri (Hiari)' : 'Link Pending Order (Optional)'}
                </label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => {
                    const oid = e.target.value;
                    setSelectedOrderId(oid);
                    const found = unpaidOrders.find((o) => o.id === oid);
                    if (found) {
                      setCustomAmount(found.totalTzs);
                      setDescription(found.itemsSummary);
                      if (
                        found.paymentMethod === 'mpesa' ||
                        found.paymentMethod === 'mixx_by_yas' ||
                        found.paymentMethod === 'airtel_money'
                      ) {
                        setProvider(found.paymentMethod);
                      }
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
                >
                  <option value="">
                    {lang === 'sw'
                      ? '-- Malipo ya Papo Hapo (Walk-in) --'
                      : '-- Custom Walk-in Amount --'}
                  </option>
                  {unpaidOrders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.orderNumber} · {ord.customerName} · {formatTzs(ord.totalTzs)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                  {lang === 'sw' ? 'Kiasi (TZS)' : 'Amount (TZS)'}
                </label>
                <input
                  type="number"
                  min={500}
                  max={50000000}
                  required
                  disabled={Boolean(selectedOrder)}
                  value={selectedOrder ? selectedOrder.totalTzs : customAmount}
                  onChange={(e) => setCustomAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm font-mono-num text-neutral-900 dark:text-white disabled:opacity-70"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                  {lang === 'sw' ? 'Mtandao Chaguo-msingi' : 'Default Network'}
                </label>
                <select
                  value={provider}
                  onChange={(e) =>
                    setProvider(e.target.value as 'mpesa' | 'mixx_by_yas' | 'airtel_money')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
                >
                  <option value="mpesa">M-Pesa (*150*00#)</option>
                  <option value="mixx_by_yas">Mixx by Yas (*150*01#)</option>
                  <option value="airtel_money">Airtel Money (*150*60#)</option>
                </select>
              </div>
            </div>

            {!selectedOrder && (
              <div>
                <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                  {lang === 'sw' ? 'Maelezo (Mfano Pampu 2 · Petroli)' : 'Description (e.g. Pump 2 · Petrol)'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    defaultOrderType === 'gas'
                      ? 'O-GAS 15kg Refill'
                      : 'Pump 2 · Petrol Unleaded'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
                />
              </div>
            )}

            {genError && (
              <p className="text-xs text-red-600 dark:text-red-400">{genError}</p>
            )}

            <button
              type="submit"
              disabled={genBusy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {genBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#F5B800]" />
              ) : (
                <QrCode className="w-4 h-4 text-[#F5B800]" />
              )}
              <span>
                {lang === 'sw' ? 'Tengeneza QR ya Malipo' : 'Generate Payment QR'}
              </span>
            </button>
          </form>

          <div className="rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] p-4 flex flex-col items-center justify-center text-center min-h-[240px]">
            {issuedQr ? (
              <div className="space-y-2.5 flex flex-col items-center">
                <div className="p-2.5 rounded-xl bg-white border border-neutral-200 shadow-xs">
                  <QRCodeCanvas
                    value={issuedQr.qrUrl}
                    size={164}
                    bgColor="#FFFFFF"
                    fgColor="#0B2A6F"
                    level="M"
                  />
                </div>
                <div>
                  <p className="font-mono-num text-base font-extrabold text-[#0B2A6F] dark:text-[#F5B800]">
                    {formatTzs(issuedQr.amountTzs)}
                  </p>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-300 line-clamp-1 max-w-[230px]">
                    {issuedQr.label}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyToken()}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-white dark:bg-[#0E172E] text-[11px] font-semibold text-neutral-800 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#F5B800]" />
                  )}
                  <span>
                    {copied
                      ? lang === 'sw'
                        ? 'Imenakiliwa!'
                        : 'Copied!'
                      : lang === 'sw'
                        ? 'Nakili Token ya QR'
                        : 'Copy QR Token'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-2 text-neutral-400">
                <QrCode className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-xs max-w-[220px]">
                  {lang === 'sw'
                    ? 'QR ya malipo itaonekana hapa ili mteja aiskani na kutumiwa USSD Push.'
                    : 'Payment QR will appear here for the customer to scan and receive a USSD Push.'}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleReverseUssdPush} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {lang === 'sw'
                ? 'QR Token ya Mteja (OILCOM-QR:...)'
                : 'Customer QR Token (OILCOM-QR:...)'}
            </label>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#F5B800]" />
              <span>{lang === 'sw' ? 'Scan kwa Kamera' : 'Camera Scan'}</span>
            </button>
          </div>

          <textarea
            rows={2}
            required
            value={custQrInput}
            onChange={(e) => setCustQrInput(e.target.value)}
            placeholder="OILCOM-QR:eyJ2Ijox..."
            className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs font-mono-num text-neutral-900 dark:text-white"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                {lang === 'sw' ? 'Simu ya Mteja' : 'Customer Phone'}
              </label>
              <input
                type="tel"
                required
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="0712 345 678"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs font-mono-num text-neutral-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                {lang === 'sw' ? 'Mtandao' : 'Network'}
              </label>
              <select
                value={custProvider}
                onChange={(e) =>
                  setCustProvider(e.target.value as 'mpesa' | 'mixx_by_yas' | 'airtel_money')
                }
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white"
              >
                <option value="mpesa">M-Pesa</option>
                <option value="mixx_by_yas">Mixx by Yas</option>
                <option value="airtel_money">Airtel Money</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-neutral-700 dark:text-neutral-300">
                {lang === 'sw' ? 'Kiasi (TZS)' : 'Amount (TZS)'}
              </label>
              <input
                type="number"
                min={500}
                max={50000000}
                required
                value={custAmount}
                onChange={(e) => setCustAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs font-mono-num text-neutral-900 dark:text-white"
              />
            </div>
          </div>

          {revError && (
            <p className="text-xs text-red-600 dark:text-red-400">{revError}</p>
          )}
          {revResult && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs text-blue-950 dark:text-blue-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F5B800] shrink-0 mt-0.5" />
              <span>{revResult}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={revBusy}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F5B800] hover:bg-[#e5ab00] text-[#071A4A] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {revBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>
              {lang === 'sw' ? 'Tuma Ombi la USSD Push (Sandbox)' : 'Dispatch USSD Push Request'}
            </span>
          </button>
        </form>
      )}

      <QrCameraScannerModal
        lang={lang}
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(decoded) => {
          setCustQrInput(decoded);
          setRevResult(
            lang === 'sw'
              ? 'QR ya mteja imesomwa! Weka kiasi kisha tuma USSD Push.'
              : 'Customer QR captured! Enter amount and dispatch USSD Push.'
          );
        }}
      />
    </div>
  );
}
