import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Briefcase,
  Building2,
  ChevronRight,
  Clock,
  Flame,
  Fuel,
  Gift,
  Globe,
  Home,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Search,
  ShieldCheck,
  Store,
  Sun,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AdminConsoleModule } from './components/AdminConsoleModule';
import { AgentPortalModule } from './components/AgentPortalModule';
import { AuthScreen } from './components/AuthScreen';
import { BusinessPortalModule } from './components/BusinessPortalModule';
import { CurvedBottomNav } from './components/CurvedBottomNav';
import { FuelAndGasModule } from './components/FuelAndGasModule';
import { HomeDashboard } from './components/HomeDashboard';
import {
  OILCOM_LPG_CYLINDERS_SRC,
  OILCOM_TANKER_CUTOUT_SRC,
  OilcomCamelMark,
  OilcomFullLogo,
  OilcomWordmark,
} from './components/OilcomBrand';
import { OrdersAndPaymentsModule } from './components/OrdersAndPaymentsModule';
import { ProfileAndSupportModule } from './components/ProfileAndSupportModule';
import { PumpAttendantModule } from './components/PumpAttendantModule';
import { OfflineIndicator, PWAInstallButton } from './components/PwaControls';
import { RewardsModule } from './components/RewardsModule';
import { StationManagerModule } from './components/StationManagerModule';
import { StationsMapModule } from './components/StationsMapModule';
import { t } from './i18n/translations';
import { fetchPublicConfig } from './lib/api';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { writeAuditLog } from './lib/firestoreActions';
import {
  DEFAULT_SYSTEM_SETTINGS,
  DEMO_PRODUCTS,
  DEMO_PROMOTIONS,
  DEMO_STATIONS,
  ensureUserDocuments,
  seedCatalogIfAdmin,
} from './lib/seedData';
import type {
  AgentInventoryItem,
  AgentProfile,
  AppNotification,
  AppRoute,
  AuditLogEntry,
  BusinessAccount,
  BusinessMember,
  BusinessOrder,
  CustomerAddress,
  CustomerProfile,
  DeliveryRecord,
  GasOrder,
  HomepageSlide,
  Invoice,
  Language,
  OilcomUser,
  PaymentRecord,
  Product,
  Promotion,
  RewardsAccount,
  RewardsTransaction,
  RoleProvision,
  Station,
  StationStaffMember,
  StockMovement,
  SystemSettings,
  ThemeMode,
  UserRole,
  Voucher,
} from './types/oilcom';

const FALLBACK_STATIONS: Station[] = DEMO_STATIONS.map((st, idx) => ({
  ...st,
  id: `station_demo_${idx + 1}`,
}));

const FALLBACK_PRODUCTS: Product[] = DEMO_PRODUCTS.map((p, idx) => ({
  ...p,
  id: `prod_demo_${idx + 1}`,
}));

const FALLBACK_PROMOTIONS: Promotion[] = DEMO_PROMOTIONS.map((p, idx) => ({
  ...p,
  id: `promo_demo_${idx + 1}`,
}));

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta =
      a.createdAt && typeof a.createdAt === 'object' && 'toMillis' in a.createdAt
        ? (a.createdAt as { toMillis: () => number }).toMillis()
        : 0;
    const tb =
      b.createdAt && typeof b.createdAt === 'object' && 'toMillis' in b.createdAt
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0;
    return tb - ta;
  });
}

function getDefaultRouteForRole(role: UserRole): AppRoute {
  switch (role) {
    case 'agent':
      return 'agent';
    case 'pump_attendant':
      return 'pump_attendant';
    case 'station_manager':
    case 'gas_manager':
      return 'station_manager';
    case 'business':
      return 'business';
    case 'admin':
      return 'admin';
    default:
      return 'home';
  }
}

