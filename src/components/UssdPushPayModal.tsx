import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  QrCode,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import {
  confirmSandboxUssdPush,
  initiateSandboxUssdPush,
  verifyPaymentQr,
  type SandboxUssdPushSession,
  type VerifiedPaymentQr,
} from '../lib/api';
import { recordQrUssdSandboxPayment } from '../lib/firestoreActions';
import type { Language, OilcomUser } from '../types/oilcom';
import { formatTzs } from './OilcomBrand';
import { QrCameraScannerModal } from './QrCameraScannerModal';

export interface UssdPushPresetOrder {
  orderId: string;
  orderNumber: string;
  orderType: 'fuel' | 'gas';
  amountTzs: number;
  stationName?: string;
  provider?: 'mpesa' | 'airtel_money' | 'mixx_by_yas';
  phone?: string;
  description?: string;
}

interface UssdPushPayModalProps {
  lang: Language;
  open: boolean;
  user: OilcomUser;
  initialQrToken?: string | null;
  presetOrder?: UssdPushPresetOrder | null;
  onClose: () => void;
  onPaymentLogged?: (sandboxRef: string) => void;
}

const PROVIDERS: {
  id: 'mpesa' | 'mixx_by_yas' | 'airtel_money';
  label: string;
  ussd: string;
  accentCls: string;
}[] = [
  {
    id: 'mpesa',
    label: 'M-Pesa',
    ussd: '*150*00#',
    accentCls: 'bg-red-600 text-white',
  },
  {
    id: 'mixx_by_yas',
    label: 'Mixx by Yas',
    ussd: '*150*01#',
    accentCls: 'bg-blue-600 text-white',
  },
  {
    id: 'airtel_money',
    label: 'Airtel Money',
    ussd: '*150*60#',
    accentCls: 'bg-rose-600 text-white',
  },
];

