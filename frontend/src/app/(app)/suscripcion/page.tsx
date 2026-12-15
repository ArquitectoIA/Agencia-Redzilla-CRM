import { Suspense } from "react";
import { SuscripcionPage } from "@/features/shell/components/suscripcion-page";

export default function Page() {
  // La página lee ?pago= (la vuelta de Bold): Next pide que eso esté dentro de un Suspense.
  return (
    <Suspense>
      <SuscripcionPage />
    </Suspense>
  );
}
