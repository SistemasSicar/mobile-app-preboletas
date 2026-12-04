/**
 * Conciliar una boleta (`GET /conciliaciones/{id}`), como en el panel:
 * - Datos de la boleta de D365 y por qué quedó por conciliar.
 * - "Vincular a una preboleta" (`POST /conciliaciones/{id}/vincular`), como `FormVincular` del panel:
 *   - Al abrir se ven como tarjetas las sugerencias del detalle (hasta 5: la que esperaba el motor y las del
 *     mismo proveedor, abiertas primero).
 *   - Para otra, un buscador por folio o proveedor en la unidad de la boleta
 *     (`GET /conciliaciones/{id}/preboletas`; desde 2 letras o 1 dígito, espera de 300 ms; `src/busqueda.ts`).
 *   - Después se elige la carga: una sin boleta de esa preboleta (de `cargas_sin_boleta`) o "Nueva carga" con sus cajas.
 *   Avisa si el proveedor es distinto o si la preboleta está cerrada (se reabre). Al terminar abre la preboleta.
 * - "No está relacionada" (`POST /conciliaciones/{id}/descartar`): observación obligatoria, en rojo.
 * - Sin `puede_resolver` solo se ve la información y quién puede conciliar.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from "react-native";

import { useBuscarCandidatas, useConciliacion, useDescartarBoleta, useVincularBoleta } from "@/api/consultas";
import type { CandidataConciliacion, DetalleConciliacion } from "@/api/tipos";
import { textoBusquedaPreboleta } from "@/busqueda";
import { Encabezado } from "@/componentes/Encabezado";
import { CampoTexto, Desplegable, ListaOpciones } from "@/componentes/formularios";
import { Boton, Cargando, ChipEstado, Dato, Mensaje, MensajeError, Seccion, Tarjeta, Texto, useEspacioAbajo } from "@/componentes/ui";
import { ESTADO_INCIDENCIA, MOTIVO_CONCILIACION, TIPO_INCIDENCIA, entero, fechaHora, fechaNegocio, hora, kg } from "@/formato";
import { useTema } from "@/tema/tema";
import { espacio, tamano } from "@/tema/tipografia";

/** "nueva" = el basculista no registró la carga: se crea con las cajas que se capturen. */
type Carga = number | "nueva";

function DatosBoleta({ d }: { d: DetalleConciliacion }) {
  const b = d.boleta;
  const i = d.incidencia;
  const filas: { etiqueta: string; valor: string; mono?: boolean }[] = [
    { etiqueta: "Motivo", valor: TIPO_INCIDENCIA[i.tipo] ?? i.tipo },
    { etiqueta: "Unidad", valor: b.unidad },
    { etiqueta: "Proveedor en D365", valor: `${b.proveedor_nombre ?? "—"}${b.proveedor_cuenta ? ` (${b.proveedor_cuenta})` : ""}` },
    {
      etiqueta: "Pesos",
      valor: b.peso_neto > 0 ? `bruto ${kg(b.peso_bruto)} · tara ${kg(b.tara)} · neto ${kg(b.peso_neto)}` : `bruto ${kg(b.peso_bruto)} · pendiente de 2da pesada`,
    },
    { etiqueta: "Estado en D365", valor: b.estado_d365 ?? b.estado },
  ];
  if (b.placas) filas.push({ etiqueta: "Placas", valor: b.placas, mono: true });
  if (b.chofer) filas.push({ etiqueta: "Chofer", valor: b.chofer });
  filas.push({ etiqueta: "1ra pesada", valor: fechaHora(b.primera_pesada_at) });
  if (i.preboleta_sugerida_folio) filas.push({ etiqueta: "Preboleta sugerida", valor: i.preboleta_sugerida_folio, mono: true });
  if (i.proveedor_esperado) filas.push({ etiqueta: "Se esperaba", valor: i.proveedor_esperado });
  return (
    <Tarjeta estilo={{ paddingVertical: espacio.xs }}>
      {filas.map((f, n) => (
        <Dato key={f.etiqueta} etiqueta={f.etiqueta} valor={f.valor} mono={f.mono} ultimo={n === filas.length - 1} />
      ))}
    </Tarjeta>
  );
}

