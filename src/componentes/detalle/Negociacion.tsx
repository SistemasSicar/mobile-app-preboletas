/**
 * Negociación en el detalle:
 * - `Terminos`: cantidad, caja, tolerancia, mínimo y máximo, comprador, y el precio vigente (o "sin precio")
 *   con la propuesta pendiente de la preboleta, si la hay. Precios solo si la API los manda.
 * - `AccionesPreboleta`: lo que permite `acciones` (la API vuelve a validar):
 *   editar (`editar`: solo pendiente; cantidad, caja y fecha, con confirmación en la misma tarjeta),
 *   proponer precio (`proponer_precio`), múltiples cargas (`multiples_cargas`), cerrar a mano
 *   (`cerrar_a_mano`, con observación obligatoria y confirmación en la misma tarjeta) y cambiar
 *   comprador (`cambiar_comprador`, solo Admin).
 */
import { useState } from "react";
import { View } from "react-native";

import {
  useCambiarComprador,
  useCerrarAMano,
  useCompradores,
  useEditarPreboleta,
  useMultiplesCargas,
  useTiposCaja,
} from "@/api/consultas";
import type { DetallePreboleta, PreboletaCompleta } from "@/api/tipos";
import { decimalesValidos, leerDecimal } from "@/calculos";
import { cajasYRango, resumenCambios, type TipoNegociacion, valoresActuales } from "@/edicion";
import { fechaMinimaEdicion, fechaMinimaLlegada, fechaPermitida } from "@/fechas";
import { entero, hoyMexico, kg, numero, precioTxt } from "@/formato";
import { esAdmin } from "@/permisos";
import { useYo } from "@/sesion/Sesion";
import { cajasPermitidas } from "@/sugerencia";
import { useTema } from "@/tema/tema";
import { espacio, tamano } from "@/tema/tipografia";
import { CampoTexto, ConfirmarCambio, Desplegable, Selector } from "../formularios";
import { SelectorFechaLlegada } from "../SelectorFechaLlegada";
import { Boton, Cargando, Dato, Mensaje, MensajeError, Tarjeta, Texto } from "../ui";
import { FormPropuesta } from "./Propuestas";

export function Terminos({ d }: { d: DetallePreboleta }) {
  const { c } = useTema();
  const p = d.preboleta;
  const cantidad =
    p.tipo_negociacion === "kilos" && p.kg_negociados !== null
      ? `${kg(p.kg_negociados)} (${entero(p.cajas_negociadas)} cajas)`
      : `${entero(p.cajas_negociadas)} cajas`;
  const filas: { etiqueta: string; valor: string }[] = [
    { etiqueta: "Cantidad", valor: cantidad },
    { etiqueta: "Caja", valor: `${p.tipo_caja} · ${numero(p.kg_por_caja)} kg` },
    { etiqueta: "Tolerancia", valor: `${numero(p.tolerancia_pct)}%` },
    { etiqueta: "Mínimo / máximo", valor: `${entero(p.cajas_minimas)} / ${entero(p.cajas_maximas)} cajas` },
    { etiqueta: "Múltiples cargas", valor: p.multiples_cargas ? "Sí" : "No" },
    { etiqueta: "Comprador", valor: p.comprador },
  ];
  if (p.tipo_pago_efectivo) filas.push({ etiqueta: "Tipo de pago", valor: p.tipo_pago_efectivo });

  // Propuesta pendiente para toda la preboleta (las de una carga se ven en su carga).
  const pendiente = d.propuestas.find((pr) => pr.estado === "pendiente" && pr.recepcion_id === null);

  return (
    <Tarjeta estilo={{ paddingVertical: espacio.xs }}>
      {filas.map((f) => (
        <Dato key={f.etiqueta} etiqueta={f.etiqueta} valor={f.valor} />
      ))}
      <View style={{ paddingVertical: espacio.m, gap: 4, borderBottomWidth: pendiente ? 1 : 0, borderBottomColor: c.linea }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: espacio.m }}>
          <Texto color={c.apagado}>Precio vigente</Texto>
          <Texto peso="negrita" tabular estilo={{ flexShrink: 1, textAlign: "right" }}>
            {p.precio_kg_efectivo !== null ? precioTxt(p.precio_kg_efectivo, p.tipo_pago_clave) : "Sin precio"}
          </Texto>
        </View>
        <Texto t={tamano.chico} color={c.apagado}>
          {p.precio_kg_efectivo === null
            ? "Tomará el del día cuando se defina."
            : p.precio_personalizado || p.tipo_pago_personalizado
              ? "Autorizado para esta preboleta."
              : "Del día."}
        </Texto>
      </View>
      {pendiente ? (
        <View style={{ paddingVertical: espacio.m, gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: espacio.m }}>
            <Texto color={c.apagado}>Precio propuesto</Texto>
            <Texto peso="negrita" tabular estilo={{ flexShrink: 1, textAlign: "right" }}>
              {[pendiente.precio_propuesto_kg !== null ? precioTxt(pendiente.precio_propuesto_kg) : null, pendiente.tipo_pago_propuesto]
                .filter(Boolean)
                .join(" · ")}
            </Texto>
          </View>
          <Texto t={tamano.chico} color={c.aviso} peso="seminegrita">
            Esperando autorización{pendiente.supera_tope ? " · supera el tope" : ""}
          </Texto>
        </View>
      ) : null}
    </Tarjeta>
  );
}

