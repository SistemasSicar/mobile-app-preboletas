/** Pruebas de la regla de sugerencia y cajas (las mismas del panel), con `node:test`. Se corren con `npm test`. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SugerenciaProveedor, TipoCaja } from "./api/tipos";
import {
  aplicarSugerencia,
  type Autollenado,
  cajasPermitidas,
  cajaVigente,
  type CamposSugeribles,
  SIN_AUTOLLENADO,
} from "./sugerencia.ts";

const unidades = [
  { id: 14, nombre: "Yucatán", inicio_operacion_at: "2026-01-01T00:00:00Z", opera: true },
  { id: 1, nombre: "Tecomán", inicio_operacion_at: "2026-01-01T00:00:00Z", opera: true },
];
const frutas = [
  { codigo: "01", nombre: "LIMON MEXICANO" },
  { codigo: "02", nombre: "LIMON PERSA" },
];
const caja = (id: number, fruta: string, activo = true, enUnidades = [14, 1]): TipoCaja => ({
  id,
  nombre: `Caja ${id}`,
  kg_por_caja: 18,
  activo,
  orden: id,
  frutas: [{ codigo: fruta, nombre: fruta }],
  unidades: unidades.filter((u) => enUnidades.includes(u.id)).map((u) => ({ id: u.id, nombre: u.nombre })),
});
// El formulario solo recibe cajas activas, pero la función no lo da por hecho. La 8 solo se usa en Tecomán.
const cajas = [caja(5, "01"), caja(6, "02"), caja(7, "01", false), caja(8, "01", true, [1])];
const catalogos = { unidades, frutas, cajas };

const VACIO: CamposSugeribles = { unidad: "", fruta: "", cajaId: "", tipoNegociacion: "kilos" };
const sug = (s: Partial<SugerenciaProveedor>): SugerenciaProveedor => ({
  unidad_negocio_id: null,
  unidad_origen: null,
  producto_codigo: null,
  producto_nombre: null,
  tipo_caja_id: null,
  tipo_negociacion: null,
  de_ultima_preboleta: false,
  ...s,
});
const CITRICOS = sug({
  unidad_negocio_id: 14,
  unidad_origen: "d365",
  producto_codigo: "01",
  producto_nombre: "LIMON MEXICANO",
  tipo_caja_id: 5,
  tipo_negociacion: "cajas",
  de_ultima_preboleta: true,
});
const TODO_AUTO: Autollenado = { unidad: true, fruta: true, caja: true, tipoNegociacion: true };

describe("cajas que se ofrecen", () => {
  it("activas, de la fruta y, si ya se eligió, de la unidad", () => {
    const ids = (fruta: string, unidad: string) => cajasPermitidas(cajas, fruta, unidad).map((c) => c.id);
    assert.deepEqual(ids("01", "14"), [5]);
    assert.deepEqual(ids("01", "1"), [5, 8]);
    assert.deepEqual(ids("01", ""), [5, 8]); // sin unidad aún: solo por fruta
    assert.deepEqual(ids("", "14"), []);
  });

  it("la caja elegida se vacía si ya no aplica a la nueva fruta o unidad", () => {
    assert.equal(cajaVigente("8", cajas, "01", "1"), "8");
    assert.equal(cajaVigente("8", cajas, "01", "14"), ""); // cambió la unidad
    assert.equal(cajaVigente("5", cajas, "02", "14"), ""); // cambió la fruta
    assert.equal(cajaVigente("5", cajas, "01", "1"), "5"); // sigue aplicando
  });
});

describe("aplicarSugerencia", () => {
  it("llena unidad, fruta, caja y tipo de negociación (editables) y pide la nota", () => {
    const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, CITRICOS, catalogos);
    assert.deepEqual(r.campos, { unidad: "14", fruta: "01", cajaId: "5", tipoNegociacion: "cajas" });
    assert.deepEqual(r.auto, TODO_AUTO);
    assert.equal(r.nota, true);
  });

  it("sin unidad en D365: la de su última preboleta también lleva nota", () => {
    const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, sug({ unidad_negocio_id: 1, unidad_origen: "ultima_preboleta", de_ultima_preboleta: true }), catalogos);
    assert.equal(r.campos.unidad, "1");
    assert.equal(r.nota, true);
  });

  it("solo la unidad de D365 (proveedor sin preboletas): sin nota", () => {
    const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, sug({ unidad_negocio_id: 14, unidad_origen: "d365" }), catalogos);
    assert.deepEqual(r.campos, { ...VACIO, unidad: "14" });
    assert.equal(r.nota, false);
  });

  it("proveedor sin preboletas y sin unidad: no llena nada y respeta lo que eligió a mano", () => {
    const manual: CamposSugeribles = { unidad: "1", fruta: "02", cajaId: "6", tipoNegociacion: "cajas" };
    const r = aplicarSugerencia(manual, SIN_AUTOLLENADO, sug({}), catalogos);
    assert.deepEqual(r.campos, manual);
    assert.deepEqual(r.auto, SIN_AUTOLLENADO);
    assert.equal(r.nota, false);
  });

  it("caja inactiva, de otra fruta o no permitida en la unidad: no se llena, lo demás sí", () => {
    for (const tipo_caja_id of [7, 6, 8, 99]) {
      const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, { ...CITRICOS, tipo_caja_id }, catalogos);
      assert.deepEqual(r.campos, { unidad: "14", fruta: "01", cajaId: "", tipoNegociacion: "cajas" });
      assert.equal(r.auto.caja, false);
    }
  });

  it("sin unidad sugerida no se llena la caja", () => {
    const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, { ...CITRICOS, unidad_negocio_id: null, unidad_origen: null }, catalogos);
    assert.deepEqual(r.campos, { unidad: "", fruta: "01", cajaId: "", tipoNegociacion: "cajas" });
  });

  it("fruta que ya no está en D365 (MP): no se llena, ni su caja", () => {
    const r = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, { ...CITRICOS, producto_codigo: "09" }, catalogos);
    assert.deepEqual(r.campos, { unidad: "14", fruta: "", cajaId: "", tipoNegociacion: "cajas" });
  });

  it("al cambiar de proveedor se vuelve a llenar con los del nuevo", () => {
    const primero = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, CITRICOS, catalogos);
    const persa = sug({ unidad_negocio_id: 1, unidad_origen: "d365", producto_codigo: "02", tipo_caja_id: 6, tipo_negociacion: "kilos", de_ultima_preboleta: true });
    const r = aplicarSugerencia(primero.campos, primero.auto, persa, catalogos);
    assert.deepEqual(r.campos, { unidad: "1", fruta: "02", cajaId: "6", tipoNegociacion: "kilos" });
  });

  it("lo autollenado que el nuevo proveedor no trae se vacía; lo elegido a mano se queda", () => {
    // Del primer proveedor se llenaron unidad, fruta y negociación solas; la caja la eligió la persona.
    const actual: CamposSugeribles = { unidad: "14", fruta: "01", cajaId: "5", tipoNegociacion: "cajas" };
    const auto: Autollenado = { unidad: true, fruta: true, caja: false, tipoNegociacion: true };
    const r = aplicarSugerencia(actual, auto, sug({}), catalogos);
    assert.deepEqual(r.campos, VACIO); // la caja se va porque cambió la fruta; la negociación vuelve a kilos
    const soloUnidad = aplicarSugerencia(actual, { ...SIN_AUTOLLENADO, unidad: true }, sug({}), catalogos);
    assert.deepEqual(soloUnidad.campos, { unidad: "", fruta: "01", cajaId: "5", tipoNegociacion: "cajas" });
  });

  it("si cambia la unidad y la caja elegida a mano ya no aplica, se vacía", () => {
    const actual: CamposSugeribles = { unidad: "1", fruta: "01", cajaId: "8", tipoNegociacion: "kilos" };
    const r = aplicarSugerencia(actual, SIN_AUTOLLENADO, sug({ unidad_negocio_id: 14, unidad_origen: "d365" }), catalogos);
    assert.deepEqual(r.campos, { unidad: "14", fruta: "01", cajaId: "", tipoNegociacion: "kilos" });
  });

  it("si la consulta falla (null) se vacía lo autollenado", () => {
    const primero = aplicarSugerencia(VACIO, SIN_AUTOLLENADO, CITRICOS, catalogos);
    const r = aplicarSugerencia(primero.campos, primero.auto, null, catalogos);
    assert.deepEqual(r.campos, VACIO);
    assert.equal(r.nota, false);
  });
});
