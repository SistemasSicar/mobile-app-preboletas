/**
 * Fecha de llegada de una preboleta (Nueva preboleta y Editar). Regla de `src/fechas.ts`:
 * - Píldoras con hoy y los 6 días siguientes (hora de México), para todos.
 * - `actual` (al editar): la fecha que ya tiene la preboleta siempre se ofrece, aunque ya haya pasado.
 * - Solo Admin: además "Otra fecha (dd/mm/aaaa)", que acepta cualquier fecha, también pasadas.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";

import { fechaCampo, leerFechaCampo } from "@/fechas";
import { diasProximos } from "@/formato";
import { espacio } from "@/tema/tipografia";

import { CampoTexto, Selector } from "./formularios";

export function SelectorFechaLlegada({
  admin,
  valor,
  onCambio,
  actual,
}: {
  admin: boolean;
  valor: string;
  onCambio: (fecha: string) => void;
  /** Fecha actual de la preboleta (al editar). */
  actual?: string;
}) {
  const dias = useMemo(() => diasProximos(7), []);
  const opciones = useMemo(() => {
    const lista = dias.map((d) => ({ valor: d.fecha, texto: d.texto }));
    if (actual && !lista.some((o) => o.valor === actual)) lista.unshift({ valor: actual, texto: `${fechaCampo(actual)} (actual)` });
    return lista;
  }, [dias, actual]);
  const [otra, setOtra] = useState("");
  const otraLeida = leerFechaCampo(otra);

  return (
    <View style={{ gap: espacio.m }}>
      <Selector
        etiqueta="Fecha de llegada"
        opciones={opciones}
        // Si se escribió otra fecha, ninguna píldora queda marcada.
        valor={opciones.some((o) => o.valor === valor) ? valor : null}
        onCambio={(f) => {
          setOtra("");
          onCambio(f);
        }}
      />
      {admin ? (
        <CampoTexto
          etiqueta="Otra fecha (dd/mm/aaaa)"
          valor={otra}
          onCambio={(t) => {
            setOtra(t);
            // Mientras no sea una fecha válida, la fecha queda vacía: no se manda en silencio la anterior.
            onCambio(leerFechaCampo(t) ?? "");
          }}
          placeholder="Ej. 28/11/2026"
          ayuda={otraLeida ? `Llegada: ${fechaCampo(otraLeida)}.` : "Solo Admin: también fechas pasadas."}
          error={otra.trim() && !otraLeida ? "Usa dd/mm/aaaa, por ejemplo 28/11/2026." : null}
        />
      ) : null}
    </View>
  );
}
