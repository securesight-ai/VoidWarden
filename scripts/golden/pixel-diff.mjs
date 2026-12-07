/**
 * Setzt die maskierten Flächen eines Bildes auf Schwarz — so bleibt ein
 * gespeichertes Golden byte-gleich, obwohl der Sprite darin animiert ist.
 * @param png {import("pngjs").PNG} Bild (wirkungsvoll verändert)
 * @param masks {x,y,w,h}[] in Pixeln
 * @returns {import("pngjs").PNG} dasselbe Bild
 */
export function neutralize(png, masks = []) {
  for (const m of masks) {
    const x0 = Math.max(0, Math.floor(m.x));
    const y0 = Math.max(0, Math.floor(m.y));
    const x1 = Math.min(png.width, Math.ceil(m.x + m.w));
    const y1 = Math.min(png.height, Math.ceil(m.y + m.h));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * png.width + x) * 4;
        png.data[i] = 0;
        png.data[i + 1] = 0;
        png.data[i + 2] = 0;
        png.data[i + 3] = 255;
      }
    }
  }
  return png;
}

/**
 * Masken-Pixelvergleich der Golden-Bilder (EPIC-P16 T16.2): Anteil der Pixel
 * außerhalb der Masken, die sich deutlich unterscheiden. Masken decken, was
 * von Natur aus nie gleich aussieht — der animierte Sprite (Golden-Vergleich
 * nur ohne Rauschen, EPIC-P6 Premortem 5). Rein, kein I/O.
 */

/**
 * @param png {import("pngjs").PNG} aktuelles Bild
 * @param ref {import("pngjs").PNG} Referenz (gleiche Größe, sonst Fehler — kein stilles Grün)
 * @param masks {x,y,w,h}[] in Pixeln (Geräte-Pixel)
 * @param tolerance Kanaldifferenz (0–255), ab der ein Pixel als verschieden zählt
 * @returns {{ total: number, differing: number, ratio: number }}
 */
export function pixelDiff(png, ref, masks = [], tolerance = 16) {
  if (png.width !== ref.width || png.height !== ref.height) {
    throw new Error(`Golden-Bild ${png.width}×${png.height} ≠ Referenz ${ref.width}×${ref.height}`);
  }
  const rects = masks.map((m) => ({
    x0: Math.floor(m.x),
    y0: Math.floor(m.y),
    x1: Math.ceil(m.x + m.w),
    y1: Math.ceil(m.y + m.h),
  }));
  let total = 0;
  let differing = 0;
  for (let y = 0; y < png.height; y++) {
    const inRow = rects.filter((m) => y >= m.y0 && y < m.y1);
    for (let x = 0; x < png.width; x++) {
      if (inRow.some((m) => x >= m.x0 && x < m.x1)) continue;
      total++;
      const i = (y * png.width + x) * 4;
      const d = Math.max(
        Math.abs(png.data[i] - ref.data[i]),
        Math.abs(png.data[i + 1] - ref.data[i + 1]),
        Math.abs(png.data[i + 2] - ref.data[i + 2]),
      );
      if (d > tolerance) differing++;
    }
  }
  return { total, differing, ratio: total === 0 ? 0 : differing / total };
}
