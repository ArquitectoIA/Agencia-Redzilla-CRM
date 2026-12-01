import { Globe } from "lucide-react";
import type { ChannelType } from "../types";
import { cn } from "@/lib/utils";

/** Íconos de canal con el color oficial de cada red (Ley de Jakob). */
export const CHANNEL_META: Record<ChannelType, { label: string; color: string }> = {
  WHATSAPP: { label: "WhatsApp", color: "#25D366" },
  INSTAGRAM: { label: "Instagram", color: "#E1306C" },
  MESSENGER: { label: "Messenger", color: "#0084FF" },
  TELEGRAM: { label: "Telegram", color: "#229ED9" },
  TIKTOK: { label: "TikTok", color: "#111111" },
  WEBCHAT: { label: "Chat web", color: "#6366f1" },
};

const paths: Partial<Record<ChannelType, string>> = {
  WHATSAPP:
    "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z",
  INSTAGRAM:
    "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4Zm5.2-9.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM21.9 7.1a5.8 5.8 0 0 0-1.6-4 5.8 5.8 0 0 0-4-1.6C14.7 1.4 9.3 1.4 7.7 1.5a5.8 5.8 0 0 0-4 1.6 5.8 5.8 0 0 0-1.6 4c-.1 1.6-.1 7 0 8.6a5.8 5.8 0 0 0 1.6 4 5.8 5.8 0 0 0 4 1.6c1.6.1 7 .1 8.6 0a5.8 5.8 0 0 0 4-1.6 5.8 5.8 0 0 0 1.6-4c.1-1.6.1-7 0-8.6Z",
  MESSENGER:
    "M12 2C6.4 2 2 6.1 2 11.6c0 2.9 1.2 5.4 3.2 7.1V22l3-1.7c.9.3 1.8.4 2.8.4 5.6 0 10-4.1 10-9.6S17.6 2 12 2Zm1 12.9-2.5-2.7-4.9 2.7 5.4-5.8 2.6 2.7 4.8-2.7-5.4 5.8Z",
  TELEGRAM: "M21.9 4.6 18.6 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.3-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2l-11.5 7.2-5-1.6c-1.1-.3-1.1-1.1.2-1.6l19.4-7.5c.9-.3 1.7.2 1.4 1.8Z",
  TIKTOK: "M19.6 6.7A4.8 4.8 0 0 1 16 2h-3.3v13.4a2.8 2.8 0 1 1-2-2.7V9.3a6.1 6.1 0 1 0 5.3 6V8.6a8 8 0 0 0 4.6 1.5V6.8h-1Z",
};

export function ChannelIcon({ type, className, badge }: { type: ChannelType; className?: string; badge?: boolean }) {
  const meta = CHANNEL_META[type];
  const path = paths[type];
  const icon = path ? (
    <svg viewBox="0 0 24 24" className={cn("size-4", className)} fill={meta.color} aria-label={meta.label}>
      <path d={path} />
    </svg>
  ) : (
    <Globe className={cn("size-4", className)} style={{ color: meta.color }} aria-label={meta.label} />
  );
  if (!badge) return icon;
  return <span className="grid size-[18px] place-items-center rounded-full bg-surface shadow-[0_0_0_2px_var(--surface)]">{icon}</span>;
}
