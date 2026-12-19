import {
  Bot,
  Building2,
  CalendarCheck,
  Coins,
  KeyRound,
  Contact,
  Gauge,
  Headset,
  Inbox,
  KanbanSquare,
  LineChart,
  ListOrdered,
  Megaphone,
  ScrollText,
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
  /** Además del cargo, hace falta un permiso que se da en Equipo (no basta ser asesor o gerente). */
  permiso?: "difusiones";
}

export interface PermisosDeMenu {
  difusiones: boolean;
}

/** Las entradas que esta persona puede ver: por cargo y, donde se pide, por permiso. */
export function entradasVisibles(items: NavItem[], role: AccountRole | undefined, permisos: PermisosDeMenu): NavItem[] {
  return items.filter((i) => (!i.roles || (!!role && i.roles.includes(role))) && (!i.permiso || permisos[i.permiso]));
}

/** Un bloque del menú con su título (en el menú de solo íconos va solo una raya entre bloques). */
export interface GrupoMenu {
  id: string;
  titulo: string;
  items: NavItem[];
}

/** Menú corto (Hick-Hyman): cinco entradas de trabajo diario; el resto va en bloques por propósito. */
export const PRIMARY_NAV: NavItem[] = [
  { href: "/inicio", label: "Resumen", icon: Gauge },
  { href: "/bandeja", label: "Bandeja", icon: Inbox, badge: "inbox" },
  { href: "/contactos", label: "Contactos", icon: Contact },
  { href: "/pipeline", label: "Embudo", icon: KanbanSquare },
  { href: "/seguimientos", label: "Seguimientos", icon: CalendarCheck, badge: "tasks" },
];

const INFORMES: NavItem = { href: "/informes", label: "Informes", icon: LineChart, roles: ["OWNER", "ADMIN", "MANAGER", "VIEWER", "ADVISOR"] };

/** Ajustes va aparte, anclado abajo: es configuración, no una herramienta de trabajo. */
export const AJUSTES_NAV: NavItem = { href: "/ajustes", label: "Configuración", icon: Settings, roles: ["OWNER", "ADMIN"] };

/**
 * Todos los bloques del menú, en orden. En la barra lateral van separados por una línea, sin títulos; los títulos
 * solo se leen en el menú «Más» del celular. Aquí se define; la barra lateral, el celular y el buscador leen de este mismo lugar.
 */
export const GRUPOS_MENU: GrupoMenu[] = [
  { id: "inicio", titulo: "Resumen", items: PRIMARY_NAV.slice(0, 1) },
  { id: "trabajo", titulo: "Trabajo diario", items: PRIMARY_NAV.slice(1) },
  {
    id: "herramientas",
    titulo: "Herramientas",
    items: [
      { href: "/automatizaciones", label: "Flujos", icon: Workflow, roles: ["OWNER", "ADMIN", "MANAGER"] },
      { href: "/secuencias", label: "Secuencias", icon: ListOrdered, roles: ["OWNER", "ADMIN", "MANAGER"] },
      { href: "/difusiones", label: "Difusiones", icon: Megaphone, roles: ["OWNER", "ADMIN", "MANAGER", "ADVISOR"], permiso: "difusiones" },
      { href: "/agente-ia", label: "Redzy", icon: Bot, roles: ["OWNER", "ADMIN", "MANAGER", "ADVISOR"] },
      INFORMES,
    ],
  },
];

/** Bloques que ya viven en la barra de abajo del celular: «Más» no los repite. */
const GRUPOS_DE_LA_BARRA = ["inicio", "trabajo"];

/** Los bloques con lo que esta persona puede ver (los que quedan vacíos se quitan). */
export function gruposVisibles(role: AccountRole | undefined, permisos: PermisosDeMenu): GrupoMenu[] {
  return GRUPOS_MENU.map((g) => ({ ...g, items: entradasVisibles(g.items, role, permisos) })).filter((g) => g.items.length > 0);
}

/** Todo lo que no es trabajo diario, ya filtrado: lo que el celular guarda tras «Más». */
export function gruposSecundariosVisibles(role: AccountRole | undefined, permisos: PermisosDeMenu): GrupoMenu[] {
  return gruposVisibles(role, permisos).filter((g) => !GRUPOS_DE_LA_BARRA.includes(g.id));
}

/** Lista plana (lo que no es de la barra de abajo, más Ajustes) para el buscador. */
export const SECONDARY_NAV: NavItem[] = [...GRUPOS_MENU.filter((g) => !GRUPOS_DE_LA_BARRA.includes(g.id)).flatMap((g) => g.items), AJUSTES_NAV];

/** Números de los globitos del menú: los mismos en el escritorio y en el celular (el asesor ve sus chats; el resto, los sin responder). */
export function contadoresDelMenu(role: AccountRole | undefined, inbox?: { mine: number; unanswered: number } | null, tareas?: { overdue: number } | null): Record<"inbox" | "tasks", number> {
  return { inbox: inbox ? (role === "ADVISOR" ? inbox.mine : inbox.unanswered) : 0, tasks: tareas?.overdue ?? 0 };
}

export const PLATFORM_NAV: NavItem[] = [
  { href: "/admin/empresas", label: "Empresas", icon: Building2 },
  { href: "/admin/consumo-ia", label: "Consumo IA", icon: Coins },
  { href: "/admin/ia-plataforma", label: "IA de la plataforma", icon: KeyRound },
  { href: "/admin/soporte", label: "Soporte", icon: Headset },
  { href: "/admin/auditoria", label: "Auditoría", icon: ScrollText },
];

/** Nombre de la sección donde está la persona (para la barra de arriba); `undefined` si la ruta no es del menú. */
export function tituloDeRuta(pathname: string): string | undefined {
  if (pathname === "/perfil") return "Perfil";
  if (pathname === "/suscripcion" || pathname.startsWith("/suscripcion/")) return "Suscripción";
  const todas = [...PRIMARY_NAV, ...SECONDARY_NAV, ...PLATFORM_NAV];
  return todas.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))?.label;
}

/** El bloque del administrador de la plataforma: el celular lo suma al menú «Perfil» (solo si `isPlatformAdmin`). */
export const GRUPO_PLATAFORMA: GrupoMenu = { id: "plataforma", titulo: "Administrador", items: PLATFORM_NAV };
