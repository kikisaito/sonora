"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Genre, MyAccount, PublicConfig } from "./types";

/** La cuenta actual. `null` si no hay sesión. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      // /api/session responde 200 aunque no haya sesión (sin 401 en la consola)
      const r = await api<{ account: MyAccount | null }>("/api/session");
      return r.account;
    },
    staleTime: 60_000,
  });
}

export function useGenres() {
  return useQuery({ queryKey: ["genres"], queryFn: () => api<{ genres: Genre[] }>("/api/genres").then((r) => r.genres), staleTime: Infinity });
}

function usePublicConfig() {
  // Se vuelve a pedir cada 5 min (y al volver a la pestaña): así aparece una función nueva, como los GIF, sin recargar
  return useQuery({ queryKey: ["config"], queryFn: () => api<PublicConfig>("/api/config"), staleTime: 5 * 60_000 });
}

/** "preview" (nuestro reproductor) o "embed" (reproductores oficiales). Mientras carga, null. */
export function usePlayerMode(): "preview" | "embed" | null {
  return usePublicConfig().data?.playerMode ?? null;
}

/** El servidor tiene Google configurado. Mientras carga, false: el botón no aparece a medias. */
export function useGoogleSignIn(): boolean {
  return usePublicConfig().data?.googleSignIn ?? false;
}

/** Hay buscador de GIF (la API tiene clave de GIPHY). */
export function useGifsEnabled(): boolean {
  return usePublicConfig().data?.gifs ?? false;
}

/** Las letras están activadas en el servidor. */
export function useLyricsEnabled(): boolean {
  return usePublicConfig().data?.lyrics ?? false;
}

export const isStaff = (me: MyAccount | null | undefined) => me?.role === "admin" || me?.role === "dev";
