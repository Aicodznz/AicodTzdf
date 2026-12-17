import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Compass,
  Flame,
  ImagePlus,
  LayoutGrid,
  Link2,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  compressImageFileToDataUrl,
  normalizeSlideImageInput,
  resetSiteContentConfig,
  saveSiteContentConfig,
} from '../lib/firestoreActions';
import { DEFAULT_SITE_CONTENT, mergeSiteContent } from '../lib/siteContent';
import type {
  HeroHeadlineStyle,
  HomepageSlide,
  Language,
  QuickDockTargetRoute,
  SiteContentConfig,
  SiteHeroHeadline,
} from '../types/oilcom';
import { HomepageSlidesManager } from './HomepageSlidesManager';

type CmsSectionTab =
  | 'brand'
  | 'hero'
  | 'photos'
  | 'dock'
  | 'about'
  | 'cards'
  | 'footer';

interface SiteContentManagerProps {
  lang: Language;
  siteContent?: Partial<SiteContentConfig> | null;
  homepageSlides?: HomepageSlide[];
  initialSection?: CmsSectionTab;
  onSaved?: () => void;
}

const ANIMATION_STYLE_OPTIONS: {
  value: HeroHeadlineStyle;
  labelSw: string;
  labelEn: string;
}[] = [
  { value: 'rise', labelSw: 'Kupanda kwa Upole (Rise)', labelEn: 'Smooth Rise' },
  { value: 'curtain', labelSw: 'Kufunguka (Curtain)', labelEn: 'Curtain Sweep' },
  { value: 'words', labelSw: 'Neno kwa Neno (Words)', labelEn: 'Word-by-Word' },
  { value: 'flip', labelSw: 'Kugeuka 3D (Flip)', labelEn: '3D Flip Reveal' },
  { value: 'split', labelSw: 'Kushoto & Kulia (Split)', labelEn: 'Opposite Split' },
  { value: 'zoom', labelSw: 'Kusogea Mbele (Zoom)', labelEn: 'Focus Zoom' },
];

const ROUTE_OPTIONS: {
  value: QuickDockTargetRoute;
  labelSw: string;
  labelEn: string;
}[] = [
  { value: 'gas', labelSw: 'O-GAS Nyumbani (gas)', labelEn: 'O-GAS Delivery (gas)' },
  { value: 'fuel', labelSw: 'Nunua Mafuta (fuel)', labelEn: 'Buy Fuel (fuel)' },
  { value: 'stations', labelSw: 'Ramani ya Vituo (stations)', labelEn: 'Stations Map (stations)' },
  { value: 'orders', labelSw: 'Fuatilia Oda (orders)', labelEn: 'Track Orders (orders)' },
  { value: 'rewards', labelSw: 'Zawadi & Pointi (rewards)', labelEn: 'Rewards (rewards)' },
  { value: 'business', labelSw: 'Biashara B2B (business)', labelEn: 'Business Portal (business)' },
];

function InputField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  type = 'text',
}: {
  label: string;
  value: string | number;
  onChange: (val: string) => void;
  placeholder?: string;
  maxLength?: number;
  type?: 'text' | 'number' | 'email';
}) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0B2A6F]/40"
      />
    </div>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  rows?: number;
  maxLength?: number;
}) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
        {label}
      </label>
      <textarea
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0B2A6F]/40 leading-relaxed"
      />
    </div>
  );
}

