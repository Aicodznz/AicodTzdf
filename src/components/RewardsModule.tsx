import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Check,
  Copy,
  Gift,
  RefreshCw,
  ShieldCheck,
  Share2,
  Ticket,
} from 'lucide-react';
import { doc } from 'firebase/firestore';
import { t } from '../i18n/translations';
import { issueSignedQr } from '../lib/api';
import { claimReferralCodeWithBonus, submitRewardRedemption } from '../lib/firestoreActions';
import type {
  CustomerProfile,
  Language,
  OilcomUser,
  Promotion,
  RewardsAccount,
  RewardsTransaction,
  SystemSettings,
  UserRole,
  Voucher,
} from '../types/oilcom';
import { formatTimestamp, formatTzs } from './OilcomBrand';

interface RewardsModuleProps {
  lang: Language;
  user: OilcomUser;
  effectiveRole: UserRole;
  profile: CustomerProfile | null;
  rewards: RewardsAccount | null;
  transactions: RewardsTransaction[];
  vouchers: Voucher[];
  promotions: Promotion[];
  settings: SystemSettings;
}

const REWARD_CATALOG = [
  {
    id: 'rw_500',
    titleSw: 'Vocha ya O-GAS 6kg/15kg (TZS 5,000)',
    titleEn: 'O-GAS Cylinder Voucher (TZS 5,000)',
    pointsCost: 500,
    discountTzs: 5000,
  },
  {
    id: 'rw_1000',
    titleSw: 'Vocha ya Mafuta Kituoni (TZS 12,000)',
    titleEn: 'Fuel Pump Discount Voucher (TZS 12,000)',
    pointsCost: 1000,
    discountTzs: 12000,
  },
  {
    id: 'rw_2500',
    titleSw: 'Huduma ya Oil Service & Filter (TZS 30,000)',
    titleEn: 'Oil Change & Filter Service (TZS 30,000)',
    pointsCost: 2500,
    discountTzs: 30000,
  },
];

function getTierProgress(lifetimePts: number) {
  if (lifetimePts >= 5000) {
    return { current: 'Camel VIP', next: null, pct: 100, needed: 0 };
  }
  if (lifetimePts >= 2000) {
    return {
      current: 'Gold',
      next: 'Camel VIP',
      pct: Math.round(((lifetimePts - 2000) / 3000) * 100),
      needed: 5000 - lifetimePts,
    };
  }
  if (lifetimePts >= 500) {
    return {
      current: 'Silver',
      next: 'Gold',
      pct: Math.round(((lifetimePts - 500) / 1500) * 100),
      needed: 2000 - lifetimePts,
    };
  }
  return {
    current: 'Bronze',
    next: 'Silver',
    pct: Math.round((lifetimePts / 500) * 100),
    needed: 500 - lifetimePts,
  };
}

