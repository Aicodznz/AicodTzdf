export type UserRole =
  | 'customer'
  | 'business'
  | 'agent'
  | 'pump_attendant'
  | 'station_manager'
  | 'gas_manager'
  | 'admin';
export type Language = 'sw' | 'en';
export type ThemeMode = 'light' | 'dark';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export type PaymentProvider =
  | 'mpesa'
  | 'airtel_money'
  | 'mixx_by_yas'
  | 'bank'
  | 'cod';

export type PaymentStatus = 'pending' | 'successful' | 'failed' | 'refunded';

export interface OilcomUser {
  uid: string;
  fullName: string;
  phone?: string;
  email: string;
  role: UserRole;
  assignedStationId?: string;
  provisionedBy?: string;
  provisionId?: string;
  language: Language;
  status: 'active' | 'suspended';
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerProfile {
  userId: string;
  customerCode: string;
  referralCode: string;
  referredBy?: string;
  vehiclePlate?: string;
  preferredFuel?: 'Petrol' | 'Diesel' | 'LPG' | 'All';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  street: string;
  city: string;
  region: string;
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Station {
  id: string;
  name: string;
  code: string;
  stationKind?: 'fuel' | 'gas' | 'both';
  city: string;
  region: string;
  address: string;
  lat: number;
  lng: number;
  open24Hours: boolean;
  hasGas?: boolean;
  hasFuel?: boolean;
  hasLubricants?: boolean;
  petrolPriceTzs?: number;
  dieselPriceTzs?: number;
  pumpsCount?: number;
  lpg6kgStock?: number;
  lpg15kgStock?: number;
  lpg38kgStock?: number;
  managerUid?: string;
  managerName?: string;
  managerEmail?: string;
  attendantUids?: string[];
  isDemoData?: boolean;
  status: 'active' | 'maintenance' | 'inactive';
}

export interface Product {
  id: string;
  categorySlug: string;
  sku: string;
  nameSw: string;
  nameEn: string;
  descriptionSw?: string;
  descriptionEn?: string;
  unit: string;
  sizeKg?: number;
  priceTzs: number;
  isDemoPlaceholderPrice?: boolean;
  roleScope: 'gas' | 'fuel' | 'business' | 'all';
  active: boolean;
}

export interface RewardsAccount {
  userId: string;
  customerCode: string;
  pointsBalance: number;
  lifetimePoints: number;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Camel VIP';
  updatedAt?: unknown;
}

export interface RewardsTransaction {
  id: string;
  userId: string;
  customerCode: string;
  type: 'earn' | 'redeem_request' | 'redeem_approved' | 'referral_bonus';
  points: number;
  description: string;
  stationId?: string;
  qrNonce?: string;
  status: 'pending' | 'completed' | 'rejected';
  processedBy?: string;
  createdAt?: unknown;
}

export interface Promotion {
  id: string;
  titleSw: string;
  titleEn: string;
  descriptionSw: string;
  descriptionEn: string;
  pointsMultiplier: number;
  minSpendTzs?: number;
  active: boolean;
}

export interface Voucher {
  id: string;
  userId: string;
  promoCode: string;
  title: string;
  pointsCost: number;
  discountTzs: number;
  status: 'pending_approval' | 'active' | 'used' | 'expired';
  createdAt?: unknown;
}

export interface GasOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  agentId?: string;
  stationId?: string;
  stationManagerUid?: string;
  orderKind: 'gas' | 'fuel';
  fulfillmentType: 'delivery' | 'pickup';
  isEmergency?: boolean;
  emergencyFeeTzs?: number;
  vehicleDetails?: string;
  gpsLat?: number;
  gpsLng?: number;
  emergencyNotes?: string;
  stationAttendantUids?: string[];
  attendantUid?: string;
  attendantName?: string;
  deliveryAddress: string;
  itemsSummary: string;
  itemsCount: number;
  totalTzs: number;
  voucherId?: string;
  voucherCode?: string;
  discountTzs?: number;
  paymentMethod: PaymentProvider;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  cancelReason?: string;
  rewardsAwarded?: boolean;
  rewardsPointsAwarded?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessAccount {
  id: string;
  ownerId: string;
  companyName: string;
  tinNumber: string;
  contactEmail: string;
  contactPhone: string;
  industry?: string;
  creditLimitTzs: number;
  creditUsedTzs: number;
  paymentTermsDays: number;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  createdAt?: unknown;
}

export interface BusinessMember {
  id: string;
  businessId: string;
  ownerId: string;
  userId?: string;
  email: string;
  fullName: string;
  memberRole: 'owner' | 'approver' | 'buyer';
  status: 'active' | 'inactive';
}

export interface BusinessOrder {
  id: string;
  orderNumber: string;
  businessId: string;
  ownerId: string;
  requesterId: string;
  requesterName: string;
  productSummary: string;
  quantityUnits: number;
  totalTzs: number;
  approvalStatus: 'pending_approval' | 'approved' | 'rejected';
  deliveryStatus: 'pending' | 'scheduled' | 'dispatched' | 'delivered' | 'cancelled';
  deliveryAddress: string;
  createdAt?: unknown;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  businessId: string;
  ownerId: string;
  orderId: string;
  amountTzs: number;
  taxTzs: number;
  totalTzs: number;
  dueDate: string;
  status: 'unpaid' | 'paid' | 'overdue';
  createdAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderType: 'gas' | 'fuel' | 'business' | 'invoice';
  userId: string;
  provider: PaymentProvider;
  amountTzs: number;
  phoneOrRef: string;
  sandboxRef: string;
  mode: 'SANDBOX_TEST';
  status: PaymentStatus;
  callbackVerified: boolean;
  createdAt?: unknown;
}

export interface AgentProfile {
  id: string;
  userId: string;
  businessName: string;
  licenseNumber: string;
  stationId?: string;
  region: string;
  phone: string;
  approvalStatus: 'pending' | 'approved' | 'suspended';
  commissionRatePct: number;
  totalSalesTzs: number;
  totalCommissionTzs: number;
}

export interface AgentInventoryItem {
  id: string;
  agentUid: string;
  productId: string;
  productName: string;
  cylinderSizeKg?: number;
  quantityOnHand: number;
  reorderLevel: number;
}

export interface StockMovement {
  id: string;
  agentUid: string;
  productId: string;
  productName: string;
  type: 'restock' | 'sale' | 'adjustment' | 'return';
  quantityDelta: number;
  note?: string;
  createdAt?: unknown;
}

export interface DeliveryRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  agentUid: string;
  driverName: string;
  driverPhone?: string;
  vehiclePlate?: string;
  status: 'assigned' | 'en_route' | 'arrived' | 'delivered';
  etaMinutes?: number;
  driverLat?: number;
  driverLng?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  titleSw: string;
  titleEn: string;
  bodySw: string;
  bodyEn: string;
  category: 'order' | 'rewards' | 'business' | 'agent' | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface SystemSettings {
  pointsPer1000Tzs: number;
  pointRedemptionValueTzs: number;
  gasCancelWindowMinutes: number;
  sandboxModeEnabled: boolean;
  supportPhone?: string;
  supportEmail?: string;
}

export type ProvisionedRole =
  | 'agent'
  | 'pump_attendant'
  | 'station_manager'
  | 'gas_manager'
  | 'business'
  | 'admin';

export interface RoleProvision {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: ProvisionedRole;
  assignedStationId?: string;
  assignedStationName?: string;
  region?: string;
  businessName?: string;
  licenseNumber?: string;
  tinNumber?: string;
  status: 'pending' | 'claimed' | 'revoked';
  claimedUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StationStaffRole =
  | 'attendant'
  | 'gas_filler'
  | 'cashier'
  | 'driver'
  | 'supervisor';

export interface StationStaffMember {
  id: string;
  stationId: string;
  stationName: string;
  managerUid?: string;
  fullName: string;
  phone: string;
  staffRole: StationStaffRole;
  shift: 'morning' | 'evening' | 'night';
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HomepageSlide {
  id: string;
  title?: string;
  caption?: string;
  imageUrl: string;
  sortOrder: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderReview {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  orderKind: 'gas' | 'fuel';
  stationId?: string;
  stationName?: string;
  stationManagerUid?: string;
  agentId?: string;
  attendantUid?: string;
  rating: number;
  comment?: string;
  createdAt?: unknown;
}

export interface ReferralCodeRecord {
  code: string;
  ownerUid: string;
  customerCode: string;
  createdAt?: unknown;
}

export type HeroHeadlineStyle =
  | 'rise'
  | 'curtain'
  | 'words'
  | 'flip'
  | 'split'
  | 'zoom';

export interface SiteHeroHeadline {
  style: HeroHeadlineStyle;
  line1Sw: string;
  line2Sw: string;
  subSw: string;
  line1En: string;
  line2En: string;
  subEn: string;
}

export type QuickDockTargetRoute =
  | 'fuel'
  | 'gas'
  | 'orders'
  | 'rewards'
  | 'stations'
  | 'business';

export interface SiteQuickDockItem {
  route: QuickDockTargetRoute;
  titleSw: string;
  subtitleSw: string;
  titleEn: string;
  subtitleEn: string;
}

export interface SiteContentBrand {
  logoUrl: string;
  emblemUrl: string;
  navHomeSw: string;
  navHomeEn: string;
  navAboutSw: string;
  navAboutEn: string;
  navStationsSw: string;
  navStationsEn: string;
  navRatesSw: string;
  navRatesEn: string;
  navContactSw: string;
  navContactEn: string;
  signInButtonSw: string;
  signInButtonEn: string;
  taglineTopSw: string;
  taglineTopEn: string;
  footerCompany: string;
  footerLocation: string;
  footerPhone: string;
  footerEmail: string;
  footerTagline: string;
  footerSupportSw: string;
  footerSupportEn: string;
}

export interface SiteContentHero {
  headlines: SiteHeroHeadline[];
  rotationSeconds: number;
  ctaPrimarySw: string;
  ctaPrimaryEn: string;
  ctaPrimaryRoute: QuickDockTargetRoute;
  ctaSecondarySw: string;
  ctaSecondaryEn: string;
  ctaSecondaryRoute: QuickDockTargetRoute;
}

export interface SiteContentAbout {
  kickerSw: string;
  kickerEn: string;
  summarySw: string;
  summaryEn: string;
  buttonSw: string;
  buttonEn: string;
  photoUrl: string;
  modalEyebrow: string;
  modalTitleSw: string;
  modalTitleEn: string;
  modalBodySw: string;
  modalBodyEn: string;
  modalProductsTitleSw: string;
  modalProductsTitleEn: string;
  modalProductsBodySw: string;
  modalProductsBodyEn: string;
  modalServicesTitleSw: string;
  modalServicesTitleEn: string;
  modalServicesBodySw: string;
  modalServicesBodyEn: string;
}

export interface SiteContentPillars {
  missionTitleSw: string;
  missionTitleEn: string;
  missionBodySw: string;
  missionBodyEn: string;
  visionTitleSw: string;
  visionTitleEn: string;
  visionBodySw: string;
  visionBodyEn: string;
  valuesTitleSw: string;
  valuesTitleEn: string;
  valuesSw: string[];
  valuesEn: string[];
}

export interface SiteContentEmergency {
  enabled: boolean;
  titleSw: string;
  titleEn: string;
  subtitleSw: string;
  subtitleEn: string;
  buttonSw: string;
  buttonEn: string;
}

export interface SiteContentCards {
  ratesTitleSw: string;
  ratesTitleEn: string;
  ratesPetrolLabel: string;
  ratesDieselLabel: string;
  ratesGasLabel: string;
  petrolOverrideTzs: number;
  dieselOverrideTzs: number;
  lpg15OverrideTzs: number;
  ratesOrderFuelSw: string;
  ratesOrderFuelEn: string;
  ratesOrderGasSw: string;
  ratesOrderGasEn: string;
  accountTitleSw: string;
  accountTitleEn: string;
  accountBulletsSw: string[];
  accountBulletsEn: string[];
  accountCtaSw: string;
  accountCtaEn: string;
  promosTitleSw: string;
  promosTitleEn: string;
  promosLinkSw: string;
  promosLinkEn: string;
}

export interface SiteContentConfig {
  brand: SiteContentBrand;
  hero: SiteContentHero;
  quickDock: SiteQuickDockItem[];
  about: SiteContentAbout;
  pillars: SiteContentPillars;
  emergency: SiteContentEmergency;
  cards: SiteContentCards;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type AppRoute =
  | 'home'
  | 'fuel'
  | 'gas'
  | 'rewards'
  | 'business'
  | 'orders'
  | 'stations'
  | 'agent'
  | 'pump_attendant'
  | 'station_manager'
  | 'admin'
  | 'profile';
