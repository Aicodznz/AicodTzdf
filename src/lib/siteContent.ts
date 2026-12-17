import type {
  HeroHeadlineStyle,
  QuickDockTargetRoute,
  SiteContentConfig,
  SiteHeroHeadline,
  SiteQuickDockItem,
} from '../types/oilcom';

const VALID_STYLES: HeroHeadlineStyle[] = [
  'rise',
  'curtain',
  'words',
  'flip',
  'split',
  'zoom',
];

const VALID_DOCK_ROUTES: QuickDockTargetRoute[] = [
  'fuel',
  'gas',
  'orders',
  'rewards',
  'stations',
  'business',
];

export const DEFAULT_SITE_CONTENT: SiteContentConfig = {
  brand: {
    logoUrl: '',
    emblemUrl: '',
    navHomeSw: 'Nyumbani',
    navHomeEn: 'Home',
    navAboutSw: 'Kuhusu Sisi',
    navAboutEn: 'About Us',
    navStationsSw: 'Vituo Yetu',
    navStationsEn: 'Stations',
    navRatesSw: 'Bei & Ofa',
    navRatesEn: 'Rates & Offers',
    navContactSw: 'Mawasiliano',
    navContactEn: 'Contact',
    signInButtonSw: 'Ingia / Sajili',
    signInButtonEn: 'Sign In / Register',
    taglineTopSw: 'OILCOM TANZANIA · NISHATI KWA MAISHA BORA YA KESHO',
    taglineTopEn: 'OILCOM TANZANIA · ENERGY FOR A BETTER TOMORROW',
    footerCompany: 'OILCOM Tanzania Ltd',
    footerLocation: 'Dar es Salaam, Tanzania',
    footerPhone: '+255 736 123 456',
    footerEmail: 'info@oilcom.co.tz',
    footerTagline: 'Energy for a Better Tomorrow',
    footerSupportSw: 'Msaada & Mawasiliano',
    footerSupportEn: 'Support & Contact',
  },
  hero: {
    rotationSeconds: 3.6,
    ctaPrimarySw: 'Agiza O-GAS',
    ctaPrimaryEn: 'Order O-GAS',
    ctaPrimaryRoute: 'gas',
    ctaSecondarySw: 'Tazama Vituo',
    ctaSecondaryEn: 'Find Stations',
    ctaSecondaryRoute: 'stations',
    headlines: [
      {
        style: 'rise',
        line1Sw: 'Nishati Bora,',
        line2Sw: 'Maisha Bora',
        subSw: 'Mafuta safi, mitungi ya O-GAS nyumbani, na vituo vya kisasa karibu nawe kote Tanzania.',
        line1En: 'Better Energy,',
        line2En: 'Better Life',
        subEn: 'Clean automotive fuels, doorstep O-GAS cylinders, and modern service stations across Tanzania.',
      },
      {
        style: 'curtain',
        line1Sw: 'Mafuta Safi,',
        line2Sw: 'Kila Safari',
        subSw: 'Lipia Petroli au Dizeli kwa vocha za QR za papo hapo na huduma za dharura saa 24.',
        line1En: 'Clean Fuel,',
        line2En: 'Smart Refills',
        subEn: 'Prepay Petrol or Diesel with instant QR vouchers and 24/7 roadside assistance.',
      },
      {
        style: 'words',
        line1Sw: 'O-GAS Safi,',
        line2Sw: 'Hadi Mlangoni',
        subSw: 'Agiza mitungi ya O-GAS 6kg, 15kg au 38kg na ufuatilie usafirishaji mubashara.',
        line1En: 'O-GAS Pure,',
        line2En: 'Delivered Fast',
        subEn: 'Order 6kg, 15kg, or 38kg O-GAS cylinders and track live dispatch to your doorstep.',
      },
      {
        style: 'flip',
        line1Sw: 'Skani QR,',
        line2Sw: 'Lipa Haraka',
        subSw: 'Skani QR kituoni upokee USSD Push ya M-Pesa, Airtel Money au Mixx by Yas papo hapo.',
        line1En: 'Scan & Pay,',
        line2En: 'Instant USSD',
        subEn: 'Scan station QR to confirm with M-Pesa, Airtel Money & Mixx by Yas in seconds.',
      },
      {
        style: 'split',
        line1Sw: 'Pata Zawadi,',
        line2Sw: 'Kila Ununuzi',
        subSw: 'Kusanya pointi kila unapojaza mafuta au kununua gesi na ubadilishe kuwa vocha.',
        line1En: 'Earn Rewards,',
        line2En: 'Every Litre',
        subEn: 'Collect loyalty points on every fuel or O-GAS purchase and redeem instant vouchers.',
      },
      {
        style: 'zoom',
        line1Sw: 'Huduma Bora,',
        line2Sw: 'Kote Tanzania',
        subSw: 'Mtandao mpana wa vituo vya kisasa vya OILCOM na mawakala wa O-GAS karibu nawe.',
        line1En: 'Modern Stations,',
        line2En: 'Always Near',
        subEn: 'Find trusted OILCOM forecourts, real-time fuel availability, and turn-by-turn routes.',
      },
    ],
  },
  quickDock: [
    {
      route: 'fuel',
      titleSw: 'Nunua Mafuta',
      subtitleSw: 'Petrol, Diesel & Vocha',
      titleEn: 'Buy Fuel',
      subtitleEn: 'Petrol, Diesel & Vouchers',
    },
    {
      route: 'gas',
      titleSw: 'O-GAS Nyumbani',
      subtitleSw: 'Mitungi 6kg, 15kg & 38kg',
      titleEn: 'O-GAS Delivery',
      subtitleEn: '6kg, 15kg & 38kg Cylinders',
    },
    {
      route: 'orders',
      titleSw: 'Fuatilia Oda',
      subtitleSw: 'Usafirishaji Mubashara',
      titleEn: 'Track Orders',
      subtitleEn: 'Live Delivery Status',
    },
    {
      route: 'rewards',
      titleSw: 'Zawadi & Pointi',
      subtitleSw: 'Kusanya Pointi Kila Safari',
      titleEn: 'Rewards & Points',
      subtitleEn: 'Earn Member Points',
    },
  ],
  about: {
    kickerSw: 'Kuhusu OILCOM',
    kickerEn: 'About OILCOM',
    summarySw:
      'OILCOM ni kampuni inayoongoza katika sekta ya nishati Tanzania — tukitoa mafuta ya hali ya juu, mitungi ya O-GAS na huduma za haraka 24/7.',
    summaryEn:
      'OILCOM is a leading energy enterprise across Tanzania — delivering clean fuels, O-GAS cylinders, and reliable 24/7 service.',
    buttonSw: 'Soma Zaidi',
    buttonEn: 'Read More',
    photoUrl: '',
    modalEyebrow: 'Energy for a Better Tomorrow',
    modalTitleSw: 'Kuhusu OILCOM Tanzania',
    modalTitleEn: 'About OILCOM Tanzania',
    modalBodySw:
      'OILCOM Tanzania Limited inaendesha mtandao mpana wa vituo vya mafuta, vituo vya ujazaji na usambazaji wa gesi ya kupikia (O-GAS LPG), vilainishi na usafirishaji wa nishati kote nchini.',
    modalBodyEn:
      'OILCOM Tanzania Limited operates a nationwide network of retail fuel stations, O-GAS cylinder distribution hubs, lubricants supply, and industrial fleet refueling solutions across Tanzania.',
    modalProductsTitleSw: 'Bidhaa Kuu',
    modalProductsTitleEn: 'Core Products',
    modalProductsBodySw:
      'Super Petrol, Automotive Diesel, Kerosene, O-GAS (6kg, 15kg, 38kg), na Vilainishi.',
    modalProductsBodyEn:
      'Super Petrol, Automotive Diesel, Kerosene, O-GAS (6kg, 15kg, 38kg), and Lubricants.',
    modalServicesTitleSw: 'Huduma za Kidijitali',
    modalServicesTitleEn: 'Digital Services',
    modalServicesBodySw:
      'Uagizaji mtandaoni, ramani ya vituo 2D/3D, na mfumo wa zawadi wa OILCOM Rewards.',
    modalServicesBodyEn:
      'Online ordering, 2D/3D station locator, and instant OILCOM Rewards QR loyalty points.',
  },
  pillars: {
    missionTitleSw: 'Dhamira Yetu',
    missionTitleEn: 'Our Mission',
    missionBodySw:
      'Kutoa nishati bora kwa wote, kwa ubora, usalama na huduma ya hali ya juu.',
    missionBodyEn:
      'Delivering quality energy for all through operational safety and reliable service.',
    visionTitleSw: 'Maono Yetu',
    visionTitleEn: 'Our Vision',
    visionBodySw:
      'Kuwa kampuni bora na yenye kuaminika zaidi ya nishati Afrika Mashariki.',
    visionBodyEn:
      'To be East Africa’s leading and most trusted energy brand.',
    valuesTitleSw: 'Thamani Zetu',
    valuesTitleEn: 'Our Values',
    valuesSw: ['Uaminifu', 'Ubora', 'Ushirikiano', 'Huduma Bora'],
    valuesEn: ['Integrity', 'Quality', 'Teamwork', 'Excellence'],
  },
  emergency: {
    enabled: true,
    titleSw: 'Umeishiwa Mafuta Barabarani? Omba Emergency Fuel Delivery',
    titleEn: 'Stranded Without Fuel? Request Emergency Fuel Delivery',
    subtitleSw:
      'Tuma GPS yako na namba ya gari — mhudumu wa kituo cha OILCOM atakuletea mafuta haraka.',
    subtitleEn:
      'Share your GPS pin & vehicle plate — the nearest OILCOM station pump attendant dispatches fast.',
    buttonSw: 'Agiza Dharura Sasa',
    buttonEn: 'Request Emergency Fuel',
  },
  cards: {
    ratesTitleSw: 'Bei Elekezi za Sasa',
    ratesTitleEn: 'Current Catalog Rates',
    ratesPetrolLabel: 'Petrol (Unleaded)',
    ratesDieselLabel: 'Diesel (AGO)',
    ratesGasLabel: 'O-GAS 15kg',
    petrolOverrideTzs: 0,
    dieselOverrideTzs: 0,
    lpg15OverrideTzs: 0,
    ratesOrderFuelSw: 'Agiza Mafuta',
    ratesOrderFuelEn: 'Order Fuel',
    ratesOrderGasSw: 'Agiza O-GAS (6kg–38kg)',
    ratesOrderGasEn: 'Order O-GAS',
    accountTitleSw: 'Akaunti ya Mteja na Biashara',
    accountTitleEn: 'Customer & Business Account',
    accountBulletsSw: [
      'Agiza mitungi ya O-GAS ikufikie nyumbani',
      'Nunua vocha za mafuta & pakua risiti za PDF',
      'Kusanya pointi za OILCOM Rewards kwa kila ununuzi',
    ],
    accountBulletsEn: [
      'Order doorstep O-GAS cylinder delivery',
      'Buy digital fuel vouchers & download receipts',
      'Earn OILCOM Rewards points on every purchase',
    ],
    accountCtaSw: 'Fungua Akaunti Bure',
    accountCtaEn: 'Create Free Account',
    promosTitleSw: 'Promosheni & Rewards',
    promosTitleEn: 'Promotions & Rewards',
    promosLinkSw: 'Fungua Rewards',
    promosLinkEn: 'View Rewards',
  },
};

