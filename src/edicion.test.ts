/** Pruebas de la regla de Editar preboleta (las mismas del panel), con `node:test`. Se corren con `npm test`. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cajasYRango, resumenCambios, type ValoresEdicion, valoresActuales } from "./edicion.ts";
import { fechaMinimaEdicion } from "./fechas.ts";

const estandar = { id: 1, nombre: "Caja estándar", kg_por_caja: 18 };
const grande = { id: 2, nombre: "Caja grande", kg_por_caja: 20 };
const enKilos: ValoresEdicion = { tipo_negociacion: "kilos", cantidad: 1800, caja: estandar, fecha_llegada: "2026-12-03" };

describe("valores actuales", () => {
  it("toma kilos o cajas según la negociación", () => {
    const pb = {
      tipo_negociacion: "kilos" as const,
      kg_negociados: 1800,
      cajas_negociadas: 100,
      tipo_caja_id: 1,
      tipo_caja: "Caja estándar",
      kg_por_caja: 18,
      fecha_llegada: "2026-12-03",
    };
    assert.deepEqual(valoresActuales(pb), enKilos);
    assert.equal(valoresActuales({ ...pb, tipo_negociacion: "cajas", kg_negociados: null }).cantidad, 100);
  });
});

describe("resumen de cambios", () => {
  it("sin cambios no hay líneas", () => {
    assert.deepEqual(resumenCambios(enKilos, { ...enKilos }, 10), []);
  });

  it("cambio de caja en kilos: recalcula cajas y rango con la tolerancia de la preboleta", () => {
    assert.deepEqual(cajasYRango({ ...enKilos, caja: grande }, 10), { cajas: 90, minimo: 81, maximo: 99 });
    assert.deepEqual(resumenCambios(enKilos, { ...enKilos, caja: grande }, 10), [
      "Caja: Caja estándar (18 kg) → Caja grande (20 kg)",
      "Cajas: 100 (90–110) → 90 (81–99)",
    ]);
  });

  it("cambio de kilos a cajas y de fecha", () => {
    const despues: ValoresEdicion = { ...enKilos, tipo_negociacion: "cajas", cantidad: 120, fecha_llegada: "2026-12-05" };
    assert.deepEqual(resumenCambios(enKilos, despues, 10), [
      "Cantidad: 1,800 kg → 120 cajas",
      "Cajas: 100 (90–110) → 120 (108–132)",
      "Fecha de llegada: 03/12/2026 → 05/12/2026",
    ]);
  });

  it("solo la fecha: no repite cajas", () => {
    assert.deepEqual(resumenCambios(enKilos, { ...enKilos, fecha_llegada: "2026-12-04" }, 10), [
      "Fecha de llegada: 03/12/2026 → 04/12/2026",
    ]);
  });
});

describe("fecha mínima al editar", () => {
  it("Admin: sin mínimo", () => {
    assert.equal(fechaMinimaEdicion(undefined, "2026-11-01"), undefined);
  });
  it("Comprador: hoy, o la fecha actual de la preboleta si ya pasó", () => {
    assert.equal(fechaMinimaEdicion("2026-12-03", "2026-12-10"), "2026-12-03");
    assert.equal(fechaMinimaEdicion("2026-12-03", "2026-11-28"), "2026-11-28");
  });
});
