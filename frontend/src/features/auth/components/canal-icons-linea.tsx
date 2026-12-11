import { Globe } from "lucide-react";

/**
 * Logos de los canales en versión de línea (solo borde, sin relleno) y del color del texto: así se ve claro cuál es cuál
 * aunque se pinten en blanco tenue. Son dibujos simplificados de cada marca.
 */
interface P {
  className?: string;
}
const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, role: "img" };

export function LineaWhatsApp({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="WhatsApp">
      <path d="M3.4 20.6l1.3-4.4A8.6 8.6 0 1 1 8 19.4z" />
      <path d="M9.1 8.5c.1 2.5 2.7 5.2 5.4 5.5l1.3-1.2-1.8-1.2-.9.7c-.8-.4-1.6-1.2-2-2l.7-.9-1.2-1.8z" />
    </svg>
  );
}
export function LineaInstagram({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="Instagram">
      <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" />
      <circle cx="12" cy="12" r="4.1" />
      <circle cx="17.2" cy="6.8" r=".7" fill="currentColor" stroke="none" />
    </svg>
  );
}
export function LineaFacebook({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="Facebook">
      <circle cx="12" cy="12" r="9" />
      <path d="M13.2 21v-7h2.3l.4-2.7h-2.7V9.6c0-.8.3-1.3 1.4-1.3H16V6c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5v1.9H8.3V14h2.3v7" />
    </svg>
  );
}
export function LineaTikTok({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="TikTok">
      <path d="M14.4 3.2v11.3a3.9 3.9 0 1 1-3.9-3.9" />
      <path d="M14.4 3.2c.3 2.5 1.9 4.2 4.4 4.4" />
    </svg>
  );
}
export function LineaMessenger({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="Messenger">
      <path d="M12 3C6.9 3 3 6.8 3 11.6c0 2.6 1.2 4.9 3.1 6.4V21l2.9-1.6c.9.2 1.9.4 3 .4 5.1 0 9-3.8 9-8.6S17.1 3 12 3z" />
      <path d="M7.2 14l3.3-3.5 2 1.9 4.3-3.4-3.3 3.6-2-1.9z" />
    </svg>
  );
}
export function LineaWeb({ className }: P) {
  return <Globe className={className} strokeWidth={1.6} aria-label="Web" role="img" />;
}
export function LineaGmail({ className }: P) {
  return (
    <svg {...base} className={className} aria-label="Gmail">
      <rect x="3" y="5" width="18" height="14" rx="2.2" />
      <path d="M3.4 7.2L12 13.4l8.6-6.2" />
    </svg>
  );
}
/** Símbolo de infinito de Meta, en línea, para el sello de socio. */
export function LineaMeta({ className }: P) {
  return (
    <svg {...base} viewBox="0 0 28 24" className={className} aria-label="Meta">
      <path d="M7.4 17.6c-2.3 0-3.8-1.9-3.8-4.4s1.6-5 3.7-5c3.9 0 7.7 9.4 12.6 9.4 2.4 0 3.9-1.9 3.9-4.4S22.7 8.2 20.5 8.2c-4.6 0-8.9 9.4-13.1 9.4z" transform="translate(0 -.4)" />
    </svg>
  );
}
