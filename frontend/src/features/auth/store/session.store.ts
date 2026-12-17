"use client";

import { create } from "zustand";
import type { SessionUser } from "../types";

const ACCOUNT_KEY = "redzy.activeAccountId";

interface SessionState {
  accessToken: string | null;
  user: SessionUser | null;
  activeAccountId: string | null;
  status: "loading" | "authenticated" | "anonymous";
  /** El servidor dijo «cuenta bloqueada» (A4): vale mientras la fecha de la cuenta siga siendo la misma; al pagar cambia y se levanta sola. */
  bloqueoDelServidor: { cuentaId: string; planVenceEl: string | null } | null;
  setBloqueoDelServidor: (b: { cuentaId: string; planVenceEl: string | null } | null) => void;
  setSession: (accessToken: string, user: SessionUser) => void;
  setAccessToken: (token: string) => void;
  setActiveAccount: (accountId: string) => void;
  /** La persona ya vio la bienvenida: no vuelve a salir (se anota también en el servidor). */
  marcarBienvenidaVista: () => void;
  clear: () => void;
}

function readStoredAccount() {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(ACCOUNT_KEY) : null;
  } catch {
    return null;
  }
}

/**
 * Sesión en memoria: el access token nunca va a localStorage (solo la cuenta activa,
 * que es una preferencia). El refresh token vive en una cookie httpOnly.
 */
export const useSession = create<SessionState>((set, get) => ({
  accessToken: null,
  user: null,
  activeAccountId: null,
  status: "loading",
  bloqueoDelServidor: null,
  setBloqueoDelServidor: (bloqueoDelServidor) => set({ bloqueoDelServidor }),
  setSession: (accessToken, usuario) => {
    // La bienvenida (C1) solo puede pasar de «sin ver» a «vista», nunca al revés: una renovación de sesión en vuelo trae lo que el
    // servidor sabía antes de anotarla y la volvería a abrir. Cada ingreso es otra persona o el mismo id: se compara por id.
    const previo = get().user;
    const user = previo && previo.id === usuario.id && previo.bienvenidaVista && !usuario.bienvenidaVista ? { ...usuario, bienvenidaVista: true } : usuario;
    const stored = readStoredAccount();
    const valid = user.accounts.find((a) => a.id === (get().activeAccountId ?? stored));
    set({ accessToken, user, status: "authenticated", activeAccountId: valid?.id ?? user.accounts[0]?.id ?? null });
  },
  setAccessToken: (accessToken) => set({ accessToken }),
  setActiveAccount: (accountId) => {
    try {
      window.localStorage.setItem(ACCOUNT_KEY, accountId);
    } catch {
      /* almacenamiento no disponible */
    }
    set({ activeAccountId: accountId });
  },
  marcarBienvenidaVista: () => set((s) => (s.user ? { user: { ...s.user, bienvenidaVista: true } } : s)),
  clear: () => set({ accessToken: null, user: null, status: "anonymous" }),
}));

export function useActiveAccount() {
  return useSession((s) => s.user?.accounts.find((a) => a.id === s.activeAccountId) ?? null);
}
