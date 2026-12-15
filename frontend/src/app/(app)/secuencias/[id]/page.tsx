"use client";

import { useParams } from "next/navigation";
import { SequenceEditor } from "@/features/sequences/components/sequence-editor";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <SequenceEditor id={id} />;
}