export default function App() {
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('oilcom_lang');
    return saved === 'en' ? 'en' : 'sw';
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('oilcom_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [route, setRoute] = useState<AppRoute>('home');
  const [guestRoute, setGuestRoute] = useState<'home' | 'stations'>('home');
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [pendingAuthRoute, setPendingAuthRoute] = useState<AppRoute | null>(null);
  const [preselectedStationId, setPreselectedStationId] = useState<string | null>(null);
  const [fuelEmergencyMode, setFuelEmergencyMode] = useState(false);
  const [ephemeralSelectedStation, setEphemeralSelectedStation] = useState<Station | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('oilcom_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [bootstrappedAdmin, setBootstrappedAdmin] = useState(false);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const lastAutoRouteKeyRef = useRef<string>('');
  const [idleWarnSeconds, setIdleWarnSeconds] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const signingOutRef = useRef(false);

  const [userDoc, setUserDoc] = useState<OilcomUser | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [rewardsAccount, setRewardsAccount] = useState<RewardsAccount | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [stations, setStations] = useState<Station[]>(FALLBACK_STATIONS);
  const [products, setProducts] = useState<Product[]>(FALLBACK_PRODUCTS);
  const [promotions, setPromotions] = useState<Promotion[]>(FALLBACK_PROMOTIONS);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);

  const [orders, setOrders] = useState<GasOrder[]>([]);
  const [agentOrders, setAgentOrders] = useState<GasOrder[]>([]);
  const [managerOrders, setManagerOrders] = useState<GasOrder[]>([]);
  const [attendantOrders, setAttendantOrders] = useState<GasOrder[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [agentDeliveries, setAgentDeliveries] = useState<DeliveryRecord[]>([]);
  const [rewardsTx, setRewardsTx] = useState<RewardsTransaction[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [businesses, setBusinesses] = useState<BusinessAccount[]>([]);
  const [businessMembers, setBusinessMembers] = useState<BusinessMember[]>([]);
  const [businessOrders, setBusinessOrders] = useState<BusinessOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const [approvedDealers, setApprovedDealers] = useState<AgentProfile[]>([]);
  const [myAgents, setMyAgents] = useState<AgentProfile[]>([]);
  const [allAgentsAdmin, setAllAgentsAdmin] = useState<AgentProfile[]>([]);
  const [inventory, setInventory] = useState<AgentInventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const [stationStaff, setStationStaff] = useState<StationStaffMember[]>([]);
  const [provisions, setProvisions] = useState<RoleProvision[]>([]);
  const [allUsersAdmin, setAllUsersAdmin] = useState<OilcomUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [homepageSlides, setHomepageSlides] = useState<HomepageSlide[]>([]);
  const [adminHomepageSlides, setAdminHomepageSlides] = useState<HomepageSlide[]>([]);

  useEffect(() => {
    const id = window.setTimeout(() => setSplashDone(true), 3200);
    return () => window.clearTimeout(id);
  }, []);

  const handleSignOut = React.useCallback(
    async (reason: 'manual' | 'timeout' = 'manual') => {
      if (signingOutRef.current) return;
      signingOutRef.current = true;
      setIdleWarnSeconds(null);
      try {
        const uid = auth.currentUser?.uid;
        if (uid) {
          await Promise.race([
            writeAuditLog({
              action: reason === 'timeout' ? 'SESSION_TIMEOUT_LOGOUT' : 'USER_LOGOUT',
              targetCollection: 'users',
              targetId: uid,
              summary:
                reason === 'timeout'
                  ? 'Automatic logout after 30 minutes of inactivity'
                  : 'User signed out manually',
            }).catch(() => {}),
            new Promise((resolve) => window.setTimeout(resolve, 1500)),
          ]);
        }
      } finally {
        try {
          await auth.signOut();
        } finally {
          signingOutRef.current = false;
        }
      }
    },
    []
  );

  // Security: Inactivity session monitor (30 min idle timeout, 60s countdown warning)
  useEffect(() => {
    if (!fbUser) {
      setIdleWarnSeconds(null);
      return;
    }

    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    const WARNING_THRESHOLD_MS = 29 * 60 * 1000;
    lastActivityRef.current = Date.now();

    const recordActivity = () => {
      // Only reset automatically while warning banner isn't actively counting down
      setIdleWarnSeconds((prev) => {
        if (prev === null) {
          lastActivityRef.current = Date.now();
        }
        return prev;
      });
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((ev) =>
      window.addEventListener(ev, recordActivity, { passive: true })
    );

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        void handleSignOut('timeout');
      } else if (elapsed >= WARNING_THRESHOLD_MS) {
        const remainingSec = Math.max(
          1,
          Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000)
        );
        setIdleWarnSeconds(remainingSec);
      } else {
        setIdleWarnSeconds((prev) => (prev !== null ? null : prev));
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
    };
  }, [fbUser, handleSignOut]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('oilcom_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('oilcom_lang', lang);
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'oilcom_sidebar_collapsed',
        sidebarCollapsed ? 'true' : 'false'
      );
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    fetchPublicConfig()
      .then((cfg) => {
        if (cfg.googleMapsApiKey) {
          setGoogleMapsApiKey(cfg.googleMapsApiKey);
        }
      })
      .catch(() => {
        // Keep env fallback
      });
  }, []);

  // Public pre-login Homepage hero slides listener (active slides visible to all visitors)
  useEffect(() => {
    const q = query(collection(db, 'homepage_slides'), where('active', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<HomepageSlide, 'id'>),
          }))
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
        setHomepageSlides(items);
      },
      (err) => {
        console.warn('Public homepage slides listener fallback:', err);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      setProfileLoaded(false);
      if (u) {
        setShowAuthScreen(false);
        try {
          const { isBootstrappedAdmin } = await ensureUserDocuments(u, lang);
          setBootstrappedAdmin(isBootstrappedAdmin);
          if (isBootstrappedAdmin) {
            await seedCatalogIfAdmin();
          }
        } catch (err) {
          console.error('Bootstrap error:', err);
        }
      } else {
        setBootstrappedAdmin(false);
        setUserDoc(null);
        setCustomerProfile(null);
        setRewardsAccount(null);
        setPreviewRole(null);
        setProfileLoaded(true);
        setShowAuthScreen(false);
        setGuestRoute('home');
        lastAutoRouteKeyRef.current = '';
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Core user document, shared station/product catalog & personal notifications
  useEffect(() => {
    if (!authReady || !fbUser) return;
    const uid = fbUser.uid;
    const unsubs: (() => void)[] = [];

    let hadUserDoc = false;

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            hadUserDoc = true;
            setUserDoc(snap.data() as OilcomUser);
          } else if (hadUserDoc && !bootstrappedAdmin) {
            setUserDoc(null);
            auth.signOut().catch(() => {});
          }
          setProfileLoaded(true);
        },
        (err) => {
          setProfileLoaded(true);
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'system_settings', 'global'),
        (snap) => {
          if (snap.exists()) {
            setSettings(snap.data() as SystemSettings);
          }
        },
        (err) =>
          handleFirestoreError(err, OperationType.GET, 'system_settings/global')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'stations'),
        (snap) => {
          if (!snap.empty) {
            setStations(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Station, 'id'>) }))
            );
          } else {
            setStations(FALLBACK_STATIONS);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'stations')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'products'),
        (snap) => {
          if (!snap.empty) {
            setProducts(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
            );
          } else {
            setProducts(FALLBACK_PRODUCTS);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'products')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('userId', '==', uid)),
        (snap) => {
          setNotifications(
            sortByCreatedDesc(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AppNotification, 'id'>),
              }))
            )
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, fbUser]);

  const trueRole: UserRole = useMemo(() => {
    if (userDoc?.role) return userDoc.role;
    return bootstrappedAdmin ? 'admin' : 'customer';
  }, [userDoc, bootstrappedAdmin]);

  // Strict Role-Scoped Firestore Subscriptions — users ONLY subscribe to data belonging to their role/station
  useEffect(() => {
    if (!authReady || !fbUser || !profileLoaded) {
      setCustomerProfile(null);
      setRewardsAccount(null);
      setAddresses([]);
      setPromotions(FALLBACK_PROMOTIONS);
      setApprovedDealers([]);
      setMyAgents([]);
      setOrders([]);
      setAgentOrders([]);
      setManagerOrders([]);
      setAttendantOrders([]);
      setPayments([]);
      setDeliveries([]);
      setAgentDeliveries([]);
      setRewardsTx([]);
      setVouchers([]);
      setBusinesses([]);
      setBusinessMembers([]);
      setBusinessOrders([]);
      setInvoices([]);
      setInventory([]);
      setMovements([]);
      setStationStaff([]);
      setProvisions([]);
      setAllUsersAdmin([]);
      setAllAgentsAdmin([]);
      setAuditLogs([]);
      return;
    }

    const uid = fbUser.uid;
    const isBAdmin = bootstrappedAdmin;
    const isCustomerOrAdmin = trueRole === 'customer' || isBAdmin;
    const isAgent = trueRole === 'agent';
    const isPumpAttendant = trueRole === 'pump_attendant';
    const isManager = trueRole === 'station_manager' || trueRole === 'gas_manager';
    const isBusinessOrAdmin = trueRole === 'business' || isBAdmin;
    const unsubs: (() => void)[] = [];

    if (isCustomerOrAdmin) {
      unsubs.push(
        onSnapshot(
          doc(db, 'customer_profiles', uid),
          (snap) => {
            setCustomerProfile(snap.exists() ? (snap.data() as CustomerProfile) : null);
          },
          (err) => handleFirestoreError(err, OperationType.GET, `customer_profiles/${uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'rewards_accounts', uid),
          (snap) => {
            setRewardsAccount(snap.exists() ? (snap.data() as RewardsAccount) : null);
          },
          (err) => handleFirestoreError(err, OperationType.GET, `rewards_accounts/${uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'customer_addresses'), where('userId', '==', uid)),
          (snap) => {
            setAddresses(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<CustomerAddress, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'customer_addresses')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'vouchers'), where('userId', '==', uid)),
          (snap) => {
            setVouchers(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<Voucher, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'vouchers')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'promotions'),
          (snap) => {
            if (!snap.empty) {
              setPromotions(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Promotion, 'id'>) }))
              );
            } else {
              setPromotions(FALLBACK_PROMOTIONS);
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'promotions')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'agents'), where('approvalStatus', '==', 'approved')),
          (snap) => {
            setApprovedDealers(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AgentProfile, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'agents')
        )
      );

      const ordersQuery = isBAdmin
        ? collection(db, 'gas_orders')
        : query(collection(db, 'gas_orders'), where('customerId', '==', uid));
      unsubs.push(
        onSnapshot(
          ordersQuery,
          (snap) => {
            setOrders(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<GasOrder, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'gas_orders')
        )
      );

      const paymentsQuery = isBAdmin
        ? collection(db, 'payments')
        : query(collection(db, 'payments'), where('userId', '==', uid));
      unsubs.push(
        onSnapshot(
          paymentsQuery,
          (snap) => {
            setPayments(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<PaymentRecord, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      const deliveriesQuery = isBAdmin
        ? collection(db, 'deliveries')
        : query(collection(db, 'deliveries'), where('customerId', '==', uid));
      unsubs.push(
        onSnapshot(
          deliveriesQuery,
          (snap) => {
            setDeliveries(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<DeliveryRecord, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries')
        )
      );

      const rtxQuery = isBAdmin
        ? collection(db, 'rewards_transactions')
        : query(collection(db, 'rewards_transactions'), where('userId', '==', uid));
      unsubs.push(
        onSnapshot(
          rtxQuery,
          (snap) => {
            setRewardsTx(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<RewardsTransaction, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'rewards_transactions')
        )
      );
    } else {
      setCustomerProfile(null);
      setRewardsAccount(null);
      setAddresses([]);
      setVouchers([]);
      setApprovedDealers([]);
      setOrders([]);
      setPayments([]);
      setDeliveries([]);
      setRewardsTx([]);
    }

    if (isAgent) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'agents'), where('userId', '==', uid)),
          (snap) => {
            setMyAgents(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AgentProfile, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'agents/mine')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'gas_orders'), where('agentId', '==', uid)),
          (snap) => {
            setAgentOrders(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<GasOrder, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'gas_orders/agent')
        )
      );
    } else {
      setMyAgents([]);
      setAgentOrders([]);
    }

    if (isAgent || (isManager && !isBAdmin) || (isPumpAttendant && !isBAdmin)) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveries'), where('agentUid', '==', uid)),
          (snap) => {
            setAgentDeliveries(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<DeliveryRecord, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries/agent')
        )
      );
    } else {
      setAgentDeliveries([]);
    }

    if (isAgent || isBAdmin) {
      const invStockQuery = isBAdmin
        ? collection(db, 'agent_inventory')
        : query(collection(db, 'agent_inventory'), where('agentUid', '==', uid));
      unsubs.push(
        onSnapshot(
          invStockQuery,
          (snap) => {
            setInventory(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AgentInventoryItem, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'agent_inventory')
        )
      );

      const moveQuery = isBAdmin
        ? collection(db, 'stock_movements')
        : query(collection(db, 'stock_movements'), where('agentUid', '==', uid));
      unsubs.push(
        onSnapshot(
          moveQuery,
          (snap) => {
            setMovements(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<StockMovement, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'stock_movements')
        )
      );
    } else {
      setInventory([]);
      setMovements([]);
    }

    if (isManager && !isBAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'gas_orders'), where('stationManagerUid', '==', uid)),
          (snap) => {
            setManagerOrders(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<GasOrder, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'gas_orders/manager')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'station_staff'), where('managerUid', '==', uid)),
          (snap) => {
            setStationStaff(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<StationStaffMember, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'station_staff/manager')
        )
      );
    } else {
      setManagerOrders([]);
      if (!isBAdmin) {
        setStationStaff([]);
      }
    }

    if (isPumpAttendant && !isBAdmin) {
      let byStationList: GasOrder[] = [];
      let byClaimedList: GasOrder[] = [];
      const syncAttendantOrders = () => {
        const merged = new Map<string, GasOrder>();
        byStationList.forEach((o) => merged.set(o.id, o));
        byClaimedList.forEach((o) => merged.set(o.id, o));
        setAttendantOrders(sortByCreatedDesc(Array.from(merged.values())));
      };

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'gas_orders'),
            where('stationAttendantUids', 'array-contains', uid)
          ),
          (snap) => {
            byStationList = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<GasOrder, 'id'>),
            }));
            syncAttendantOrders();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'gas_orders/attendant_station')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'gas_orders'), where('attendantUid', '==', uid)),
          (snap) => {
            byClaimedList = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<GasOrder, 'id'>),
            }));
            syncAttendantOrders();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'gas_orders/attendant_claimed')
        )
      );
    } else {
      setAttendantOrders([]);
    }

    if (isBusinessOrAdmin) {
      const bizQuery = isBAdmin
        ? collection(db, 'businesses')
        : query(collection(db, 'businesses'), where('ownerId', '==', uid));
      unsubs.push(
        onSnapshot(
          bizQuery,
          (snap) => {
            setBusinesses(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<BusinessAccount, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'businesses')
        )
      );

      const membersQuery = isBAdmin
        ? collection(db, 'business_members')
        : query(collection(db, 'business_members'), where('ownerId', '==', uid));
      unsubs.push(
        onSnapshot(
          membersQuery,
          (snap) => {
            setBusinessMembers(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<BusinessMember, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'business_members')
        )
      );

      const bOrdersQuery = isBAdmin
        ? collection(db, 'business_orders')
        : query(collection(db, 'business_orders'), where('ownerId', '==', uid));
      unsubs.push(
        onSnapshot(
          bOrdersQuery,
          (snap) => {
            setBusinessOrders(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<BusinessOrder, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'business_orders')
        )
      );

      const invQuery = isBAdmin
        ? collection(db, 'invoices')
        : query(collection(db, 'invoices'), where('ownerId', '==', uid));
      unsubs.push(
        onSnapshot(
          invQuery,
          (snap) => {
            setInvoices(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<Invoice, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
        )
      );
    } else {
      setBusinesses([]);
      setBusinessMembers([]);
      setBusinessOrders([]);
      setInvoices([]);
    }

    if (isBAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setAllUsersAdmin(snap.docs.map((d) => d.data() as OilcomUser));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'agents'),
          (snap) => {
            setAllAgentsAdmin(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AgentProfile, 'id'>),
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'agents/all')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'station_staff'),
          (snap) => {
            setStationStaff(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<StationStaffMember, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'station_staff/all')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'role_provisions'),
          (snap) => {
            setProvisions(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<RoleProvision, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'role_provisions')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'audit_logs'),
          (snap) => {
            setAuditLogs(
              sortByCreatedDesc(
                snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<AuditLogEntry, 'id'>),
                }))
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'homepage_slides'),
          (snap) => {
            const items = snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<HomepageSlide, 'id'>),
              }))
              .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
            setAdminHomepageSlides(items);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'homepage_slides/all')
        )
      );
    } else {
      setAllUsersAdmin([]);
      setAllAgentsAdmin([]);
      setProvisions([]);
      setAuditLogs([]);
      setAdminHomepageSlides([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, fbUser, bootstrappedAdmin, trueRole, profileLoaded]);

  // Auto-sync Pump Attendant UID onto their assigned station's attendantUids array
  useEffect(() => {
    if (!authReady || !fbUser || trueRole !== 'pump_attendant') return;
    const assignedId = userDoc?.assignedStationId;
    if (!assignedId) return;
    const st = stations.find((s) => s.id === assignedId);
    if (!st || st.isDemoData) return;
    if (Array.isArray(st.attendantUids) && st.attendantUids.includes(fbUser.uid)) return;

    updateDoc(doc(db, 'stations', assignedId), {
      attendantUids: arrayUnion(fbUser.uid),
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Station rules require isPumpAttendantOfStation(stationId); retry automatically if doc updates
    });
  }, [authReady, fbUser, trueRole, userDoc?.assignedStationId, stations]);

  const effectiveUser: OilcomUser | null = useMemo(() => {
    if (!fbUser) return null;
    if (userDoc) return userDoc;
    return {
      uid: fbUser.uid,
      fullName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Mteja wa OILCOM',
      phone: fbUser.phoneNumber || '',
      email: fbUser.email || '',
      role: bootstrappedAdmin ? 'admin' : 'customer',
      language: lang,
      status: 'active',
      photoUrl: fbUser.photoURL || '',
    };
  }, [fbUser, userDoc, bootstrappedAdmin, lang]);

  const effectiveRole: UserRole = useMemo(() => {
    if (!effectiveUser) return 'customer';
    if (effectiveUser.role === 'admin' && previewRole) {
      return previewRole;
    }
    return effectiveUser.role;
  }, [effectiveUser, previewRole]);

  const mergedOrders = useMemo(() => {
    const map = new Map<string, GasOrder>();
    orders.forEach((o) => map.set(o.id, o));
    agentOrders.forEach((o) => map.set(o.id, o));
    managerOrders.forEach((o) => map.set(o.id, o));
    attendantOrders.forEach((o) => map.set(o.id, o));
    return sortByCreatedDesc(Array.from(map.values()));
  }, [orders, agentOrders, managerOrders, attendantOrders]);

  const mergedDeliveries = useMemo(() => {
    const map = new Map<string, DeliveryRecord>();
    deliveries.forEach((d) => map.set(d.id, d));
    agentDeliveries.forEach((d) => map.set(d.id, d));
    return sortByCreatedDesc(Array.from(map.values()));
  }, [deliveries, agentDeliveries]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Strictly partitioned navigation matrix: every role ONLY sees its own pages
  const navItems = useMemo(() => {
    const all: {
      route: AppRoute;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      roles: UserRole[];
    }[] = [
      { route: 'home', label: t(lang, 'navHome'), icon: Home, roles: ['customer', 'admin'] },
      { route: 'fuel', label: t(lang, 'navFuel'), icon: Fuel, roles: ['customer', 'admin'] },
      { route: 'gas', label: t(lang, 'navGas'), icon: Flame, roles: ['customer', 'admin'] },
      { route: 'rewards', label: t(lang, 'navRewards'), icon: Gift, roles: ['customer', 'admin'] },
      { route: 'orders', label: t(lang, 'navOrders'), icon: Truck, roles: ['customer', 'admin'] },
      { route: 'stations', label: t(lang, 'navStations'), icon: MapPin, roles: ['customer', 'admin'] },
      {
        route: 'pump_attendant',
        label: t(lang, 'navPumpAttendant'),
        icon: Fuel,
        roles: ['pump_attendant', 'admin'],
      },
      {
        route: 'station_manager',
        label: t(lang, 'navStationManager'),
        icon: Building2,
        roles: ['station_manager', 'gas_manager', 'admin'],
      },
      { route: 'agent', label: t(lang, 'navAgent'), icon: Store, roles: ['agent', 'admin'] },
      { route: 'business', label: t(lang, 'navBusiness'), icon: Briefcase, roles: ['business', 'admin'] },
      { route: 'admin', label: t(lang, 'navAdmin'), icon: ShieldCheck, roles: ['admin'] },
      {
        route: 'profile',
        label: t(lang, 'navProfile'),
        icon: UserIcon,
        roles: [
          'customer',
          'business',
          'agent',
          'pump_attendant',
          'station_manager',
          'gas_manager',
          'admin',
        ],
      },
    ];
    return all.filter((item) => item.roles.includes(effectiveRole));
  }, [lang, effectiveRole]);

  // Automatic landing & hard route guard: redirect immediately to pending destination or role's home
  useEffect(() => {
    if (!authReady || !fbUser || !profileLoaded) return;
    const key = `${fbUser.uid}:${effectiveRole}`;
    const allowedRoutes = navItems.map((n) => n.route);
    if (lastAutoRouteKeyRef.current !== key || !allowedRoutes.includes(route)) {
      lastAutoRouteKeyRef.current = key;
      if (pendingAuthRoute && allowedRoutes.includes(pendingAuthRoute)) {
        setRoute(pendingAuthRoute);
        setPendingAuthRoute(null);
      } else {
        setRoute(getDefaultRouteForRole(effectiveRole));
      }
    }
  }, [authReady, fbUser, profileLoaded, effectiveRole, navItems, route, pendingAuthRoute]);

  const searchResults = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return { products: [], stations: [], routes: [] };
    const allowedRoutes = new Set(navItems.map((n) => n.route));
    return {
      products:
        allowedRoutes.has('fuel') || allowedRoutes.has('gas') || allowedRoutes.has('business')
          ? products
              .filter((p) => {
                const target: AppRoute =
                  p.roleScope === 'fuel'
                    ? 'fuel'
                    : p.roleScope === 'business'
                      ? 'business'
                      : 'gas';
                if (!allowedRoutes.has(target)) return false;
                return (
                  p.nameSw.toLowerCase().includes(q) ||
                  p.nameEn.toLowerCase().includes(q) ||
                  p.sku.toLowerCase().includes(q)
                );
              })
              .slice(0, 4)
          : [],
      stations: allowedRoutes.has('stations')
        ? stations
            .filter(
              (s) =>
                s.name.toLowerCase().includes(q) ||
                s.city.toLowerCase().includes(q) ||
                s.address.toLowerCase().includes(q)
            )
            .slice(0, 4)
        : [],
      routes: navItems.filter((n) => n.label.toLowerCase().includes(q)),
    };
  }, [searchText, products, stations, navItems]);

  if (!splashDone || !authReady || (fbUser && !profileLoaded)) {
    return (
      <>
        <div
          className="min-h-[100dvh] flex flex-col items-center justify-between px-4 py-8 text-white relative overflow-hidden"
          style={{
            background:
              'radial-gradient(ellipse 85% 58% at 50% 48%, rgba(29, 78, 216, 0.44), transparent 72%), linear-gradient(180deg, #09122A 0%, #0E2B72 52%, #06112B 100%)',
          }}
        >
          {/* Top 3-Color OILCOM Bar */}
          <div className="absolute top-0 inset-x-0 h-1.5 grid grid-cols-3">
            <span className="bg-[#1D4ED8]" />
            <span className="bg-[#D92027]" />
            <span className="bg-[#F5B800]" />
          </div>

          <div aria-hidden="true" className="h-2 shrink-0" />

          {/* Centered Brand Logo + Tanker & O-GAS Showcase */}
          <div className="my-auto w-full max-w-md sm:max-w-lg flex flex-col items-center text-center gap-6 sm:gap-8 animate-[splash-fade-up_0.45s_ease-out_forwards]">
            <div className="flex flex-col items-center">
              <OilcomFullLogo className="w-44 sm:w-52 drop-shadow-[0_10px_28px_rgba(3,10,36,0.6)]" />
              <p className="mt-2.5 text-xs sm:text-sm italic font-bold text-[#FFD028] tracking-wide">
                Energy for a Better Tomorrow
              </p>
            </div>

            <div className="relative w-full flex items-end justify-center pt-1">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 inset-x-8 h-10 rounded-full bg-[#3B82F6]/25 blur-2xl"
              />
              <img
                src={OILCOM_TANKER_CUTOUT_SRC}
                alt="OILCOM Fuel Tanker"
                className="relative z-10 w-[64%] sm:w-[66%] -mr-4 h-auto max-h-[195px] sm:max-h-[245px] object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.72)]"
              />
              <img
                src={OILCOM_LPG_CYLINDERS_SRC}
                alt="O-GAS Cylinders"
                className="relative z-20 w-[37%] sm:w-[34%] h-auto max-h-[190px] sm:max-h-[235px] object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.75)]"
              />
            </div>
          </div>

          {/* Bottom Animated Progress Bar */}
          <div className="w-full max-w-[230px] flex flex-col items-center gap-2.5 pb-3">
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#D92027] via-[#F5B800] to-[#3B82F6] animate-[splash-progress_3.1s_cubic-bezier(0.22,1,0.36,1)_forwards]" />
            </div>
            <p className="text-xs font-semibold text-blue-100/85 tracking-wide">
              {lang === 'sw'
                ? 'Inapakia huduma za OILCOM...'
                : 'Loading OILCOM services...'}
            </p>
          </div>
        </div>
      </>
    );
  }

  if (!fbUser || !effectiveUser) {
    if (showAuthScreen) {
      return (
        <>
          <AuthScreen
            lang={lang}
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            onBackToHome={() => {
              setPendingAuthRoute(null);
              setShowAuthScreen(false);
            }}
          />
        </>
      );
    }

    const handleGuestNavigate = (next: AppRoute) => {
      if (next === 'home' || next === 'stations') {
        setGuestRoute(next);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setPendingAuthRoute(next);
      setShowAuthScreen(true);
    };

    const scrollToHomeSection = (sectionId: string) => {
      if (guestRoute !== 'home') {
        setGuestRoute('home');
        window.setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
        return;
      }
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
      <div
        className={`flex flex-col bg-[#EEF3FA] dark:bg-[#060B18] text-neutral-900 dark:text-neutral-100 ${
          guestRoute === 'stations' ? 'h-dvh overflow-hidden' : 'min-h-screen'
        }`}
      >
        {/* Tier 1: Deep Navy Utility Bar (desktop/tablet only — keeps mobile sticky height <= 15%) */}
        <div className="hidden sm:block bg-[#061A4D] text-white border-b border-white/10">
          <div className="w-full px-3 sm:px-6 lg:px-10 h-9 flex items-center justify-between gap-2 sm:gap-3 text-[11px] sm:text-xs">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0 overflow-hidden">
              <button
                type="button"
                onClick={() => handleGuestNavigate('stations')}
                className="inline-flex items-center gap-1.5 text-blue-100/95 hover:text-[#F5B800] transition-colors truncate cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#D92027] shrink-0" />
                <span className="truncate">Dar es Salaam, Tanzania</span>
              </button>
              <span className="hidden sm:inline-block h-3.5 w-px bg-white/20 shrink-0" />
              <a
                href="tel:+255736123456"
                className="hidden sm:inline-flex items-center gap-1.5 text-blue-100/95 hover:text-[#F5B800] transition-colors shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-[#D92027] shrink-0" />
                <span>+255 736 123 456</span>
              </a>
              <span className="hidden md:inline-block h-3.5 w-px bg-white/20 shrink-0" />
              <a
                href="mailto:info@oilcom.co.tz"
                className="hidden md:inline-flex items-center gap-1.5 text-blue-100/95 hover:text-[#F5B800] transition-colors shrink-0"
              >
                <Mail className="w-3.5 h-3.5 text-[#D92027] shrink-0" />
                <span>info@oilcom.co.tz</span>
              </a>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-1.5 pr-1">
                <a
                  href="tel:+255736123456"
                  aria-label={lang === 'sw' ? 'Piga Simu' : 'Call OILCOM'}
                  className="w-6 h-6 rounded-full bg-[#1877F2] hover:opacity-90 text-white flex items-center justify-center transition-opacity"
                >
                  <Phone className="w-3 h-3" />
                </a>
                <a
                  href="mailto:info@oilcom.co.tz"
                  aria-label={lang === 'sw' ? 'Tuma Barua Pepe' : 'Email OILCOM'}
                  className="w-6 h-6 rounded-full bg-[#D92027] hover:opacity-90 text-white flex items-center justify-center transition-opacity"
                >
                  <Mail className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => handleGuestNavigate('stations')}
                  aria-label={lang === 'sw' ? 'Ramani ya Vituo' : 'Station Map'}
                  className="w-6 h-6 rounded-full bg-[#16A34A] hover:opacity-90 text-white flex items-center justify-center transition-opacity cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                </button>
              </div>

              <span className="hidden sm:inline-block h-4 w-px bg-white/20 shrink-0" />

              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                aria-label="Toggle theme"
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#F5B800] cursor-pointer transition-colors"
              >
                {theme === 'light' ? (
                  <Moon className="w-3.5 h-3.5" />
                ) : (
                  <Sun className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')}
                className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <svg
                  viewBox="0 0 24 16"
                  className="w-4 h-2.5 rounded-[2px] shrink-0"
                  aria-hidden="true"
                >
                  <rect width="24" height="16" fill="#1EB53A" />
                  <polygon points="0,16 24,0 24,16" fill="#00A3DD" />
                  <path d="M-2 17 L26 -1" stroke="#FCD116" strokeWidth="5.2" />
                  <path d="M-2 17 L26 -1" stroke="#111111" strokeWidth="3.2" />
                </svg>
                <span>{lang === 'sw' ? 'Swahili' : 'English'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Public Sticky Corporate Navigation Bar */}
        <header
          className={`sticky top-0 z-30 bg-white dark:bg-[#0B1326] ${
            guestRoute === 'home'
              ? 'shadow-none border-b-0'
              : 'shadow-sm lg:shadow-md border-b border-neutral-200/90 dark:border-blue-950'
          }`}
        >
          {/* Tier 2: Crisp White Main Navigation Bar */}
          <div className="relative text-neutral-900 dark:text-white">
            <div
              className={`relative z-10 w-full px-3 sm:px-6 lg:px-10 flex items-center justify-between gap-2 sm:gap-6 ${
                guestRoute === 'stations'
                  ? 'h-12 sm:h-[64px]'
                  : 'h-[52px] sm:h-[64px]'
              }`}
            >
              {/* Brand Wordmark */}
              <button
                type="button"
                onClick={() => handleGuestNavigate('home')}
                className="flex items-center shrink-0 cursor-pointer relative z-20"
              >
                <OilcomWordmark
                  className={
                    guestRoute === 'stations'
                      ? 'h-7 sm:h-12 lg:h-[52px]'
                      : 'h-8 min-[390px]:h-9 sm:h-12 lg:h-[52px]'
                  }
                />
              </button>

              {/* Center Navigation Links (Desktop) */}
              <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-[13.5px] font-bold">
                <button
                  type="button"
                  onClick={() => handleGuestNavigate('home')}
                  className={`px-4 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    guestRoute === 'home'
                      ? 'bg-[#D92027] text-white shadow-[0_4px_12px_rgba(217,32,39,0.32)]'
                      : 'text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027]'
                  }`}
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>{t(lang, 'navHome')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToHomeSection('kuhusu-oilcom')}
                  className="py-1.5 text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'sw' ? 'Kuhusu Sisi' : 'About Us'}
                </button>
                <button
                  type="button"
                  onClick={() => handleGuestNavigate('gas')}
                  className="py-1.5 text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'sw' ? 'Huduma Zetu' : 'Our Services'}
                </button>
                <button
                  type="button"
                  onClick={() => handleGuestNavigate('stations')}
                  className={`px-3 py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    guestRoute === 'stations'
                      ? 'bg-[#D92027] text-white shadow-sm'
                      : 'text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800]'
                  }`}
                >
                  {lang === 'sw' ? 'Vituo Yetu' : 'Stations'}
                </button>
                <button
                  type="button"
                  onClick={() => handleGuestNavigate('fuel')}
                  className="py-1.5 text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t(lang, 'navFuel')}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToHomeSection('habari-muhimu')}
                  className="py-1.5 text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'sw' ? 'Habari' : 'News'}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToHomeSection('mawasiliano')}
                  className="py-1.5 text-[#081A4B] dark:text-neutral-200 hover:text-[#D92027] dark:hover:text-[#F5B800] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'sw' ? 'Mawasiliano' : 'Contact'}
                </button>
              </nav>

              {/* Right Compact Mobile Controls + Primary Sign In / Register CTA */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')}
                  aria-label="Toggle language"
                  className="sm:hidden min-h-[36px] px-2 rounded-full bg-neutral-100 dark:bg-blue-950/60 text-[#0B2A6F] dark:text-[#F5B800] text-[11px] font-bold cursor-pointer transition-colors"
                >
                  {lang.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                  aria-label="Toggle theme"
                  className="sm:hidden min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-neutral-100 dark:bg-blue-950/60 text-[#0B2A6F] dark:text-[#F5B800] cursor-pointer transition-colors"
                >
                  {theme === 'light' ? (
                    <Moon className="w-3.5 h-3.5" />
                  ) : (
                    <Sun className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAuthRoute(null);
                    setShowAuthScreen(true);
                  }}
                  className="rounded-full bg-[#D92027] hover:bg-[#b81b21] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_4px_14px_rgba(217,32,39,0.34)] transition-colors min-h-[36px] sm:min-h-0 px-3 sm:px-5 py-1.5 sm:py-2 text-[11px] sm:text-[13px]"
                >
                  <UserIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'sw' ? 'Ingia / Sajili' : 'Sign In / Register'}</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Public Page Content — Full-Bleed Edge-to-Edge (with mobile bottom nav clearance) */}
        <main
          className={`flex-1 w-full min-w-0 p-0 ${
            guestRoute === 'stations'
              ? 'min-h-0 flex flex-col pb-[58px] lg:pb-0'
              : 'pb-[82px] lg:pb-0'
          }`}
        >
          {guestRoute === 'home' ? (
            <HomeDashboard
              lang={lang}
              user={null}
              effectiveRole="customer"
              rewards={null}
              orders={[]}
              promotions={promotions}
              products={products}
              stations={stations}
              homepageSlides={homepageSlides}
              onNavigate={handleGuestNavigate}
              onRequestEmergencyFuel={() => {
                setFuelEmergencyMode(true);
                setPendingAuthRoute('fuel');
                setShowAuthScreen(true);
              }}
              onOpenAuth={() => {
                setPendingAuthRoute(null);
                setShowAuthScreen(true);
              }}
            />
          ) : (
            <StationsMapModule
              lang={lang}
              stations={stations}
              orders={[]}
              googleMapsApiKey={googleMapsApiKey}
              canManageStations={false}
              onOrderAtStation={(st, kind) => {
                setEphemeralSelectedStation(st);
                setPreselectedStationId(st.id);
                setPendingAuthRoute(kind === 'fuel' ? 'fuel' : 'gas');
                setShowAuthScreen(true);
              }}
            />
          )}
        </main>

        {/* Modern Mobile Bottom Navigation Bar */}
        <CurvedBottomNav
          ariaLabel={lang === 'sw' ? 'Menyu ya Chini' : 'Mobile Bottom Navigation'}
          activeId={guestRoute}
          onSelect={(nextRoute) => handleGuestNavigate(nextRoute)}
          items={[
            {
              id: 'home',
              label: t(lang, 'navHome'),
              icon: Home,
            },
            {
              id: 'stations',
              label: lang === 'sw' ? 'Vituo Yetu' : 'Stations',
              icon: MapPin,
            },
            {
              id: 'gas',
              label: 'O-GAS',
              icon: Flame,
            },
            {
              id: 'fuel',
              label: lang === 'sw' ? 'Mafuta' : 'Fuel',
              icon: Fuel,
            },
          ]}
        />
      </div>
    );
  }

  if (effectiveUser.status === 'suspended') {
    return (
      <>
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F4F7FB] dark:bg-[#060B18]">
          <div className="max-w-md rounded-2xl bg-white dark:bg-[#0E172E] border border-red-200 dark:border-red-900 p-8 text-center space-y-4">
            <h2 className="font-display text-xl font-bold text-red-600">
              {lang === 'sw' ? 'Akaunti Imesitishwa' : 'Account Suspended'}
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              {lang === 'sw'
                ? 'Tafadhali wasiliana na huduma kwa wateja wa OILCOM (+255 800 110 000).'
                : 'Please contact OILCOM customer support (+255 800 110 000).'}
            </p>
            <button
              type="button"
              onClick={() => void handleSignOut('manual')}
              className="px-5 py-2.5 rounded-xl bg-[#0B2A6F] text-white text-xs font-semibold cursor-pointer"
            >
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </>
    );
  }

  const navigate = (next: AppRoute) => {
    if (!navItems.some((n) => n.route === next)) return;
    if (next !== 'fuel') {
      setFuelEmergencyMode(false);
    }
    setRoute(next);
    setMobileDrawerOpen(false);
    setSearchOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    try {
      await Promise.all(
        unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true }))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications/batch');
    }
  };

  return (
    <div
      className={`overflow-x-hidden bg-[#F4F7FB] dark:bg-[#060B18] text-neutral-900 dark:text-neutral-100 flex flex-col ${
        route === 'stations' ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}
    >
      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Sidebar (260px expanded <-> 76px compact icon rail) */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 z-30 text-white bg-gradient-to-b from-[#0E358A] via-[#081E54] to-[#050C1F] border-r border-white/12 shadow-[8px_0_32px_rgba(3,8,24,0.35)] transition-all duration-200 ${
            sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'
          }`}
        >
          {/* OILCOM Top Accent Bar */}
          <div className="h-1 grid grid-cols-3 shrink-0">
            <span className="bg-[#2563EB]" />
            <span className="bg-[#D92027]" />
            <span className="bg-[#F5B800]" />
          </div>

          {/* Top Brand + Collapse Toggle Row */}
          <div
            className={`h-16 flex items-center border-b border-white/10 shrink-0 ${
              sidebarCollapsed ? 'justify-center px-2 relative' : 'justify-between px-4'
            }`}
          >
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title={lang === 'sw' ? 'Panua Menyu' : 'Expand Sidebar'}
                className="p-1.5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              >
                <OilcomCamelMark className="w-9 h-9" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate(getDefaultRouteForRole(effectiveRole))}
                  className="cursor-pointer min-w-0 flex items-center"
                >
                  <OilcomWordmark className="h-9" />
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  title={lang === 'sw' ? 'Kunja Menyu' : 'Collapse Sidebar'}
                  aria-label={lang === 'sw' ? 'Kunja Menyu' : 'Collapse Sidebar'}
                  className="p-1.5 rounded-lg text-blue-200/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Account Summary Strip */}
          <button
            type="button"
            onClick={() => navigate('profile')}
            title={`${effectiveUser.fullName} (${effectiveRole})`}
            className={`w-full border-b border-white/10 bg-white/[0.04] hover:bg-white/[0.08] transition-colors text-left cursor-pointer shrink-0 flex items-center ${
              sidebarCollapsed ? 'justify-center py-3 px-2' : 'gap-3 px-4 py-3'
            }`}
          >
            {effectiveUser.photoUrl ? (
              <img
                src={effectiveUser.photoUrl}
                alt={effectiveUser.fullName}
                className="w-9 h-9 rounded-full object-cover border border-[#F5B800]/60 shrink-0"
              />
            ) : (
              <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#F5B800] to-[#D97706] text-[#071A4A] font-display font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                {(effectiveUser.fullName || 'O')
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </span>
            )}
            {!sidebarCollapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">
                    {effectiveUser.fullName}
                  </p>
                  <p className="text-[10px] text-blue-200/70 truncate mt-0.5 uppercase tracking-wider font-mono-num">
                    {effectiveRole === 'admin'
                      ? 'Admin Account'
                      : effectiveRole.replace('_', ' ')}
                  </p>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-blue-200/60 shrink-0" />
              </>
            )}
          </button>

          {/* Categorized Navigation Menu */}
          {(() => {
            const primaryRoutes: AppRoute[] = [
              'home',
              'fuel',
              'gas',
              'rewards',
              'orders',
              'stations',
            ];
            const opsRoutes: AppRoute[] = [
              'pump_attendant',
              'station_manager',
              'agent',
              'business',
              'admin',
            ];
            const primaryItems = navItems.filter((i) =>
              primaryRoutes.includes(i.route)
            );
            const opsItems = navItems.filter((i) => opsRoutes.includes(i.route));
            const profileItem = navItems.find((i) => i.route === 'profile');
            const activeOrdersCount = mergedOrders.filter(
              (o) => o.status !== 'delivered' && o.status !== 'cancelled'
            ).length;

            const renderNavButton = (item: (typeof navItems)[number]) => {
              const Icon = item.icon;
              const active = route === item.route;
              const badgeCount =
                item.route === 'orders'
                  ? activeOrdersCount
                  : item.route === 'profile'
                    ? unreadCount
                    : 0;

              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigate(item.route)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`group relative w-full flex items-center rounded-xl text-[13px] transition-all cursor-pointer whitespace-nowrap ${
                    sidebarCollapsed
                      ? 'justify-center py-2.5 px-2'
                      : 'gap-3 px-3 py-2.5'
                  } ${
                    active
                      ? 'bg-white/14 text-white font-bold border border-[#F5B800]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                      : 'text-blue-100/75 hover:text-white hover:bg-white/[0.08] font-medium border border-transparent'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F5B800]" />
                  )}
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                      active
                        ? 'text-[#F5B800]'
                        : 'text-blue-200/80 group-hover:text-white'
                    }`}
                  />
                  {!sidebarCollapsed && (
                    <span className="truncate flex-1 text-left">{item.label}</span>
                  )}
                  {badgeCount > 0 && (
                    <span
                      className={`${
                        sidebarCollapsed
                          ? 'absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-[#38BDF8]'
                          : 'min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#2563EB] text-white text-[10px] font-bold font-mono-num flex items-center justify-center'
                      }`}
                    >
                      {!sidebarCollapsed ? (badgeCount > 9 ? '9+' : badgeCount) : null}
                    </span>
                  )}
                </button>
              );
            };

            return (
              <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {primaryItems.length > 0 && (
                  <div className="space-y-1">
                    <p
                      className={`text-[10px] font-bold uppercase tracking-widest text-blue-200/50 pb-1 ${
                        sidebarCollapsed ? 'text-center' : 'px-3'
                      }`}
                    >
                      {sidebarCollapsed ? 'MENU' : 'MENU'}
                    </p>
                    {primaryItems.map(renderNavButton)}
                  </div>
                )}

                {opsItems.length > 0 && (
                  <div className="pt-2.5 border-t border-white/10 space-y-1">
                    {!sidebarCollapsed && (
                      <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-blue-200/50">
                        {lang === 'sw' ? 'USIMAMIZI' : 'OPERATIONS'}
                      </p>
                    )}
                    {opsItems.map(renderNavButton)}
                  </div>
                )}

                {profileItem && (
                  <div className="pt-2.5 border-t border-white/10 space-y-1">
                    {renderNavButton(profileItem)}
                  </div>
                )}
              </nav>
            );
          })()}

          {/* Sidebar Footer: Expand Toggle (when collapsed) & Sign Out */}
          <div className="p-2.5 border-t border-white/10 space-y-1 shrink-0 bg-black/20">
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title={lang === 'sw' ? 'Panua Menyu' : 'Expand Sidebar'}
                className="w-full flex items-center justify-center py-2 rounded-xl text-blue-200/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut('manual')}
              title={t(lang, 'signOut')}
              className={`w-full flex items-center rounded-xl text-xs font-semibold text-red-200/90 hover:text-white hover:bg-red-500/20 transition-colors cursor-pointer ${
                sidebarCollapsed ? 'justify-center py-2.5' : 'gap-3 px-3 py-2.5'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>{t(lang, 'signOut')}</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative w-72 max-w-[82vw] bg-gradient-to-b from-[#0E358A] via-[#081E54] to-[#050C1F] text-white h-full flex flex-col z-10 border-r border-white/15">
              <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
                <OilcomWordmark className="h-9" />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1.5 rounded-lg bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.route;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                        active
                          ? 'bg-white/15 text-white font-bold border border-[#F5B800]/40'
                          : 'text-blue-100/90 hover:bg-white/10'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F5B800]' : ''}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    void handleSignOut('manual');
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-200 hover:text-white hover:bg-red-500/20 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'signOut')}</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport Column */}
        <div
          className={`flex-1 flex flex-col min-w-0 min-h-0 transition-all duration-200 ${
            sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[260px]'
          }`}
        >
          {/* 3-Zone Top Header Bar */}
          <header
            className={`${
              route === 'stations' ? 'h-11 lg:h-16' : 'h-[52px] sm:h-14 lg:h-16'
            } sticky top-0 z-30 bg-[#0B2A6F] lg:bg-white/95 lg:dark:bg-[#0B1326]/95 lg:backdrop-blur-md border-b border-white/10 lg:border-neutral-200 lg:dark:border-blue-950 px-2.5 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-2`}
          >
            {/* Zone 1: Brand / Drawer Trigger */}
            <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1 lg:flex-initial overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open menu"
                className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => navigate(getDefaultRouteForRole(effectiveRole))}
                className="lg:hidden flex items-center gap-1.5 cursor-pointer min-w-0 text-left overflow-hidden"
              >
                <OilcomWordmark
                  className={
                    route === 'stations'
                      ? 'h-6 min-[390px]:h-7 max-w-full'
                      : 'h-7 min-[390px]:h-8 max-w-full'
                  }
                />
              </button>
              <span className="hidden lg:inline font-display font-bold text-sm text-neutral-900 dark:text-white truncate">
                {navItems.find((n) => n.route === route)?.label || 'OILCOM'}
              </span>
            </div>

            {/* Zone 2: Concise Quick Search Trigger */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setSearchOpen(true);
              }}
              className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/10 lg:bg-neutral-100 lg:dark:bg-[#0E172E] border border-transparent lg:border-neutral-200 lg:dark:border-blue-950 text-xs text-blue-100/80 lg:text-neutral-500 lg:dark:text-neutral-400 w-56 lg:w-64 cursor-pointer shrink-0"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'searchPlaceholder')}</span>
            </button>

            {/* Zone 3: PWA Install, Search (mobile), Language, Theme & Notifications */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <PWAInstallButton lang={lang} variant="compact" />
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setSearchOpen(true);
                }}
                aria-label="Search"
                className="sm:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/15 cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')}
                className="min-h-[38px] lg:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-lg bg-white/10 lg:bg-neutral-100 lg:dark:bg-[#0E172E] text-white lg:text-neutral-800 lg:dark:text-neutral-200 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-[#F5B800]" />
                {lang.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                aria-label="Toggle theme"
                className="min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-2 rounded-lg bg-white/10 lg:bg-neutral-100 lg:dark:bg-[#0E172E] text-white lg:text-neutral-800 lg:dark:text-neutral-200 cursor-pointer shrink-0"
              >
                {theme === 'light' ? (
                  <Moon className="w-4 h-4 text-[#F5B800]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#F5B800]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setNotifOpen((prev) => !prev);
                }}
                aria-label="Notifications"
                className="relative min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-2 rounded-lg bg-white/10 lg:bg-neutral-100 lg:dark:bg-[#0E172E] text-white lg:text-neutral-800 lg:dark:text-neutral-200 cursor-pointer shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D92027] text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Search Command Modal */}
          {searchOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/55 flex items-start justify-center p-2.5 pt-16 sm:p-4 sm:pt-20"
              onClick={() => setSearchOpen(false)}
            >
              <div
                className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-3.5 sm:p-4 shadow-xl space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2 border-b border-neutral-100 dark:border-blue-950 pb-2.5">
                  <Search className="w-4 h-4 text-[#F5B800] shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setSearchOpen(false);
                      if (e.key === 'Enter' && searchResults.routes[0]) {
                        navigate(searchResults.routes[0].route);
                      }
                    }}
                    placeholder={t(lang, 'searchPlaceholder')}
                    className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-white focus:outline-none"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText('')}
                      className="text-xs text-neutral-400 hover:text-neutral-600 px-1.5 cursor-pointer"
                    >
                      {lang === 'sw' ? 'Futa' : 'Clear'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    aria-label="Close search"
                    className="p-1 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {searchText.trim() ? (
                  <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
                    {searchResults.routes.map((r) => (
                      <button
                        key={r.route}
                        type="button"
                        onClick={() => navigate(r.route)}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-blue-950/40 font-semibold text-neutral-900 dark:text-white cursor-pointer"
                      >
                        {r.label}
                      </button>
                    ))}
                    {searchResults.products.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          navigate(
                            p.roleScope === 'fuel'
                              ? 'fuel'
                              : p.roleScope === 'business'
                                ? 'business'
                                : 'gas'
                          )
                        }
                        className="w-full text-left p-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-blue-950/40 flex justify-between gap-2 text-neutral-900 dark:text-white cursor-pointer"
                      >
                        <span className="truncate">{lang === 'sw' ? p.nameSw : p.nameEn}</span>
                        <span className="font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800] shrink-0">
                          TZS {p.priceTzs.toLocaleString()}
                        </span>
                      </button>
                    ))}
                    {searchResults.stations.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => navigate('stations')}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-blue-950/40 cursor-pointer"
                      >
                        <p className="font-semibold text-neutral-900 dark:text-white">{s.name}</p>
                        <p className="text-neutral-500">{s.address}</p>
                      </button>
                    ))}
                    {searchResults.routes.length === 0 &&
                      searchResults.products.length === 0 &&
                      searchResults.stations.length === 0 && (
                        <p className="text-center text-neutral-500 py-4">
                          {t(lang, 'noResults')}
                        </p>
                      )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                      {lang === 'sw' ? 'Njia za Haraka' : 'Quick Links'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {navItems.slice(0, 7).map((n) => (
                        <button
                          key={n.route}
                          type="button"
                          onClick={() => navigate(n.route)}
                          className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-blue-950/60 text-neutral-800 dark:text-neutral-200 text-xs font-medium hover:bg-[#F5B800] hover:text-[#0B2A6F] transition-colors cursor-pointer"
                        >
                          {n.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Notifications Drawer / Modal */}
          {notifOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/55 flex items-start justify-center sm:justify-end p-2.5 pt-16 sm:p-4 sm:pt-18"
              onClick={() => setNotifOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 shadow-xl space-y-4 max-h-[78vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2 border-b border-neutral-100 dark:border-blue-950 pb-3">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#F5B800]" />
                    <h2 className="font-display font-bold text-base text-neutral-900 dark:text-white">
                      {t(lang, 'notifications')} ({unreadCount})
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllNotificationsRead}
                        className="text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] hover:underline cursor-pointer"
                      >
                        {lang === 'sw' ? 'Soma zote' : 'Mark all read'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                      className="p-1 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-blue-950">
                  {notifications.length === 0 ? (
                    <div className="py-10 text-center text-xs text-neutral-500">
                      {lang === 'sw'
                        ? 'Huna arifu mpya kwa sasa.'
                        : 'You have no notifications yet.'}
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`py-3 flex items-start justify-between gap-3 ${
                          n.read ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            {!n.read && (
                              <span className="w-2 h-2 rounded-full bg-[#F5B800] shrink-0" />
                            )}
                            <p className="font-semibold text-xs text-neutral-900 dark:text-white">
                              {lang === 'sw' ? n.titleSw : n.titleEn}
                            </p>
                          </div>
                          <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1">
                            {lang === 'sw' ? n.bodySw : n.bodyEn}
                          </p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(n.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#F5B800] text-[#0B2A6F] text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            {lang === 'sw' ? 'Soma' : 'Read'}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('profile');
                  }}
                  className="w-full py-2 rounded-xl bg-neutral-100 dark:bg-blue-950/60 text-xs font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer"
                >
                  {lang === 'sw' ? 'Fungua Wasifu & Msaada' : 'Open Profile & Settings'}
                </button>
              </div>
            </div>
          )}

          {/* Main Content Container */}
          <main
            className={`flex-1 w-full mx-auto min-w-0 ${
              route === 'stations'
                ? 'min-h-0 flex flex-col p-0 pb-[58px] lg:pb-0 max-w-none'
                : route === 'home'
                  ? 'p-0 pb-[84px] lg:p-0 lg:pb-0 max-w-none'
                  : 'max-w-7xl p-3 sm:p-5 lg:p-7 pb-[92px] lg:pb-8'
            }`}
          >
            {route === 'home' && (effectiveRole === 'customer' || effectiveRole === 'admin') && (
              <HomeDashboard
                lang={lang}
                user={effectiveUser}
                effectiveRole={effectiveRole}
                rewards={rewardsAccount}
                orders={mergedOrders}
                promotions={promotions}
                products={products}
                stations={stations}
                homepageSlides={homepageSlides}
                adminHomepageSlides={
                  bootstrappedAdmin ? adminHomepageSlides : homepageSlides
                }
                onNavigate={navigate}
                onRequestEmergencyFuel={() => {
                  setFuelEmergencyMode(true);
                  setRoute('fuel');
                  setMobileDrawerOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {(route === 'fuel' || route === 'gas') &&
              (effectiveRole === 'customer' || effectiveRole === 'admin') && (
                <FuelAndGasModule
                  mode={route}
                  lang={lang}
                  user={effectiveUser}
                  products={products}
                  stations={
                    ephemeralSelectedStation &&
                    !stations.some((s) => s.id === ephemeralSelectedStation.id)
                      ? [...stations, ephemeralSelectedStation]
                      : stations
                  }
                  dealers={approvedDealers}
                  addresses={addresses}
                  vouchers={vouchers}
                  preselectedStationId={preselectedStationId}
                  initialEmergency={route === 'fuel' ? fuelEmergencyMode : false}
                  googleMapsApiKey={googleMapsApiKey}
                  onOrderSuccess={() => {
                    // Keep user on confirmation banner; Orders tab updates in real time
                  }}
                />
              )}

            {route === 'rewards' && (effectiveRole === 'customer' || effectiveRole === 'admin') && (
              <RewardsModule
                lang={lang}
                user={effectiveUser}
                effectiveRole={effectiveRole}
                profile={customerProfile}
                rewards={rewardsAccount}
                transactions={rewardsTx}
                vouchers={vouchers}
                promotions={promotions}
                settings={settings}
              />
            )}

            {route === 'orders' && (effectiveRole === 'customer' || effectiveRole === 'admin') && (
              <OrdersAndPaymentsModule
                lang={lang}
                effectiveRole={effectiveRole}
                orders={mergedOrders}
                payments={payments}
                deliveries={mergedDeliveries}
                stations={stations}
                googleMapsApiKey={googleMapsApiKey}
              />
            )}

            {route === 'stations' && (effectiveRole === 'customer' || effectiveRole === 'admin') && (
              <StationsMapModule
                lang={lang}
                stations={stations}
                orders={mergedOrders}
                googleMapsApiKey={googleMapsApiKey}
                canManageStations={trueRole === 'admin'}
                onOrderAtStation={(st, orderKind) => {
                  const isCatalogStation = stations.some((s) => s.id === st.id);
                  setEphemeralSelectedStation(isCatalogStation ? null : st);
                  setPreselectedStationId(st.id);
                  navigate(orderKind || (st.hasGas !== false ? 'gas' : 'fuel'));
                }}
              />
            )}

            {route === 'station_manager' &&
              (effectiveRole === 'station_manager' ||
                effectiveRole === 'gas_manager' ||
                effectiveRole === 'admin') && (
                <StationManagerModule
                  lang={lang}
                  user={effectiveUser}
                  effectiveRole={effectiveRole}
                  stations={stations}
                  staff={stationStaff}
                  orders={mergedOrders}
                  deliveries={mergedDeliveries}
                  settings={settings}
                />
              )}

            {route === 'pump_attendant' &&
              (effectiveRole === 'pump_attendant' || effectiveRole === 'admin') && (
                <PumpAttendantModule
                  lang={lang}
                  user={effectiveUser}
                  effectiveRole={effectiveRole}
                  stations={stations}
                  orders={mergedOrders}
                  deliveries={mergedDeliveries}
                  settings={settings}
                  googleMapsApiKey={googleMapsApiKey}
                />
              )}

            {route === 'business' && (effectiveRole === 'business' || effectiveRole === 'admin') && (
              <BusinessPortalModule
                lang={lang}
                user={effectiveUser}
                business={businesses[0] || null}
                members={businessMembers}
                businessOrders={businessOrders}
                invoices={invoices}
                products={products}
                googleMapsApiKey={googleMapsApiKey}
              />
            )}

            {route === 'agent' && (effectiveRole === 'agent' || effectiveRole === 'admin') && (
              <AgentPortalModule
                lang={lang}
                user={effectiveUser}
                effectiveRole={effectiveRole}
                agentProfile={myAgents[0] || null}
                orders={mergedOrders}
                deliveries={mergedDeliveries}
                inventory={inventory}
                movements={movements}
                stations={stations}
                products={products}
                settings={settings}
                googleMapsApiKey={googleMapsApiKey}
              />
            )}

            {route === 'admin' && effectiveRole === 'admin' && (
              <AdminConsoleModule
                lang={lang}
                users={allUsersAdmin}
                businesses={businesses}
                agents={allAgentsAdmin.length > 0 ? allAgentsAdmin : approvedDealers}
                orders={mergedOrders}
                deliveries={mergedDeliveries}
                products={products}
                stations={stations}
                stationStaff={stationStaff}
                provisions={provisions}
                rewardsTx={rewardsTx}
                inventory={inventory}
                auditLogs={auditLogs}
                settings={settings}
                homepageSlides={
                  bootstrappedAdmin ? adminHomepageSlides : homepageSlides
                }
                googleMapsApiKey={googleMapsApiKey}
              />
            )}

            {route === 'profile' && (
              <ProfileAndSupportModule
                lang={lang}
                setLang={setLang}
                theme={theme}
                setTheme={setTheme}
                user={effectiveUser}
                effectiveRole={effectiveRole}
                setPreviewRole={setPreviewRole}
                profile={customerProfile}
                addresses={addresses}
                notifications={notifications}
                googleMapsApiKey={googleMapsApiKey}
                onSignOut={() => handleSignOut('manual')}
              />
            )}
          </main>

          {/* Strict Role-Scoped Curved-Notch Mobile Bottom Navigation Bar */}
          {(() => {
            const mobileTabs: {
              id: AppRoute;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
            }[] =
              effectiveRole === 'customer'
                ? [
                    { id: 'home', label: t(lang, 'navHome'), icon: Home },
                    { id: 'orders', label: lang === 'sw' ? 'Oda' : 'Orders', icon: Truck },
                    { id: 'stations', label: 'Maps', icon: MapPin },
                    { id: 'rewards', label: 'Rewards', icon: Gift },
                    { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                  ]
                : effectiveRole === 'admin'
                  ? [
                      { id: 'admin', label: t(lang, 'navAdmin'), icon: ShieldCheck },
                      { id: 'station_manager', label: lang === 'sw' ? 'Vituo' : 'Stations', icon: Building2 },
                      { id: 'agent', label: t(lang, 'navAgent'), icon: Store },
                      { id: 'orders', label: lang === 'sw' ? 'Oda' : 'Orders', icon: Truck },
                      { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                    ]
                  : effectiveRole === 'agent'
                    ? [
                        { id: 'agent', label: t(lang, 'navAgent'), icon: Store },
                        { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                      ]
                    : effectiveRole === 'pump_attendant'
                      ? [
                          { id: 'pump_attendant', label: t(lang, 'navPumpAttendant'), icon: Fuel },
                          { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                        ]
                      : effectiveRole === 'station_manager' || effectiveRole === 'gas_manager'
                        ? [
                            { id: 'station_manager', label: t(lang, 'navStationManager'), icon: Building2 },
                            { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                          ]
                        : [
                            { id: 'business', label: t(lang, 'navBusiness'), icon: Briefcase },
                            { id: 'profile', label: t(lang, 'navProfile'), icon: UserIcon },
                          ];

            return (
              <CurvedBottomNav
                ariaLabel={lang === 'sw' ? 'Menyu ya Chini' : 'Mobile Bottom Navigation'}
                items={mobileTabs}
                activeId={route}
                onSelect={(nextRoute) => navigate(nextRoute)}
              />
            );
          })()}
        </div>
      </div>

      {idleWarnSeconds !== null && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-[#F5B800] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-neutral-900 dark:text-white">
                  {lang === 'sw'
                    ? 'Muda wa Kikao Unakaribia Kuisha'
                    : 'Session Timeout Warning'}
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 leading-relaxed">
                  {lang === 'sw'
                    ? 'Kwa usalama wa akaunti yako, utatolewa nje baada ya sekunde'
                    : 'For your account security, you will be signed out in'}{' '}
                  <span className="font-mono-num font-bold text-[#D92027] dark:text-red-400">
                    {idleWarnSeconds}s
                  </span>
                  .
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleSignOut('manual')}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-900 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
              >
                {t(lang, 'signOut')}
              </button>
              <button
                type="button"
                onClick={() => {
                  lastActivityRef.current = Date.now();
                  setIdleWarnSeconds(null);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B2A6F] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'sw' ? 'Endelea Kuwa Ndani' : 'Stay Signed In'}
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}
