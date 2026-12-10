"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ContactProfilePage } from "@/features/contacts/components/contact-profile-page";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense>
      <ContactProfilePage personId={id} />
    </Suspense>
  );
}
