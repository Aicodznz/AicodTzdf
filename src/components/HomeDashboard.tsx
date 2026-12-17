import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flame,
  Fuel,
  Gift,
  ImagePlus,
  Link2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Store,
  Target,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type {
  AppRoute,
  GasOrder,
  HomepageSlide,
  Language,
  OilcomUser,
  Product,
  Promotion,
  RewardsAccount,
  Station,
  UserRole,
} from '../types/oilcom';
import {
  DEFAULT_HERO_SLIDES,
  DEFAULT_HERO_TANKER_PHOTO,
  DEFAULT_OGAS_SHOWCASE_PHOTO,
  HomepageSlidesManagerModal,
} from './HomepageSlidesManager';
import { formatTzs } from './OilcomBrand';

interface HomeDashboardProps {
  lang: Language;
  user?: OilcomUser | null;
  effectiveRole: UserRole;
  rewards: RewardsAccount | null;
  orders: GasOrder[];
  promotions: Promotion[];
  products: Product[];
  stations: Station[];
  homepageSlides?: HomepageSlide[];
  adminHomepageSlides?: HomepageSlide[];
  onNavigate: (route: AppRoute) => void;
  onOpenAuth?: () => void;
  onRequestEmergencyFuel?: () => void;
}

function cleanDisplayTitle(raw: string): string {
  return raw.replace(/\s*\(demo\)/gi, '').trim();
}

