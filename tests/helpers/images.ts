import sharp from "sharp";

/** Imagen PNG de prueba del tamaño pedido. */
export function testImage(width = 800, height = 600): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 255, g: 92, b: 138 } } }).png().toBuffer();
}

/** Comprueba si una URL pública responde 200 (fetch real, sin simular). */
export async function urlExists(url: string): Promise<boolean> {
  const res = await fetch(url, { method: "GET" });
  return res.ok;
}
