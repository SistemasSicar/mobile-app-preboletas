/**
 * Cómo se aplica la sugerencia de la API (unidad, fruta, caja y tipo de negociación) a la captura de una
 * preboleta al elegir el proveedor, y qué cajas se ofrecen. Funciones puras, sin React ni red, para poder
 * probarlas (`src/sugerencia.test.ts`, con `npm test`).
 *
 * COPIA de la regla del panel (`frontend-panel-preboletas/src/lib/sugerencia.ts`): si cambia allá, cámbiala aquí
 * (y al revés), con sus pruebas.
 *
 * - Cajas que se ofrecen (`cajasPermitidas`): activas, permitidas para la fruta y, si ya se eligió la unidad,
 *   permitidas en esa unidad. Sin fruta, ninguna.
 * - Lo sugerido se llena (y queda editable) solo si existe en los catálogos que ya tiene el formulario:
 *   la unidad en la lista de unidades, la fruta en la de D365 y la caja si se ofrece para esa fruta y unidad.
 *   El tipo de negociación (kilos o cajas) se llena tal cual; la cantidad nunca.
 * - Al cambiar de proveedor, lo que se había llenado solo y el nuevo no trae se vacía (el tipo de negociación
 *   vuelve a "kilos"); lo que la persona eligió a mano y el nuevo no trae, se queda.
 * - Si la caja no se sugiere y la que estaba ya no aplica a la nueva fruta o unidad, se vacía.
 */
import type { FrutaD365, SugerenciaProveedor, TipoCaja, Unidad } from "./api/tipos";

export type TipoNegociacion = "kilos" | "cajas";

export interface CamposSugeribles {
  unidad: string;
  fruta: string;
  cajaId: string;
  tipoNegociacion: TipoNegociacion;
}

/** Qué campos llenó la última sugerencia (y la persona no ha cambiado a mano). */
export interface Autollenado {
  unidad: boolean;
  fruta: boolean;
  caja: boolean;
  tipoNegociacion: boolean;
}

export const SIN_AUTOLLENADO: Autollenado = { unidad: false, fruta: false, caja: false, tipoNegociacion: false };
/** Tipo de negociación con el que abre la captura. */
export const NEGOCIACION_INICIAL: TipoNegociacion = "kilos";

export interface Catalogos {
  unidades: Unidad[];
  frutas: FrutaD365[];
  cajas: TipoCaja[];
}

/** ¿Se ofrece esta caja para la fruta y la unidad elegidas? (unidad vacía = aún no se elige: no filtra) */
export function cajaAplica(caja: TipoCaja, fruta: string, unidad: string): boolean {
  return (
    caja.activo &&
    fruta !== "" &&
    caja.frutas.some((f) => f.codigo === fruta) &&
    (unidad === "" || caja.unidades.some((u) => String(u.id) === unidad))
  );
}

/** Cajas que se ofrecen para la fruta y la unidad elegidas. */
export function cajasPermitidas(cajas: TipoCaja[], fruta: string, unidad: string): TipoCaja[] {
  return cajas.filter((c) => cajaAplica(c, fruta, unidad));
}

/** La caja elegida, o "" si ya no aplica a la fruta y unidad (al cambiar cualquiera de las dos). */
export function cajaVigente(cajaId: string, cajas: TipoCaja[], fruta: string, unidad: string): string {
  if (!cajaId) return "";
  const caja = cajas.find((c) => String(c.id) === cajaId);
  return caja && cajaAplica(caja, fruta, unidad) ? cajaId : "";
}

export function aplicarSugerencia(
  actual: CamposSugeribles,
  auto: Autollenado,
  sugerencia: SugerenciaProveedor | null,
  { unidades, frutas, cajas }: Catalogos,
): { campos: CamposSugeribles; auto: Autollenado; nota: boolean } {
  const s = sugerencia;
  const unidad = s?.unidad_negocio_id != null && unidades.some((u) => u.id === s.unidad_negocio_id) ? String(s.unidad_negocio_id) : null;
  const fruta = s?.producto_codigo != null && frutas.some((f) => f.codigo === s.producto_codigo) ? s.producto_codigo : null;
  const tipoNegociacion = s?.tipo_negociacion ?? null;

  const valor = <T,>(sugerido: T | null, previo: T, eraAuto: boolean, vacio: T) => sugerido ?? (eraAuto ? vacio : previo);
  const campos: CamposSugeribles = {
    unidad: valor(unidad, actual.unidad, auto.unidad, ""),
    fruta: valor(fruta, actual.fruta, auto.fruta, ""),
    cajaId: actual.cajaId,
    tipoNegociacion: valor(tipoNegociacion, actual.tipoNegociacion, auto.tipoNegociacion, NEGOCIACION_INICIAL),
  };
  // La caja sugerida, solo si se ofrece con la fruta y la unidad que quedaron (y la API la manda con unidad).
  const sugerida = cajas.find((c) => c.id === s?.tipo_caja_id);
  const caja = fruta !== null && unidad !== null && sugerida && cajaAplica(sugerida, campos.fruta, campos.unidad) ? String(sugerida.id) : null;
  campos.cajaId = caja ?? cajaVigente(auto.caja ? "" : actual.cajaId, cajas, campos.fruta, campos.unidad);

  return {
    campos,
    auto: { unidad: unidad !== null, fruta: fruta !== null, caja: caja !== null, tipoNegociacion: tipoNegociacion !== null },
    // «Datos tomados de su última preboleta»: solo si de verdad se llenó algo que salió de ahí.
    nota: fruta !== null || caja !== null || tipoNegociacion !== null || (unidad !== null && s?.unidad_origen === "ultima_preboleta"),
  };
}
