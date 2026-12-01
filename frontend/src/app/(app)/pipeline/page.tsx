import { Suspense } from "react";
import { PipelinePage } from "@/features/pipeline/components/pipeline-page";

export default function Page() {
  return (
    <Suspense>
      <PipelinePage />
    </Suspense>
  );
}