function str(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length > 0) return trimmed.slice(0, maxLen);
  }
  return fallback;
}

function optionalStr(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val === 'string') {
    return val.trim().slice(0, maxLen);
  }
  return fallback;
}

function cleanStringList(
  val: unknown,
  fallback: string[],
  maxItems: number,
  maxLen: number
): string[] {
  if (!Array.isArray(val)) return [...fallback];
  const filtered = val
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, maxLen))
    .slice(0, maxItems);
  return filtered.length > 0 ? filtered : [...fallback];
}

function sanitizeHeadline(
  raw: unknown,
  fallback: SiteHeroHeadline
): SiteHeroHeadline {
  const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteHeroHeadline>;
  const style =
    item.style && VALID_STYLES.includes(item.style) ? item.style : fallback.style;
  return {
    style,
    line1Sw: str(item.line1Sw, fallback.line1Sw, 48),
    line2Sw: str(item.line2Sw, fallback.line2Sw, 48),
    subSw: str(item.subSw, fallback.subSw, 220),
    line1En: str(item.line1En, fallback.line1En, 48),
    line2En: str(item.line2En, fallback.line2En, 48),
    subEn: str(item.subEn, fallback.subEn, 220),
  };
}

function sanitizeQuickDockItem(
  raw: unknown,
  fallback: SiteQuickDockItem
): SiteQuickDockItem {
  const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteQuickDockItem>;
  const route =
    item.route && VALID_DOCK_ROUTES.includes(item.route)
      ? item.route
      : fallback.route;
  return {
    route,
    titleSw: str(item.titleSw, fallback.titleSw, 40),
    subtitleSw: str(item.subtitleSw, fallback.subtitleSw, 60),
    titleEn: str(item.titleEn, fallback.titleEn, 40),
    subtitleEn: str(item.subtitleEn, fallback.subtitleEn, 60),
  };
}

