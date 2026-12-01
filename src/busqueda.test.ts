/** Pruebas de `textoBusquedaPreboleta` (las mismas del panel). Se corren con `npm test` (Node quita los tipos). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { textoBusquedaPreboleta } from "./busqueda.ts";

describe("textoBusquedaPreboleta", () => {
  it("no busca con menos de 2 letras", () => {
    assert.equal(textoBusquedaPreboleta(""), null);
    assert.equal(textoBusquedaPreboleta("   "), null);
    assert.equal(textoBusquedaPreboleta("a"), null);
    assert.equal(textoBusquedaPreboleta(" P "), null);
  });

  it("un número de folio vale desde 1 dígito", () => {
    assert.equal(textoBusquedaPreboleta("7"), "7");
    assert.equal(textoBusquedaPreboleta(" 0123 "), "0123");
  });

  it("folio con prefijo, nombre o cuenta: sin espacios a los lados", () => {
    assert.equal(textoBusquedaPreboleta(" PB-0123 "), "PB-0123");
    assert.equal(textoBusquedaPreboleta("golfo"), "golfo");
    assert.equal(textoBusquedaPreboleta("MP25"), "MP25");
  });

  it("corta a 100 caracteres (lo que acepta la API)", () => {
    assert.equal(textoBusquedaPreboleta("x".repeat(150))?.length, 100);
  });
});
