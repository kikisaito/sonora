"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import type { Genre, MyAccount } from "./types";

/** La cuenta actual. `null` si no hay sesión. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<MyAccount>("/api/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useGenres() {
  return useQuery({ queryKey: ["genres"], queryFn: () => api<{ genres: Genre[] }>("/api/genres").then((r) => r.genres), staleTime: Infinity });
}

/** "preview" (nuestro reproductor) o "embed" (reproductores oficiales). Mientras carga, null. */
export function usePlayerMode(): "preview" | "embed" | null {
  const q = useQuery({
    queryKey: ["config"],
    queryFn: () => api<{ playerMode: "preview" | "embed" }>("/api/config"),
    staleTime: Infinity,
  });
  return q.data?.playerMode ?? null;
}

export const isStaff = (me: MyAccount | null | undefined) => me?.role === "admin" || me?.role === "dev";