function BotonMultiples({ p }: { p: PreboletaCompleta }) {
  const cambiar = useMultiplesCargas(p.id);
  return (
    <View style={{ gap: espacio.s }}>
      <Boton
        texto={p.multiples_cargas ? "Quitar múltiples cargas" : "Activar múltiples cargas"}
        icono="camion"
        variante="secundario"
        cargando={cambiar.isPending}
        onPress={() => cambiar.mutate(!p.multiples_cargas)}
      />
      {cambiar.isSuccess ? (
        <Mensaje tipo="exito" texto={p.multiples_cargas ? "Múltiples cargas activadas." : "Múltiples cargas desactivadas."} />
      ) : null}
      {cambiar.error ? <MensajeError error={cambiar.error} /> : null}
    </View>
  );
}

function FormCerrarAMano({ p, cerrar }: { p: PreboletaCompleta; cerrar: () => void }) {
  const cerrarAMano = useCerrarAMano(p.id);
  const [observacion, setObservacion] = useState("");
  const abajo = p.cajas_acumuladas < p.cajas_minimas;
  return (
    <View style={{ gap: espacio.m }}>
      <Texto t={tamano.chico}>
        Lleva {entero(p.cajas_acumuladas)} de {entero(p.cajas_negociadas)} cajas ({entero(p.cajas_minimas)}–
        {entero(p.cajas_maximas)}). Quedará registrada como incidencia «Cierre a mano»
        {abajo ? " y, por estar abajo del mínimo, también como faltante" : ""}, y se avisa al comprador y a los Admin.
      </Texto>
      <CampoTexto
        etiqueta="Observación (obligatoria)"
        valor={observacion}
        onCambio={setObservacion}
        placeholder="Ej. el proveedor ya no entregará el resto"
        maximo={2000}
        multilinea
      />
      {cerrarAMano.error ? <MensajeError error={cerrarAMano.error} /> : null}
      <Boton
        texto="Cerrar preboleta"
        variante="peligro"
        cargando={cerrarAMano.isPending}
        deshabilitado={!observacion.trim()}
        onPress={() => cerrarAMano.mutate(observacion.trim(), { onSuccess: cerrar })}
      />
    </View>
  );
}

/**
 * Editar una preboleta pendiente: cantidad (kilos o cajas, con equivalencias y rango con SU tolerancia, como en
 * Nueva preboleta), caja (solo las permitidas para la fruta y la unidad de la preboleta) y fecha de llegada (`SelectorFechaLlegada`, con la
 * fecha actual siempre disponible). "Revisar cambios" muestra el resumen y pide "Sí, guardar" en la misma tarjeta.
 */
