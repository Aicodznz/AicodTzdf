import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  CheckCircle2,
  Flame,
  Fuel,
  Search,
  Send,
  ShieldCheck,
  Store,
  User,
  Users,
} from 'lucide-react';
import { sendAdminNotifications } from '../lib/firestoreActions';
import type {
  AgentProfile,
  AuditLogEntry,
  GasOrder,
  Language,
  OilcomUser,
  Station,
  UserRole,
} from '../types/oilcom';
import { formatTimestamp } from './OilcomBrand';

type AudienceGroup =
  | 'individual'
  | 'customers'
  | 'agents'
  | 'pump_attendants'
  | 'managers'
  | 'emergency'
  | 'everyone';

type TargetScope = 'all' | 'single';
type EmergencySubGroup = 'both' | 'customers' | 'attendants';
type EmergencyOrderTarget = 'both' | 'customer' | 'attendant';
type NotificationCategory = 'order' | 'rewards' | 'business' | 'agent' | 'system';

interface AdminNotificationsCenterProps {
  lang: Language;
  users: OilcomUser[];
  agents: AgentProfile[];
  stations: Station[];
  orders: GasOrder[];
  auditLogs: AuditLogEntry[];
  onNotifySuccess?: (message: string) => void;
}

const ROLE_LABELS: Record<UserRole, { sw: string; en: string }> = {
  customer: { sw: 'Mteja', en: 'Customer' },
  business: { sw: 'Biashara (B2B)', en: 'Business' },
  agent: { sw: 'Wakala wa O-GAS', en: 'O-GAS Agent' },
  pump_attendant: { sw: 'Mtu wa Pamp Station', en: 'Pump Attendant' },
  station_manager: { sw: 'Meneja wa Kituo', en: 'Station Manager' },
  gas_manager: { sw: 'Meneja wa Gesi', en: 'Gas Manager' },
  admin: { sw: 'Admin', en: 'Admin' },
};

