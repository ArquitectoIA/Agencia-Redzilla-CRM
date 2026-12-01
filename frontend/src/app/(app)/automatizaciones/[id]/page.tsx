"use client";

import { useParams } from "next/navigation";
import { AutomationBuilder } from "@/features/automations/components/automation-builder";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AutomationBuilder id={id} />;
}