function FormEditar({ p }: { p: PreboletaCompleta }) {
  const admin = esAdmin(useYo());
  const editar = useEditarPreboleta(p.id);
  const tiposCaja = useTiposCaja(p.producto_codigo);
  const actual = valoresActuales(p);
  const [negociacion, setNegociacion] = useState<TipoNegociacion>(actual.tipo_negociacion);
  const [cantidadTexto, setCantidadTexto] = useState(String(actual.cantidad));
  const [cajaId, setCajaId] = useState(actual.caja.id);
  const [fecha, setFecha] = useState(actual.fecha_llegada);
  const [confirmando, setConfirmando] = useState(false);
  const [sinCambios, setSinCambios] = useState(false);
  // Cualquier cambio después de "Revisar" obliga a revisar otra vez.
  const cambiar =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setConfirmando(false);
      setSinCambios(false);
      editar.reset();
    };

  // La caja actual siempre se ofrece, aunque ya no esté activa o permitida (la API no la valida si no cambia).
  const permitidas = cajasPermitidas(tiposCaja.data ?? [], p.producto_codigo, String(p.unidad_negocio_id));
  const cajas = permitidas.some((t) => t.id === actual.caja.id) ? permitidas : [{ ...actual.caja }, ...permitidas];
  const caja = cajas.find((t) => t.id === cajaId) ?? actual.caja;
  const cantidad = leerDecimal(cantidadTexto);
  const despues = {
    tipo_negociacion: negociacion,
    cantidad: cantidad ?? 0,
    caja: { id: caja.id, nombre: caja.nombre, kg_por_caja: caja.kg_por_caja },
    fecha_llegada: fecha,
  };
  const calculo = cajasYRango(despues, p.tolerancia_pct);
  const errorCantidad =
    cantidad === null || cantidad <= 0
      ? "Debe ser mayor a 0."
      : negociacion === "cajas" && !Number.isInteger(cantidad)
        ? "En cajas, captura un número entero."
        : !decimalesValidos(cantidadTexto, 2)
          ? "Máximo 2 decimales."
          : calculo.cajas <= 0
            ? "La cantidad no alcanza para una caja."
            : null;
  const minima = fechaMinimaEdicion(fechaMinimaLlegada(admin, hoyMexico()), actual.fecha_llegada);
  const errorFecha = !fecha
    ? "Elige la fecha de llegada."
    : !fechaPermitida(fecha, minima)
      ? "Solo un Admin puede usar una fecha pasada."
      : null;
  const cambios = resumenCambios(actual, despues, p.tolerancia_pct);

  const guardar = () =>
    editar.mutate(
      {
        tipo_negociacion: negociacion,
        cantidad: cantidadTexto.trim().replace(",", "."),
        tipo_caja_id: caja.id,
        fecha_llegada: fecha,
      },
      { onSuccess: () => setConfirmando(false) },
    );

  return (
    <View style={{ gap: espacio.m }}>
      <Selector<TipoNegociacion>
        etiqueta="Negociación"
        opciones={[
          { valor: "kilos", texto: "En kilos" },
          { valor: "cajas", texto: "En cajas" },
        ]}
        valor={negociacion}
        onCambio={cambiar(setNegociacion)}
      />
      <CampoTexto
        etiqueta={negociacion === "kilos" ? "Kilos" : "Cajas"}
        valor={cantidadTexto}
        onCambio={cambiar(setCantidadTexto)}
        teclado={negociacion === "kilos" ? "decimal-pad" : "number-pad"}
        error={errorCantidad}
        ayuda={
          errorCantidad
            ? undefined
            : `${negociacion === "kilos" ? `Equivale a ${entero(calculo.cajas)} cajas` : `Equivale a ${kg(calculo.cajas * caja.kg_por_caja)}`} · tolerancia ${numero(p.tolerancia_pct)}% → rango ${entero(calculo.minimo)}–${entero(calculo.maximo)} cajas.`
        }
      />
      {tiposCaja.error ? (
        <MensajeError error={tiposCaja.error} onReintentar={() => void tiposCaja.refetch()} />
      ) : tiposCaja.isPending ? (
        <Cargando texto="Cargando cajas…" />
      ) : (
        <Selector
          etiqueta="Caja"
          opciones={cajas.map((t) => ({ valor: t.id, texto: `${t.nombre} (${numero(t.kg_por_caja)} kg)` }))}
          valor={caja.id}
          onCambio={cambiar(setCajaId)}
        />
      )}
      <SelectorFechaLlegada admin={admin} valor={fecha} onCambio={cambiar(setFecha)} actual={actual.fecha_llegada} />
      {errorFecha ? <Mensaje tipo="peligro" texto={errorFecha} /> : null}

      {editar.isSuccess ? <Mensaje tipo="exito" texto="Preboleta actualizada." /> : null}
      {editar.error ? <MensajeError error={editar.error} /> : null}
      {sinCambios ? <Mensaje tipo="info" texto="No cambiaste ningún dato." /> : null}
      {confirmando ? (
        <ConfirmarCambio
          resumen={`¿Guardar los cambios de ${p.folio}?\n${cambios.map((l) => `• ${l}`).join("\n")}${
            fecha !== actual.fecha_llegada ? "\nSi sigue el precio del día, tomará el de la nueva fecha." : ""
          }`}
          enviando={editar.isPending}
          onSi={guardar}
          onNo={() => setConfirmando(false)}
        />
      ) : (
        <Boton
          texto="Revisar cambios"
          deshabilitado={!!errorCantidad || !!errorFecha || editar.isPending}
          onPress={() => (cambios.length ? setConfirmando(true) : setSinCambios(true))}
        />
      )}
    </View>
  );
}

