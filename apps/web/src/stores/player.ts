"use client";

import { create } from "zustand";
import { api } from "@/lib/api";
import type { PostView } from "@/lib/types";

/** Mínimo para contar una reproducción (igual que el servidor). */
const MIN_LISTEN_MS = 5000;

interface PlayerState {
  current: PostView | null;
  queue: PostView[];
  playing: boolean;
  loading: boolean;
  error: string | null;
  /** Reproduce un post; la cola es la lista desde la que se pulsó (para siguiente/anterior). */
  play: (post: PostView, queue?: PostView[]) => Promise<void>;
  toggle: () => void;
  /** Mueve la reproducción al segundo t. */
  seek: (t: number) => void;
  next: () => void;
  prev: () => void;
  /** Lo usa la barra del reproductor para acumular tiempo escuchado. */
  addListened: (ms: number) => void;
  setPlaying: (p: boolean) => void;
  audio: HTMLAudioElement | null;
  setAudio: (a: HTMLAudioElement | null) => void;
}

let listenedMs = 0;
let reported = false;

function reportListen(postId: string | undefined): void {
  if (!postId || reported || listenedMs < MIN_LISTEN_MS) return;
  reported = true;
  void api(`/api/posts/${postId}/play`, { method: "POST", body: { listenedMs: Math.round(listenedMs) } }).catch(() => undefined);
}

export const usePlayer = create<PlayerState>((set, get) => ({
  current: null,
  queue: [],
  playing: false,
  loading: false,
  error: null,
  audio: null,
  setAudio: (audio) => set({ audio }),
  setPlaying: (playing) => set({ playing }),

  async play(post, queue) {
    const { current, audio } = get();
    if (current?.id === post.id && audio) {
      get().toggle();
      return;
    }
    reportListen(current?.id);
    listenedMs = 0;
    reported = false;
    set({ current: post, queue: queue ?? get().queue, loading: true, error: null });
    try {
      const { playable } = await api<{ playable: { url: string } | null }>(`/api/posts/${post.id}/play`);
      if (!playable) {
        set({ loading: false, playing: false, error: "Audio no disponible" });
        return;
      }
      const a = get().audio;
      if (a) {
        // Fragmento de medio (#t=): el navegador empieza en el segundo que eligió quien publicó
        a.src = post.previewStartSec > 0 ? `${playable.url}#t=${post.previewStartSec}` : playable.url;
        await a.play();
      }
      set({ loading: false });
    } catch {
      set({ loading: false, playing: false, error: "No se pudo reproducir" });
    }
  },

  seek(t) {
    const a = get().audio;
    if (a) a.currentTime = t;
  },

  toggle() {
    const a = get().audio;
    if (!a || !get().current) return;
    if (a.paused) void a.play();
    else a.pause();
  },

  next() {
    const { queue, current } = get();
    const i = queue.findIndex((p) => p.id === current?.id);
    const n = queue[i + 1];
    if (n) void get().play(n);
  },

  prev() {
    const { queue, current } = get();
    const i = queue.findIndex((p) => p.id === current?.id);
    const p = queue[i - 1];
    if (p) void get().play(p);
  },

  addListened(ms) {
    listenedMs += ms;
    reportListen(get().current?.id);
  },
}));
