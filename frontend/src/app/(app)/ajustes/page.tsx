import { SettingsPage } from "@/features/settings/components/settings-page";

/** `?tab=canales` abre Ajustes en esa pestaña: así se puede enlazar desde otras pantallas. */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  return <SettingsPage tabInicial={typeof tab === "string" ? tab : undefined} />;
}
