"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";
import { ApiError } from "@/lib/api/client";

let browserQueryClient: QueryClient | undefined;

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: false,
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
  });
}

function getQueryClient() {
  if (typeof window === "undefined") return makeClient();
  browserQueryClient ??= makeClient();
  return browserQueryClient;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <QueryClientProvider client={getQueryClient()}>
        <Tooltip.Provider delayDuration={300}>
          {children}
          <Toaster position="bottom-right" offset={{ bottom: "var(--pie-avisos, 24px)" }} mobileOffset={{ bottom: "var(--pie-avisos, 16px)" }} richColors closeButton toastOptions={{ className: "font-sans" }} />
        </Tooltip.Provider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
