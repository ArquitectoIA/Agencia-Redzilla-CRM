export type AccountRole = "OWNER" | "ADMIN" | "MANAGER" | "ADVISOR" | "VIEWER";

export interface Branding {
  primaryColor?: string;
  logoUrl?: string;
  productName?: string;
}

export interface SessionAccount {
  id: string;
  name: string;
  slug: string;
  role: AccountRole;
  status: "ACTIVE" | "SUSPENDED";
  saleLabel: string;
  currency: string;
  branding: Branding | null;
  agency: { id: string; name: string; branding: Branding | null };
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  isPlatformAdmin: boolean;
  accounts: SessionAccount[];
  agencies: { id: string; name: string; slug: string }[];
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

export const ROLE_LABEL: Record<AccountRole, string> = {
  OWNER: "Propietario",
  ADMIN: "Administrador",
  MANAGER: "Gerente",
  ADVISOR: "Asesor",
  VIEWER: "Observador",
};