export function SiteContentManager({
  lang,
  siteContent,
  homepageSlides = [],
  initialSection = 'brand',
  onSaved,
}: SiteContentManagerProps) {
  const [section, setSection] = useState<CmsSectionTab>(initialSection);
  const [form, setForm] = useState<SiteContentConfig>(() =>
    mergeSiteContent(siteContent)
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const emblemInputRef = useRef<HTMLInputElement | null>(null);
  const aboutPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!dirty) {
      setForm(mergeSiteContent(siteContent));
    }
  }, [siteContent, dirty]);

  const updateDraft = (updater: (prev: SiteContentConfig) => SiteContentConfig) => {
    setForm((prev) => updater(prev));
    setDirty(true);
    setFeedback(null);
    setError(null);
  };

  const handleImageFileUpload = async (
    target: 'logo' | 'emblem' | 'about',
    files: FileList | null
  ) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingKey(target);
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 220000);
      updateDraft((prev) => {
        if (target === 'logo') {
          return { ...prev, brand: { ...prev.brand, logoUrl: dataUrl } };
        }
        if (target === 'emblem') {
          return { ...prev, brand: { ...prev.brand, emblemUrl: dataUrl } };
        }
        return { ...prev, about: { ...prev.about, photoUrl: dataUrl } };
      });
      setFeedback(
        lang === 'sw'
          ? 'Picha imepakiwa. Bonyeza "Hifadhi Mabadiliko Yote" ili ichapishwe kwa wateja wote.'
          : 'Image loaded. Click "Save All Changes" to publish it live.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'sw'
            ? 'Imeshindwa kupakia picha.'
            : 'Failed to process image.'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await saveSiteContentConfig(form);
      setDirty(false);
      setFeedback(
        lang === 'sw'
          ? 'Mabadiliko yote yamehifadhiwa na yanaonekana moja kwa moja kwa wageni na wateja wote!'
          : 'All site changes saved and published live to visitors & customers!'
      );
      onSaved?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'sw'
            ? 'Imeshindwa kuhifadhi mabadiliko.'
            : 'Failed to save changes.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await resetSiteContentConfig();
      setForm(mergeSiteContent(DEFAULT_SITE_CONTENT));
      setDirty(false);
      setConfirmReset(false);
      setFeedback(
        lang === 'sw'
          ? 'Maudhui yote ya tovuti yamerejeshwa kwenye mpangilio wa mwanzo.'
          : 'All website content restored to factory defaults.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to restore defaults.'
      );
    } finally {
      setBusy(false);
    }
  };

  const updateHeadline = (
    idx: number,
    patch: Partial<SiteHeroHeadline>
  ) => {
    updateDraft((prev) => {
      const next = [...prev.hero.headlines];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, hero: { ...prev.hero, headlines: next } };
    });
  };

  const moveHeadline = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= form.hero.headlines.length) return;
    updateDraft((prev) => {
      const next = [...prev.hero.headlines];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return { ...prev, hero: { ...prev.hero, headlines: next } };
    });
  };

  const addHeadline = () => {
    if (form.hero.headlines.length >= 8) return;
    updateDraft((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        headlines: [
          ...prev.hero.headlines,
          {
            style: 'rise',
            line1Sw: 'Nishati ya Uhakika,',
            line2Sw: 'Karibu Nawe',
            subSw: 'Huduma bora za mafuta na gesi ya O-GAS kwa bei nafuu.',
            line1En: 'Reliable Energy,',
            line2En: 'Close to You',
            subEn: 'Trusted automotive fuel & doorstep O-GAS cylinders.',
          },
        ],
      },
    }));
  };

  const removeHeadline = (idx: number) => {
    if (form.hero.headlines.length <= 1) return;
    updateDraft((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        headlines: prev.hero.headlines.filter((_, i) => i !== idx),
      },
    }));
  };

  const tabs: {
    id: CmsSectionTab;
    labelSw: string;
    labelEn: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'brand',
      labelSw: 'Logo & Menyu',
      labelEn: 'Logo & Nav',
      icon: <Compass className="w-3.5 h-3.5" />,
    },
    {
      id: 'hero',
      labelSw: 'Hero & Maandishi',
      labelEn: 'Hero & Headlines',
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      id: 'photos',
      labelSw: 'Picha za Hero',
      labelEn: 'Hero Photos',
      icon: <ImagePlus className="w-3.5 h-3.5" />,
    },
    {
      id: 'dock',
      labelSw: 'Maboksi 4',
      labelEn: 'Quick Dock',
      icon: <LayoutGrid className="w-3.5 h-3.5" />,
    },
    {
      id: 'about',
      labelSw: 'Kuhusu & Nguzo 3',
      labelEn: 'About & Pillars',
      icon: <Award className="w-3.5 h-3.5" />,
    },
    {
      id: 'cards',
      labelSw: 'Dharura, Bei & Ofa',
      labelEn: 'Emergency & Cards',
      icon: <Flame className="w-3.5 h-3.5" />,
    },
    {
      id: 'footer',
      labelSw: 'Footer & Mawasiliano',
      labelEn: 'Footer & Contact',
      icon: <Phone className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-4">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleImageFileUpload('logo', e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={emblemInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleImageFileUpload('emblem', e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={aboutPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleImageFileUpload('about', e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Sticky Save / Publish Control Header */}
      <div className="rounded-2xl bg-[#071A4A] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B800]">
            {lang === 'sw' ? 'Kituo cha Kuhariri Tovuti (CMS)' : 'Full Site Content Manager'}
          </p>
          <p className="text-xs text-blue-100/90 mt-0.5">
            {lang === 'sw'
              ? 'Badilisha Logo, Menyu, Maandishi ya Hero, Animation, Picha, Dhamira/Maono/Thamani, Bei, Ofa na Footer.'
              : 'Customize Logo, Nav, Hero Headlines & Animations, Photos, About & Pillars, Pricing Cards, and Footer.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!confirmReset ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmReset(true)}
              className="px-3 py-2 rounded-xl border border-white/25 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#F5B800]" />
              <span>{lang === 'sw' ? 'Rejesha Mwanzo' : 'Reset Defaults'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-red-950/80 border border-red-400/50 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] text-red-100 font-semibold">
                {lang === 'sw' ? 'Rejesha yote?' : 'Reset all?'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleResetAll}
                className="px-2 py-1 rounded-lg bg-[#D92027] text-white text-[11px] font-bold cursor-pointer"
              >
                {lang === 'sw' ? 'Ndio' : 'Yes'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 rounded-lg bg-white/15 text-white text-[11px] cursor-pointer"
              >
                {lang === 'sw' ? 'Hapana' : 'No'}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={busy || section === 'photos'}
            onClick={handleSave}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md transition-colors disabled:opacity-50 ${
              dirty
                ? 'bg-[#F5B800] hover:bg-[#e5aa00] text-[#071A4A]'
                : 'bg-emerald-500 hover:bg-emerald-600 text-white'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {busy
                ? lang === 'sw'
                  ? 'Inahifadhi...'
                  : 'Saving...'
                : dirty
                  ? lang === 'sw'
                    ? 'Hifadhi Mabadiliko Yote'
                    : 'Save All Changes'
                  : lang === 'sw'
                    ? 'Imehifadhiwa (Bofya Kuhifadhi Tena)'
                    : 'Save Changes'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* CMS Section Selector Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-neutral-100 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              section === item.id
                ? 'bg-[#0B2A6F] text-[#F5B800] shadow-xs'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-white dark:hover:bg-[#0E172E]'
            }`}
          >
            {item.icon}
            <span>{lang === 'sw' ? item.labelSw : item.labelEn}</span>
          </button>
        ))}
      </div>

      {/* SECTION 1: BRAND LOGO & HEADER NAVIGATION */}
      {section === 'brand' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Custom Wordmark / Main Logo */}
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                    {lang === 'sw' ? 'Logo Kuu ya Tovuti (Header Logo)' : 'Main Site Wordmark / Header Logo'}
                  </h4>
                  <p className="text-[11px] text-neutral-500">
                    {lang === 'sw'
                      ? 'Pakia logo mpya au weka linki (PNG/WEBP yenye uwazi inapendekezwa).'
                      : 'Upload a custom logo or paste URL (transparent PNG/WEBP recommended).'}
                  </p>
                </div>
                {form.brand.logoUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        brand: { ...prev.brand, logoUrl: '' },
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-[11px] font-bold cursor-pointer"
                  >
                    {lang === 'sw' ? 'Tumia ya Asili' : 'Reset Default'}
                  </button>
                )}
              </div>

              <div className="h-16 rounded-xl bg-neutral-100 dark:bg-[#091022] border border-dashed border-neutral-300 dark:border-blue-900 flex items-center justify-center p-2 overflow-hidden">
                {form.brand.logoUrl ? (
                  <img
                    src={form.brand.logoUrl}
                    alt="Custom Site Logo Preview"
                    className="max-h-12 w-auto object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-neutral-500">
                    {lang === 'sw'
                      ? 'Inatumia Logo ya Asili ya OILCOM'
                      : 'Using Default OILCOM Official Logo'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingKey === 'logo'}
                  onClick={() => logoInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F5B800]" />
                  <span>
                    {uploadingKey === 'logo'
                      ? lang === 'sw'
                        ? 'Inapakia...'
                        : 'Uploading...'
                      : lang === 'sw'
                        ? 'Pakia Logo'
                        : 'Upload Logo'}
                  </span>
                </button>
                <div className="flex-1 min-w-[180px] relative">
                  <Link2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.brand.logoUrl.startsWith('data:') ? '' : form.brand.logoUrl}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        brand: {
                          ...prev.brand,
                          logoUrl: normalizeSlideImageInput(e.target.value),
                        },
                      }))
                    }
                    placeholder={
                      form.brand.logoUrl.startsWith('data:')
                        ? lang === 'sw'
                          ? 'Logo iliyopakiwa kutoka kifaa inatumika'
                          : 'Uploaded device logo active'
                        : 'https://... (Image URL)'
                    }
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Custom Emblem Icon */}
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                    {lang === 'sw' ? 'Nembo Ndogo (Emblem / Icon)' : 'Compact Brand Emblem Icon'}
                  </h4>
                  <p className="text-[11px] text-neutral-500">
                    {lang === 'sw'
                      ? 'Inatumika kwenye ukurasa wa Kuingia na menyu ya pembeni iliyokunjwa.'
                      : 'Shown on Login medallion & collapsed sidebar rail.'}
                  </p>
                </div>
                {form.brand.emblemUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        brand: { ...prev.brand, emblemUrl: '' },
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-[11px] font-bold cursor-pointer"
                  >
                    {lang === 'sw' ? 'Tumia ya Asili' : 'Reset Default'}
                  </button>
                )}
              </div>

              <div className="h-16 rounded-xl bg-neutral-100 dark:bg-[#091022] border border-dashed border-neutral-300 dark:border-blue-900 flex items-center justify-center p-2 overflow-hidden">
                {form.brand.emblemUrl ? (
                  <img
                    src={form.brand.emblemUrl}
                    alt="Custom Emblem Preview"
                    className="h-12 w-12 object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-neutral-500">
                    {lang === 'sw'
                      ? 'Inatumia Nembo ya Ngamia ya OILCOM'
                      : 'Using Default OILCOM Camel Emblem'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingKey === 'emblem'}
                  onClick={() => emblemInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F5B800]" />
                  <span>
                    {uploadingKey === 'emblem'
                      ? lang === 'sw'
                        ? 'Inapakia...'
                        : 'Uploading...'
                      : lang === 'sw'
                        ? 'Pakia Nembo'
                        : 'Upload Icon'}
                  </span>
                </button>
                <div className="flex-1 min-w-[180px] relative">
                  <Link2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.brand.emblemUrl.startsWith('data:') ? '' : form.brand.emblemUrl}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        brand: {
                          ...prev.brand,
                          emblemUrl: normalizeSlideImageInput(e.target.value),
                        },
                      }))
                    }
                    placeholder={
                      form.brand.emblemUrl.startsWith('data:')
                        ? lang === 'sw'
                          ? 'Nembo iliyopakiwa inatumika'
                          : 'Uploaded icon active'
                        : 'https://... (Icon URL)'
                    }
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Top Navigation Bar & Gold Eyebrow Tagline */}
          <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
            <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
              {lang === 'sw'
                ? 'Menyu ya Juu & Kauli Mbiu ya Hero (Swahili / English)'
                : 'Top Navigation Links & Hero Eyebrow Tagline'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField
                label="Hero Eyebrow (SW)"
                value={form.brand.taglineTopSw}
                maxLength={100}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, taglineTopSw: v },
                  }))
                }
              />
              <InputField
                label="Hero Eyebrow (EN)"
                value={form.brand.taglineTopEn}
                maxLength={100}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, taglineTopEn: v },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-neutral-100 dark:border-blue-950">
              <InputField
                label="Nav 1 (SW)"
                value={form.brand.navHomeSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navHomeSw: v },
                  }))
                }
              />
              <InputField
                label="Nav 1 (EN)"
                value={form.brand.navHomeEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navHomeEn: v },
                  }))
                }
              />
              <InputField
                label="Nav 2 (SW)"
                value={form.brand.navAboutSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navAboutSw: v },
                  }))
                }
              />
              <InputField
                label="Nav 2 (EN)"
                value={form.brand.navAboutEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navAboutEn: v },
                  }))
                }
              />
              <InputField
                label="Nav 3 (SW)"
                value={form.brand.navStationsSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navStationsSw: v },
                  }))
                }
              />
              <InputField
                label="Nav 3 (EN)"
                value={form.brand.navStationsEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navStationsEn: v },
                  }))
                }
              />
              <InputField
                label="Nav 4 (SW)"
                value={form.brand.navRatesSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navRatesSw: v },
                  }))
                }
              />
              <InputField
                label="Nav 4 (EN)"
                value={form.brand.navRatesEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navRatesEn: v },
                  }))
                }
              />
              <InputField
                label="Nav 5 (SW)"
                value={form.brand.navContactSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navContactSw: v },
                  }))
                }
              />
              <InputField
                label="Nav 5 (EN)"
                value={form.brand.navContactEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, navContactEn: v },
                  }))
                }
              />
              <InputField
                label="Button Ingia (SW)"
                value={form.brand.signInButtonSw}
                maxLength={36}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, signInButtonSw: v },
                  }))
                }
              />
              <InputField
                label="Button Sign In (EN)"
                value={form.brand.signInButtonEn}
                maxLength={36}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, signInButtonEn: v },
                  }))
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: HERO HEADLINES, ANIMATIONS & CTA BUTTONS */}
      {section === 'hero' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
            <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
              {lang === 'sw'
                ? 'Vitufe Vikuu vya Hero & Muda wa Kubadilika'
                : 'Hero Action Buttons & Animation Timing'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <InputField
                label={lang === 'sw' ? 'Sekunde za Kubadilisha Maandishi (2–15s)' : 'Headline Rotation Seconds (2–15s)'}
                type="number"
                value={form.hero.rotationSeconds}
                onChange={(v) => {
                  const num = Math.max(2, Math.min(15, Number(v) || 3.6));
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, rotationSeconds: num },
                  }));
                }}
              />
              <InputField
                label="Primary CTA Label (SW)"
                value={form.hero.ctaPrimarySw}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, ctaPrimarySw: v },
                  }))
                }
              />
              <InputField
                label="Primary CTA Label (EN)"
                value={form.hero.ctaPrimaryEn}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, ctaPrimaryEn: v },
                  }))
                }
              />
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  {lang === 'sw' ? 'Kitufe cha 1 Kifungue:' : 'Primary CTA Route'}
                </label>
                <select
                  value={form.hero.ctaPrimaryRoute}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      hero: {
                        ...prev.hero,
                        ctaPrimaryRoute: e.target.value as QuickDockTargetRoute,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                >
                  {ROUTE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {lang === 'sw' ? opt.labelSw : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <InputField
                label="Secondary CTA Label (SW)"
                value={form.hero.ctaSecondarySw}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, ctaSecondarySw: v },
                  }))
                }
              />
              <InputField
                label="Secondary CTA Label (EN)"
                value={form.hero.ctaSecondaryEn}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, ctaSecondaryEn: v },
                  }))
                }
              />
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  {lang === 'sw' ? 'Kitufe cha 2 Kifungue:' : 'Secondary CTA Route'}
                </label>
                <select
                  value={form.hero.ctaSecondaryRoute}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      hero: {
                        ...prev.hero,
                        ctaSecondaryRoute: e.target.value as QuickDockTargetRoute,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                >
                  {ROUTE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {lang === 'sw' ? opt.labelSw : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                {lang === 'sw'
                  ? `Maandishi Yanayocheza ya Hero (${form.hero.headlines.length}/8)`
                  : `Animated Rotating Hero Headlines (${form.hero.headlines.length}/8)`}
              </h4>
              <button
                type="button"
                disabled={form.hero.headlines.length >= 8}
                onClick={addHeadline}
                className="px-3 py-1.5 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5 text-[#F5B800]" />
                <span>{lang === 'sw' ? 'Ongeza Mstari Mpya' : 'Add Headline'}</span>
              </button>
            </div>

            {form.hero.headlines.map((hl, idx) => (
              <div
                key={`hl-${idx}`}
                className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#0B2A6F] text-[#F5B800] font-mono-num text-[11px] font-bold">
                      #{idx + 1}
                    </span>
                    <select
                      value={hl.style}
                      onChange={(e) =>
                        updateHeadline(idx, {
                          style: e.target.value as HeroHeadlineStyle,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs font-semibold"
                    >
                      {ANIMATION_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {lang === 'sw' ? opt.labelSw : opt.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveHeadline(idx, -1)}
                      aria-label="Move up"
                      className="p-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 text-neutral-600 dark:text-neutral-300 cursor-pointer disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === form.hero.headlines.length - 1}
                      onClick={() => moveHeadline(idx, 1)}
                      aria-label="Move down"
                      className="p-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 text-neutral-600 dark:text-neutral-300 cursor-pointer disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={form.hero.headlines.length <= 1}
                      onClick={() => removeHeadline(idx)}
                      aria-label="Delete headline"
                      className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 cursor-pointer disabled:opacity-35"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2 p-3 rounded-xl bg-neutral-50 dark:bg-[#091022]">
                    <p className="text-[11px] font-bold uppercase text-[#0B2A6F] dark:text-[#F5B800]">
                      Kiswahili (SW)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <InputField
                        label="Mstari wa 1 (Mweupe)"
                        value={hl.line1Sw}
                        maxLength={48}
                        onChange={(v) => updateHeadline(idx, { line1Sw: v })}
                      />
                      <InputField
                        label="Mstari wa 2 (Dhahabu)"
                        value={hl.line2Sw}
                        maxLength={48}
                        onChange={(v) => updateHeadline(idx, { line2Sw: v })}
                      />
                    </div>
                    <InputField
                      label="Maelezo Mafupi (SW)"
                      value={hl.subSw}
                      maxLength={220}
                      onChange={(v) => updateHeadline(idx, { subSw: v })}
                    />
                  </div>

                  <div className="space-y-2 p-3 rounded-xl bg-neutral-50 dark:bg-[#091022]">
                    <p className="text-[11px] font-bold uppercase text-[#0B2A6F] dark:text-[#F5B800]">
                      English (EN)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <InputField
                        label="Line 1 (White)"
                        value={hl.line1En}
                        maxLength={48}
                        onChange={(v) => updateHeadline(idx, { line1En: v })}
                      />
                      <InputField
                        label="Line 2 (Gold)"
                        value={hl.line2En}
                        maxLength={48}
                        onChange={(v) => updateHeadline(idx, { line2En: v })}
                      />
                    </div>
                    <InputField
                      label="Subtitle (EN)"
                      value={hl.subEn}
                      maxLength={220}
                      onChange={(v) => updateHeadline(idx, { subEn: v })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: HERO BACKGROUND PHOTOS & SLIDESHOW */}
      {section === 'photos' && (
        <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 sm:p-5 space-y-3">
          <div>
            <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
              {lang === 'sw'
                ? 'Picha za Hero & Slideshow (Zinahifadhiwa Moja kwa Moja)'
                : 'Hero Background Photos & Slideshow (Auto-Saved)'}
            </h4>
            <p className="text-xs text-neutral-500">
              {lang === 'sw'
                ? 'Pakia picha nyingi, weka linki, panga mpangilio au futa picha zisizohitajika.'
                : 'Upload photos, paste URLs, reorder slides, or toggle visibility live.'}
            </p>
          </div>
          <HomepageSlidesManager lang={lang} slides={homepageSlides} />
        </div>
      )}

      {/* SECTION 4: 4 QUICK ACCESS DOCK TILES */}
      {section === 'dock' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {form.quickDock.map((tile, idx) => (
            <div
              key={`dock-${idx}`}
              className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-[#0B2A6F] dark:text-[#F5B800]">
                  {lang === 'sw' ? `Boksi #${idx + 1}` : `Dock Tile #${idx + 1}`}
                </span>
                <select
                  value={tile.route}
                  onChange={(e) =>
                    updateDraft((prev) => {
                      const next = [...prev.quickDock];
                      next[idx] = {
                        ...next[idx],
                        route: e.target.value as QuickDockTargetRoute,
                      };
                      return { ...prev, quickDock: next };
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs font-semibold"
                >
                  {ROUTE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {lang === 'sw' ? opt.labelSw : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <InputField
                  label="Kichwa (SW)"
                  value={tile.titleSw}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => {
                      const next = [...prev.quickDock];
                      next[idx] = { ...next[idx], titleSw: v };
                      return { ...prev, quickDock: next };
                    })
                  }
                />
                <InputField
                  label="Title (EN)"
                  value={tile.titleEn}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => {
                      const next = [...prev.quickDock];
                      next[idx] = { ...next[idx], titleEn: v };
                      return { ...prev, quickDock: next };
                    })
                  }
                />
                <InputField
                  label="Maelezo Mafupi (SW)"
                  value={tile.subtitleSw}
                  maxLength={60}
                  onChange={(v) =>
                    updateDraft((prev) => {
                      const next = [...prev.quickDock];
                      next[idx] = { ...next[idx], subtitleSw: v };
                      return { ...prev, quickDock: next };
                    })
                  }
                />
                <InputField
                  label="Subtitle (EN)"
                  value={tile.subtitleEn}
                  maxLength={60}
                  onChange={(v) =>
                    updateDraft((prev) => {
                      const next = [...prev.quickDock];
                      next[idx] = { ...next[idx], subtitleEn: v };
                      return { ...prev, quickDock: next };
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SECTION 5: KUHUSU OILCOM + MISSION / VISION / VALUES */}
      {section === 'about' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                {lang === 'sw' ? 'Kadi ya "Kuhusu OILCOM" & Picha Yake' : '"About OILCOM" Card & Photo'}
              </h4>
              {form.about.photoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, photoUrl: '' },
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-[11px] font-bold cursor-pointer"
                >
                  {lang === 'sw' ? 'Tumia Picha ya Asili' : 'Reset Default Photo'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-center">
              <div className="h-28 rounded-xl bg-neutral-100 dark:bg-[#091022] border border-dashed border-neutral-300 dark:border-blue-900 overflow-hidden flex items-center justify-center">
                {form.about.photoUrl ? (
                  <img
                    src={form.about.photoUrl}
                    alt="About Card Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[11px] text-neutral-500 text-center px-3">
                    {lang === 'sw'
                      ? 'Inatumia picha ya slideshow au lori la OILCOM'
                      : 'Using slideshow / default OILCOM tanker photo'}
                  </span>
                )}
              </div>
              <div className="lg:col-span-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingKey === 'about'}
                  onClick={() => aboutPhotoInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F5B800]" />
                  <span>
                    {uploadingKey === 'about'
                      ? lang === 'sw'
                        ? 'Inapakia...'
                        : 'Uploading...'
                      : lang === 'sw'
                        ? 'Pakia Picha ya Kuhusu'
                        : 'Upload About Photo'}
                  </span>
                </button>
                <div className="flex-1 min-w-[200px] relative">
                  <Link2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.about.photoUrl.startsWith('data:') ? '' : form.about.photoUrl}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        about: {
                          ...prev.about,
                          photoUrl: normalizeSlideImageInput(e.target.value),
                        },
                      }))
                    }
                    placeholder={
                      form.about.photoUrl.startsWith('data:')
                        ? lang === 'sw'
                          ? 'Picha iliyopakiwa inatumika'
                          : 'Uploaded image active'
                        : 'https://... (About Card Photo URL)'
                    }
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-neutral-100 dark:border-blue-950">
              <InputField
                label="Kichwa Kidogo (SW)"
                value={form.about.kickerSw}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, kickerSw: v },
                  }))
                }
              />
              <InputField
                label="Kicker Title (EN)"
                value={form.about.kickerEn}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, kickerEn: v },
                  }))
                }
              />
              <TextAreaField
                label="Muhtasari (SW)"
                value={form.about.summarySw}
                maxLength={320}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, summarySw: v },
                  }))
                }
              />
              <TextAreaField
                label="Summary (EN)"
                value={form.about.summaryEn}
                maxLength={320}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, summaryEn: v },
                  }))
                }
              />
              <InputField
                label="Kitufe (SW)"
                value={form.about.buttonSw}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, buttonSw: v },
                  }))
                }
              />
              <InputField
                label="Button (EN)"
                value={form.about.buttonEn}
                maxLength={32}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    about: { ...prev.about, buttonEn: v },
                  }))
                }
              />
            </div>

            {/* Read More Modal Content */}
            <div className="pt-3 border-t border-neutral-100 dark:border-blue-950 space-y-3">
              <p className="text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800]">
                {lang === 'sw'
                  ? 'Maudhui ya Dirisha la "Soma Zaidi" (Modal)'
                  : '"Read More" Modal Details'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <InputField
                  label="Modal Eyebrow"
                  value={form.about.modalEyebrow}
                  maxLength={80}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalEyebrow: v },
                    }))
                  }
                />
                <InputField
                  label="Kichwa cha Modal (SW)"
                  value={form.about.modalTitleSw}
                  maxLength={80}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalTitleSw: v },
                    }))
                  }
                />
                <InputField
                  label="Modal Title (EN)"
                  value={form.about.modalTitleEn}
                  maxLength={80}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalTitleEn: v },
                    }))
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextAreaField
                  label="Maelezo Marefu (SW)"
                  value={form.about.modalBodySw}
                  maxLength={600}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalBodySw: v },
                    }))
                  }
                />
                <TextAreaField
                  label="Full Description (EN)"
                  value={form.about.modalBodyEn}
                  maxLength={600}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalBodyEn: v },
                    }))
                  }
                />
                <InputField
                  label="Bidhaa Kuu (SW)"
                  value={form.about.modalProductsBodySw}
                  maxLength={240}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalProductsBodySw: v },
                    }))
                  }
                />
                <InputField
                  label="Core Products (EN)"
                  value={form.about.modalProductsBodyEn}
                  maxLength={240}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalProductsBodyEn: v },
                    }))
                  }
                />
                <InputField
                  label="Huduma za Kidijitali (SW)"
                  value={form.about.modalServicesBodySw}
                  maxLength={240}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalServicesBodySw: v },
                    }))
                  }
                />
                <InputField
                  label="Digital Services (EN)"
                  value={form.about.modalServicesBodyEn}
                  maxLength={240}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      about: { ...prev.about, modalServicesBodyEn: v },
                    }))
                  }
                />
              </div>
            </div>
          </div>

          {/* Dhamira, Maono, Thamani */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-[#0B2A6F] dark:text-[#F5B800]">
                {lang === 'sw' ? '1. Dhamira Yetu' : '1. Our Mission'}
              </h4>
              <InputField
                label="Kichwa (SW)"
                value={form.pillars.missionTitleSw}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, missionTitleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.pillars.missionTitleEn}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, missionTitleEn: v },
                  }))
                }
              />
              <TextAreaField
                label="Maelezo (SW)"
                value={form.pillars.missionBodySw}
                maxLength={280}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, missionBodySw: v },
                  }))
                }
              />
              <TextAreaField
                label="Description (EN)"
                value={form.pillars.missionBodyEn}
                maxLength={280}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, missionBodyEn: v },
                  }))
                }
              />
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-[#D92027] dark:text-[#F5B800]">
                {lang === 'sw' ? '2. Maono Yetu' : '2. Our Vision'}
              </h4>
              <InputField
                label="Kichwa (SW)"
                value={form.pillars.visionTitleSw}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, visionTitleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.pillars.visionTitleEn}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, visionTitleEn: v },
                  }))
                }
              />
              <TextAreaField
                label="Maelezo (SW)"
                value={form.pillars.visionBodySw}
                maxLength={280}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, visionBodySw: v },
                  }))
                }
              />
              <TextAreaField
                label="Description (EN)"
                value={form.pillars.visionBodyEn}
                maxLength={280}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pillars: { ...prev.pillars, visionBodyEn: v },
                  }))
                }
              />
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-amber-600 dark:text-[#F5B800]">
                {lang === 'sw' ? '3. Thamani Zetu' : '3. Our Values'}
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <InputField
                  label="Kichwa (SW)"
                  value={form.pillars.valuesTitleSw}
                  maxLength={48}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      pillars: { ...prev.pillars, valuesTitleSw: v },
                    }))
                  }
                />
                <InputField
                  label="Title (EN)"
                  value={form.pillars.valuesTitleEn}
                  maxLength={48}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      pillars: { ...prev.pillars, valuesTitleEn: v },
                    }))
                  }
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    {lang === 'sw' ? 'Orodha (SW / EN)' : 'Values List (SW / EN)'}
                  </span>
                  {form.pillars.valuesSw.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          pillars: {
                            ...prev.pillars,
                            valuesSw: [...prev.pillars.valuesSw, 'Thamani Mpya'],
                            valuesEn: [...prev.pillars.valuesEn, 'New Value'],
                          },
                        }))
                      }
                      className="text-[11px] font-bold text-[#0B2A6F] dark:text-[#F5B800] cursor-pointer"
                    >
                      + {lang === 'sw' ? 'Ongeza' : 'Add'}
                    </button>
                  )}
                </div>
                {form.pillars.valuesSw.map((valSw, i) => (
                  <div key={`val-${i}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={valSw}
                      maxLength={48}
                      onChange={(e) =>
                        updateDraft((prev) => {
                          const next = [...prev.pillars.valuesSw];
                          next[i] = e.target.value;
                          return {
                            ...prev,
                            pillars: { ...prev.pillars, valuesSw: next },
                          };
                        })
                      }
                      placeholder="SW"
                      className="w-1/2 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                    />
                    <input
                      type="text"
                      value={form.pillars.valuesEn[i] || ''}
                      maxLength={48}
                      onChange={(e) =>
                        updateDraft((prev) => {
                          const next = [...prev.pillars.valuesEn];
                          next[i] = e.target.value;
                          return {
                            ...prev,
                            pillars: { ...prev.pillars, valuesEn: next },
                          };
                        })
                      }
                      placeholder="EN"
                      className="w-1/2 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                    />
                    {form.pillars.valuesSw.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            pillars: {
                              ...prev.pillars,
                              valuesSw: prev.pillars.valuesSw.filter((_, x) => x !== i),
                              valuesEn: prev.pillars.valuesEn.filter((_, x) => x !== i),
                            },
                          }))
                        }
                        className="p-1 text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: EMERGENCY BANNER, RATES CARD, ACCOUNT PERKS & PROMOS */}
      {section === 'cards' && (
        <div className="space-y-4">
          {/* Emergency Callout */}
          <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-[#D92027] dark:text-[#F5B800]">
                {lang === 'sw'
                  ? 'Bango la Dharura ya Mafuta Barabarani'
                  : 'Emergency Fuel Delivery Banner'}
              </h4>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.emergency.enabled}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      emergency: { ...prev.emergency, enabled: e.target.checked },
                    }))
                  }
                />
                <span>{lang === 'sw' ? 'Onyesha Bango' : 'Show Banner'}</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField
                label="Kichwa (SW)"
                value={form.emergency.titleSw}
                maxLength={140}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, titleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.emergency.titleEn}
                maxLength={140}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, titleEn: v },
                  }))
                }
              />
              <InputField
                label="Maelezo (SW)"
                value={form.emergency.subtitleSw}
                maxLength={240}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, subtitleSw: v },
                  }))
                }
              />
              <InputField
                label="Subtitle (EN)"
                value={form.emergency.subtitleEn}
                maxLength={240}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, subtitleEn: v },
                  }))
                }
              />
              <InputField
                label="Kitufe (SW)"
                value={form.emergency.buttonSw}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, buttonSw: v },
                  }))
                }
              />
              <InputField
                label="Button (EN)"
                value={form.emergency.buttonEn}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    emergency: { ...prev.emergency, buttonEn: v },
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Rates Card */}
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                {lang === 'sw' ? 'Kadi ya Bei Elekezi' : 'Rates Card'}
              </h4>
              <InputField
                label="Kichwa (SW)"
                value={form.cards.ratesTitleSw}
                maxLength={60}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, ratesTitleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.cards.ratesTitleEn}
                maxLength={60}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, ratesTitleEn: v },
                  }))
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <InputField
                  label="Petrol Label"
                  value={form.cards.ratesPetrolLabel}
                  maxLength={48}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesPetrolLabel: v },
                    }))
                  }
                />
                <InputField
                  label="Bei Override (0 = Live)"
                  type="number"
                  value={form.cards.petrolOverrideTzs}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: {
                        ...prev.cards,
                        petrolOverrideTzs: Math.max(0, Math.round(Number(v) || 0)),
                      },
                    }))
                  }
                />
                <InputField
                  label="Diesel Label"
                  value={form.cards.ratesDieselLabel}
                  maxLength={48}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesDieselLabel: v },
                    }))
                  }
                />
                <InputField
                  label="Bei Override (0 = Live)"
                  type="number"
                  value={form.cards.dieselOverrideTzs}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: {
                        ...prev.cards,
                        dieselOverrideTzs: Math.max(0, Math.round(Number(v) || 0)),
                      },
                    }))
                  }
                />
                <InputField
                  label="O-GAS Label"
                  value={form.cards.ratesGasLabel}
                  maxLength={48}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesGasLabel: v },
                    }))
                  }
                />
                <InputField
                  label="Bei Override (0 = Live)"
                  type="number"
                  value={form.cards.lpg15OverrideTzs}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: {
                        ...prev.cards,
                        lpg15OverrideTzs: Math.max(0, Math.round(Number(v) || 0)),
                      },
                    }))
                  }
                />
                <InputField
                  label="Agiza Mafuta (SW)"
                  value={form.cards.ratesOrderFuelSw}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesOrderFuelSw: v },
                    }))
                  }
                />
                <InputField
                  label="Order Fuel (EN)"
                  value={form.cards.ratesOrderFuelEn}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesOrderFuelEn: v },
                    }))
                  }
                />
                <InputField
                  label="Agiza Gesi (SW)"
                  value={form.cards.ratesOrderGasSw}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesOrderGasSw: v },
                    }))
                  }
                />
                <InputField
                  label="Order O-GAS (EN)"
                  value={form.cards.ratesOrderGasEn}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, ratesOrderGasEn: v },
                    }))
                  }
                />
              </div>
            </div>

            {/* Account Card */}
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                {lang === 'sw' ? 'Kadi ya Akaunti (Wageni)' : 'Account Card (Guests)'}
              </h4>
              <InputField
                label="Kichwa (SW)"
                value={form.cards.accountTitleSw}
                maxLength={64}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, accountTitleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.cards.accountTitleEn}
                maxLength={64}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, accountTitleEn: v },
                  }))
                }
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    {lang === 'sw' ? 'Faida (SW / EN)' : 'Benefits List (SW / EN)'}
                  </span>
                  {form.cards.accountBulletsSw.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          cards: {
                            ...prev.cards,
                            accountBulletsSw: [...prev.cards.accountBulletsSw, 'Faida mpya'],
                            accountBulletsEn: [...prev.cards.accountBulletsEn, 'New benefit'],
                          },
                        }))
                      }
                      className="text-[11px] font-bold text-[#0B2A6F] dark:text-[#F5B800] cursor-pointer"
                    >
                      + {lang === 'sw' ? 'Ongeza' : 'Add'}
                    </button>
                  )}
                </div>
                {form.cards.accountBulletsSw.map((bSw, i) => (
                  <div key={`ab-${i}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={bSw}
                      maxLength={120}
                      onChange={(e) =>
                        updateDraft((prev) => {
                          const next = [...prev.cards.accountBulletsSw];
                          next[i] = e.target.value;
                          return {
                            ...prev,
                            cards: { ...prev.cards, accountBulletsSw: next },
                          };
                        })
                      }
                      placeholder="SW"
                      className="w-1/2 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                    />
                    <input
                      type="text"
                      value={form.cards.accountBulletsEn[i] || ''}
                      maxLength={120}
                      onChange={(e) =>
                        updateDraft((prev) => {
                          const next = [...prev.cards.accountBulletsEn];
                          next[i] = e.target.value;
                          return {
                            ...prev,
                            cards: { ...prev.cards, accountBulletsEn: next },
                          };
                        })
                      }
                      placeholder="EN"
                      className="w-1/2 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-blue-900 bg-neutral-50 dark:bg-[#091022] text-xs"
                    />
                    {form.cards.accountBulletsSw.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            cards: {
                              ...prev.cards,
                              accountBulletsSw: prev.cards.accountBulletsSw.filter(
                                (_, x) => x !== i
                              ),
                              accountBulletsEn: prev.cards.accountBulletsEn.filter(
                                (_, x) => x !== i
                              ),
                            },
                          }))
                        }
                        className="p-1 text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <InputField
                  label="Kitufe (SW)"
                  value={form.cards.accountCtaSw}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, accountCtaSw: v },
                    }))
                  }
                />
                <InputField
                  label="Button (EN)"
                  value={form.cards.accountCtaEn}
                  maxLength={40}
                  onChange={(v) =>
                    updateDraft((prev) => ({
                      ...prev,
                      cards: { ...prev.cards, accountCtaEn: v },
                    }))
                  }
                />
              </div>
            </div>

            {/* Promotions Card */}
            <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 space-y-2.5">
              <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                {lang === 'sw' ? 'Kadi ya Promosheni & Zawadi' : 'Promotions Card Header'}
              </h4>
              <InputField
                label="Kichwa (SW)"
                value={form.cards.promosTitleSw}
                maxLength={60}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, promosTitleSw: v },
                  }))
                }
              />
              <InputField
                label="Title (EN)"
                value={form.cards.promosTitleEn}
                maxLength={60}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, promosTitleEn: v },
                  }))
                }
              />
              <InputField
                label="Linki ya Rewards (SW)"
                value={form.cards.promosLinkSw}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, promosLinkSw: v },
                  }))
                }
              />
              <InputField
                label="Rewards Link (EN)"
                value={form.cards.promosLinkEn}
                maxLength={40}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    cards: { ...prev.cards, promosLinkEn: v },
                  }))
                }
              />
              <p className="text-[11px] text-neutral-500 pt-1">
                {lang === 'sw'
                  ? 'Kidokezo: Ili kuhariri au kuongeza ofa zenyewe za Promosheni, nenda tab ya "Catalog".'
                  : 'Tip: Edit individual Promotion offers in the Catalog tab.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 7: FOOTER & CONTACT INFO */}
      {section === 'footer' && (
        <div className="rounded-2xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] p-4 sm:p-5 space-y-3">
          <h4 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
            {lang === 'sw'
              ? 'Footer & Mawasiliano ya Kampuni'
              : 'Corporate Footer & Contact Details'}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <InputField
              label={lang === 'sw' ? 'Jina la Kampuni' : 'Company Name'}
              value={form.brand.footerCompany}
              maxLength={80}
              onChange={(v) =>
                updateDraft((prev) => ({
                  ...prev,
                  brand: { ...prev.brand, footerCompany: v },
                }))
              }
            />
            <InputField
              label={lang === 'sw' ? 'Mahali / Mji' : 'Location'}
              value={form.brand.footerLocation}
              maxLength={80}
              onChange={(v) =>
                updateDraft((prev) => ({
                  ...prev,
                  brand: { ...prev.brand, footerLocation: v },
                }))
              }
            />
            <InputField
              label={lang === 'sw' ? 'Namba ya Simu' : 'Phone Number'}
              value={form.brand.footerPhone}
              maxLength={32}
              onChange={(v) =>
                updateDraft((prev) => ({
                  ...prev,
                  brand: { ...prev.brand, footerPhone: v },
                }))
              }
            />
            <InputField
              label={lang === 'sw' ? 'Barua Pepe (Email)' : 'Email Address'}
              type="email"
              value={form.brand.footerEmail}
              maxLength={120}
              onChange={(v) =>
                updateDraft((prev) => ({
                  ...prev,
                  brand: { ...prev.brand, footerEmail: v },
                }))
              }
            />
            <InputField
              label={lang === 'sw' ? 'Kauli Mbiu ya Footer' : 'Footer Tagline'}
              value={form.brand.footerTagline}
              maxLength={100}
              onChange={(v) =>
                updateDraft((prev) => ({
                  ...prev,
                  brand: { ...prev.brand, footerTagline: v },
                }))
              }
            />
            <div className="grid grid-cols-2 gap-2">
              <InputField
                label="Linki Msaada (SW)"
                value={form.brand.footerSupportSw}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, footerSupportSw: v },
                  }))
                }
              />
              <InputField
                label="Support Link (EN)"
                value={form.brand.footerSupportEn}
                maxLength={48}
                onChange={(v) =>
                  updateDraft((prev) => ({
                    ...prev,
                    brand: { ...prev.brand, footerSupportEn: v },
                  }))
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteContentEditorModal({
  open,
  lang,
  siteContent,
  homepageSlides,
  initialSection = 'brand',
  onClose,
}: {
  open: boolean;
  lang: Language;
  siteContent?: Partial<SiteContentConfig> | null;
  homepageSlides?: HomepageSlide[];
  initialSection?: CmsSectionTab;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0B2A6F] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B800]">
              {lang === 'sw' ? 'Admin — Hariri Tovuti Yote' : 'Admin — Edit Everything'}
            </p>
            <h3 className="font-display font-bold text-base sm:text-lg">
              {lang === 'sw'
                ? 'Badilisha Logo, Maandishi, Picha, Bei & Footer'
                : 'Customize Logo, Texts, Photos, Rates & Footer'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <SiteContentManager
            lang={lang}
            siteContent={siteContent}
            homepageSlides={homepageSlides}
            initialSection={initialSection}
          />
        </div>
      </div>
    </div>
  );
}