export function RewardsModule({
  lang,
  user,
  effectiveRole,
  profile,
  rewards,
  transactions,
  vouchers,
  promotions,
  settings,
}: RewardsModuleProps) {
  const [qrToken, setQrToken] = useState('');
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [redeemBusy, setRedeemBusy] = useState<string | null>(null);
  const [redeemFeedback, setRedeemFeedback] = useState('');
  const [refInput, setRefInput] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  const [refStatus, setRefStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const customerCode =
    rewards?.customerCode ||
    profile?.customerCode ||
    `OIL-${user.uid.slice(0, 6).toUpperCase()}`;

  const loadSignedQr = useCallback(async () => {
    setQrLoading(true);
    setQrError('');
    try {
      const data = await issueSignedQr(customerCode);
      setQrToken(data.qrToken);
      setExpiresAt(data.expiresAt);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Unable to issue QR.');
    } finally {
      setQrLoading(false);
    }
  }, [customerCode]);

  useEffect(() => {
    loadSignedQr();
  }, [loadSignedQr]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleRedeem = async (item: (typeof REWARD_CATALOG)[number]) => {
    setRedeemFeedback('');
    const balance = rewards?.pointsBalance ?? 0;
    if (balance < item.pointsCost) {
      setRedeemFeedback(
        lang === 'sw'
          ? `Unahitaji pointi ${item.pointsCost} (una pointi ${balance}).`
          : `You need ${item.pointsCost} points (current balance: ${balance}).`
      );
      return;
    }

    setRedeemBusy(item.id);
    try {
      const canApproveDirectly =
        effectiveRole === 'admin' || effectiveRole === 'agent';
      await submitRewardRedemption({
        userId: user.uid,
        customerCode,
        pointsCost: item.pointsCost,
        title: lang === 'sw' ? item.titleSw : item.titleEn,
        discountTzs: item.discountTzs,
        canApproveDirectly,
      });
      setRedeemFeedback(
        canApproveDirectly
          ? lang === 'sw'
            ? 'Vocha imetolewa na pointi zimekatwa!'
            : 'Voucher activated and points deducted!'
          : lang === 'sw'
            ? 'Ombi limetumwa! Wakala au Msimamizi atalithibitisha.'
            : 'Redemption request submitted for Agent/Admin verification.'
      );
    } catch (err) {
      setRedeemFeedback(err instanceof Error ? err.message : 'Redemption error.');
    } finally {
      setRedeemBusy(null);
    }
  };

  const handleSaveReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = refInput.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setRefBusy(true);
    setRefStatus(null);
    try {
      const res = await claimReferralCodeWithBonus({
        userId: user.uid,
        customerCode,
        referralCodeInput: cleaned,
      });
      setRefStatus({
        ok: true,
        msg:
          lang === 'sw'
            ? `Hongera! Msimbo ${res.code} umeunganishwa na wewe na rafiki yako mmepata +${res.bonusPoints} pointi kila mmoja.`
            : `Success! Code ${res.code} linked — you and your referrer each earned +${res.bonusPoints} bonus points.`,
      });
      setRefInput('');
    } catch (err) {
      setRefStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Unable to link referral code.',
      });
    } finally {
      setRefBusy(false);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-neutral-900 dark:text-white">
            OILCOM Rewards
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
            {lang === 'sw'
              ? `Kiwango: Pointi ${settings.pointsPer1000Tzs} kwa kila TZS 1,000 (Inaweza kubadilishwa na Admin)`
              : `Earn Rate: ${settings.pointsPer1000Tzs} pts per TZS 1,000 (Admin configurable)`}
          </p>
        </div>
        <div className="text-xs font-mono-num font-semibold text-neutral-600 dark:text-neutral-300">
          ID: {customerCode} · {rewards?.tier || 'Bronze'}
        </div>
      </div>

      {/* Points + Signed QR Code Split */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3.5 sm:gap-6">
        <div className="lg:col-span-2 min-w-0 rounded-2xl bg-[#0B2A6F] text-white p-4 sm:p-6 flex flex-col items-center text-center justify-between">
          <div className="w-full flex items-center justify-between text-xs text-blue-200/80 mb-3 sm:mb-4">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#F5B800]" />
              {lang === 'sw' ? 'QR Iliyosainiwa' : 'HMAC Signed QR'}
            </span>
            <button
              type="button"
              onClick={loadSignedQr}
              disabled={qrLoading}
              className="flex items-center gap-1 text-[#F5B800] hover:underline cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
              {t(lang, 'refreshQr')}
            </button>
          </div>

          <div className="bg-white p-3.5 sm:p-4 rounded-2xl shadow-sm">
            {qrToken ? (
              <QRCodeCanvas value={qrToken} size={184} level="M" />
            ) : qrLoading ? (
              <div className="w-[184px] h-[184px] flex flex-col items-center justify-center gap-2 text-xs text-neutral-500">
                <RefreshCw className="w-5 h-5 animate-spin text-[#0B2A6F]" />
                <span>{t(lang, 'loading')}</span>
              </div>
            ) : (
              <QRCodeCanvas
                value={`OILCOM-ID:${customerCode}`}
                size={184}
                level="M"
              />
            )}
          </div>

          <div className="mt-3 sm:mt-4 w-full">
            <p className="font-mono-num text-sm font-bold text-[#F5B800]">
              {customerCode}
            </p>
            <p className="text-xs text-blue-100/75 mt-1">
              {qrToken && expiresAt
                ? `${lang === 'sw' ? 'Inaisha' : 'Expires'}: ${new Date(expiresAt).toLocaleTimeString()}`
                : qrError
                  ? lang === 'sw'
                    ? 'QR ya Msimbo wa Mteja (Bofya Sasisha QR kupata token iliyosainiwa)'
                    : 'Customer ID QR active (Tap Refresh QR for signed HMAC token)'
                  : ''}
            </p>
            {qrToken ? (
              <button
                type="button"
                onClick={() => copyText('qr', qrToken)}
                className="mt-3 w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'qr' ? (
                  <Check className="w-3.5 h-3.5 text-[#F5B800]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {lang === 'sw'
                  ? 'Nakili Token ya QR kwa Wakala'
                  : 'Copy Signed QR Token'}
              </button>
            ) : (
              qrError && (
                <button
                  type="button"
                  onClick={loadSignedQr}
                  disabled={qrLoading}
                  className="mt-3 w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer text-[#F5B800]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
                  {lang === 'sw' ? 'Jaribu Kupata QR Iliyosainiwa' : 'Retry Signed QR'}
                </button>
              )
            )}
          </div>
        </div>

        {/* Balance, Tiers & Referral */}
        <div className="lg:col-span-3 space-y-3.5 sm:space-y-4 min-w-0">
          {(() => {
            const lifetimePts = rewards?.lifetimePoints ?? 0;
            const tierMeta = getTierProgress(lifetimePts);
            return (
              <div className="rounded-2xl bg-[#F5B800] text-[#071A4A] p-4 sm:p-6 space-y-3.5">
                <div className="grid grid-cols-3 gap-2 sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-xs font-bold uppercase opacity-75 truncate">
                      {t(lang, 'pointsLabel')}
                    </p>
                    <p className="font-mono-num text-xl sm:text-3xl font-extrabold mt-0.5 sm:mt-1 truncate">
                      {(rewards?.pointsBalance ?? 0).toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-xs font-bold uppercase opacity-75 truncate">
                      {lang === 'sw' ? 'Jumla ya Maisha' : 'Lifetime Pts'}
                    </p>
                    <p className="font-mono-num text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1 truncate">
                      {lifetimePts.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-xs font-bold uppercase opacity-75 truncate">
                      {lang === 'sw' ? 'Daraja (Tier)' : 'Loyalty Tier'}
                    </p>
                    <p className="font-display text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1 truncate">
                      {rewards?.tier || tierMeta.current}
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5 pt-1 border-t border-[#071A4A]/15">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span>
                      {tierMeta.next
                        ? lang === 'sw'
                          ? `Hatua kwenda ${tierMeta.next}`
                          : `Progress to ${tierMeta.next}`
                        : lang === 'sw'
                          ? 'Kiwango cha Juu Kabisa (Camel VIP)'
                          : 'Top Tier Unlocked (Camel VIP)'}
                    </span>
                    <span className="font-mono-num">
                      {tierMeta.next
                        ? `${tierMeta.needed.toLocaleString('en-US')} pts`
                        : '100%'}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#071A4A]/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2A6F] transition-all duration-500"
                      style={{ width: `${Math.max(4, Math.min(100, tierMeta.pct))}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Referral Card */}
          <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#F5B800] shrink-0" />
                  {t(lang, 'referralTitle')}
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {lang === 'sw'
                    ? 'Shiriki msimbo wako au weka msimbo wa aliyekualika — nyote mtapata +100 pointi papo hapo!'
                    : 'Share your code or enter an invite code — both of you earn +100 points instantly!'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'ref',
                    profile?.referralCode || `CAMEL-${user.uid.slice(0, 5).toUpperCase()}`
                  )
                }
                className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-blue-950/60 font-mono-num text-xs font-bold text-neutral-900 dark:text-[#F5B800] flex items-center gap-2 cursor-pointer shrink-0"
              >
                {profile?.referralCode || `CAMEL-${user.uid.slice(0, 5).toUpperCase()}`}
                {copiedKey === 'ref' ? (
                  <Check className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {!profile?.referredBy ? (
              <form onSubmit={handleSaveReferral} className="mt-3.5 flex gap-2">
                <input
                  type="text"
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value)}
                  placeholder="CAMEL-XXXXX"
                  disabled={refBusy}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white font-mono-num uppercase"
                />
                <button
                  type="submit"
                  disabled={refBusy || refInput.trim().length < 4}
                  className="px-4 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {refBusy ? t(lang, 'loading') : t(lang, 'submit')}
                </button>
              </form>
            ) : (
              <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">
                {lang === 'sw' ? 'Ulialikwa na:' : 'Referred by:'}{' '}
                <span className="font-mono-num font-semibold">{profile.referredBy}</span> · +100 pts
              </p>
            )}
            {refStatus && (
              <p
                className={`mt-2 text-xs font-medium ${
                  refStatus.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[#D92027] dark:text-red-400'
                }`}
              >
                {refStatus.msg}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Rewards Redemption Catalog */}
      <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 sm:mb-4">
          <h2 className="font-display text-base sm:text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Gift className="w-5 h-5 text-[#F5B800] shrink-0" />
            {t(lang, 'redeemPoints')}
          </h2>
          {redeemFeedback && (
            <span className="text-xs font-medium text-blue-700 dark:text-[#F5B800]">
              {redeemFeedback}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {REWARD_CATALOG.map((rw) => {
            const balance = rewards?.pointsBalance ?? 0;
            const ready = balance >= rw.pointsCost;
            const ptsLeft = Math.max(0, rw.pointsCost - balance);
            return (
              <div
                key={rw.id}
                className="p-3.5 sm:p-4 rounded-xl border border-neutral-200 dark:border-blue-950 flex flex-col justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-sm text-neutral-900 dark:text-white leading-snug">
                    {lang === 'sw' ? rw.titleSw : rw.titleEn}
                  </p>
                  <p className="font-mono-num text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    {rw.pointsCost} pts · {formatTzs(rw.discountTzs)}
                  </p>
                  <p
                    className={`font-mono-num text-[11px] font-semibold mt-1 ${
                      ready
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-[#F5B800]'
                    }`}
                  >
                    {ready
                      ? lang === 'sw'
                        ? 'Tayari Kukomboa'
                        : 'Ready to Redeem'
                      : lang === 'sw'
                        ? `Zimebaki pointi ${ptsLeft.toLocaleString('en-US')}`
                        : `${ptsLeft.toLocaleString('en-US')} pts remaining`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={redeemBusy === rw.id}
                  onClick={() => handleRedeem(rw)}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    ready
                      ? 'bg-[#0B2A6F] hover:bg-[#13419E] text-white'
                      : 'bg-neutral-100 dark:bg-blue-950/60 text-neutral-700 dark:text-neutral-200'
                  }`}
                >
                  {redeemBusy === rw.id ? t(lang, 'loading') : t(lang, 'redeemPoints')}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Digital Vouchers & Points History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
        <div className="min-w-0 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
          <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white flex items-center gap-2 mb-3 sm:mb-4">
            <Ticket className="w-4 h-4 text-[#F5B800]" />
            {lang === 'sw' ? 'Vocha Zangu za Kidijitali' : 'My Digital Vouchers'}
          </h3>
          {vouchers.length === 0 ? (
            <p className="text-xs text-neutral-500 py-5 text-center">
              {lang === 'sw' ? 'Huna vocha bado.' : 'No vouchers redeemed yet.'}
            </p>
          ) : (
            <div className="space-y-2.5 sm:space-y-3">
              {vouchers.map((v) => (
                <div
                  key={v.id}
                  className="p-3 sm:p-3.5 rounded-xl bg-neutral-50 dark:bg-blue-950/30 border border-neutral-200 dark:border-blue-900 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                      {v.title}
                    </p>
                    <p className="font-mono-num text-xs text-neutral-500">
                      {v.promoCode} · {v.status}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] shrink-0">
                    {formatTzs(v.discountTzs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
          <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white mb-3 sm:mb-4">
            {lang === 'sw' ? 'Historia ya Pointi' : 'Points Transaction History'}
          </h3>
          {transactions.length === 0 ? (
            <p className="text-xs text-neutral-500 py-5 text-center">
              {lang === 'sw'
                ? 'Hakuna miamala ya pointi bado.'
                : 'No points transactions yet.'}
            </p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-blue-950">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 sm:py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                      {tx.description}
                    </p>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {tx.type} · {tx.status} · {formatTimestamp(tx.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`font-mono-num text-xs font-bold shrink-0 ${
                      tx.type === 'earn' || tx.type === 'referral_bonus'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-amber-600 dark:text-[#F5B800]'
                    }`}
                  >
                    {tx.type === 'earn' || tx.type === 'referral_bonus' ? '+' : '-'}
                    {tx.points} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Active Promotions */}
      {promotions.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6">
          <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white mb-3">
            {lang === 'sw' ? 'Promosheni Zinazoendelea' : 'Active Promotions'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {promotions.map((p) => (
              <div
                key={p.id}
                className="p-3.5 sm:p-4 rounded-xl bg-neutral-50 dark:bg-blue-950/30 border border-neutral-200 dark:border-blue-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                    {lang === 'sw' ? p.titleSw : p.titleEn}
                  </p>
                  <span className="font-mono-num text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] shrink-0">
                    {p.pointsMultiplier}x
                  </span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 leading-snug">
                  {lang === 'sw' ? p.descriptionSw : p.descriptionEn}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
