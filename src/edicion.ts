/**
 * Editar preboleta: qué cambió y el resumen para confirmar. COPIA de la regla del panel
 * (`frontend-panel-preboletas/src/lib/edicion.ts`, mismas líneas de texto): si cambia, cámbiala en los dos.
 * La API vuelve a validar todo (pendiente, caja permitida, fecha) y recalcula mínimo y máximo.
 * Sin imports de la app: lo prueba `node:test` (ver CLAUDE.md §9).
 */

export type TipoNegociacion = "kilos" | "cajas";

/** Lo que se puede editar, con la caja ya resuelta (nombre y kg). */
export interface ValoresEdicion {
  tipo_negociacion: TipoNegociacion;
  /** Kilos o cajas, según tipo_negociacion. */
  cantidad: number;
  caja: { id: number; nombre: string; kg_por_caja: number };
  fecha_llegada: string;
}

const fmtNumero = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
const numero = (n: number) => fmtNumero.format(n);
const fecha = (f: string) => {
  const [a, m, d] = f.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : f;
};
/** Redondeo de mitades hacia arriba, igual que round() de PostgreSQL para positivos (como `src/calculos.ts`). */
const redondear = (n: number) => Math.floor(n + 0.5);

/** Valores actuales de la preboleta tal como llegan del detalle. */
export function valoresActuales(pb: {
  tipo_negociacion: TipoNegociacion;
  kg_negociados: number | null;
  cajas_negociadas: number;
  tipo_caja_id: number;
  tipo_caja: string;
  kg_por_caja: number;
  fecha_llegada: string;
}): ValoresEdicion {
  return {
    tipo_negociacion: pb.tipo_negociacion,
    cantidad: pb.tipo_negociacion === "kilos" ? Number(pb.kg_negociados ?? 0) : pb.cajas_negociadas,
    caja: { id: pb.tipo_caja_id, nombre: pb.tipo_caja, kg_por_caja: pb.kg_por_caja },
    fecha_llegada: pb.fecha_llegada.slice(0, 10),
  };
}

/** Cajas negociadas y rango con la tolerancia de la propia preboleta. */
export function cajasYRango(v: ValoresEdicion, tolerancia: number): { cajas: number; minimo: number; maximo: number } {
  const valido = v.cantidad > 0 && v.caja.kg_por_caja > 0;
  const cajas = !valido ? 0 : v.tipo_negociacion === "kilos" ? redondear(v.cantidad / v.caja.kg_por_caja) : redondear(v.cantidad);
  return { cajas, minimo: redondear(cajas * (1 - tolerancia / 100)), maximo: redondear(cajas * (1 + tolerancia / 100)) };
}

function cantidadTxt(v: ValoresEdicion): string {
  return v.tipo_negociacion === "kilos" ? `${numero(v.cantidad)} kg` : `${numero(v.cantidad)} cajas`;
}

/** Líneas "antes → después" de lo que cambia (vacío = nada cambió). */
export function resumenCambios(antes: ValoresEdicion, despues: ValoresEdicion, tolerancia: number): string[] {
  const lineas: string[] = [];
  if (antes.tipo_negociacion !== despues.tipo_negociacion || antes.cantidad !== despues.cantidad) {
    lineas.push(`Cantidad: ${cantidadTxt(antes)} → ${cantidadTxt(despues)}`);
  }
  if (antes.caja.id !== despues.caja.id) {
    lineas.push(
      `Caja: ${antes.caja.nombre} (${numero(antes.caja.kg_por_caja)} kg) → ${despues.caja.nombre} (${numero(despues.caja.kg_por_caja)} kg)`,
    );
  }
  const a = cajasYRango(antes, tolerancia);
  const d = cajasYRango(despues, tolerancia);
  if (lineas.length && (a.cajas !== d.cajas || a.minimo !== d.minimo || a.maximo !== d.maximo)) {
    lineas.push(`Cajas: ${numero(a.cajas)} (${a.minimo}–${a.maximo}) → ${numero(d.cajas)} (${d.minimo}–${d.maximo})`);
  }
  if (antes.fecha_llegada !== despues.fecha_llegada) {
    lineas.push(`Fecha de llegada: ${fecha(antes.fecha_llegada)} → ${fecha(despues.fecha_llegada)}`);
  }
  return lineas;
}
