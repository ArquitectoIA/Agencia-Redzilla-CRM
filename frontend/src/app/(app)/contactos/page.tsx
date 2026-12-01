import { Suspense } from "react";
import { ContactsPage } from "@/features/contacts/components/contacts-page";

export default function Page() {
  return (
    <Suspense>
      <ContactsPage />
    </Suspense>
  );
}
