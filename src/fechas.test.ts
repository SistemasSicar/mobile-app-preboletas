/** Pruebas de la regla de la fecha de llegada (la misma del panel y la API), con `node:test`. Se corren con `npm test`. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fechaCampo, fechaMinimaLlegada, fechaPermitida, leerFechaCampo } from "./fechas.ts";

describe("fecha mínima de llegada", () => {
  it("el comprador, desde hoy; el Admin, sin mínimo", () => {
    assert.equal(fechaMinimaLlegada(false, "2026-12-03"), "2026-12-03");
    assert.equal(fechaMinimaLlegada(true, "2026-12-03"), undefined);
  });

  it("fecha permitida", () => {
    assert.equal(fechaPermitida("2026-12-02", "2026-12-03"), false);
    assert.equal(fechaPermitida("2026-12-03", "2026-12-03"), true);
    assert.equal(fechaPermitida("2026-12-10", "2026-12-03"), true);
    assert.equal(fechaPermitida("2020-01-01", undefined), true);
  });
});

describe("fecha escrita (dd/mm/aaaa)", () => {
  it("lee fechas reales", () => {
    assert.equal(leerFechaCampo("28/11/2026"), "2026-11-28");
    assert.equal(leerFechaCampo(" 1/2/2026 "), "2026-02-01");
    assert.equal(leerFechaCampo("29/02/2028"), "2028-02-29");
  });

  it("rechaza lo que no es fecha", () => {
    for (const texto of ["", "2026-11-28", "31/11/2026", "29/02/2026", "28/13/2026", "hoy"]) {
      assert.equal(leerFechaCampo(texto), null, texto);
    }
  });

  it("y la muestra igual", () => {
    assert.equal(fechaCampo("2026-11-28"), "28/11/2026");
  });
});
