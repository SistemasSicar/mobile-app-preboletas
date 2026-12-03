/**
 * Fecha de llegada de una preboleta (YYYY-MM-DD, día de México). Misma regla que la API y el panel
 * (`frontend-panel-preboletas/src/lib/permisos.ts` → `fechaMinimaLlegada`):
 * - Comprador: hoy o una fecha futura.
 * - Admin: cualquier fecha, también pasadas (por ejemplo, para conciliar una boleta que quedó sin preboleta).
 * La API vuelve a validar (400 `fecha_pasada`). Sin imports de la app: lo prueba `node:test` (ver CLAUDE.md §9).
 */

/** Fecha más temprana que puede elegir: el comprador, hoy; el Admin, ninguna (sin mínimo). */
export function fechaMinimaLlegada(admin: boolean, hoy: string): string | undefined {
  return admin ? undefined : hoy;
}

/** ¿La fecha cumple el mínimo? (las fechas YYYY-MM-DD se comparan como texto) */
export function fechaPermitida(fecha: string, minima: string | undefined): boolean {
  return minima === undefined || fecha >= minima;
}

/** "28/11/2026" → "2026-11-28"; null si no es una fecha real con ese formato. */
export function leerFechaCampo(texto: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(a, mes - 1, d, 12));
  if (fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== d) return null;
  return fecha.toISOString().slice(0, 10);
}

/** "2026-11-28" → "28/11/2026". */
export function fechaCampo(fecha: string): string {
  const [a, m, d] = fecha.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : fecha;
}
