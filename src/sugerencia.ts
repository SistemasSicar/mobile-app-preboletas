/**
 * Cómo se aplica la sugerencia de la API (unidad, fruta y caja) a la captura de una preboleta al elegir el
 * proveedor. Función pura, sin React ni red, para poder probarla (`src/sugerencia.test.ts`, con `npm test`).
 *
 * COPIA de la regla del panel (`frontend-panel-preboletas/src/lib/sugerencia.ts`): si cambia allá, cámbiala aquí
 * (y al revés), con sus pruebas.
 *
 * - Lo sugerido se llena (y queda editable) solo si existe en los catálogos que ya tiene el formulario:
 *   la unidad en la lista de unidades, la fruta en la de D365 y la caja activa y permitida para la fruta.
 * - Al cambiar de proveedor, lo que se había llenado solo y el nuevo no trae se vacía; lo que la persona
 *   eligió a mano y el nuevo no trae, se queda.
 * - Si la fruta cambia y la caja no se sugiere, la caja se vacía (podría no estar permitida para la nueva fruta).
 */
import type { FrutaD365, SugerenciaProveedor, TipoCaja, Unidad } from "./api/tipos";

export interface CamposSugeribles {
  unidad: string;
  fruta: string;
  cajaId: string;
}

/** Qué campos llenó la última sugerencia (y la persona no ha cambiado a mano). */
export interface Autollenado {
  unidad: boolean;
  fruta: boolean;
  caja: boolean;
}

export const SIN_AUTOLLENADO: Autollenado = { unidad: false, fruta: false, caja: false };

export interface Catalogos {
  unidades: Unidad[];
  frutas: FrutaD365[];
  cajas: TipoCaja[];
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
  const caja =
    fruta !== null && s?.tipo_caja_id != null && cajas.some((c) => c.id === s.tipo_caja_id && c.activo && c.frutas.some((f) => f.codigo === fruta))
      ? String(s.tipo_caja_id)
      : null;

  const valor = (sugerido: string | null, previo: string, eraAuto: boolean) => sugerido ?? (eraAuto ? "" : previo);
  const campos: CamposSugeribles = {
    unidad: valor(unidad, actual.unidad, auto.unidad),
    fruta: valor(fruta, actual.fruta, auto.fruta),
    cajaId: valor(caja, actual.cajaId, auto.caja),
  };
  if (caja === null && campos.fruta !== actual.fruta) campos.cajaId = "";

  return {
    campos,
    auto: { unidad: unidad !== null, fruta: fruta !== null, caja: caja !== null },
    // «Datos tomados de su última preboleta»: solo si de verdad se llenó algo que salió de ahí.
    nota: fruta !== null || caja !== null || (unidad !== null && s?.unidad_origen === "ultima_preboleta"),
  };
}
