import type { SessionAccount } from "@/features/auth/types";

/** [Visual 9] Color de marca de una cuenta (el suyo o el de su agencia); sin ninguno, el de la marca general. */
export const colorDeCuenta = (a: SessionAccount) => a.branding?.primaryColor ?? a.agency.branding?.primaryColor ?? "var(--brand)";