function Candidata({ p, elegida, alElegir }: { p: CandidataConciliacion; elegida: boolean; alElegir: () => void }) {
  const { c } = useTema();
  return (
    <Tarjeta
      onPress={alElegir}
      etiqueta={`${elegida ? "Elegida: " : "Elegir "}${p.folio}, ${p.proveedor_nombre}`}
      estilo={[{ padding: espacio.m, gap: 6 }, elegida ? { borderColor: c.acento, borderWidth: 2, backgroundColor: c.acentoSuave } : null]}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: espacio.s }}>
        <Texto peso="monoNegrita" tabular>
          {p.folio}
        </Texto>
        <Texto peso="negrita" estilo={{ flexShrink: 1 }}>
          {p.proveedor_nombre}
        </Texto>
        <Texto peso="mono" t={tamano.chico} color={c.apagado}>
          {p.proveedor_cuenta}
        </Texto>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: espacio.s }}>
        <ChipEstado estado={p.estado} />
        {p.mismo_proveedor ? (
          <Texto peso="seminegrita" t={tamano.chico} color={c.info}>
            Mismo proveedor
          </Texto>
        ) : null}
      </View>
      <Texto t={tamano.chico} color={c.apagado}>
        {`${p.producto_nombre} · ${entero(p.cajas_acumuladas)}/${entero(p.cajas_negociadas)} cajas · llega ${fechaNegocio(p.fecha_llegada)}`}
      </Texto>
    </Tarjeta>
  );
}

