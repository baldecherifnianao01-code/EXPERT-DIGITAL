import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Briefcase,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  FileText,
  FolderOpen,
  Lock,
  LogIn,
  Megaphone,
  Menu,
  Moon,
  Package,
  Receipt,
  Search,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  ROLE_LABELS,
  type AppNotification,
  type AppUser,
  type UserRole,
} from '../../types/index.ts';
import { formatDateTime, formatTodayHeader } from '../../utils/formatters.ts';
import { verifyPasscode } from '../../utils/security.ts';
import { Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileMenu }) => {
  const {
    db,
    setActiveRoute,
    setSelectedClientIdFromSearch,
    setSelectedEmployeeIdFromSearch,
    setSelectedEventIdFromSearch,
    setSelectedQuoteIdFromSearch,
    setSelectedInvoiceIdFromSearch,
    setSelectedPaymentIdFromSearch,
    setSelectedDocumentIdFromSearch,
    markAllNotificationsRead,
    liveNotifications,
    unreadNotificationsCount,
    markNotificationRead,
    switchActiveUser,
    switchRole,
    updateSettings,
    pushToast,
  } = useAppData();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'alerts' | 'activity'>('alerts');
  const [profileOpen, setProfileOpen] = useState(false);
  const [pendingSwitchUser, setPendingSwitchUser] = useState<AppUser | null>(null);
  const [switchPasscode, setSwitchPasscode] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [verifyingSwitch, setVerifyingSwitch] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadActivityCount = useMemo(
    () => db.activityLogs.filter((l) => !l.read).length,
    [db.activityLogs],
  );
  const unreadCount = unreadNotificationsCount + unreadActivityCount;

  const handleOpenNotification = (notif: AppNotification) => {
    markNotificationRead(notif.id);
    if (notif.targetEntityId) {
      if (notif.targetRoute === 'clients') setSelectedClientIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'invoices') setSelectedInvoiceIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'calendar') setSelectedEventIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'quotes') setSelectedQuoteIdFromSearch(notif.targetEntityId);
    }
    setActiveRoute(notif.targetRoute);
    setNotifOpen(false);
  };

  const renderNotifIcon = (notif: AppNotification) => {
    const color =
      notif.severity === 'critical'
        ? 'text-red-600 dark:text-red-400'
        : notif.severity === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-[#9A7B16] dark:text-[#D4AF37]';
    if (notif.category === 'new_client') return <UserPlus className={`h-4 w-4 shrink-0 ${color}`} />;
    if (notif.category === 'unpaid_invoice') return <Receipt className={`h-4 w-4 shrink-0 ${color}`} />;
    if (notif.category === 'task') return <CheckSquare className={`h-4 w-4 shrink-0 ${color}`} />;
    return <CalendarClock className={`h-4 w-4 shrink-0 ${color}`} />;
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        clients: [],
        employees: [],
        packs: [],
        events: [],
        quotes: [],
        invoices: [],
        payments: [],
        expenses: [],
        revenues: [],
        documents: [],
        users: [],
        marketingContents: [],
      };
    }
    return {
      clients: db.clients
        .filter((c) =>
          `${c.firstName} ${c.lastName} ${c.companyName} ${c.email} ${c.phone} ${c.clientCode}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      employees: db.employees
        .filter((e) =>
          `${e.firstName} ${e.lastName} ${e.position} ${e.department} ${e.email}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      packs: db.packs
        .filter((p) => `${p.code} ${p.title} ${p.subtitle}`.toLowerCase().includes(q))
        .slice(0, 3),
      events: db.events
        .filter((ev) =>
          `${ev.title} ${ev.type} ${ev.location} ${ev.date}`.toLowerCase().includes(q),
        )
        .slice(0, 4),
      quotes: db.quotes
        .filter((qu) =>
          `${qu.quoteCode} ${qu.title} ${qu.clientCompany} ${qu.clientName}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      invoices: db.invoices
        .filter((inv) =>
          `${inv.invoiceCode} ${inv.title} ${inv.clientCompany} ${inv.clientName} ${inv.clientIce}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      payments: db.payments
        .filter((pay) => {
          const cli = db.clients.find((c) => c.id === pay.clientId);
          return `${pay.reference} ${pay.paymentMethod} ${pay.status} ${pay.notes} ${cli?.companyName || ''}`
            .toLowerCase()
            .includes(q);
        })
        .slice(0, 4),
      expenses: db.expenses
        .filter((ex) =>
          `${ex.reference} ${ex.title} ${ex.category} ${ex.vendor} ${ex.status}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      revenues: db.revenues
        .filter((rev) =>
          `${rev.reference} ${rev.title} ${rev.category} ${rev.source} ${rev.status}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      documents: db.documents
        .filter((doc) =>
          `${doc.documentCode} ${doc.title} ${doc.category} ${doc.fileName} ${doc.tags.join(' ')}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      users: db.users
        .filter((u) =>
          `${u.userCode} ${u.fullName} ${u.email} ${u.department} ${ROLE_LABELS[u.role]}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
      marketingContents: (db.marketingContents || [])
        .filter((mc) =>
          `${mc.code} ${mc.title} ${mc.platformOrChannel} ${mc.topic}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 4),
    };
  }, [
    db.clients,
    db.employees,
    db.packs,
    db.events,
    db.quotes,
    db.invoices,
    db.payments,
    db.expenses,
    db.revenues,
    db.documents,
    db.users,
    db.marketingContents,
    searchQuery,
  ]);

  const totalMatches =
    searchResults.clients.length +
    searchResults.employees.length +
    searchResults.packs.length +
    searchResults.events.length +
    searchResults.quotes.length +
    searchResults.invoices.length +
    searchResults.payments.length +
    searchResults.expenses.length +
    searchResults.revenues.length +
    searchResults.documents.length +
    searchResults.users.length +
    searchResults.marketingContents.length;

  const todayFormatted = useMemo(
    () => formatTodayHeader(db.settings.timezone),
    [db.settings.timezone],
  );

  const switchableUsers = useMemo(
    () => db.users.filter((u) => u.status !== 'Suspendu'),
    [db.users],
  );

  const handleRequestUserSwitch = (u: AppUser) => {
    setProfileOpen(false);
    if (u.id === db.profile.id) return;
    if (u.hasPassword && u.passwordHash && u.passwordSalt) {
      setPendingSwitchUser(u);
      setSwitchPasscode('');
      setSwitchError('');
    } else {
      const res = switchActiveUser(u.id);
      if (!res.ok) pushToast('error', res.error || 'Bascule de session impossible.');
    }
  };

  const handleConfirmUserSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSwitchUser?.passwordHash || !pendingSwitchUser?.passwordSalt) return;
    if (!switchPasscode) {
      setSwitchError('Veuillez saisir le code d’accès.');
      return;
    }
    setVerifyingSwitch(true);
    setSwitchError('');
    try {
      const valid = await verifyPasscode(
        switchPasscode,
        pendingSwitchUser.passwordHash,
        pendingSwitchUser.passwordSalt,
      );
      if (!valid) {
        setSwitchError('Code d’accès incorrect.');
        return;
      }
      const res = switchActiveUser(pendingSwitchUser.id);
      if (!res.ok) {
        setSwitchError(res.error || 'Ouverture de session impossible.');
        return;
      }
      setPendingSwitchUser(null);
      setSwitchPasscode('');
    } finally {
      setVerifyingSwitch(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 h-16 bg-white dark:bg-[#111827] border-b border-[#E5E7EB] dark:border-[#243044] px-4 sm:px-6 flex items-center justify-between gap-4">
      {/* Left: mobile menu + date */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Ouvrir la navigation"
          className="lg:hidden p-2 rounded-lg text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden xl:block">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
            {todayFormatted}
          </p>
        </div>
      </div>

      {/* Center: Global Search */}
      <div ref={searchRef} className="relative flex-1 max-w-md min-w-0">
        <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          placeholder="Rechercher client, facture, contrat, fichier..."
          aria-label="Recherche globale"
          className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] border border-transparent focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] outline-none transition-colors"
        />

        {searchOpen && searchQuery.trim().length > 0 && (
          <div className="absolute top-11 left-0 right-0 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] shadow-xl py-2 z-40 max-h-80 overflow-y-auto">
            {totalMatches === 0 ? (
              <p className="px-4 py-3 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Aucun résultat pour « {searchQuery} ».
              </p>
            ) : (
              <>
                {searchResults.clients.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Clients
                    </p>
                    {searchResults.clients.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientIdFromSearch(c.id);
                          setActiveRoute('clients');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <Briefcase className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {c.companyName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {c.firstName} {c.lastName} · {c.city}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.employees.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Personnel
                    </p>
                    {searchResults.employees.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => {
                          setSelectedEmployeeIdFromSearch(e.id);
                          setActiveRoute('employees');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <Users className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {e.firstName} {e.lastName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {e.position} · {e.department}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.events.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Calendrier
                    </p>
                    {searchResults.events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setSelectedEventIdFromSearch(ev.id);
                          setActiveRoute('calendar');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <CalendarDays className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {ev.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate tabular-nums">
                            {ev.type} · {ev.date}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.quotes.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Devis
                    </p>
                    {searchResults.quotes.map((qu) => (
                      <button
                        key={qu.id}
                        type="button"
                        onClick={() => {
                          setSelectedQuoteIdFromSearch(qu.id);
                          setActiveRoute('quotes');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <FileText className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {qu.quoteCode} · {qu.clientCompany || qu.clientName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {qu.title}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.invoices.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Facturation
                    </p>
                    {searchResults.invoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          setSelectedInvoiceIdFromSearch(inv.id);
                          setActiveRoute('invoices');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <Receipt className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {inv.invoiceCode} · {inv.clientCompany || inv.clientName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {inv.title} · {inv.status}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.payments.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Paiements
                    </p>
                    {searchResults.payments.map((pay) => {
                      const cli = db.clients.find((c) => c.id === pay.clientId);
                      return (
                        <button
                          key={pay.id}
                          type="button"
                          onClick={() => {
                            setSelectedPaymentIdFromSearch(pay.id);
                            setActiveRoute('payments');
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                        >
                          <Wallet className="h-4 w-4 text-[#D4AF37] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                              {pay.reference} · {cli?.companyName || 'Client'}
                            </p>
                            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate tabular-nums">
                              {pay.amount} {db.settings.currency} · {pay.status}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {(searchResults.expenses.length > 0 || searchResults.revenues.length > 0) && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Finances
                    </p>
                    {searchResults.expenses.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setActiveRoute('finance');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <TrendingUp className="h-4 w-4 text-rose-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {ex.reference} · {ex.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate tabular-nums">
                            Dépense · {ex.category} · {ex.amount} {db.settings.currency}
                          </p>
                        </div>
                      </button>
                    ))}
                    {searchResults.revenues.map((rev) => (
                      <button
                        key={rev.id}
                        type="button"
                        onClick={() => {
                          setActiveRoute('finance');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <TrendingUp className="h-4 w-4 text-emerald-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {rev.reference} · {rev.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate tabular-nums">
                            Revenu · {rev.category} · {rev.amount} {db.settings.currency}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.documents.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Stockage & Documents
                    </p>
                    {searchResults.documents.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => {
                          setSelectedDocumentIdFromSearch(doc.id);
                          setActiveRoute('documents');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <FolderOpen className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {doc.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {doc.documentCode} · {doc.category} · {doc.status}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.users.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Utilisateurs
                    </p>
                    {searchResults.users.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setActiveRoute('users');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <UserCog className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {u.fullName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {u.userCode} · {ROLE_LABELS[u.role]} · {u.status}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.marketingContents.length > 0 && (
                  <div className="mb-1">
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Studio IA Marketing
                    </p>
                    {searchResults.marketingContents.map((mc) => (
                      <button
                        key={mc.id}
                        type="button"
                        onClick={() => {
                          setActiveRoute('studio');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <Megaphone className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {mc.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {mc.code} · {mc.platformOrChannel} · {mc.status}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.packs.length > 0 && (
                  <div>
                    <p className="px-4 py-1 text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                      Packs
                    </p>
                    {searchResults.packs.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setActiveRoute('packs');
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                      >
                        <Package className="h-4 w-4 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {p.code} · {p.title}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {p.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Right actions: AI Assistant, Theme, Notifications, Account */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveRoute('assistant')}
          aria-label="Ouvrir l’assistant IA"
          title="Assistant IA & Analyses"
          className="p-2 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors"
        >
          <Sparkles className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() =>
            updateSettings({ theme: db.settings.theme === 'dark' ? 'light' : 'dark' })
          }
          aria-label="Basculer le thème clair ou sombre"
          className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
        >
          {db.settings.theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" />
          ) : (
            <Moon className="h-[18px] w-[18px]" />
          )}
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Centre de notifications"
            className="relative p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
          >
            <Bell className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#111827] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-12 w-96 max-w-[92vw] rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] shadow-xl overflow-hidden z-40">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB] dark:border-[#243044]">
                <span className="text-sm font-semibold text-[#111827] dark:text-white">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-xs font-medium text-[#B89422] dark:text-[#D4AF37] hover:underline whitespace-nowrap"
                  >
                    Tout marquer lu
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 border-b border-[#E5E7EB] dark:border-[#243044] text-xs">
                <button
                  type="button"
                  onClick={() => setNotifTab('alerts')}
                  className={`py-2 font-medium transition-colors tabular-nums ${
                    notifTab === 'alerts'
                      ? 'border-b-2 border-[#D4AF37] text-[#111827] dark:text-white'
                      : 'text-[#6B7280] dark:text-[#94A3B8] hover:text-[#111827] dark:hover:text-white'
                  }`}
                >
                  Alertes ({unreadNotificationsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setNotifTab('activity')}
                  className={`py-2 font-medium transition-colors tabular-nums ${
                    notifTab === 'activity'
                      ? 'border-b-2 border-[#D4AF37] text-[#111827] dark:text-white'
                      : 'text-[#6B7280] dark:text-[#94A3B8] hover:text-[#111827] dark:hover:text-white'
                  }`}
                >
                  Activité ({unreadActivityCount})
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#F3F4F6] dark:divide-[#1F2937]">
                {notifTab === 'alerts' ? (
                  !db.settings.notificationsEnabled ? (
                    <p className="px-4 py-6 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Les notifications sont désactivées dans les préférences.
                    </p>
                  ) : liveNotifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Tout est à jour — aucune alerte active.
                    </p>
                  ) : (
                    liveNotifications.slice(0, 12).map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => handleOpenNotification(notif)}
                        className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[#F9FAFB] dark:hover:bg-[#1F2937] transition-colors ${
                          notif.isRead ? 'opacity-70' : 'bg-[#D4AF37]/[0.05]'
                        }`}
                      >
                        <div className="mt-0.5">{renderNotifIcon(notif)}</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                              {notif.title}
                            </p>
                            {notif.amountLabel && (
                              <span className="text-[11px] font-mono font-semibold text-[#111827] dark:text-[#D4AF37] tabular-nums shrink-0">
                                {notif.amountLabel}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-[#4B5563] dark:text-[#94A3B8] line-clamp-2">
                            {notif.message}
                          </p>
                        </div>
                      </button>
                    ))
                  )
                ) : db.activityLogs.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    Aucune activité récente pour le moment.
                  </p>
                ) : (
                  db.activityLogs.slice(0, 10).map((log) => (
                    <div
                      key={log.id}
                      className={`px-4 py-3 ${
                        log.read ? 'opacity-70' : 'bg-[#D4AF37]/[0.05]'
                      }`}
                    >
                      <p className="text-xs font-medium text-[#111827] dark:text-white">
                        {log.entityType} · {log.entityLabel}
                      </p>
                      <p className="mt-0.5 text-xs text-[#4B5563] dark:text-[#94A3B8]">
                        {log.message}
                      </p>
                      <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#64748B] tabular-nums">
                        {formatDateTime(log.createdAt, db.settings.timezone)}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-[#E5E7EB] dark:border-[#243044] px-4 py-2.5 bg-[#F9FAFB] dark:bg-[#1A2232]/50">
                <button
                  type="button"
                  onClick={() => {
                    setActiveRoute('notifications');
                    setNotifOpen(false);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
                >
                  Ouvrir le centre de notifications & tâches
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Account dropdown */}
        <div ref={profileRef} className="relative pl-2 border-l border-[#E5E7EB] dark:border-[#243044]">
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="flex items-center gap-2.5 rounded-lg p-1 pr-2 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
          >
            <SafeImage
              src={db.profile.avatarUrl}
              alt={db.profile.fullName}
              fallbackText={db.profile.fullName}
              className="h-8 w-8 rounded-lg shrink-0"
            />
            <div className="hidden sm:block text-left leading-tight max-w-[140px]">
              <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                {db.profile.fullName}
              </p>
              <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                {ROLE_LABELS[db.profile.role]}
              </p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-[#6B7280] hidden sm:block shrink-0" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-12 w-72 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] shadow-xl py-2 z-40">
              <div className="px-4 py-2 border-b border-[#E5E7EB] dark:border-[#243044]">
                <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                  {db.profile.fullName}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                  {db.profile.email} · {ROLE_LABELS[db.profile.role]}
                </p>
              </div>

              {switchableUsers.length > 1 && (
                <div className="px-3 py-2 border-b border-[#E5E7EB] dark:border-[#243044]">
                  <p className="px-1 text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8] mb-1.5 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    Changer de compte
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {switchableUsers.slice(0, 6).map((u) => {
                      const active = u.id === db.profile.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleRequestUserSwitch(u)}
                          className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left transition-colors ${
                            active
                              ? 'bg-[#D4AF37]/15 text-[#111827] dark:text-white font-semibold'
                              : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
                          }`}
                        >
                          <SafeImage
                            src={u.avatarUrl}
                            alt={u.fullName}
                            fallbackText={u.fullName}
                            className="h-6 w-6 rounded-md shrink-0 text-[10px]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs truncate">{u.fullName}</p>
                            <p className="text-[10px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                              {ROLE_LABELS[u.role]}
                            </p>
                          </div>
                          {u.hasPassword && !active && (
                            <Lock className="h-3 w-3 text-[#6B7280] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="px-4 py-2 border-b border-[#E5E7EB] dark:border-[#243044]">
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8] mb-1.5 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5" />
                  Rôle d’accès rapide
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(['admin', 'manager', 'employee'] as UserRole[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        switchRole(r);
                        setProfileOpen(false);
                      }}
                      className={`text-center px-1.5 py-1.5 rounded-md text-[11px] transition-colors truncate ${
                        db.profile.role === r
                          ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                          : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
                      }`}
                    >
                      {r === 'admin' ? 'Admin' : r === 'manager' ? 'Manager' : 'Employé'}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveRoute('users');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
              >
                <UserCog className="h-3.5 w-3.5" />
                Gérer les utilisateurs
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveRoute('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
              >
                <Settings className="h-3.5 w-3.5" />
                Paramètres du compte
              </button>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(pendingSwitchUser)}
        onClose={() => setPendingSwitchUser(null)}
        title="Vérification du code d’accès"
        subtitle={
          pendingSwitchUser
            ? `${pendingSwitchUser.fullName} · ${ROLE_LABELS[pendingSwitchUser.role]}`
            : ''
        }
        size="sm"
      >
        <form onSubmit={handleConfirmUserSwitch} className="space-y-4">
          <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
            Ce compte est protégé par un code d’accès local. Saisissez-le pour ouvrir la session.
          </p>
          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5">
              Code d’accès
            </label>
            <input
              type="password"
              autoFocus
              value={switchPasscode}
              onChange={(e) => {
                setSwitchPasscode(e.target.value);
                setSwitchError('');
              }}
              placeholder="••••••••"
              className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
            />
            {switchError && (
              <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{switchError}</p>
            )}
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPendingSwitchUser(null)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={verifyingSwitch}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-sm font-semibold"
            >
              <LogIn className="h-4 w-4" />
              {verifyingSwitch ? 'Vérification...' : 'Ouvrir la session'}
            </button>
          </div>
        </form>
      </Modal>
    </header>
  );
};
