import React from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Megaphone,
  Package,
  Receipt,
  Settings,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type { NavRoute } from '../../types/index.ts';
import { BrandLogo } from '../ui/BrandLogo.tsx';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'assistant', label: 'Assistant IA', icon: Sparkles },
  { id: 'studio', label: 'Studio IA', icon: Megaphone },
  { id: 'calendar', label: 'Calendrier', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'quotes', label: 'Devis', icon: FileText },
  { id: 'invoices', label: 'Facturation', icon: Receipt },
  { id: 'payments', label: 'Paiements', icon: Wallet },
  { id: 'finance', label: 'Finances', icon: TrendingUp },
  { id: 'documents', label: 'Stockage', icon: FolderOpen },
  { id: 'employees', label: 'Personnels Expert Digital', icon: Users },
  { id: 'clients', label: 'Clients', icon: Briefcase },
  { id: 'packs', label: 'Nos Packs', icon: Package },
  { id: 'reports', label: 'Rapports', icon: BarChart3 },
  { id: 'dataExchange', label: 'Import / Export', icon: ArrowLeftRight },
  { id: 'users', label: 'Utilisateurs', icon: UserCog },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { activeRoute, setActiveRoute, db, unreadNotificationsCount } = useAppData();

  const handleSelect = (id: NavRoute) => {
    setActiveRoute(id);
    onCloseMobile();
  };

  const renderContent = (isMobile: boolean) => {
    const isNarrow = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-[#111827] text-white border-r border-white/10">
        {/* Brand lockup */}
        <div
          className={`flex items-center h-16 border-b border-white/10 shrink-0 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          <BrandLogo
            collapsed={isNarrow}
            tone="light"
            customLogoUrl={db.settings.logoUrl}
            companyName={db.settings.companyName}
          />
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fermer le menu"
              className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-1" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={isNarrow ? item.label : undefined}
                className={`relative group w-full flex items-center gap-3 rounded-lg transition-colors duration-150 ${
                  isNarrow ? 'justify-center px-2 py-2.5' : 'px-3.5 py-2.5'
                } ${
                  active
                    ? 'bg-[#D4AF37] text-[#111827] font-semibold'
                    : 'text-[#CBD5E1] hover:text-white hover:bg-white/[0.06] font-medium'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-[#111827]' : 'text-[#94A3B8] group-hover:text-[#D4AF37]'
                  }`}
                />
                {!isNarrow && (
                  <span className="text-[13.5px] whitespace-nowrap truncate flex-1 text-left">
                    {item.label}
                  </span>
                )}
                {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                  <span
                    className={`shrink-0 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                      active
                        ? 'bg-[#111827] text-[#D4AF37]'
                        : 'bg-[#D4AF37] text-[#111827]'
                    } ${isNarrow ? 'absolute top-1.5 right-1.5' : ''}`}
                  >
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom collapse control (desktop) */}
        <div className="border-t border-white/10 p-3 shrink-0">
          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition-colors ${
                isNarrow ? 'justify-center' : 'justify-between'
              }`}
              aria-label={isNarrow ? 'Agrandir la barre latérale' : 'Réduire la barre latérale'}
            >
              {!isNarrow && <span className="whitespace-nowrap">Réduire le menu</span>}
              {isNarrow ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          )}
          {!isNarrow && (
            <p className="mt-2 px-3 text-[11px] text-[#64748B] truncate">
              © {new Date().getFullYear()} {db.settings.companyName}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside
        className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-2xl">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
