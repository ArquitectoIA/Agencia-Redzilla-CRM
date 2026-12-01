import {
  Bot,
  Building2,
  CalendarCheck,
  Coins,
  Contact,
  Gauge,
  Inbox,
  KanbanSquare,
  LineChart,
  Settings,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { AccountRole } from "@/features/auth/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: AccountRole[];
  badge?: "inbox" | "tasks";
}

/** Menú corto (Hick-Hyman): cinco entradas principales; lo poco usado vive en «Más». */
export const PRIMARY_NAV: NavItem[] = [
  { href: "/inicio", label: "Inicio", icon: Gauge },
  { href: "/bandeja", label: "Bandeja", icon: Inbox, badge: "inbox" },
  { href: "/contactos", label: "Contactos", icon: Contact },
  { href: "/pipeline", label: "Embudo", icon: KanbanSquare },
  { href: "/seguimientos", label: "Seguimientos", icon: CalendarCheck, badge: "tasks" },
];

export const SECONDARY_NAV: NavItem[] = [
  { href: "/informes", label: "Informes", icon: LineChart, roles: ["OWNER", "ADMIN", "MANAGER", "VIEWER"] },
  { href: "/automatizaciones", label: "Automatizaciones", icon: Workflow, roles: ["OWNER", "ADMIN", "MANAGER"] },
  { href: "/agente-ia", label: "Agente de IA", icon: Bot, roles: ["OWNER", "ADMIN", "MANAGER"] },
  { href: "/ajustes", label: "Ajustes", icon: Settings, roles: ["OWNER", "ADMIN"] },
];

export const PLATFORM_NAV: NavItem[] = [
  { href: "/admin/empresas", label: "Empresas", icon: Building2 },
  { href: "/admin/consumo-ia", label: "Consumo de IA", icon: Coins },
];