function FormCambiarComprador({ p }: { p: PreboletaCompleta }) {
  const compradores = useCompradores();
  const cambiar = useCambiarComprador(p.id);
  const [elegido, setElegido] = useState<number | null>(null);
  if (cambiar.isSuccess) return <Mensaje tipo="exito" texto="Comprador actualizado." />;
  if (compradores.isPending) return <Cargando texto="Cargando compradores…" />;
  if (compradores.error) return <MensajeError error={compradores.error} onReintentar={() => void compradores.refetch()} />;
  const opciones = (compradores.data ?? [])
    .filter((col) => col.id !== p.comprador_id)
    .map((col) => ({ valor: col.id, texto: `${col.nombre} · ${col.unidad}` }));
  return (
    <View style={{ gap: espacio.m }}>
      <Selector etiqueta="Nuevo comprador" opciones={opciones} valor={elegido} onCambio={setElegido} />
      {cambiar.error ? <MensajeError error={cambiar.error} /> : null}
      <Boton
        texto="Cambiar"
        cargando={cambiar.isPending}
        deshabilitado={elegido === null}
        onPress={() => elegido !== null && cambiar.mutate(elegido)}
      />
    </View>
  );
}

/** Regresa null si la persona no tiene ninguna acción sobre la negociación. */
export function AccionesPreboleta({ d }: { d: DetallePreboleta }) {
  const a = d.acciones;
  const p = d.preboleta;
  if (!a.editar && !a.proponer_precio && !a.multiples_cargas && !a.cerrar_a_mano && !a.cambiar_comprador) return null;
  return (
    <View style={{ gap: espacio.m }}>
      {a.editar ? (
        <Desplegable texto="Editar" icono="editar" titulo={`Editar ${p.folio}`}>
          {() => <FormEditar p={p} />}
        </Desplegable>
      ) : null}
      {a.proponer_precio ? (
        <Desplegable texto="Proponer precio / tipo" titulo="Proponer precio o tipo de pago">
          {() => <FormPropuesta p={p} />}
        </Desplegable>
      ) : null}
      {a.multiples_cargas ? <BotonMultiples p={p} /> : null}
      {a.cambiar_comprador ? (
        <Desplegable texto="Cambiar comprador" icono="persona">
          {() => <FormCambiarComprador p={p} />}
        </Desplegable>
      ) : null}
      {a.cerrar_a_mano ? (
        <Desplegable texto="Cerrar a mano" icono="cerrar" peligro titulo="¿Cerrar la preboleta a mano?">
          {(cerrar) => <FormCerrarAMano p={p} cerrar={cerrar} />}
        </Desplegable>
      ) : null}
    </View>
  );
}
