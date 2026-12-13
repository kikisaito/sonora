import { AppShell } from "@/components/app/app-shell";

/** Todas las páginas con sesión: cabecera, protección de rutas y reproductor. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
