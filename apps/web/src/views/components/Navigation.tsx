import { useEffect, useState } from "react";
import {
  Home,
  Users,
  PlusSquare,
  Tractor,
  ContactRound,
  BarChart3,
  Settings,
  Receipt,
  Wallet,
  X,
  Menu,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, useLocation } from "react-router-dom";
import { TractorLogo, SidebarLandscape } from "./SidebarIllustration";

export function Brand({ onClick }: { onClick?: () => void }) {
  const { t } = useTranslation();
  return (
    <Link
      className="brand-header flex items-center gap-3 px-1 py-1 text-white no-underline group"
      to="/dashboard"
      onClick={onClick}
    >
      <span className="brand-logo-icon flex items-center justify-center p-1 rounded-lg bg-white/10 group-hover:bg-white/15 transition-colors flex-shrink-0">
        <TractorLogo size={34} />
      </span>
      <div className="flex flex-col">
        <span className="text-xl md:text-2xl font-bold tracking-tight text-white leading-none">
          {t("brand", "Kisan")}
        </span>
        <span className="text-xs font-medium text-emerald-100/75 tracking-wide mt-1">
          {t("product", "Machinery Manager")}
        </span>
      </div>
    </Link>
  );
}

export function Sidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!mobileOpen || !onClose) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose?.();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onClose]);

  return (
    <aside
      className={`sidebar-container fixed top-0 bottom-0 left-0 z-40 flex flex-col justify-between w-[260px] bg-[#064B35] text-white shadow-xl transition-transform duration-300 motion-reduce:transition-none overscroll-contain ${
        mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
      }`}
      aria-label={t("navigation", "Main Navigation")}
    >
      {/* Top Branding Section */}
      <div className="px-5 pt-6 pb-4">
        <div className="flex items-center justify-between">
          <Brand onClick={onClose} />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="md:hidden text-white/70 hover:text-white p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              aria-label={t("shell.closeNavigation")}
            >
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main Navigation Items matching the exact Reference Image order */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto custom-scrollbar">
        {/* 1. Dashboard */}
        <NavLink
          to="/dashboard"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Home size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.dashboard.title")}</span>
        </NavLink>

        {/* 2. Farmers */}
        <NavLink
          to="/farmers"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Users size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.farmers.title")}</span>
        </NavLink>

        {/* 3. Machinery / Tools */}
        <NavLink
          to="/machinery"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Tractor size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.machinery.title")}</span>
        </NavLink>

        {/* 4. Add Work (Service) */}
        <NavLink to="/drivers" onClick={onClose} className={({ isActive }) => `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${isActive ? "bg-[#2EA44F] text-white font-semibold shadow-sm" : "text-white/85 hover:text-white hover:bg-white/10"}`}>
          <ContactRound size={19} className="flex-shrink-0" aria-hidden="true" /><span>{t("drivers.navigation")}</span>
        </NavLink>

        {/* 4. Add Work (Service) */}
        <NavLink
          to="/jobs/new"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <PlusSquare size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.addWork.title")}</span>
        </NavLink>

        {/* 5. Bills / Invoices */}
        <NavLink
          to="/invoices"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Receipt size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.invoices.title")}</span>
        </NavLink>

        {/* 6. Payments matching payments.jpeg */}
        <NavLink
          to="/payments"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <span
            className="w-5 text-center font-bold text-base leading-none flex-shrink-0"
            aria-hidden="true"
          >
            ₹
          </span>
          <span>{t("pages.payments.title")}</span>
        </NavLink>

        {/* Expenses */}
        <NavLink
          to="/expenses"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive ? "bg-[#2EA44F] text-white font-semibold shadow-sm" : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Wallet size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("expenses.title")}</span>
        </NavLink>

        {/* Reports */}
        <NavLink
          to="/reports"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <BarChart3 size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.reports.title")}</span>
        </NavLink>

        {/* 8. Settings */}
        <NavLink
          to="/settings"
          onClick={onClose}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? "bg-[#2EA44F] text-white font-semibold shadow-sm"
                : "text-white/85 hover:text-white hover:bg-white/10"
            }`
          }
        >
          <Settings size={19} className="flex-shrink-0" aria-hidden="true" />
          <span>{t("pages.settings.title")}</span>
        </NavLink>
      </nav>

      {/* Bottom Agricultural Illustration matching Reference Image */}
      <div className="sidebar-bottom-illustration mt-auto overflow-hidden pointer-events-none">
        <SidebarLandscape />
      </div>
    </aside>
  );
}

export function MobileNavigation() {
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const primaryMobileTabs = [
    { path: "/dashboard", label: t("pages.dashboard.title"), icon: Home },
    { path: "/farmers", label: t("pages.farmers.title"), icon: Users },
    {
      path: "/jobs/new",
      label: t("pages.addWork.title"),
      icon: PlusSquare,
      highlight: true,
    },
    { path: "/machinery", label: t("pages.machinery.title"), icon: Tractor },
    { path: "/reports", label: t("pages.reports.title"), icon: BarChart3 },
  ];

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-30 md:hidden animate-fade-in"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Bottom Bar for Mobile Devices */}
      <nav
        aria-label={t("navigation", "Main Navigation")}
        className="fixed bottom-0 left-0 right-0 z-20 md:hidden bg-white border-t border-[#E2E8E5] shadow-lg flex items-center justify-around px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] touch-manipulation"
      >
        {primaryMobileTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = location.pathname === tab.path;
          return (
            <Link
              key={tab.path}
              to={tab.path}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                tab.highlight
                  ? "bg-[#15803D] text-white -mt-4 px-3 py-2 rounded-full shadow-md hover:bg-[#16883D]"
                  : isActive
                    ? "text-[#15803D] font-bold"
                    : "text-[#64748B] hover:text-[#14251C]"
              }`}
            >
              <Icon size={tab.highlight ? 22 : 20} aria-hidden="true" />
              <span
                className={
                  tab.highlight ? "text-[10px] mt-0.5" : "text-[11px] mt-0.5"
                }
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-expanded={mobileMenuOpen}
          className="flex flex-col items-center justify-center py-1 px-2.5 rounded-lg text-[#64748B] hover:text-[#14251C] text-xs font-medium transition-colors"
        >
          <Menu size={20} aria-hidden="true" />
          <span className="text-[11px] mt-0.5">{t("more", "More")}</span>
        </button>
      </nav>
    </>
  );
}

export function BottomNavigation() {
  return <MobileNavigation />;
}