export function mergeSiteContent(
  partial?: Partial<SiteContentConfig> | null
): SiteContentConfig {
  const p = partial || {};
  const def = DEFAULT_SITE_CONTENT;
  const rawBrand = (p.brand || {}) as Partial<SiteContentConfig['brand']>;
  const rawHero = (p.hero || {}) as Partial<SiteContentConfig['hero']>;
  const rawAbout = (p.about || {}) as Partial<SiteContentConfig['about']>;
  const rawPillars = (p.pillars || {}) as Partial<SiteContentConfig['pillars']>;
  const rawEmergency = (p.emergency || {}) as Partial<SiteContentConfig['emergency']>;
  const rawCards = (p.cards || {}) as Partial<SiteContentConfig['cards']>;

  const headlinesSource =
    Array.isArray(rawHero.headlines) && rawHero.headlines.length > 0
      ? rawHero.headlines.slice(0, 8)
      : def.hero.headlines;

  const headlines = headlinesSource.map((item, idx) =>
    sanitizeHeadline(item, def.hero.headlines[idx % def.hero.headlines.length])
  );

  const quickDock = def.quickDock.map((defItem, idx) =>
    sanitizeQuickDockItem(
      Array.isArray(p.quickDock) ? p.quickDock[idx] : undefined,
      defItem
    )
  );

  const rawRotation = Number(rawHero.rotationSeconds);
  const rotationSeconds =
    Number.isFinite(rawRotation) && rawRotation >= 2 && rawRotation <= 15
      ? Number(rawRotation.toFixed(1))
      : def.hero.rotationSeconds;

  const ctaPrimaryRoute =
    rawHero.ctaPrimaryRoute && VALID_DOCK_ROUTES.includes(rawHero.ctaPrimaryRoute)
      ? rawHero.ctaPrimaryRoute
      : def.hero.ctaPrimaryRoute;
  const ctaSecondaryRoute =
    rawHero.ctaSecondaryRoute && VALID_DOCK_ROUTES.includes(rawHero.ctaSecondaryRoute)
      ? rawHero.ctaSecondaryRoute
      : def.hero.ctaSecondaryRoute;

  return {
    brand: {
      logoUrl: optionalStr(rawBrand.logoUrl, def.brand.logoUrl, 260000),
      emblemUrl: optionalStr(rawBrand.emblemUrl, def.brand.emblemUrl, 260000),
      navHomeSw: str(rawBrand.navHomeSw, def.brand.navHomeSw, 32),
      navHomeEn: str(rawBrand.navHomeEn, def.brand.navHomeEn, 32),
      navAboutSw: str(rawBrand.navAboutSw, def.brand.navAboutSw, 32),
      navAboutEn: str(rawBrand.navAboutEn, def.brand.navAboutEn, 32),
      navStationsSw: str(rawBrand.navStationsSw, def.brand.navStationsSw, 32),
      navStationsEn: str(rawBrand.navStationsEn, def.brand.navStationsEn, 32),
      navRatesSw: str(rawBrand.navRatesSw, def.brand.navRatesSw, 32),
      navRatesEn: str(rawBrand.navRatesEn, def.brand.navRatesEn, 32),
      navContactSw: str(rawBrand.navContactSw, def.brand.navContactSw, 32),
      navContactEn: str(rawBrand.navContactEn, def.brand.navContactEn, 32),
      signInButtonSw: str(rawBrand.signInButtonSw, def.brand.signInButtonSw, 36),
      signInButtonEn: str(rawBrand.signInButtonEn, def.brand.signInButtonEn, 36),
      taglineTopSw: str(rawBrand.taglineTopSw, def.brand.taglineTopSw, 100),
      taglineTopEn: str(rawBrand.taglineTopEn, def.brand.taglineTopEn, 100),
      footerCompany: str(rawBrand.footerCompany, def.brand.footerCompany, 80),
      footerLocation: str(rawBrand.footerLocation, def.brand.footerLocation, 80),
      footerPhone: str(rawBrand.footerPhone, def.brand.footerPhone, 32),
      footerEmail: str(rawBrand.footerEmail, def.brand.footerEmail, 120),
      footerTagline: str(rawBrand.footerTagline, def.brand.footerTagline, 100),
      footerSupportSw: str(rawBrand.footerSupportSw, def.brand.footerSupportSw, 48),
      footerSupportEn: str(rawBrand.footerSupportEn, def.brand.footerSupportEn, 48),
    },
    hero: {
      headlines,
      rotationSeconds,
      ctaPrimarySw: str(rawHero.ctaPrimarySw, def.hero.ctaPrimarySw, 40),
      ctaPrimaryEn: str(rawHero.ctaPrimaryEn, def.hero.ctaPrimaryEn, 40),
      ctaPrimaryRoute,
      ctaSecondarySw: str(rawHero.ctaSecondarySw, def.hero.ctaSecondarySw, 40),
      ctaSecondaryEn: str(rawHero.ctaSecondaryEn, def.hero.ctaSecondaryEn, 40),
      ctaSecondaryRoute,
    },
    quickDock,
    about: {
      kickerSw: str(rawAbout.kickerSw, def.about.kickerSw, 48),
      kickerEn: str(rawAbout.kickerEn, def.about.kickerEn, 48),
      summarySw: str(rawAbout.summarySw, def.about.summarySw, 320),
      summaryEn: str(rawAbout.summaryEn, def.about.summaryEn, 320),
      buttonSw: str(rawAbout.buttonSw, def.about.buttonSw, 32),
      buttonEn: str(rawAbout.buttonEn, def.about.buttonEn, 32),
      photoUrl: optionalStr(rawAbout.photoUrl, def.about.photoUrl, 260000),
      modalEyebrow: str(rawAbout.modalEyebrow, def.about.modalEyebrow, 80),
      modalTitleSw: str(rawAbout.modalTitleSw, def.about.modalTitleSw, 80),
      modalTitleEn: str(rawAbout.modalTitleEn, def.about.modalTitleEn, 80),
      modalBodySw: str(rawAbout.modalBodySw, def.about.modalBodySw, 600),
      modalBodyEn: str(rawAbout.modalBodyEn, def.about.modalBodyEn, 600),
      modalProductsTitleSw: str(
        rawAbout.modalProductsTitleSw,
        def.about.modalProductsTitleSw,
        60
      ),
      modalProductsTitleEn: str(
        rawAbout.modalProductsTitleEn,
        def.about.modalProductsTitleEn,
        60
      ),
      modalProductsBodySw: str(
        rawAbout.modalProductsBodySw,
        def.about.modalProductsBodySw,
        240
      ),
      modalProductsBodyEn: str(
        rawAbout.modalProductsBodyEn,
        def.about.modalProductsBodyEn,
        240
      ),
      modalServicesTitleSw: str(
        rawAbout.modalServicesTitleSw,
        def.about.modalServicesTitleSw,
        60
      ),
      modalServicesTitleEn: str(
        rawAbout.modalServicesTitleEn,
        def.about.modalServicesTitleEn,
        60
      ),
      modalServicesBodySw: str(
        rawAbout.modalServicesBodySw,
        def.about.modalServicesBodySw,
        240
      ),
      modalServicesBodyEn: str(
        rawAbout.modalServicesBodyEn,
        def.about.modalServicesBodyEn,
        240
      ),
    },
    pillars: {
      missionTitleSw: str(
        rawPillars.missionTitleSw,
        def.pillars.missionTitleSw,
        48
      ),
      missionTitleEn: str(
        rawPillars.missionTitleEn,
        def.pillars.missionTitleEn,
        48
      ),
      missionBodySw: str(
        rawPillars.missionBodySw,
        def.pillars.missionBodySw,
        280
      ),
      missionBodyEn: str(
        rawPillars.missionBodyEn,
        def.pillars.missionBodyEn,
        280
      ),
      visionTitleSw: str(rawPillars.visionTitleSw, def.pillars.visionTitleSw, 48),
      visionTitleEn: str(rawPillars.visionTitleEn, def.pillars.visionTitleEn, 48),
      visionBodySw: str(rawPillars.visionBodySw, def.pillars.visionBodySw, 280),
      visionBodyEn: str(rawPillars.visionBodyEn, def.pillars.visionBodyEn, 280),
      valuesTitleSw: str(rawPillars.valuesTitleSw, def.pillars.valuesTitleSw, 48),
      valuesTitleEn: str(rawPillars.valuesTitleEn, def.pillars.valuesTitleEn, 48),
      valuesSw: cleanStringList(rawPillars.valuesSw, def.pillars.valuesSw, 6, 48),
      valuesEn: cleanStringList(rawPillars.valuesEn, def.pillars.valuesEn, 6, 48),
    },
    emergency: {
      enabled:
        typeof rawEmergency.enabled === 'boolean'
          ? rawEmergency.enabled
          : def.emergency.enabled,
      titleSw: str(rawEmergency.titleSw, def.emergency.titleSw, 140),
      titleEn: str(rawEmergency.titleEn, def.emergency.titleEn, 140),
      subtitleSw: str(rawEmergency.subtitleSw, def.emergency.subtitleSw, 240),
      subtitleEn: str(rawEmergency.subtitleEn, def.emergency.subtitleEn, 240),
      buttonSw: str(rawEmergency.buttonSw, def.emergency.buttonSw, 40),
      buttonEn: str(rawEmergency.buttonEn, def.emergency.buttonEn, 40),
    },
    cards: {
      ratesTitleSw: str(rawCards.ratesTitleSw, def.cards.ratesTitleSw, 60),
      ratesTitleEn: str(rawCards.ratesTitleEn, def.cards.ratesTitleEn, 60),
      ratesPetrolLabel: str(
        rawCards.ratesPetrolLabel,
        def.cards.ratesPetrolLabel,
        48
      ),
      ratesDieselLabel: str(
        rawCards.ratesDieselLabel,
        def.cards.ratesDieselLabel,
        48
      ),
      ratesGasLabel: str(rawCards.ratesGasLabel, def.cards.ratesGasLabel, 48),
      petrolOverrideTzs: Math.max(
        0,
        Math.round(Number(rawCards.petrolOverrideTzs) || 0)
      ),
      dieselOverrideTzs: Math.max(
        0,
        Math.round(Number(rawCards.dieselOverrideTzs) || 0)
      ),
      lpg15OverrideTzs: Math.max(
        0,
        Math.round(Number(rawCards.lpg15OverrideTzs) || 0)
      ),
      ratesOrderFuelSw: str(
        rawCards.ratesOrderFuelSw,
        def.cards.ratesOrderFuelSw,
        40
      ),
      ratesOrderFuelEn: str(
        rawCards.ratesOrderFuelEn,
        def.cards.ratesOrderFuelEn,
        40
      ),
      ratesOrderGasSw: str(
        rawCards.ratesOrderGasSw,
        def.cards.ratesOrderGasSw,
        40
      ),
      ratesOrderGasEn: str(
        rawCards.ratesOrderGasEn,
        def.cards.ratesOrderGasEn,
        40
      ),
      accountTitleSw: str(
        rawCards.accountTitleSw,
        def.cards.accountTitleSw,
        64
      ),
      accountTitleEn: str(
        rawCards.accountTitleEn,
        def.cards.accountTitleEn,
        64
      ),
      accountBulletsSw: cleanStringList(
        rawCards.accountBulletsSw,
        def.cards.accountBulletsSw,
        6,
        120
      ),
      accountBulletsEn: cleanStringList(
        rawCards.accountBulletsEn,
        def.cards.accountBulletsEn,
        6,
        120
      ),
      accountCtaSw: str(rawCards.accountCtaSw, def.cards.accountCtaSw, 40),
      accountCtaEn: str(rawCards.accountCtaEn, def.cards.accountCtaEn, 40),
      promosTitleSw: str(rawCards.promosTitleSw, def.cards.promosTitleSw, 60),
      promosTitleEn: str(rawCards.promosTitleEn, def.cards.promosTitleEn, 60),
      promosLinkSw: str(rawCards.promosLinkSw, def.cards.promosLinkSw, 40),
      promosLinkEn: str(rawCards.promosLinkEn, def.cards.promosLinkEn, 40),
    },
    updatedBy: p.updatedBy,
    updatedAt: p.updatedAt,
  };
}