function FormVincular({ d }: { d: DetalleConciliacion }) {
  const { c } = useTema();
  const router = useRouter();
  const vincular = useVincularBoleta(d.incidencia.id);
  const sugerida = d.incidencia.preboleta_sugerida_id;
  const recepcionSugerida = d.incidencia.recepcion_sugerida_id;
  // La carga que esperaba el motor solo se preelige si sigue sin boleta.
  const cargaSugerida = recepcionSugerida !== null && d.cargas_sin_boleta.some((r) => r.id === recepcionSugerida) ? recepcionSugerida : null;
  // Se guarda la preboleta completa: puede venir de las sugerencias o de la búsqueda.
  const [elegida, setElegida] = useState<CandidataConciliacion | null>(() => d.preboletas.find((p) => p.id === sugerida) ?? null);
  const [carga, setCarga] = useState<Carga>(() => (elegida && cargaSugerida !== null ? cargaSugerida : "nueva"));
  const [cajasTexto, setCajasTexto] = useState("");
  const [comentario, setComentario] = useState("");
  const [intentado, setIntentado] = useState(false);

  // Búsqueda: desde 2 letras o 1 dígito, 300 ms después de dejar de escribir.
  const [busqueda, setBusqueda] = useState("");
  const texto = textoBusquedaPreboleta(busqueda);
  const [textoEnviado, setTextoEnviado] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setTextoEnviado(texto), 300);
    return () => clearTimeout(t);
  }, [texto]);
  const busquedaApi = useBuscarCandidatas(d.incidencia.id, textoEnviado);
  // Mientras el texto no se ha mandado o su respuesta no llega, no se muestra nada de un texto anterior.
  const buscando = texto !== null && (textoEnviado !== texto || busquedaApi.isPending);
  const lista = texto === null ? d.preboletas : buscando || busquedaApi.error ? [] : (busquedaApi.data ?? []);

  const cargas = elegida ? d.cargas_sin_boleta.filter((r) => r.preboleta_id === elegida.id) : [];
  const cajas = Number(cajasTexto.trim());
  const errorCajas = carga === "nueva" && (!/^\d+$/.test(cajasTexto.trim()) || cajas <= 0) ? "Captura las cajas de la nueva carga (entero mayor a 0)." : null;

  const elegir = (p: CandidataConciliacion) => {
    setElegida(p);
    // Las cargas son de cada preboleta: al cambiarla se vuelve a elegir (la sugerida conserva su carga).
    setCarga(p.id === sugerida && cargaSugerida !== null ? cargaSugerida : "nueva");
  };

  const enviar = () => {
    setIntentado(true);
    if (!elegida || errorCajas) return;
    const id = elegida.id;
    vincular.mutate(
      {
        preboleta_id: id,
        recepcion_id: carga === "nueva" ? null : carga,
        cajas_nueva_carga: carga === "nueva" ? cajas : null,
        comentario: comentario.trim() || null,
      },
      { onSuccess: () => router.replace(`/preboleta/${id}`) },
    );
  };

  return (
    <View style={{ gap: espacio.m }}>
      <CampoTexto
        etiqueta={`Buscar otra preboleta de ${d.boleta.unidad}`}
        valor={busqueda}
        onCambio={setBusqueda}
        placeholder="Folio (PB-0123) o proveedor"
        maximo={100}
      />

      <View style={{ gap: espacio.s }}>
        <Texto t={tamano.chico} color={c.apagado}>
          {texto === null
            ? d.preboletas.length
              ? "Sugerencias: mismo proveedor de la boleta, abiertas primero"
              : "Sin preboletas del mismo proveedor. Búscala por folio o proveedor."
            : buscando
              ? "Buscando…"
              : "Resultados"}
        </Texto>
        {lista.map((p) => (
          <Candidata key={p.id} p={p} elegida={elegida?.id === p.id} alElegir={() => elegir(p)} />
        ))}
        {texto !== null && !buscando && busquedaApi.error ? (
          <MensajeError error={busquedaApi.error} onReintentar={() => void busquedaApi.refetch()} />
        ) : null}
        {texto !== null && !buscando && !busquedaApi.error && lista.length === 0 ? (
          <Texto t={tamano.chico} color={c.apagado}>
            {`Sin coincidencias en ${d.boleta.unidad}.`}
          </Texto>
        ) : null}
      </View>

      {elegida ? (
        <>
          <Texto t={tamano.chico}>
            Elegida:{" "}
            <Texto t={tamano.chico} peso="monoNegrita">
              {elegida.folio}
            </Texto>
            {` · ${elegida.proveedor_nombre}`}
          </Texto>
          {!elegida.mismo_proveedor ? (
            <Mensaje tipo="aviso" texto="El proveedor de la preboleta es distinto al de la boleta. Si concilias, quedará documentado." />
          ) : null}
          {elegida.cerrada ? <Mensaje tipo="aviso" texto="La preboleta está cerrada: se reabrirá y se volverá a evaluar su cierre." /> : null}
          <ListaOpciones<Carga>
            etiqueta="¿A qué carga corresponde?"
            valor={carga}
            onCambio={setCarga}
            opciones={[
              ...cargas.map((r) => ({
                valor: r.id as Carga,
                texto: `Carga #${r.id} · ${entero(r.cajas_declaradas)} cajas`,
                detalle: `Entró ${hora(r.ingreso_at)}${r.en_bascula ? " · sigue en báscula" : ""}`,
              })),
              { valor: "nueva" as Carga, texto: "Nueva carga", detalle: "El basculista no la registró." },
            ]}
          />
          {carga === "nueva" ? (
            <CampoTexto
              etiqueta="Cajas de la nueva carga"
              valor={cajasTexto}
              onCambio={setCajasTexto}
              teclado="number-pad"
              error={intentado ? errorCajas : null}
            />
          ) : null}
        </>
      ) : null}

      <CampoTexto
        etiqueta="Observaciones (opcional)"
        valor={comentario}
        onCambio={setComentario}
        placeholder="Ej. el basculista registró tarde la entrada"
        maximo={2000}
        multilinea
      />
      {vincular.error ? <MensajeError error={vincular.error} /> : null}
      <Boton
        texto={elegida ? `Vincular a ${elegida.folio}` : "Elige una preboleta"}
        icono="check"
        cargando={vincular.isPending}
        deshabilitado={!elegida}
        onPress={enviar}
      />
    </View>
  );
}