export function AdminNotificationsCenter({
  lang,
  users,
  agents,
  stations,
  orders,
  auditLogs,
  onNotifySuccess,
}: AdminNotificationsCenterProps) {
  const [group, setGroup] = useState<AudienceGroup>('customers');
  const [scope, setScope] = useState<TargetScope>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUserUid, setSelectedUserUid] = useState('');
  const [emergencySubGroup, setEmergencySubGroup] = useState<EmergencySubGroup>('both');
  const [selectedEmergencyOrderId, setSelectedEmergencyOrderId] = useState('');
  const [emergencyOrderTarget, setEmergencyOrderTarget] =
    useState<EmergencyOrderTarget>('both');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [category, setCategory] = useState<NotificationCategory>('system');
  const [titleSw, setTitleSw] = useState('');
  const [bodySw, setBodySw] = useState('');
  const [showEnglishFields, setShowEnglishFields] = useState(false);
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');

  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const stationNameById = useMemo(() => {
    const map = new Map<string, string>();
    stations.forEach((s) => map.set(s.id, s.name));
    return map;
  }, [stations]);

  const agentByUid = useMemo(() => {
    const map = new Map<string, AgentProfile>();
    agents.forEach((a) => map.set(a.userId, a));
    return map;
  }, [agents]);

  const userByUid = useMemo(() => {
    const map = new Map<string, OilcomUser>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const emergencyOrders = useMemo(
    () => orders.filter((o) => Boolean(o.isEmergency)),
    [orders]
  );

  const activeUsers = useMemo(
    () => (includeInactive ? users : users.filter((u) => u.status === 'active')),
    [users, includeInactive]
  );

  const customers = useMemo(
    () => activeUsers.filter((u) => u.role === 'customer'),
    [activeUsers]
  );
  const agentUsers = useMemo(
    () => activeUsers.filter((u) => u.role === 'agent'),
    [activeUsers]
  );
  const pumpAttendants = useMemo(
    () => activeUsers.filter((u) => u.role === 'pump_attendant'),
    [activeUsers]
  );
  const managers = useMemo(
    () =>
      activeUsers.filter(
        (u) => u.role === 'station_manager' || u.role === 'gas_manager'
      ),
    [activeUsers]
  );

  const emergencyCustomerUids = useMemo(() => {
    const set = new Set<string>();
    emergencyOrders.forEach((o) => {
      if (o.customerId) set.add(o.customerId);
    });
    return Array.from(set);
  }, [emergencyOrders]);

  const emergencyAttendantUids = useMemo(() => {
    const set = new Set<string>();
    pumpAttendants.forEach((u) => set.add(u.uid));
    emergencyOrders.forEach((o) => {
      if (o.attendantUid) set.add(o.attendantUid);
      (o.stationAttendantUids || []).forEach((uid) => set.add(uid));
    });
    return Array.from(set);
  }, [pumpAttendants, emergencyOrders]);

  const selectableSinglePool = useMemo(() => {
    let base: OilcomUser[] = [];
    if (group === 'individual') base = users;
    else if (group === 'customers') base = users.filter((u) => u.role === 'customer');
    else if (group === 'agents') base = users.filter((u) => u.role === 'agent');
    else if (group === 'pump_attendants')
      base = users.filter((u) => u.role === 'pump_attendant');
    else if (group === 'managers')
      base = users.filter(
        (u) => u.role === 'station_manager' || u.role === 'gas_manager'
      );

    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;
    return base.filter((u) => {
      const stationName = u.assignedStationId
        ? stationNameById.get(u.assignedStationId) || ''
        : '';
      const bizName = agentByUid.get(u.uid)?.businessName || '';
      const roleLabel = ROLE_LABELS[u.role]?.sw || u.role;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        stationName.toLowerCase().includes(q) ||
        bizName.toLowerCase().includes(q) ||
        roleLabel.toLowerCase().includes(q)
      );
    });
  }, [group, users, searchTerm, stationNameById, agentByUid]);

  const activeEmergencyOrder = useMemo(() => {
    if (emergencyOrders.length === 0) return null;
    return (
      emergencyOrders.find((o) => o.id === selectedEmergencyOrderId) ||
      emergencyOrders[0]
    );
  }, [emergencyOrders, selectedEmergencyOrderId]);

  const resolvedRecipients = useMemo(() => {
    const uids: string[] = [];
    let label = '';

    if (group === 'individual') {
      const picked =
        users.find((u) => u.uid === selectedUserUid) || selectableSinglePool[0];
      if (picked) {
        uids.push(picked.uid);
        label = `${picked.fullName} (${ROLE_LABELS[picked.role][lang]})`;
      }
    } else if (group === 'everyone') {
      activeUsers.forEach((u) => uids.push(u.uid));
      label = lang === 'sw' ? 'Watumiaji Wote' : 'All Users';
    } else if (group === 'customers') {
      if (scope === 'all') {
        customers.forEach((u) => uids.push(u.uid));
        label = lang === 'sw' ? 'Wateja Wote' : 'All Customers';
      } else {
        const picked =
          selectableSinglePool.find((u) => u.uid === selectedUserUid) ||
          selectableSinglePool[0];
        if (picked) {
          uids.push(picked.uid);
          label = `${lang === 'sw' ? 'Mteja' : 'Customer'}: ${picked.fullName}`;
        }
      }
    } else if (group === 'agents') {
      if (scope === 'all') {
        agentUsers.forEach((u) => uids.push(u.uid));
        label = lang === 'sw' ? 'Wakala Wote wa O-GAS' : 'All O-GAS Agents';
      } else {
        const picked =
          selectableSinglePool.find((u) => u.uid === selectedUserUid) ||
          selectableSinglePool[0];
        if (picked) {
          uids.push(picked.uid);
          label = `${lang === 'sw' ? 'Wakala' : 'Agent'}: ${picked.fullName}`;
        }
      }
    } else if (group === 'pump_attendants') {
      if (scope === 'all') {
        pumpAttendants.forEach((u) => uids.push(u.uid));
        label =
          lang === 'sw' ? 'Wahudumu Wote wa Pampu' : 'All Pump Attendants';
      } else {
        const picked =
          selectableSinglePool.find((u) => u.uid === selectedUserUid) ||
          selectableSinglePool[0];
        if (picked) {
          uids.push(picked.uid);
          label = `${lang === 'sw' ? 'Mhudumu wa Pampu' : 'Pump Attendant'}: ${picked.fullName}`;
        }
      }
    } else if (group === 'managers') {
      if (scope === 'all') {
        managers.forEach((u) => uids.push(u.uid));
        label = lang === 'sw' ? 'Mameneja Wote wa Vituo' : 'All Station Managers';
      } else {
        const picked =
          selectableSinglePool.find((u) => u.uid === selectedUserUid) ||
          selectableSinglePool[0];
        if (picked) {
          uids.push(picked.uid);
          label = `${lang === 'sw' ? 'Meneja' : 'Manager'}: ${picked.fullName}`;
        }
      }
    } else if (group === 'emergency') {
      if (scope === 'all') {
        if (emergencySubGroup === 'both' || emergencySubGroup === 'customers') {
          emergencyCustomerUids.forEach((uid) => uids.push(uid));
        }
        if (emergencySubGroup === 'both' || emergencySubGroup === 'attendants') {
          emergencyAttendantUids.forEach((uid) => uids.push(uid));
        }
        label =
          lang === 'sw'
            ? 'Emergency Fuel Delivery (Wote)'
            : 'Emergency Fuel Delivery (All)';
      } else if (activeEmergencyOrder) {
        if (
          emergencyOrderTarget === 'both' ||
          emergencyOrderTarget === 'customer'
        ) {
          if (activeEmergencyOrder.customerId) {
            uids.push(activeEmergencyOrder.customerId);
          }
        }
        if (
          emergencyOrderTarget === 'both' ||
          emergencyOrderTarget === 'attendant'
        ) {
          if (activeEmergencyOrder.attendantUid) {
            uids.push(activeEmergencyOrder.attendantUid);
          } else {
            (activeEmergencyOrder.stationAttendantUids || []).forEach((uid) =>
              uids.push(uid)
            );
            if (activeEmergencyOrder.stationId) {
              const st = stations.find((s) => s.id === activeEmergencyOrder.stationId);
              (st?.attendantUids || []).forEach((uid) => uids.push(uid));
            }
          }
        }
        label = `Emergency ${activeEmergencyOrder.orderNumber}`;
      }
    }

    const deduped = Array.from(new Set(uids.filter(Boolean)));
    const resolvedProfiles = deduped.map((uid) => {
      const found = userByUid.get(uid);
      if (found) return { uid, name: found.fullName, role: found.role };
      const orderMatch = emergencyOrders.find((o) => o.customerId === uid);
      return {
        uid,
        name: orderMatch?.customerName || uid,
        role: 'customer' as UserRole,
      };
    });

    return { uids: deduped, label, profiles: resolvedProfiles };
  }, [
    group,
    scope,
    selectedUserUid,
    selectableSinglePool,
    users,
    activeUsers,
    customers,
    agentUsers,
    pumpAttendants,
    managers,
    emergencySubGroup,
    emergencyCustomerUids,
    emergencyAttendantUids,
    activeEmergencyOrder,
    emergencyOrderTarget,
    userByUid,
    emergencyOrders,
    lang,
  ]);

  const sentHistoryLogs = useMemo(
    () =>
      auditLogs.filter((l) => l.action === 'ADMIN_BROADCAST_NOTIFICATION'),
    [auditLogs]
  );

  const handleGroupChange = (nextGroup: AudienceGroup) => {
    setGroup(nextGroup);
    setSelectedUserUid('');
    setSearchTerm('');
    setErrorMsg('');
    setSuccessMsg('');
    if (nextGroup === 'agents') setCategory('agent');
    else if (nextGroup === 'emergency') setCategory('order');
    else if (nextGroup === 'customers' && category === 'agent') setCategory('system');
  };

  const applyTemplate = (tpl: 'promo' | 'emergency' | 'ogas' | 'station') => {
    if (tpl === 'promo') {
      setCategory('rewards');
      setTitleSw('Ofa Maalum ya Pointi OILCOM');
      setBodySw(
        'Jaza mafuta au agiza O-GAS wiki hii kwenye kituo chochote cha OILCOM ujipatie pointi za ziada na zawadi.'
      );
      setTitleEn('OILCOM Bonus Points Offer');
      setBodyEn(
        'Refuel or order O-GAS at any OILCOM station this week to earn bonus loyalty points.'
      );
    } else if (tpl === 'emergency') {
      setCategory('order');
      setTitleSw('Tahadhari ya Emergency Fuel Delivery');
      setBodySw(
        'Timu ya dharura ya mafuta iko tayari barabarani. Hakikisha GPS na simu yako zinapatikana kwa mawasiliano ya haraka.'
      );
      setTitleEn('Emergency Fuel Delivery Update');
      setBodyEn(
        'Our roadside emergency fuel team is active. Please keep GPS and phone reachable for rapid dispatch.'
      );
    } else if (tpl === 'ogas') {
      setCategory('agent');
      setTitleSw('Mrejesho wa Stock ya Mitungi ya O-GAS');
      setBodySw(
        'Tafadhali hakikisha akiba ya mitungi ya 6kg, 15kg na 38kg imesasishwa kwenye mfumo kabla ya oda za leo.'
      );
      setTitleEn('O-GAS Cylinder Stock Reminder');
      setBodyEn(
        'Please verify your 6kg, 15kg, and 38kg O-GAS cylinder stock counts are up to date for today’s orders.'
      );
    } else {
      setCategory('system');
      setTitleSw('Taarifa Muhimu Kutoka OILCOM');
      setBodySw(
        'Bei elekezi na ratiba ya huduma za vituo imesasishwa leo. Tafadhali kagua dashibodi yako kwa maelezo zaidi.'
      );
      setTitleEn('Important Update from OILCOM');
      setBodyEn(
        'Station fuel prices and service schedules have been updated today. Check your dashboard for details.'
      );
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (resolvedRecipients.uids.length === 0) {
      setErrorMsg(
        lang === 'sw'
          ? 'Hakuna mpokeaji aliyepatikana kwa kundi ulilochagua.'
          : 'No recipients matched the selected target.'
      );
      return;
    }

    if (!titleSw.trim() || !bodySw.trim()) {
      setErrorMsg(
        lang === 'sw'
          ? 'Tafadhali jaza kichwa na ujumbe wa taarifa.'
          : 'Please enter a notification title and message.'
      );
      return;
    }

    setSending(true);
    try {
      const result = await sendAdminNotifications({
        recipientUids: resolvedRecipients.uids,
        audienceLabel: resolvedRecipients.label || group,
        titleSw,
        titleEn: showEnglishFields ? titleEn : undefined,
        bodySw,
        bodyEn: showEnglishFields ? bodyEn : undefined,
        category,
      });

      const doneMsg =
        lang === 'sw'
          ? `Taarifa imetumwa kikamilifu kwa wapokeaji ${result.sentCount} (${resolvedRecipients.label}).`
          : `Notification delivered to ${result.sentCount} recipient(s) (${resolvedRecipients.label}).`;
      setSuccessMsg(doneMsg);
      onNotifySuccess?.(doneMsg);
      setTitleSw('');
      setBodySw('');
      setTitleEn('');
      setBodyEn('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kutuma taarifa.');
    } finally {
      setSending(false);
    }
  };

  const audienceOptions: {
    id: AudienceGroup;
    titleSw: string;
    titleEn: string;
    countLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'individual',
      titleSw: 'Mtu Mmoja (Yeyote)',
      titleEn: 'Single User (Any)',
      countLabel: `${users.length}`,
      icon: <User className="w-4 h-4" />,
    },
    {
      id: 'customers',
      titleSw: 'Wateja',
      titleEn: 'Customers',
      countLabel: `${customers.length}`,
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'agents',
      titleSw: 'Wakala wa O-GAS',
      titleEn: 'O-GAS Agents',
      countLabel: `${agentUsers.length}`,
      icon: <Flame className="w-4 h-4" />,
    },
    {
      id: 'pump_attendants',
      titleSw: 'Mtu wa Pamp Station',
      titleEn: 'Pump Attendants',
      countLabel: `${pumpAttendants.length}`,
      icon: <Fuel className="w-4 h-4" />,
    },
    {
      id: 'managers',
      titleSw: 'Meneja wa Kituo',
      titleEn: 'Station Managers',
      countLabel: `${managers.length}`,
      icon: <Store className="w-4 h-4" />,
    },
    {
      id: 'emergency',
      titleSw: 'Emergency Fuel Delivery',
      titleEn: 'Emergency Fuel',
      countLabel: `${emergencyOrders.length}`,
      icon: <AlertTriangle className="w-4 h-4" />,
    },
    {
      id: 'everyone',
      titleSw: 'Watumiaji Wote',
      titleEn: 'All App Users',
      countLabel: `${activeUsers.length}`,
      icon: <Briefcase className="w-4 h-4" />,
    },
  ];

  const supportsSingleOrAll =
    group === 'customers' ||
    group === 'agents' ||
    group === 'pump_attendants' ||
    group === 'managers' ||
    group === 'emergency';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
      {/* Compose & Targeting Panel */}
      <form
        onSubmit={handleSend}
        className="xl:col-span-8 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-blue-950">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#F5B800] shrink-0" />
              {lang === 'sw'
                ? 'Tuma Taarifa (Notifications Center)'
                : 'Admin Notification & Broadcast Center'}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {lang === 'sw'
                ? 'Tuma ujumbe wa moja kwa moja kwa mtu mmoja au kundi lote la wahusika wa OILCOM.'
                : 'Send real-time in-app alerts to a specific individual or broadcast across any role.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="rounded border-neutral-300"
            />
            {lang === 'sw' ? 'Jumuisha waliosimamishwa' : 'Include suspended'}
          </label>
        </div>

        {/* Step 1: Audience Group */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {lang === 'sw'
                ? '1. Chagua Kundi la Wapokeaji'
                : '1. Select Target Group'}
            </span>
            <span className="font-mono-num text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800]">
              {lang === 'sw'
                ? `Wapokeaji: ${resolvedRecipients.uids.length}`
                : `Recipients: ${resolvedRecipients.uids.length}`}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {audienceOptions.map((opt) => {
              const active = group === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleGroupChange(opt.id)}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'border-[#0B2A6F] bg-[#0B2A6F] text-white dark:border-[#F5B800] dark:bg-[#132C6E]'
                      : 'border-neutral-200 dark:border-blue-950 bg-neutral-50/70 dark:bg-[#091022] text-neutral-800 dark:text-neutral-200 hover:border-[#0B2A6F]/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`shrink-0 ${
                        active ? 'text-[#F5B800]' : 'text-[#0B2A6F] dark:text-[#F5B800]'
                      }`}
                    >
                      {opt.icon}
                    </span>
                    <span className="text-xs font-semibold leading-tight truncate">
                      {lang === 'sw' ? opt.titleSw : opt.titleEn}
                    </span>
                  </div>
                  <span
                    className={`font-mono-num text-[11px] font-bold shrink-0 ${
                      active ? 'text-[#F5B800]' : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {opt.countLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 1b: Single vs All toggle */}
        {supportsSingleOrAll && (
          <div className="p-3 sm:p-4 rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                {lang === 'sw'
                  ? 'Unataka kutumia kundi lote au mtu mmoja?'
                  : 'Send to everyone in this group or pick one?'}
              </span>
              <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setScope('all');
                    setSelectedUserUid('');
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    scope === 'all'
                      ? 'bg-[#0B2A6F] text-[#F5B800]'
                      : 'bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {lang === 'sw' ? 'Wote (Kundi Lote)' : 'All in Group'}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('single')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    scope === 'single'
                      ? 'bg-[#0B2A6F] text-[#F5B800]'
                      : 'bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {group === 'emergency'
                    ? lang === 'sw'
                      ? 'Oda / Mtu Mmoja'
                      : 'Single Order / Person'
                    : lang === 'sw'
                      ? 'Mtu Mmoja Pekee'
                      : 'Specific Person'}
                </button>
              </div>
            </div>

            {/* Emergency-specific sub-controls */}
            {group === 'emergency' && scope === 'all' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {(
                  [
                    [
                      'both',
                      lang === 'sw'
                        ? `Wote (Wateja + Wahudumu)`
                        : 'Both Customers & Attendants',
                    ],
                    [
                      'customers',
                      lang === 'sw'
                        ? `Wateja wa Dharura (${emergencyCustomerUids.length})`
                        : `Emergency Customers (${emergencyCustomerUids.length})`,
                    ],
                    [
                      'attendants',
                      lang === 'sw'
                        ? `Wahudumu wa Pampu (${emergencyAttendantUids.length})`
                        : `Emergency Attendants (${emergencyAttendantUids.length})`,
                    ],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEmergencySubGroup(k)}
                    className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold text-left border cursor-pointer ${
                      emergencySubGroup === k
                        ? 'border-[#D92027] bg-red-50 dark:bg-red-950/30 text-[#D92027] dark:text-red-300'
                        : 'border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            {group === 'emergency' && scope === 'single' && (
              <div className="space-y-2.5 pt-1">
                {emergencyOrders.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {lang === 'sw'
                      ? 'Hakuna oda ya Emergency Fuel Delivery iliyowekwa bado. Unaweza kuchagua "Wote" kutuma kwa Wahudumu wa Pampu.'
                      : 'No Emergency Fuel Delivery orders found yet. Switch to "All in Group" to message Pump Attendants.'}
                  </p>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                        {lang === 'sw'
                          ? 'Chagua Oda ya Emergency Fuel'
                          : 'Select Emergency Fuel Order'}
                      </label>
                      <select
                        value={activeEmergencyOrder?.id || ''}
                        onChange={(e) => setSelectedEmergencyOrderId(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-xs"
                      >
                        {emergencyOrders.map((ord) => (
                          <option key={ord.id} value={ord.id}>
                            {ord.orderNumber} · {ord.customerName} (
                            {ord.vehicleDetails || ord.deliveryAddress}) ·{' '}
                            {ord.attendantName
                              ? `${lang === 'sw' ? 'Mhudumu' : 'Attendant'}: ${ord.attendantName}`
                              : ord.status}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          [
                            'both',
                            lang === 'sw'
                              ? 'Mteja na Mhudumu Wake'
                              : 'Customer & Assigned Attendant',
                          ],
                          [
                            'customer',
                            lang === 'sw' ? 'Mteja wa Oda Hii' : 'Order Customer Only',
                          ],
                          [
                            'attendant',
                            lang === 'sw'
                              ? 'Mhudumu wa Pampu / Dereva'
                              : 'Assigned Attendant Only',
                          ],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setEmergencyOrderTarget(k)}
                          className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                            emergencyOrderTarget === k
                              ? 'border-[#0B2A6F] bg-[#0B2A6F] text-white'
                              : 'border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Specific User Picker (for 'individual' OR any role with scope === 'single') */}
        {(group === 'individual' ||
          (supportsSingleOrAll && group !== 'emergency' && scope === 'single')) && (
          <div className="p-3 sm:p-4 rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  lang === 'sw'
                    ? 'Tafuta kwa jina, barua pepe, simu au kituo...'
                    : 'Search by name, email, phone, or station...'
                }
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-xs"
              />
            </div>

            {selectableSinglePool.length === 0 ? (
              <p className="text-xs text-neutral-500 py-2">
                {lang === 'sw'
                  ? 'Hakuna mtumiaji aliyepatikana katika kundi hili.'
                  : 'No matching users found in this group.'}
              </p>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                  {lang === 'sw'
                    ? `Chagua Mtu (${selectableSinglePool.length})`
                    : `Select Recipient (${selectableSinglePool.length})`}
                </label>
                <select
                  value={selectedUserUid || selectableSinglePool[0]?.uid || ''}
                  onChange={(e) => setSelectedUserUid(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-xs"
                >
                  {selectableSinglePool.map((u) => {
                    const stationLabel = u.assignedStationId
                      ? stationNameById.get(u.assignedStationId) || u.assignedStationId
                      : '';
                    const bizName = agentByUid.get(u.uid)?.businessName || '';
                    const extra = [
                      ROLE_LABELS[u.role][lang],
                      bizName || stationLabel,
                      u.phone || u.email,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <option key={u.uid} value={u.uid}>
                        {u.fullName} — {extra}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Live Recipient Preview */}
        <div className="rounded-xl border border-neutral-200 dark:border-blue-950 px-3.5 py-2.5 bg-neutral-50/50 dark:bg-[#091022]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-semibold text-neutral-600 dark:text-neutral-300">
              {lang === 'sw' ? 'Walengwa:' : 'Targeting:'}
            </span>
            {resolvedRecipients.profiles.length === 0 ? (
              <span className="text-red-600 dark:text-red-400 font-medium">
                {lang === 'sw' ? 'Hakuna mpokeaji bado' : '0 recipients'}
              </span>
            ) : (
              <>
                {resolvedRecipients.profiles.slice(0, 4).map((p) => (
                  <span
                    key={p.uid}
                    className="text-neutral-900 dark:text-white font-medium"
                  >
                    {p.name}
                    <span className="text-neutral-400">,</span>
                  </span>
                ))}
                {resolvedRecipients.profiles.length > 4 && (
                  <span className="font-mono-num font-bold text-[#0B2A6F] dark:text-[#F5B800]">
                    +{resolvedRecipients.profiles.length - 4}{' '}
                    {lang === 'sw' ? 'wengine' : 'more'}
                  </span>
                )}
              </>
            )}
          </div>
          <span className="font-mono-num text-[11px] font-bold text-[#0B2A6F] dark:text-[#F5B800] shrink-0">
            {resolvedRecipients.uids.length}{' '}
            {lang === 'sw' ? 'wapokeaji' : 'total'}
          </span>
        </div>

        {/* Step 2: Message Composition */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {lang === 'sw' ? '2. Andika Ujumbe wa Taarifa' : '2. Compose Message'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['station', lang === 'sw' ? 'Kiolezo: Tangazo' : 'Tpl: Update'],
                  ['promo', lang === 'sw' ? 'Kiolezo: Ofa' : 'Tpl: Offer'],
                  ['ogas', lang === 'sw' ? 'Kiolezo: O-GAS' : 'Tpl: O-GAS'],
                  ['emergency', lang === 'sw' ? 'Kiolezo: Dharura' : 'Tpl: Emergency'],
                ] as const
              ).map(([tplKey, tplLabel]) => (
                <button
                  key={tplKey}
                  type="button"
                  onClick={() => applyTemplate(tplKey)}
                  className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-blue-950/60 hover:bg-neutral-200 dark:hover:bg-blue-900 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer"
                >
                  {tplLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200 mb-1">
                {lang === 'sw' ? 'Aina ya Taarifa' : 'Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-xs"
              >
                <option value="system">
                  {lang === 'sw' ? 'Mfumo / Tangazo (System)' : 'System / General'}
                </option>
                <option value="order">
                  {lang === 'sw' ? 'Oda / Emergency (Order)' : 'Order / Dispatch'}
                </option>
                <option value="agent">
                  {lang === 'sw' ? 'Wakala / Kituo (Agent)' : 'Agent / Station'}
                </option>
                <option value="rewards">
                  {lang === 'sw' ? 'Ofa & Pointi (Rewards)' : 'Offers & Rewards'}
                </option>
                <option value="business">
                  {lang === 'sw' ? 'Biashara / B2B (Business)' : 'Business / B2B'}
                </option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                  {lang === 'sw' ? 'Kichwa cha Taarifa *' : 'Notification Title *'}
                </label>
                <span className="font-mono-num text-[11px] text-neutral-400">
                  {titleSw.length}/120
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                required
                value={titleSw}
                onChange={(e) => setTitleSw(e.target.value)}
                placeholder={
                  lang === 'sw'
                    ? 'Mfano: Taarifa ya Bei ya Mafuta au Ofa ya O-GAS'
                    : 'e.g., Fuel Price Update or Urgent Dispatch Notice'
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                {lang === 'sw' ? 'Ujumbe Kamili *' : 'Message Body *'}
              </label>
              <span className="font-mono-num text-[11px] text-neutral-400">
                {bodySw.length}/300
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={300}
              required
              value={bodySw}
              onChange={(e) => setBodySw(e.target.value)}
              placeholder={
                lang === 'sw'
                  ? 'Andika ujumbe utakaoonekana moja kwa moja kwenye kengele ya taarifa ya wapokeaji...'
                  : 'Write the alert text that appears immediately in recipients’ notification bell...'
              }
              className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-blue-950 bg-neutral-50 dark:bg-[#091022] text-sm resize-y"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowEnglishFields((v) => !v)}
              className="text-xs font-semibold text-[#0B2A6F] dark:text-[#F5B800] hover:underline cursor-pointer"
            >
              {showEnglishFields
                ? lang === 'sw'
                  ? '− Ficha tafsiri ya Kiingereza (hiari)'
                  : '− Hide optional English version'
                : lang === 'sw'
                  ? '+ Ongeza tafsiri ya Kiingereza (hiari — bila kuandika itatumia ujumbe huohuo)'
                  : '+ Add optional English translation (defaults to main text)'}
            </button>

            {showEnglishFields && (
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 p-3 rounded-xl bg-neutral-50 dark:bg-[#091022] border border-neutral-200 dark:border-blue-950">
                <input
                  type="text"
                  maxLength={120}
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="English Title (optional)"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-xs"
                />
                <textarea
                  rows={2}
                  maxLength={300}
                  value={bodyEn}
                  onChange={(e) => setBodyEn(e.target.value)}
                  placeholder="English Body (optional)"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-blue-950 bg-white dark:bg-[#0E172E] text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {lang === 'sw'
              ? 'Taarifa huonekana papo hapo kwenye kengele (Notifications) ya kila mpokeaji.'
              : 'Delivered instantly to each recipient’s live notification bell.'}
          </p>
          <button
            type="submit"
            disabled={sending || resolvedRecipients.uids.length === 0}
            className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D92027] hover:bg-[#B8191F] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {sending
              ? lang === 'sw'
                ? 'Inatuma...'
                : 'Sending...'
              : lang === 'sw'
                ? `Tuma kwa Wapokeaji (${resolvedRecipients.uids.length})`
                : `Send Notification (${resolvedRecipients.uids.length})`}
          </button>
        </div>
      </form>

      {/* Sent Broadcast History Panel */}
      <div className="xl:col-span-4 rounded-2xl bg-white dark:bg-[#0E172E] border border-neutral-200 dark:border-blue-950 p-4 sm:p-5 flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-blue-950">
          <h3 className="font-display font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B2A6F] dark:text-[#F5B800]" />
            {lang === 'sw' ? 'Historia ya Taarifa' : 'Sent Notifications Log'}
          </h3>
          <span className="font-mono-num text-xs text-neutral-400">
            {sentHistoryLogs.length}
          </span>
        </div>

        {sentHistoryLogs.length === 0 ? (
          <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
            {lang === 'sw'
              ? 'Hakuna taarifa zilizotumwa na Admin bado.'
              : 'No admin notifications sent yet.'}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-blue-950 max-h-[540px] overflow-y-auto mt-1">
            {sentHistoryLogs.slice(0, 30).map((log) => (
              <div key={log.id} className="py-3 space-y-1 text-xs">
                <p className="font-semibold text-neutral-900 dark:text-white break-words">
                  {log.summary}
                </p>
                <p className="text-[11px] text-neutral-400 font-mono-num">
                  {log.actorEmail || 'admin'} · {formatTimestamp(log.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
