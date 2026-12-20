/**
 * Sonidos de la interfaz: confirmaciones cortas y suaves al tocar y al
 * completar acciones (me gusta, guardar, compartir, publicar, enviar…).
 *
 * Se sintetizan al momento con Web Audio (osciladores con una envolvente muy
 * corta): no hay archivos que descargar, la CSP no cambia y apenas pesan. El
 * volumen es bajo a propósito y nunca suenan solos: solo responden a un toque.
 * Se apagan en Ajustes («Sonidos de la interfaz»); la preferencia se guarda en
 * este dispositivo. El contexto de audio se crea en el primer toque (iOS lo
 * exige así).
 */
export type Sound = "tap" | "like" | "undo" | "save" | "repost" | "success" | "send" | "error" | "toggle";

const KEY = "sonora:sonidos";
export const SOUNDS_EVENT = "sonora:sonidos";
const VOLUME = 0.55;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lastTap = 0;

export function soundsEnabled(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundsEnabled(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // sin almacenamiento: vale para esta visita
  }
  window.dispatchEvent(new Event(SOUNDS_EVENT));
  if (on) play("toggle");
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = VOLUME;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Una nota: sube en 6 ms y se apaga exponencialmente (suena a «gota», no a pitido). */
function note(c: AudioContext, freq: number, { at = 0, dur = 0.12, gain = 0.06, type = "sine" as OscillatorType, to }: { at?: number; dur?: number; gain?: number; type?: OscillatorType; to?: number } = {}) {
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master!);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const RECIPES: Record<Sound, (c: AudioContext) => void> = {
  // Toque: un «tic» seco y muy bajo
  tap: (c) => note(c, 1900, { dur: 0.03, gain: 0.025, to: 1300 }),
  // Me gusta: dos notas que suben (do y sol agudos)
  like: (c) => {
    note(c, 1047, { dur: 0.12, gain: 0.05, type: "triangle" });
    note(c, 1568, { at: 0.07, dur: 0.16, gain: 0.045, type: "triangle" });
  },
  // Deshacer (quitar me gusta, de guardados o de reposts): una nota que baja, más suave
  undo: (c) => note(c, 720, { dur: 0.09, gain: 0.03, to: 520 }),
  // Guardar: un deslizamiento hacia arriba
  save: (c) => note(c, 880, { dur: 0.14, gain: 0.045, to: 1320 }),
  // Compartir en el perfil: tres notas rápidas que suben
  repost: (c) => {
    note(c, 660, { dur: 0.08, gain: 0.04, type: "triangle" });
    note(c, 880, { at: 0.05, dur: 0.08, gain: 0.04, type: "triangle" });
    note(c, 1175, { at: 0.1, dur: 0.12, gain: 0.04, type: "triangle" });
  },
  // Publicado o hecho: un arpegio corto de do mayor
  success: (c) => {
    [523, 659, 784, 1047].forEach((f, i) => note(c, f, { at: i * 0.06, dur: 0.22, gain: 0.04, type: "triangle" }));
  },
  // Enviar (comentario): un «fiu» hacia arriba
  send: (c) => note(c, 1100, { dur: 0.1, gain: 0.035, to: 1900 }),
  // Error: dos notas graves que bajan, sin estridencia
  error: (c) => {
    note(c, 330, { dur: 0.14, gain: 0.045, type: "triangle" });
    note(c, 247, { at: 0.09, dur: 0.18, gain: 0.04, type: "triangle" });
  },
  // Interruptor: un clic con algo de cuerpo
  toggle: (c) => note(c, 1300, { dur: 0.05, gain: 0.035, type: "triangle", to: 1000 }),
};

export function play(sound: Sound) {
  if (!soundsEnabled()) return;
  if (sound === "tap") {
    // Varios toques seguidos (o un toque que además dispara una acción): uno solo
    const now = performance.now();
    if (now - lastTap < 45) return;
    lastTap = now;
  }
  const c = audio();
  if (!c || !master) return;
  try {
    RECIPES[sound](c);
  } catch {
    // un fallo de audio nunca debe romper la acción
  }
}
