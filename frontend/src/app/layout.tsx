import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import { AppProviders } from "@/providers/app-providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: { default: "Redzy · CRM omnicanal", template: "%s · Redzy" },
  description: "Bandeja omnicanal, embudo de ventas y agente de IA. Problemas para tu competencia.",
  manifest: "/manifest.webmanifest",
  applicationName: "Redzy",
};

export const viewport: Viewport = {
  themeColor: "#e52228",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${inter.variable} ${montserrat.variable} h-full`}>
      <body className="min-h-full font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
