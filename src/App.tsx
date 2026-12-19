import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppDataProvider, useAppData } from './hooks/useAppData.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { Header } from './components/layout/Header.tsx';
import { DashboardPage } from './components/modules/DashboardPage.tsx';
import { AssistantPage } from './components/modules/AssistantPage.tsx';
import { MarketingStudioPage } from './components/modules/MarketingStudioPage.tsx';
import { CalendarPage } from './components/modules/CalendarPage.tsx';
import { NotificationsPage } from './components/modules/NotificationsPage.tsx';
import { QuotesPage } from './components/modules/QuotesPage.tsx';
import { InvoicesPage } from './components/modules/InvoicesPage.tsx';
import { PaymentsPage } from './components/modules/PaymentsPage.tsx';
import { FinancePage } from './components/modules/FinancePage.tsx';
import { DocumentsPage } from './components/modules/DocumentsPage.tsx';
import { EmployeesPage } from './components/modules/EmployeesPage.tsx';
import { ClientsPage } from './components/modules/ClientsPage.tsx';
import { PacksPage } from './components/modules/PacksPage.tsx';
import { ReportsPage } from './components/modules/ReportsPage.tsx';
import { DataExchangePage } from './components/modules/DataExchangePage.tsx';
import { UsersPage } from './components/modules/UsersPage.tsx';
import { SettingsPage } from './components/modules/SettingsPage.tsx';
import { ToastContainer } from './components/ui/ToastContainer.tsx';

const AppShell: React.FC = () => {
  const { activeRoute } = useAppData();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const renderPage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardPage />;
      case 'assistant':
        return <AssistantPage />;
      case 'studio':
        return <MarketingStudioPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'quotes':
        return <QuotesPage />;
      case 'invoices':
        return <InvoicesPage />;
      case 'payments':
        return <PaymentsPage />;
      case 'finance':
        return <FinancePage />;
      case 'documents':
        return <DocumentsPage />;
      case 'employees':
        return <EmployeesPage />;
      case 'clients':
        return <ClientsPage />;
      case 'packs':
        return <PacksPage />;
      case 'reports':
        return <ReportsPage />;
      case 'dataExchange':
        return <DataExchangePage />;
      case 'users':
        return <UsersPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] dark:bg-[#0B0F17] text-[#111827] dark:text-[#F9FAFB] transition-colors">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div
        className={`flex flex-col min-h-screen transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'
        }`}
      >
        <Header onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRoute}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AppDataProvider>
      <AppShell />
    </AppDataProvider>
  );
}