export function HomeDashboard({
  lang,
  user,
  effectiveRole,
  rewards,
  orders,
  promotions,
  products,
  homepageSlides = [],
  adminHomepageSlides,
  onNavigate,
  onOpenAuth,
  onRequestEmergencyFuel,
}: HomeDashboardProps) {
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [slidesModalOpen, setSlidesModalOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [headlineBeat, setHeadlineBeat] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeadlineBeat((prev) => (prev + 1) % 6);
    }, 3600);
    return () => window.clearInterval(timer);
  }, []);

  const heroHeadline = useMemo(() => {
    const items =
      lang === 'sw'
        ? [
            {
              style: 'rise' as const,
              line1: 'Nishati Bora,',
              line2: 'Maisha Bora',
              sub: 'Mafuta safi, mitungi ya O-GAS nyumbani, na vituo vya kisasa karibu nawe kote Tanzania.',
            },
            {
              style: 'curtain' as const,
              line1: 'Mafuta Safi,',
              line2: 'Kila Safari',
              sub: 'Lipia Petroli au Dizeli kwa vocha za QR za papo hapo na huduma za dharura saa 24.',
            },
            {
              style: 'words' as const,
              line1: 'O-GAS Safi,',
              line2: 'Hadi Mlangoni',
              sub: 'Agiza mitungi ya O-GAS 6kg, 15kg au 38kg na ufuatilie usafirishaji mubashara.',
            },
            {
              style: 'flip' as const,
              line1: 'Skani QR,',
              line2: 'Lipa Haraka',
              sub: 'Skani QR kituoni upokee USSD Push ya M-Pesa, Airtel Money au Mixx by Yas papo hapo.',
            },
            {
              style: 'split' as const,
              line1: 'Pata Zawadi,',
              line2: 'Kila Ununuzi',
              sub: 'Kusanya pointi kila unapojaza mafuta au kununua gesi na ubadilishe kuwa vocha.',
            },
            {
              style: 'zoom' as const,
              line1: 'Huduma Bora,',
              line2: 'Kote Tanzania',
              sub: 'Mtandao mpana wa vituo vya kisasa vya OILCOM na mawakala wa O-GAS karibu nawe.',
            },
          ]
        : [
            {
              style: 'rise' as const,
              line1: 'Better Energy,',
              line2: 'Better Life',
              sub: 'Clean automotive fuels, doorstep O-GAS cylinders, and modern service stations across Tanzania.',
            },
            {
              style: 'curtain' as const,
              line1: 'Clean Fuel,',
              line2: 'Smart Refills',
              sub: 'Prepay Petrol or Diesel with instant QR vouchers and 24/7 roadside assistance.',
            },
            {
              style: 'words' as const,
              line1: 'O-GAS Pure,',
              line2: 'Delivered Fast',
              sub: 'Order 6kg, 15kg, or 38kg O-GAS cylinders and track live dispatch to your doorstep.',
            },
            {
              style: 'flip' as const,
              line1: 'Scan & Pay,',
              line2: 'Instant USSD',
              sub: 'Scan station QR to confirm with M-Pesa, Airtel Money & Mixx by Yas in seconds.',
            },
            {
              style: 'split' as const,
              line1: 'Earn Rewards,',
              line2: 'Every Litre',
              sub: 'Collect loyalty points on every fuel or O-GAS purchase and redeem instant vouchers.',
            },
            {
              style: 'zoom' as const,
              line1: 'Modern Stations,',
              line2: 'Always Near',
              sub: 'Find trusted OILCOM forecourts, real-time fuel availability, and turn-by-turn routes.',
            },
          ];
    return items[headlineBeat % items.length];
  }, [lang, headlineBeat]);

  const heroSlides = useMemo(() => {
    const active = [...homepageSlides]
      .filter((s) => s.active && Boolean(s.imageUrl))
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.id.localeCompare(b.id);
      });
    if (active.length > 0) return active;
    return DEFAULT_HERO_SLIDES.map((s) =>
      lang === 'en'
        ? {
            ...s,
            title:
              s.id === 'default-station'
                ? 'OILCOM Tanzania Service Stations'
                : s.id === 'default-tanker'
                  ? 'Nationwide Energy Logistics'
                  : 'O-GAS — Clean Cooking Gas',
            caption:
              s.id === 'default-station'
                ? 'Super Petrol · Diesel · 24/7 Modern Forecourts'
                : s.id === 'default-tanker'
                  ? 'Certified Fuels · Safe Fleet Delivery'
                  : '6kg · 15kg · 38kg Home & Commercial Delivery',
          }
        : s
    );
  }, [homepageSlides, lang]);

  useEffect(() => {
    if (slideIndex >= heroSlides.length) {
      setSlideIndex(0);
    }
  }, [heroSlides.length, slideIndex]);

  useEffect(() => {
    if (heroSlides.length <= 1 || slidesModalOpen) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, slidesModalOpen]);

  const activeSlide = heroSlides[slideIndex % heroSlides.length] || heroSlides[0];
  const heroImgFailed = Boolean(activeSlide && failedUrls[activeSlide.imageUrl]);

  const isGuest = !user;
  const firstName = user?.fullName.split(' ')[0] || (lang === 'sw' ? 'Mgeni' : 'Guest');
  const points = rewards?.pointsBalance ?? 0;
  const activeOrder = orders.find(
    (o) => !['delivered', 'cancelled'].includes(o.status)
  );

  // Pull live catalog rates directly from Firestore products
  const livePricing = useMemo(() => {
    const findPrice = (matcher: RegExp, fallback: number) => {
      const match = products.find(
        (p) =>
          p.active &&
          (matcher.test(p.nameEn) || matcher.test(p.nameSw) || matcher.test(p.sku || ''))
      );
      return match ? match.priceTzs : fallback;
    };
    return {
      petrol: findPrice(/petrol|super/i, 3150),
      diesel: findPrice(/diesel/i, 3040),
      lpg15: findPrice(/15\s*kg|lpg.*15/i, 52000),
    };
  }, [products]);

  const quickDockItems: {
    route: AppRoute;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      route: 'fuel',
      title: lang === 'sw' ? 'Nunua Mafuta' : 'Buy Fuel',
      subtitle: lang === 'sw' ? 'Petrol, Diesel & Vocha' : 'Petrol, Diesel & Vouchers',
      icon: <Fuel className="w-4 h-4 sm:w-5 sm:h-5 text-white" />,
    },
    {
      route: 'gas',
      title: lang === 'sw' ? 'O-GAS Nyumbani' : 'O-GAS Delivery',
      subtitle: lang === 'sw' ? 'Mitungi 6kg, 15kg & 38kg' : '6kg, 15kg & 38kg Cylinders',
      icon: <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-white" />,
    },
    {
      route: 'orders',
      title: lang === 'sw' ? 'Fuatilia Oda' : 'Track Orders',
      subtitle: activeOrder
        ? `${activeOrder.orderNumber} · ${activeOrder.status}`
        : lang === 'sw'
          ? 'Usafirishaji Mubashara'
          : 'Live Delivery Status',
      icon: <Truck className="w-4 h-4 sm:w-5 sm:h-5 text-white" />,
    },
    {
      route: effectiveRole === 'admin' ? 'admin' : 'rewards',
      title:
        effectiveRole === 'admin'
          ? lang === 'sw'
            ? 'Usimamizi Mkuu'
            : 'Admin Console'
          : lang === 'sw'
            ? 'Zawadi & Pointi'
            : 'Rewards & Points',
      subtitle:
        effectiveRole === 'admin'
          ? lang === 'sw'
            ? 'Kituo cha Utawala'
            : 'System Operations'
          : isGuest
            ? lang === 'sw'
              ? 'Kusanya Pointi Kila Safari'
              : 'Earn Member Points'
            : `${points.toLocaleString('en-US')} ${lang === 'sw' ? 'pointi' : 'pts'} · ${rewards?.tier || 'Bronze'}`,
      icon:
        effectiveRole === 'admin' ? (
          <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        ) : (
          <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        ),
    },
  ];

  const allRoleExtras: {
    route: AppRoute;
    title: string;
    desc: string;
    icon: React.ReactNode;
    roles: UserRole[];
  }[] = [
    {
      route: 'business',
      title: t(lang, 'navBusiness'),
      desc: t(lang, 'businessDesc'),
      icon: <Briefcase className="w-5 h-5 text-[#0B2A6F] dark:text-blue-300" />,
      roles: ['business', 'admin'],
    },
    {
      route: 'agent',
      title: t(lang, 'navAgent'),
      desc:
        lang === 'sw'
          ? 'Dhibiti hisa za mitungi, oda za wateja na mauzo.'
          : 'Manage cylinder stock, incoming orders & sales.',
      icon: <Store className="w-5 h-5 text-[#D99B00] dark:text-[#F5B800]" />,
      roles: ['agent', 'admin'],
    },
    {
      route: 'pump_attendant',
      title: t(lang, 'navPumpAttendant'),
      desc:
        lang === 'sw'
          ? 'Hudumia wateja wa pampu, vocha za mafuta na dharura barabarani.'
          : 'Serve forecourt customers, verify fuel vouchers & dispatch emergency fuel.',
      icon: <Fuel className="w-5 h-5 text-[#D92027] dark:text-red-400" />,
      roles: ['pump_attendant', 'admin'],
    },
    {
      route: 'admin',
      title: t(lang, 'navAdmin'),
      desc:
        lang === 'sw'
          ? 'Usimamizi mkuu, ripoti, bei na vituo.'
          : 'Central console, approvals, pricing & audit logs.',
      icon: <ShieldCheck className="w-5 h-5 text-[#D92027] dark:text-red-400" />,
      roles: ['admin'],
    },
  ];
  const roleExtras = allRoleExtras.filter((x) =>
    x.roles.includes(effectiveRole)
  );

  return (
    <div className="w-full min-h-full flex flex-col bg-[#EEF3FA] dark:bg-[#060B18]">
      {/* SECTION 1: Hero Showcase & 4-Tile Quick Access Dock */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#06247A] via-[#0F49CC] to-[#082A8C] text-white">
        {/* Refined Sculpted Curved Swoop (Mobile) */}
        <svg
          viewBox="0 0 390 32"
          preserveAspectRatio="none"
          aria-hidden="true"
          className={`sm:hidden pointer-events-none absolute -top-px inset-x-0 w-full h-[26px] z-20 drop-shadow-[0_4px_10px_rgba(3,14,52,0.22)] ${
            isGuest
              ? 'text-white dark:text-[#0B1326]'
              : 'text-[#0B2A6F]'
          }`}
        >
          <path
            d="M0,0 L390,0 L390,3 C295,3 235,5 178,17 C132,27 88,30 42,27 C20,25 8,21 0,17 Z"
            fill="currentColor"
          />
          <path
            d="M0,17 C8,21 20,25 42,27 C88,30 132,27 178,17 C235,5 295,3 390,3"
            fill="none"
            stroke="#D92027"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M0,19.2 C10,23 22,26.8 42,28.8 C88,31.6 132,28.8 178,18.8 C235,6.8 295,4.8 390,4.8"
            fill="none"
            stroke="#F5B800"
            strokeWidth="1.75"
            strokeOpacity="0.95"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Refined Sculpted Curved Swoop (Tablet / Desktop) */}
        <svg
          viewBox="0 0 1440 46"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="hidden sm:block pointer-events-none absolute -top-px inset-x-0 w-full h-[34px] lg:h-[40px] z-20 text-white dark:text-[#0B1326] drop-shadow-[0_6px_14px_rgba(3,14,52,0.2)]"
        >
          <path
            d="M0,0 L1440,0 L1440,2 C1060,2 680,3 460,18 C320,28 220,42 124,41 C64,40 24,31 0,22 Z"
            fill="currentColor"
          />
          <path
            d="M0,22 C24,31 64,40 124,41 C220,42 320,28 460,18 C680,3 1060,2 1440,2"
            fill="none"
            stroke="#D92027"
            strokeWidth="3.5"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M0,24.8 C24,33.8 64,42.5 124,43.5 C220,44.5 320,30.5 460,20.5 C680,5.5 1060,4.2 1440,4.2"
            fill="none"
            stroke="#F5B800"
            strokeWidth="2"
            strokeOpacity="0.95"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Desktop / Tablet Hero Photo Layer */}
        {activeSlide && !heroImgFailed && (
          <div className="hidden sm:block absolute inset-0 lg:left-[26%] overflow-hidden pointer-events-none lg:[mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,0.55)_22%,black_45%)]">
            <img
              key={activeSlide.id}
              src={activeSlide.imageUrl}
              alt={
                activeSlide.title ||
                'OILCOM Fuel Station and Tanker Fleet — Energy for a Better Tomorrow'
              }
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedUrls((prev) => ({ ...prev, [activeSlide.imageUrl]: true }))
              }
              className="w-full h-full object-cover object-center brightness-105 contrast-105 saturate-110 transition-opacity duration-500"
            />
            <div className="hidden sm:block lg:hidden absolute inset-0 bg-gradient-to-r from-[#06206C]/90 via-[#0B37A8]/65 to-[#082470]/45" />
          </div>
        )}

        {/* Bottom Scrim Behind Dock */}
        <div
          className="hidden sm:block absolute inset-x-0 bottom-0 h-28 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(6,26,84,0) 0%, rgba(5,21,70,0.68) 70%, rgba(5,19,62,0.92) 100%)',
          }}
        />

        {/* Hero Inner Content Container */}
        <div className="relative z-10 w-full px-3.5 sm:px-6 lg:px-10 pt-8 sm:pt-10 lg:pt-11 pb-4 sm:pb-5 flex flex-col justify-between gap-4 sm:gap-5 sm:min-h-[420px] lg:min-h-[452px]">
          {/* Signed-In Profile Badge + Slideshow Arrows + Admin Media Control */}
          {(!isGuest || heroSlides.length > 1 || effectiveRole === 'admin') && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!isGuest ? (
                <div className="flex items-center gap-2.5 bg-[#061D5C]/80 backdrop-blur-md border border-white/20 rounded-xl px-3 py-1.5">
                  {user?.photoUrl ? (
                    <img
                      src={user.photoUrl}
                      alt={user.fullName}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-lg object-cover border border-[#F5B800]/75 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-[#F5B800] text-[#071A4A] font-display font-extrabold text-xs flex items-center justify-center shrink-0">
                      {firstName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {t(lang, 'helloCustomer')}, {firstName}
                    </p>
                    <p className="text-[11px] text-[#F5B800] font-mono-num truncate">
                      {rewards?.customerCode || 'OILCOM'} · {points.toLocaleString('en-US')} pts · {rewards?.tier || 'Bronze'}
                    </p>
                  </div>
                </div>
              ) : (
                <div aria-hidden="true" className="hidden sm:block h-4" />
              )}

              <div className="flex items-center gap-2 ml-auto">
                {heroSlides.length > 1 && (
                  <div className="hidden sm:flex items-center gap-1.5 bg-[#061A4D]/75 backdrop-blur-md border border-white/25 rounded-full px-2.5 py-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSlideIndex(
                          (prev) => (prev - 1 + heroSlides.length) % heroSlides.length
                        )
                      }
                      aria-label="Previous photo"
                      className="p-0.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex items-center gap-1 px-1">
                      {heroSlides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSlideIndex(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === slideIndex % heroSlides.length
                              ? 'w-4 bg-[#F5B800]'
                              : 'w-1.5 bg-white/45 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSlideIndex((prev) => (prev + 1) % heroSlides.length)
                      }
                      aria-label="Next photo"
                      className="p-0.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {effectiveRole === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setSlidesModalOpen(true)}
                    className="px-3.5 py-1.5 rounded-full bg-[#F5B800] hover:bg-[#e5aa00] text-[#071A4A] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'sw' ? 'Weka Picha / Linki' : 'Upload / Link Photo'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Editorial Block (Single Clean Brand Eyebrow + Animated Headline + Primary Actions) */}
          <div className="max-w-xl space-y-3 my-auto lg:pl-1">
            <div className="space-y-1.5">
              <p className="text-[10.5px] sm:text-xs font-extrabold uppercase tracking-[0.1em] sm:tracking-[0.14em] text-[#FFD028] whitespace-nowrap truncate">
                OILCOM TANZANIA · ENERGY FOR A BETTER TOMORROW
              </p>
              <div className="h-[2px] w-32 rounded-full bg-gradient-to-r from-[#D92027] via-[#F5B800] to-transparent hero-bar-sweep" />
            </div>

            <div className="space-y-2">
              <h1
                key={`headline-${headlineBeat}-${lang}`}
                className="font-display font-extrabold tracking-[-0.02em] leading-[1.12] text-white drop-shadow-[0_4px_14px_rgba(3,14,52,0.45)] min-h-[4.35rem] sm:min-h-[5.75rem] lg:min-h-[7rem] flex flex-col justify-center overflow-visible"
                style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3.25rem)' }}
              >
                {heroHeadline.style === 'rise' && (
                  <>
                    <span className="hero-anim-rise block">{heroHeadline.line1}</span>
                    <span
                      className="hero-anim-rise italic hero-gold-shimmer block"
                      style={{ animationDelay: '90ms' }}
                    >
                      {heroHeadline.line2}
                    </span>
                  </>
                )}
                {heroHeadline.style === 'curtain' && (
                  <>
                    <span className="hero-anim-curtain block">{heroHeadline.line1}</span>
                    <span
                      className="hero-anim-curtain italic hero-gold-shimmer block"
                      style={{ animationDelay: '130ms' }}
                    >
                      {heroHeadline.line2}
                    </span>
                  </>
                )}
                {heroHeadline.style === 'split' && (
                  <>
                    <span className="hero-anim-slide-left block">
                      {heroHeadline.line1}
                    </span>
                    <span className="hero-anim-slide-right italic hero-gold-shimmer block">
                      {heroHeadline.line2}
                    </span>
                  </>
                )}
                {heroHeadline.style === 'words' && (
                  <>
                    <span className="block">
                      {heroHeadline.line1.split(' ').map((word, wIdx) => (
                        <span
                          key={`l1-${wIdx}`}
                          className="hero-anim-word mr-2.5 last:mr-0"
                          style={{ animationDelay: `${wIdx * 85}ms` }}
                        >
                          {word}
                        </span>
                      ))}
                    </span>
                    <span className="block">
                      {heroHeadline.line2.split(' ').map((word, wIdx) => (
                        <span
                          key={`l2-${wIdx}`}
                          className="hero-anim-word italic hero-gold-shimmer mr-1.5 last:mr-0"
                          style={{ animationDelay: `${(wIdx + 2) * 85}ms` }}
                        >
                          {word}
                        </span>
                      ))}
                    </span>
                  </>
                )}
                {heroHeadline.style === 'flip' && (
                  <>
                    <span className="hero-anim-flip block">{heroHeadline.line1}</span>
                    <span
                      className="hero-anim-flip italic hero-gold-shimmer block"
                      style={{ animationDelay: '120ms' }}
                    >
                      {heroHeadline.line2}
                    </span>
                  </>
                )}
                {heroHeadline.style === 'zoom' && (
                  <>
                    <span className="hero-anim-zoom block">{heroHeadline.line1}</span>
                    <span
                      className="hero-anim-zoom italic hero-gold-shimmer block"
                      style={{ animationDelay: '120ms' }}
                    >
                      {heroHeadline.line2}
                    </span>
                  </>
                )}
              </h1>

              <p
                key={`sub-${headlineBeat}-${lang}`}
                className="text-xs sm:text-[15px] text-blue-50/90 max-w-md leading-relaxed min-h-[2.6rem] sm:min-h-[3rem] hero-subtitle-fade"
              >
                {heroHeadline.sub}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('gas')}
                className="min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 rounded-full bg-[#D92027] hover:bg-[#b81b21] border border-white/20 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_6px_18px_rgba(217,32,39,0.4)]"
              >
                <Flame className="w-4 h-4 text-white shrink-0" />
                <span>{lang === 'sw' ? 'Agiza O-GAS' : 'Order O-GAS'}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('stations')}
                className="min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 rounded-full bg-[#072166]/75 hover:bg-[#0B2A6F] backdrop-blur-sm border border-white/60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-md"
              >
                <MapPin className="w-4 h-4 text-[#FFD028] shrink-0" />
                <span>{lang === 'sw' ? 'Tazama Vituo' : 'Find Stations'}</span>
              </button>
            </div>
          </div>

          {/* Mobile 2:1 Showcase Photo Frame */}
          {activeSlide && (!heroImgFailed || effectiveRole === 'admin') && (
            <div className="sm:hidden relative rounded-2xl overflow-hidden border border-white/25 shadow-xl aspect-[2/1] bg-[#061A4D]">
              {!heroImgFailed ? (
                <img
                  key={`mobile-${activeSlide.id}`}
                  src={activeSlide.imageUrl}
                  alt={
                    activeSlide.title ||
                    'OILCOM Fuel Station and Tanker Fleet — Energy for a Better Tomorrow'
                  }
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedUrls((prev) => ({ ...prev, [activeSlide.imageUrl]: true }))
                  }
                  className="w-full h-full object-cover object-center brightness-105 contrast-105 saturate-110"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setSlidesModalOpen(true)}
                  className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center text-white/90 cursor-pointer"
                >
                  <ImagePlus className="w-6 h-6 text-[#F5B800]" />
                  <span className="text-xs font-bold">
                    {lang === 'sw'
                      ? 'Picha haikufunguka — Bonyeza kuweka picha au linki'
                      : 'Image failed to load — Tap to upload or paste link'}
                  </span>
                </button>
              )}

              {effectiveRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => setSlidesModalOpen(true)}
                  className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1.5 rounded-full bg-[#061A4D]/88 hover:bg-[#0B2A6F] backdrop-blur-md border border-[#F5B800]/75 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <Upload className="w-3 h-3 text-[#F5B800]" />
                  <Link2 className="w-3 h-3 text-[#F5B800]" />
                  <span>{lang === 'sw' ? 'Pakia / Linki' : 'Upload / Link'}</span>
                </button>
              )}

              {heroSlides.length > 1 && (
                <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-[#061A4D]/80 backdrop-blur-md border border-white/25 rounded-full px-2 py-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex(
                        (prev) => (prev - 1 + heroSlides.length) % heroSlides.length
                      )
                    }
                    aria-label="Previous photo"
                    className="p-0.5 text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-mono-num font-bold text-[#FFD028] px-1">
                    {(slideIndex % heroSlides.length) + 1}/{heroSlides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex((prev) => (prev + 1) % heroSlides.length)
                    }
                    aria-label="Next photo"
                    className="p-0.5 text-white cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Streamlined 4-Tile Quick Access Dock */}
          <div className="rounded-2xl bg-[#07236A]/85 backdrop-blur-md border border-white/20 p-1.5 sm:p-2 shadow-[0_14px_34px_rgba(3,12,48,0.42)]">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
              {quickDockItems.map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="group rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 hover:border-[#FFD028]/75 active:scale-[0.98] transition-all cursor-pointer flex items-center text-left px-3 py-2.5 min-h-[60px] sm:min-h-0 gap-2.5"
                >
                  <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 border border-white/25 shadow-sm bg-[#D92027]">
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold text-[12px] sm:text-[13px] text-white group-hover:text-[#FFD028] leading-tight truncate">
                      {item.title}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-blue-100/85 mt-0.5 leading-tight truncate tabular-nums">
                      {item.subtitle}
                    </p>
                  </div>
                  <ChevronRight className="hidden sm:block w-4 h-4 text-blue-100/75 group-hover:text-[#FFD028] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Kuhusu OILCOM + Cohesive Corporate Pillars */}
      <section
        id="kuhusu-oilcom"
        className="px-3.5 sm:px-6 lg:px-10 pt-5 pb-3"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          {/* Left 5 cols: Kuhusu OILCOM Feature Card */}
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 shadow-xs overflow-hidden grid grid-cols-1 sm:grid-cols-12">
            <div className="sm:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#D92027] dark:text-[#F5B800]">
                  {lang === 'sw' ? 'Kuhusu OILCOM' : 'About OILCOM'}
                </p>
                <p className="text-xs sm:text-[13px] text-neutral-700 dark:text-neutral-200 leading-relaxed">
                  {lang === 'sw'
                    ? 'OILCOM ni kampuni inayoongoza katika sekta ya nishati Tanzania — tukitoa mafuta ya hali ya juu, mitungi ya O-GAS na huduma za haraka 24/7.'
                    : 'OILCOM is a leading energy enterprise across Tanzania — delivering clean fuels, O-GAS cylinders, and reliable 24/7 service.'}
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setAboutModalOpen(true)}
                  className="min-h-[40px] sm:min-h-0 px-4 py-2 rounded-full bg-[#0B2A6F] hover:bg-[#081F54] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <span>{lang === 'sw' ? 'Soma Zaidi' : 'Read More'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="sm:col-span-5 relative aspect-[16/9] sm:aspect-auto sm:min-h-full overflow-hidden border-t sm:border-t-0 sm:border-l border-neutral-100 dark:border-blue-950">
              <img
                src={
                  (heroSlides.length > 1 ? heroSlides[1].imageUrl : activeSlide?.imageUrl) ||
                  DEFAULT_HERO_TANKER_PHOTO ||
                  DEFAULT_OGAS_SHOWCASE_PHOTO
                }
                alt="OILCOM Tanzania Depot & Logistics"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover brightness-105 saturate-105"
              />
            </div>
          </div>

          {/* Right 7 cols: Unified Corporate Pillars (Dhamira, Maono, Thamani) */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Dhamira Yetu */}
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 border-t-[3px] border-t-[#0B2A6F] dark:border-t-[#3B82F6] p-4 sm:p-5 flex flex-col justify-start gap-2.5 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B2A6F] text-[#F5B800] flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                  {lang === 'sw' ? 'Dhamira Yetu' : 'Our Mission'}
                </h3>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {lang === 'sw'
                  ? 'Kutoa nishati bora kwa wote, kwa ubora, usalama na huduma ya hali ya juu.'
                  : 'Delivering quality energy for all through operational safety and reliable service.'}
              </p>
            </div>

            {/* Maono Yetu */}
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 border-t-[3px] border-t-[#D92027] p-4 sm:p-5 flex flex-col justify-start gap-2.5 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#D92027] text-white flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                  {lang === 'sw' ? 'Maono Yetu' : 'Our Vision'}
                </h3>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {lang === 'sw'
                  ? 'Kuwa kampuni bora na yenye kuaminika zaidi ya nishati Afrika Mashariki.'
                  : 'To be East Africa’s leading and most trusted energy brand.'}
              </p>
            </div>

            {/* Thamani Zetu */}
            <div className="rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 border-t-[3px] border-t-[#F5B800] p-4 sm:p-5 flex flex-col justify-start gap-2.5 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F5B800] text-[#071A4A] flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-white">
                  {lang === 'sw' ? 'Thamani Zetu' : 'Our Values'}
                </h3>
              </div>
              <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-3 gap-y-1.5 text-xs text-neutral-700 dark:text-neutral-200">
                {(lang === 'sw'
                  ? ['Uaminifu', 'Ubora', 'Ushirikiano', 'Huduma Bora']
                  : ['Integrity', 'Quality', 'Teamwork', 'Excellence']
                ).map((val) => (
                  <li key={val} className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#D92027] dark:text-[#F5B800] shrink-0" />
                    <span className="truncate">{val}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Single Focused Emergency Fuel Delivery Callout (Customers & Admin) */}
      {(effectiveRole === 'customer' || effectiveRole === 'admin') && (
        <section className="px-3.5 sm:px-6 lg:px-10 py-1.5">
          <div className="rounded-2xl bg-gradient-to-r from-[#9E141A] via-[#D92027] to-[#B0161C] text-white px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-[#FFD028]" />
              </span>
              <div className="min-w-0">
                <p className="font-display font-bold text-xs sm:text-sm text-white leading-snug">
                  {lang === 'sw'
                    ? 'Umeishiwa Mafuta Barabarani? Omba Emergency Fuel Delivery'
                    : 'Stranded Without Fuel? Request Emergency Fuel Delivery'}
                </p>
                <p className="text-[11px] text-red-100/90 leading-snug mt-0.5 sm:truncate">
                  {lang === 'sw'
                    ? 'Tuma GPS yako na namba ya gari — mhudumu wa kituo cha OILCOM atakuletea mafuta haraka.'
                    : 'Share your GPS pin & vehicle plate — the nearest OILCOM station pump attendant dispatches fast.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onRequestEmergencyFuel
                  ? onRequestEmergencyFuel()
                  : onNavigate('fuel')
              }
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-full bg-[#FFD028] hover:bg-[#f2c31d] text-[#071A4A] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer shadow-xs transition-colors"
            >
              <span>
                {lang === 'sw' ? 'Agiza Dharura Sasa' : 'Request Emergency Fuel'}
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Active Order Live Alert (Only when signed-in user has an in-flight order) */}
      {activeOrder && (
        <div className="px-3.5 sm:px-6 lg:px-10 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="w-full text-left rounded-2xl bg-white dark:bg-[#0E172E] border border-[#F5B800] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-amber-50/40 dark:hover:bg-blue-950/60 transition-colors cursor-pointer shadow-xs"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#0B2A6F] text-[#F5B800] flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800] uppercase">
                  <span>{lang === 'sw' ? 'Oda Inayoendelea' : 'Active Order'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeOrder.orderNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeOrder.status}</span>
                </div>
                <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate mt-0.5">
                  {activeOrder.itemsSummary}
                </p>
              </div>
            </div>
            <span className="px-4 py-2 rounded-full bg-[#0B2A6F] text-[#F5B800] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <span>{lang === 'sw' ? 'Fuatilia' : 'Track'}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* Role-Specific Operations Bar (Admin / Business / Agent / Attendant) */}
      {roleExtras.length > 0 && (
        <div className="px-3.5 sm:px-6 lg:px-10 pt-2">
          <div className="rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-3 gap-0 divide-y md:divide-y-0 md:divide-x divide-neutral-200 dark:divide-blue-950 border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] shadow-xs">
            {roleExtras.map((extra) => (
              <button
                key={extra.route}
                type="button"
                onClick={() => onNavigate(extra.route)}
                className="text-left px-4 sm:px-5 py-3.5 hover:bg-neutral-50 dark:hover:bg-blue-950/35 transition-colors cursor-pointer flex items-center gap-3.5"
              >
                <div className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
                  {extra.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-sm text-neutral-900 dark:text-white truncate">
                    {extra.title}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                    {extra.desc}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 4: Live Catalog Rates, Account Benefits / Orders & Promotions */}
      <section id="bei-na-ofa" className="px-3.5 sm:px-6 lg:px-10 py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          {/* Card 1: Clean Live Catalog Pricing (Zero Nested Sub-Cards) */}
          <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            <div>
              <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white mb-2.5">
                {lang === 'sw' ? 'Bei Elekezi za Sasa' : 'Current Catalog Rates'}
              </h3>
              <div className="divide-y divide-neutral-100 dark:divide-blue-950 text-xs sm:text-sm">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-neutral-600 dark:text-neutral-300">
                    Petrol (Unleaded)
                  </span>
                  <span className="font-mono-num font-bold text-neutral-900 dark:text-white tabular-nums">
                    {formatTzs(livePricing.petrol)}/L
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-neutral-600 dark:text-neutral-300">
                    Diesel (AGO)
                  </span>
                  <span className="font-mono-num font-bold text-neutral-900 dark:text-white tabular-nums">
                    {formatTzs(livePricing.diesel)}/L
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-neutral-600 dark:text-neutral-300">
                    O-GAS 15kg
                  </span>
                  <span className="font-mono-num font-bold text-[#D92027] dark:text-[#F5B800] tabular-nums">
                    {formatTzs(livePricing.lpg15)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-neutral-100 dark:border-blue-950 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('fuel')}
                className="text-xs font-bold text-[#0B2A6F] dark:text-[#F5B800] hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <span>{lang === 'sw' ? 'Agiza Mafuta' : 'Order Fuel'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('gas')}
                className="px-3.5 py-1.5 rounded-full bg-[#D92027] hover:bg-[#b81b21] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {lang === 'sw' ? 'Agiza O-GAS (6kg–38kg)' : 'Order O-GAS'}
              </button>
            </div>
          </div>

          {/* Card 2: Account Value Summary (Guest) or Recent Orders (Signed In) */}
          <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs">
            {isGuest ? (
              <>
                <div className="space-y-2.5">
                  <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white leading-snug">
                    {lang === 'sw'
                      ? 'Akaunti ya Mteja na Biashara'
                      : 'Customer & Business Account'}
                  </h3>
                  <ul className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#0B2A6F] dark:text-[#F5B800] shrink-0" />
                      <span>
                        {lang === 'sw'
                          ? 'Agiza mitungi ya O-GAS ikufikie nyumbani'
                          : 'Order doorstep O-GAS cylinder delivery'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#0B2A6F] dark:text-[#F5B800] shrink-0" />
                      <span>
                        {lang === 'sw'
                          ? 'Nunua vocha za mafuta & pakua risiti za PDF'
                          : 'Buy digital fuel vouchers & download receipts'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#0B2A6F] dark:text-[#F5B800] shrink-0" />
                      <span>
                        {lang === 'sw'
                          ? 'Kusanya pointi za OILCOM Rewards kwa kila ununuzi'
                          : 'Earn OILCOM Rewards points on every purchase'}
                      </span>
                    </li>
                  </ul>
                </div>
                {onOpenAuth && (
                  <div className="pt-2.5 border-t border-neutral-100 dark:border-blue-950">
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="w-full sm:w-auto px-4 py-2 rounded-full bg-[#0B2A6F] hover:bg-[#092259] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      {lang === 'sw' ? 'Fungua Akaunti Bure' : 'Create Free Account'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white">
                    {lang === 'sw' ? 'Oda za Hivi Karibuni' : 'Recent Orders'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('orders')}
                    className="text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] hover:underline cursor-pointer"
                  >
                    {lang === 'sw' ? 'Zote' : 'View All'}
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="py-4 text-center space-y-2.5">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {lang === 'sw'
                        ? 'Bado hujafanya oda yoyote.'
                        : 'No orders placed yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('gas')}
                      className="px-4 py-2 rounded-full bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer"
                    >
                      {lang === 'sw' ? 'Agiza Gesi Sasa' : 'Order Gas Now'}
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-100 dark:divide-blue-950">
                    {orders.slice(0, 3).map((ord) => (
                      <div
                        key={ord.id}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white truncate">
                            {ord.orderNumber} · {ord.itemsSummary}
                          </p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                            {ord.status.toUpperCase()} · {ord.paymentStatus}
                          </p>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-neutral-900 dark:text-white shrink-0">
                          {formatTzs(ord.totalTzs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 3: Promotions & Rewards (Clean Divider Rows, No Nested Boxes, Zero Demo Labels) */}
          <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 flex flex-col justify-start gap-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white">
                {lang === 'sw' ? 'Promosheni & Rewards' : 'Promotions & Rewards'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('rewards')}
                className="text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] hover:underline cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'viewRewards')}
              </button>
            </div>
            {promotions.length > 0 ? (
              <div className="divide-y divide-neutral-100 dark:divide-blue-950">
                {promotions.slice(0, 2).map((promo) => (
                  <div key={promo.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-xs sm:text-[13px] text-neutral-900 dark:text-white leading-snug">
                        {cleanDisplayTitle(lang === 'sw' ? promo.titleSw : promo.titleEn)}
                      </p>
                      <span className="font-mono-num text-[11px] font-bold text-[#0B2A6F] dark:text-[#F5B800] shrink-0 tabular-nums">
                        {promo.pointsMultiplier}x pts
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {lang === 'sw' ? promo.descriptionSw : promo.descriptionEn}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {lang === 'sw'
                  ? 'Endelea kukusanya pointi kwa kila ununuzi wa mafuta au gesi.'
                  : 'Continue earning points on every fuel or LPG purchase.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 5: Quiet Corporate Footer */}
      <footer
        id="mawasiliano"
        className="mt-auto bg-[#071A4A] text-blue-100/90 border-t border-white/15 px-4 sm:px-6 lg:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-x-4 sm:gap-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-bold text-white text-sm sm:text-xs">
              OILCOM Tanzania Ltd
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#F5B800] shrink-0" />
              Dar es Salaam, Tanzania
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <a
              href="tel:+255736123456"
              className="inline-flex items-center gap-1 hover:text-[#F5B800]"
            >
              <Phone className="w-3.5 h-3.5 text-[#F5B800] shrink-0" />
              +255 736 123 456
            </a>
            <a
              href="mailto:info@oilcom.co.tz"
              className="inline-flex items-center gap-1 hover:text-[#F5B800]"
            >
              <Mail className="w-3.5 h-3.5 text-[#F5B800] shrink-0" />
              info@oilcom.co.tz
            </a>
          </div>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t border-white/10 sm:border-t-0">
          <span className="text-[11px] text-blue-200/70 sm:hidden">
            Energy for a Better Tomorrow
          </span>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="font-semibold text-[#F5B800] hover:underline cursor-pointer"
          >
            {lang === 'sw' ? 'Msaada & Mawasiliano' : 'Support & Contact'}
          </button>
        </div>
      </footer>

      {/* About OILCOM Interactive Modal */}
      {aboutModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAboutModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B2A6F] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#F5B800]">
                  Energy for a Better Tomorrow
                </p>
                <h3 className="font-display font-bold text-lg">
                  {lang === 'sw' ? 'Kuhusu OILCOM Tanzania' : 'About OILCOM Tanzania'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAboutModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-sm text-neutral-700 dark:text-neutral-200 leading-relaxed">
              <p>
                {lang === 'sw'
                  ? 'OILCOM Tanzania Limited inaendesha mtandao mpana wa vituo vya mafuta, vituo vya ujazaji na usambazaji wa gesi ya kupikia (O-GAS LPG), vilainishi na usafirishaji wa nishati kote nchini.'
                  : 'OILCOM Tanzania Limited operates a nationwide network of retail fuel stations, O-GAS cylinder distribution hubs, lubricants supply, and industrial fleet refueling solutions across Tanzania.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-blue-950/40 border border-neutral-200 dark:border-blue-900">
                  <p className="font-bold text-[#0B2A6F] dark:text-[#F5B800] mb-1">
                    {lang === 'sw' ? 'Bidhaa Kuu' : 'Core Products'}
                  </p>
                  <p className="text-neutral-600 dark:text-neutral-300">
                    Super Petrol, Automotive Diesel, Kerosene, O-GAS (6kg, 15kg, 38kg), na Vilainishi.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-blue-950/40 border border-neutral-200 dark:border-blue-900">
                  <p className="font-bold text-[#0B2A6F] dark:text-[#F5B800] mb-1">
                    {lang === 'sw' ? 'Huduma za Kidijitali' : 'Digital Services'}
                  </p>
                  <p className="text-neutral-600 dark:text-neutral-300">
                    {lang === 'sw'
                      ? 'Uagizaji mtandaoni, ramani ya vituo 2D/3D, na mfumo wa zawadi wa OILCOM Rewards.'
                      : 'Online ordering, 2D/3D station locator, and instant OILCOM Rewards QR loyalty points.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAboutModalOpen(false);
                    onNavigate('stations');
                  }}
                  className="px-4 py-2 rounded-full bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'sw' ? 'Angalia Vituo Kwenye Ramani' : 'Explore Station Map'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAboutModalOpen(false);
                    onNavigate('gas');
                  }}
                  className="px-4 py-2 rounded-full bg-[#D92027] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'sw' ? 'Agiza Huduma' : 'Order Now'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Quick Media Manager Modal */}
      {effectiveRole === 'admin' && (
        <HomepageSlidesManagerModal
          open={slidesModalOpen}
          lang={lang}
          slides={adminHomepageSlides ?? homepageSlides}
          onClose={() => setSlidesModalOpen(false)}
        />
      )}
    </div>
  );
}
