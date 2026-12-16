/**
 * Catálogo de tipografías que cada persona puede elegir (publicaciones, notas
 * y encabezados del Space y nombre del perfil). La web las sirve desde sus
 * propios archivos (next/font); aquí solo se validan los ids. La BD tiene el
 * mismo listado en sus CHECK (migración 0030): si se añade una, van las dos.
 */
import { z } from "zod";

export const FONT_IDS = ["sonora", "revista", "poster", "clasica", "manuscrita", "maquina", "redonda", "artistica"] as const;
export type FontId = (typeof FONT_IDS)[number];
export const fontSchema = z.enum(FONT_IDS, "Esa tipografía no está en el catálogo");
