"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { UiSounds } from "./ui-sounds";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Al volver a la pestaña se vuelve a pedir lo que tenga más de 30 s: así se
          // ven los cambios de otras personas (un nombre o una foto nuevos) sin recargar.
          // Los muros lo desactivan para no reordenarse mientras se miran.
          queries: { staleTime: 30_000, retry: (n, e) => n < 2 && !(e as { status?: number }).status, refetchOnWindowFocus: true },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster position="bottom-center" richColors />
      <UiSounds />
    </QueryClientProvider>
  );
}