function FormDescartar({ d }: { d: DetalleConciliacion }) {
  const router = useRouter();
  const descartar = useDescartarBoleta(d.incidencia.id);
  const [comentario, setComentario] = useState("");
  return (
    <View style={{ gap: espacio.m }}>
      <CampoTexto
        etiqueta="Observaciones: qué pasa con esta boleta"
        valor={comentario}
        onCambio={setComentario}
        placeholder="Ej. fruta de compra directa sin negociación previa"
        maximo={2000}
        multilinea
      />
      {descartar.error ? <MensajeError error={descartar.error} /> : null}
      <Boton
        texto="Marcar como no relacionada"
        variante="peligro"
        cargando={descartar.isPending}
        deshabilitado={!comentario.trim()}
        onPress={() =>
          descartar.mutate(comentario.trim(), {
            onSuccess: () => (router.canGoBack() ? router.back() : router.replace("/conciliacion")),
          })
        }
      />
    </View>
  );
}

export default function ConciliarBoleta() {
  const { c } = useTema();
  const espacioAbajo = useEspacioAbajo();
  const router = useRouter();
  const { id: idTexto } = useLocalSearchParams<{ id: string }>();
  const id = Number(idTexto);
  const consulta = useConciliacion(id);
  const d = consulta.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.fondo }} behavior="padding">
      <Encabezado
        onAtras={() => (router.canGoBack() ? router.back() : router.replace("/conciliacion"))}
        etiqueta="Conciliar boleta"
        titulo={d?.boleta.folio ?? "…"}
        tituloMono
      />
      {!d ? (
        <View style={{ padding: espacio.l }}>
          {consulta.error ? <MensajeError error={consulta.error} onReintentar={() => void consulta.refetch()} /> : <Cargando />}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: espacio.l, gap: espacio.xl, paddingBottom: espacioAbajo }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={consulta.isRefetching} onRefresh={() => void consulta.refetch()} colors={[c.acento]} />}
        >
          <Mensaje tipo="info" titulo={TIPO_INCIDENCIA[d.incidencia.tipo] ?? d.incidencia.tipo} texto={MOTIVO_CONCILIACION[d.incidencia.tipo] ?? ""} />

          <Seccion titulo="Boleta de D365">
            <DatosBoleta d={d} />
          </Seccion>

          {d.puede_resolver ? (
            <>
              <Seccion titulo="Vincular a una preboleta">
                <Tarjeta>
                  <FormVincular d={d} />
                </Tarjeta>
              </Seccion>
              <Seccion titulo="No está relacionada a ninguna preboleta">
                <Desplegable texto="Marcar como no relacionada" icono="cerrar" peligro titulo="¿No está relacionada a ninguna preboleta?">
                  {() => <FormDescartar d={d} />}
                </Desplegable>
              </Seccion>
            </>
          ) : (
            <Mensaje
              tipo="info"
              texto={
                d.incidencia.estado !== "pendiente"
                  ? `Esta boleta ya se resolvió (${ESTADO_INCIDENCIA[d.incidencia.estado] ?? d.incidencia.estado}).${d.incidencia.comentario ? ` ${d.incidencia.comentario}` : ""}`
                  : d.incidencia.tipo === "cambio_proveedor"
                    ? "El cambio de proveedor solo lo concilia el basculista de la unidad o un Admin."
                    : "Concilia el basculista de la unidad, un comprador o un Admin."
              }
            />
          )}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