export function UssdPushPayModal({
  lang,
  open,
  user,
  initialQrToken,
  presetOrder,
  onClose,
  onPaymentLogged,
}: UssdPushPayModalProps) {
  const [step, setStep] = useState<'scan' | 'review' | 'ussd_prompt' | 'done'>('scan');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [verifiedQr, setVerifiedQr] = useState<VerifiedPaymentQr | null>(null);
  const [provider, setProvider] = useState<'mpesa' | 'mixx_by_yas' | 'airtel_money'>('mpesa');
  const [phone, setPhone] = useState(user.phone || '0712 000 000');
  const [session, setSession] = useState<SandboxUssdPushSession | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [finalRef, setFinalRef] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPin('');
    setSession(null);
    setFinalRef('');

    if (presetOrder) {
      setVerifiedQr({
        verified: true,
        qrToken: '',
        issuerUid: user.uid,
        amountTzs: presetOrder.amountTzs,
        stationId: '',
        stationName: presetOrder.stationName || 'OILCOM Tanzania',
        orderId: presetOrder.orderId,
        orderNumber: presetOrder.orderNumber,
        orderType: presetOrder.orderType,
        provider: presetOrder.provider || 'mpesa',
        description: presetOrder.description || `Order ${presetOrder.orderNumber}`,
        nonce: presetOrder.orderNumber,
        expiresAt: Date.now() + 30 * 60_000,
      });
      setProvider(presetOrder.provider || 'mpesa');
      if (presetOrder.phone) setPhone(presetOrder.phone);
      setStep('review');
      return;
    }

    if (initialQrToken && initialQrToken.trim()) {
      const token = initialQrToken.trim();
      setQrInput(token);
      setStep('scan');
      setBusy(true);
      verifyPaymentQr(token)
        .then((res) => {
          setVerifiedQr(res);
          setProvider(res.provider || 'mpesa');
          setStep('review');
        })
        .catch((err) => {
          setError(
            err instanceof Error
              ? err.message
              : lang === 'sw'
                ? 'Imeshindwa kuthibitisha QR ya malipo.'
                : 'Could not verify payment QR.'
          );
        })
        .finally(() => setBusy(false));
      return;
    }

    setVerifiedQr(null);
    setQrInput('');
    setStep('scan');
  }, [open, initialQrToken, presetOrder, user.uid, lang]);

  const handleVerifyQr = async (tokenOverride?: string) => {
    const raw = (tokenOverride ?? qrInput).trim();
    if (!raw) {
      setError(
        lang === 'sw'
          ? 'Scan au weka msimbo wa OILCOM-PAY QR.'
          : 'Scan or paste an OILCOM-PAY QR code.'
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await verifyPaymentQr(raw);
      setVerifiedQr(res);
      setProvider(res.provider || 'mpesa');
      setStep('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendUssdPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedQr) return;
    setBusy(true);
    setError('');
    try {
      const s = await initiateSandboxUssdPush({
        provider,
        phone,
        amountTzs: verifiedQr.amountTzs,
        refCode: verifiedQr.orderNumber || `QR-${verifiedQr.nonce.slice(0, 8).toUpperCase()}`,
        stationName: verifiedQr.stationName,
      });
      setSession(s);
      setPin('');
      setStep('ussd_prompt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger USSD Push.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedQr || !session) return;
    setBusy(true);
    setError('');
    try {
      const confirmed = await confirmSandboxUssdPush({
        sandboxRef: session.sandboxRef,
        refCode: session.refCode,
        amountTzs: session.amountTzs,
        pin,
        callbackSignature: session.callbackSignature,
      });

      await recordQrUssdSandboxPayment({
        userId: user.uid,
        orderId: verifiedQr.orderId || undefined,
        orderNumber: verifiedQr.orderNumber || undefined,
        orderType: verifiedQr.orderType,
        provider,
        amountTzs: verifiedQr.amountTzs,
        phone,
        stationName: verifiedQr.stationName,
        sandboxRef: confirmed.sandboxRef,
        nonce: verifiedQr.nonce,
      });

      setFinalRef(confirmed.sandboxRef);
      setStep('done');
      onPaymentLogged?.(confirmed.sandboxRef);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'USSD PIN confirmation failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="w-5 h-5 text-[#F5B800] shrink-0" />
            <h3 className="font-display font-bold text-base sm:text-lg text-neutral-900 dark:text-white truncate">
              {lang === 'sw' ? 'Lipa kwa QR → USSD Push' : 'Scan QR → USSD Push'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-blue-950/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-[#F5B800]" />
          <span>
            {lang === 'sw'
              ? 'Sandbox USSD Mode: Unaweza kuiga USSD Push baada ya kuscan QR bila kukata fedha halisi.'
              : 'Sandbox USSD Mode: Simulates the telco USSD PIN prompt after QR scan with zero real funds charged.'}
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Step 1: Scan or Paste Payment QR */}
        {step === 'scan' && (
          <div className="space-y-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setScannerOpen(true)}
              className="w-full py-3 px-4 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-4 h-4 text-[#F5B800]" />
              <span>
                {lang === 'sw' ? 'Fungua Kamera Kuscan QR ya Malipo' : 'Scan Payment QR with Camera'}
              </span>
            </button>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {lang === 'sw'
                  ? 'Au Bandika Token / Kiungo cha QR (OILCOM-PAY:...)'
                  : 'Or Paste Payment QR Token / Deep Link'}
              </label>
              <textarea
                rows={3}
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="OILCOM-PAY:eyJ2Ijox..."
                className="w-full p-3 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs font-mono-num text-neutral-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleVerifyQr()}
              className="w-full py-2.5 rounded-xl bg-[#F5B800] hover:bg-[#e5ab00] text-[#071A4A] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {lang === 'sw' ? 'Hakiki QR & Endelea USSD Push' : 'Verify QR & Continue'}
              </span>
            </button>
          </div>
        )}

        {/* Step 2: Review Verified Merchant/Amount + Choose Mobile Wallet */}
        {step === 'review' && verifiedQr && (
          <form onSubmit={handleSendUssdPush} className="space-y-4">
            <div className="rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950 p-3.5 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                {verifiedQr.stationName}
                {verifiedQr.orderNumber ? ` · ${verifiedQr.orderNumber}` : ''}
              </p>
              <p className="font-mono-num text-2xl font-extrabold text-[#0B2A6F] dark:text-[#F5B800]">
                {formatTzs(verifiedQr.amountTzs)}
              </p>
              {verifiedQr.description && (
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  {verifiedQr.description}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {lang === 'sw' ? 'Chagua Mtandao wa Simu' : 'Select Mobile Money Network'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PROVIDERS.map((p) => {
                  const selected = provider === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProvider(p.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0B2A6F] dark:border-[#F5B800] bg-blue-50/70 dark:bg-blue-950/60'
                          : 'border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#091022]'
                      }`}
                    >
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${p.accentCls}`}
                      >
                        {p.ussd}
                      </span>
                      <p className="text-xs font-bold text-neutral-900 dark:text-white mt-1 truncate">
                        {p.label}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {lang === 'sw' ? 'Namba ya Simu ya Kupokea USSD Push' : 'Phone Number for USSD Prompt'}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0712 345 678"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm font-mono-num text-neutral-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              {!presetOrder && (
                <button
                  type="button"
                  onClick={() => setStep('scan')}
                  className="px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer"
                >
                  {lang === 'sw' ? 'Scan Tena' : 'Rescan'}
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-3 px-4 rounded-xl bg-[#0B2A6F] hover:bg-[#13419E] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#F5B800]" />
                ) : (
                  <Smartphone className="w-4 h-4 text-[#F5B800]" />
                )}
                <span>{lang === 'sw' ? 'Tuma USSD Push Sasa' : 'Send USSD Push Now'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Realistic Telco USSD Push Prompt Simulation */}
        {step === 'ussd_prompt' && session && (
          <form onSubmit={handleConfirmPin} className="space-y-4">
            <div className="rounded-2xl bg-[#081A4B] text-white p-4 space-y-2.5 border border-[#F5B800]/50 shadow-lg">
              <div className="flex items-center justify-between text-[11px] text-[#F5B800] font-mono-num font-bold">
                <span>{session.carrierName}</span>
                <span>{session.ussdCode}</span>
              </div>
              <p className="text-sm font-bold leading-snug">
                {lang === 'sw' ? session.promptTitleSw : session.promptTitleEn}
              </p>
              <div className="text-xs text-blue-100 space-y-1 font-mono-num">
                <p>
                  {lang === 'sw' ? 'Mpokeaji:' : 'Merchant:'} OILCOM · {session.stationName}
                </p>
                <p>
                  {lang === 'sw' ? 'Kiasi:' : 'Amount:'} {formatTzs(session.amountTzs)}
                </p>
                <p>
                  {lang === 'sw' ? 'Kumbukumbu:' : 'Reference:'} {session.refCode}
                </p>
                <p>
                  {lang === 'sw' ? 'Namba:' : 'MSISDN:'} {session.phone}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#F5B800]" />
                <span>
                  {lang === 'sw'
                    ? 'Weka PIN ya Namba 4 (Sandbox e.g. 1234)'
                    : 'Enter 4-Digit Sandbox PIN (e.g. 1234)'}
                </span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full px-4 py-3 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-center text-xl tracking-[0.6em] font-mono-num font-bold text-neutral-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep('review')}
                className="px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                {lang === 'sw' ? 'Rudi' : 'Back'}
              </button>
              <button
                type="submit"
                disabled={busy || pin.length !== 4}
                className="flex-1 py-3 px-4 rounded-xl bg-[#F5B800] hover:bg-[#e5ab00] text-[#071A4A] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{lang === 'sw' ? 'Thibitisha Malipo (Sandbox)' : 'Confirm PIN (Sandbox)'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Step 4: Confirmed Receipt */}
        {step === 'done' && verifiedQr && (
          <div className="space-y-4 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0B2A6F] dark:text-[#F5B800] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h4 className="font-display font-bold text-base text-neutral-900 dark:text-white">
                {lang === 'sw'
                  ? 'USSD Push Imethibitishwa (Sandbox)!'
                  : 'Sandbox USSD Push Confirmed!'}
              </h4>
              <p className="font-mono-num text-xl font-extrabold text-[#0B2A6F] dark:text-[#F5B800]">
                {formatTzs(verifiedQr.amountTzs)}
              </p>
              <p className="text-xs font-mono-num text-neutral-500">Ref: {finalRef}</p>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              {lang === 'sw'
                ? 'Muamala umehifadhiwa kwenye Historia ya Malipo na unasubiri uhakiki wa mwisho wa mhudumu au wakala.'
                : 'Transaction saved in your Payments Ledger and awaits final attendant/agent verification.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer"
            >
              {lang === 'sw' ? 'Maliza' : 'Done'}
            </button>
          </div>
        )}
      </div>

      <QrCameraScannerModal
        lang={lang}
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(decoded) => {
          setQrInput(decoded);
          void handleVerifyQr(decoded);
        }}
      />
    </div>
  );
}
