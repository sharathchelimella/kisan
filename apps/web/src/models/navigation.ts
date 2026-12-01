import {
  LayoutDashboard,
  UsersRound,
  Tractor,
  ContactRound,
  Plus,
  ClipboardList,
  FileText,
  Wallet,
  ChartNoAxesCombined,
  Settings,
} from "lucide-react";

export const pages = {
  dashboard: { path: "/dashboard", icon: LayoutDashboard },
  farmers: { path: "/farmers", icon: UsersRound },
  machinery: { path: "/machinery", icon: Tractor },
  drivers: { path: "/drivers", icon: ContactRound },
  addWork: { path: "/jobs/new", icon: Plus },
  jobs: { path: "/jobs", icon: ClipboardList },
  invoices: { path: "/invoices", icon: FileText },
  payments: { path: "/payments", icon: Wallet },
  expenses: { path: "/expenses", icon: Wallet },
  reports: { path: "/reports", icon: ChartNoAxesCombined },
  settings: { path: "/settings", icon: Settings },
} as const;

export type PageKey = keyof typeof pages;
export const navigation = Object.keys(pages) as PageKey[];
export const mobileNavigation = [
  "dashboard",
  "farmers",
  "addWork",
  "payments",
] as const;
export const moreNavigation = [
  "machinery",
  "drivers",
  "jobs",
  "invoices",
  "expenses",
  "reports",
  "settings",
] as const;
