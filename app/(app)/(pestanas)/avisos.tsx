/**
 * Avisos (la campana): `GET /notificaciones`.
 * - Al entrar a la pestaña se marcan todos como leídos (`POST /notificaciones/leidas` sin ids) y el globo de
 *   la pestaña se apaga. Los que llegan con la pestaña abierta también se marcan.
 * - Durante esa visita se siguen resaltando los que eran nuevos, para que se distingan; al salir se olvida.
 * - Tocar un aviso abre la pantalla donde se atiende (`/aviso` decide: conciliación, incidencia, propuesta
 *   o el detalle de la preboleta).
 * - La marca de leído es la misma que usa el panel web (`leida_at`): lo leído aquí sale leído allá.
 */
import { useFocusEffect, useIsFocused, useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";

import { useAvisos, useMarcarLeidos, useSinLeer } from "@/api/consultas";
import type { Aviso } from "@/api/tipos";
import { Encabezado } from "@/componentes/Encabezado";
import { Cargando, MensajeError, Texto, Vacio } from "@/componentes/ui";
import { TIPO_INCIDENCIA, cuando } from "@/formato";
import { rutaDeAviso } from "@/push/push";
import { useTema } from "@/tema/tema";
import { TACTIL_MIN, espacio, radio, tamano } from "@/tema/tipografia";

function FilaAviso({ a, nuevo, onPress }: { a: Aviso; nuevo: boolean; onPress: () => void }) {
  const { c } = useTema();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${nuevo ? "Nuevo. " : ""}${a.mensaje}`}
      android_ripple={{ color: c.linea }}
      style={{
        flexDirection: "row",
        gap: espacio.m,
        padding: espacio.l,
        borderRadius: radio.tarjeta,
        borderWidth: 1,
        borderColor: nuevo ? c.acento : c.linea,
        backgroundColor: nuevo ? c.acentoSuave : c.superficie,
        minHeight: TACTIL_MIN,
      }}
    >
      <View style={{ width: 10, paddingTop: 6 }}>
        {nuevo ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.acento }} /> : null}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto peso={nuevo ? "seminegrita" : "normal"}>{a.mensaje}</Texto>
        <Texto t={tamano.chico} color={c.apagado}>
          {cuando(a.creado_at)}
          {a.folio ? ` · ${a.folio}` : ""}
          {a.incidencia_tipo ? ` · ${TIPO_INCIDENCIA[a.incidencia_tipo] ?? a.incidencia_tipo}` : ""}
        </Texto>
      </View>
    </Pressable>
  );
}

export default function Avisos() {
  const { c } = useTema();
  const router = useRouter();
  const avisos = useAvisos();
  const { data: conteo } = useSinLeer();
  const { mutate: marcar, isPending: marcando, isError: falloMarcar, error: errorMarcar, reset: reiniciarMarcar } = useMarcarLeidos();
  const enfocada = useIsFocused();
  /** Los que estaban sin leer al verlos en esta visita (siguen resaltados aunque ya se marcaron). */
  const [nuevos, setNuevos] = useState<ReadonlySet<number>>(new Set());

  const lista = avisos.data ?? [];
  const sinLeerCargados = lista.filter((a) => !a.leida).map((a) => a.id).join(",");
  const hayPorMarcar = (conteo?.total ?? 0) > 0 || sinLeerCargados !== "";

  // Con la pestaña a la vista, todo lo sin leer se marca como leído (también lo que llega mientras tanto).
  // Si falla, no se reintenta en bucle: se muestra el error y se vuelve a intentar en la siguiente visita.
  useEffect(() => {
    if (!enfocada || !hayPorMarcar || marcando || falloMarcar) return;
    const ids = sinLeerCargados ? sinLeerCargados.split(",").map(Number) : [];
    marcar(undefined, { onSuccess: () => setNuevos((antes) => new Set([...antes, ...ids])) });
  }, [enfocada, hayPorMarcar, marcando, falloMarcar, sinLeerCargados, marcar]);

  // Al salir de la pestaña se olvida qué era nuevo.
  useFocusEffect(
    useCallback(
      () => () => {
        setNuevos(new Set());
        reiniciarMarcar();
      },
      [reiniciarMarcar],
    ),
  );

  const esNuevo = (a: Aviso) => !a.leida || nuevos.has(a.id);
  const cuantosNuevos = lista.filter(esNuevo).length;

  const abrir = (a: Aviso) => {
    // Misma regla que al tocar un push: la pantalla donde se atiende el aviso (o el detalle de la preboleta).
    const ruta = rutaDeAviso(a);
    if (ruta) router.push(ruta as Href);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.fondo }}>
      <Encabezado
        etiqueta={cuantosNuevos > 0 ? `${cuantosNuevos} ${cuantosNuevos === 1 ? "nuevo" : "nuevos"}` : "Todo leído"}
        titulo="Avisos"
      />
      <FlatList
        data={lista}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={{ padding: espacio.l, gap: espacio.m }}
        ListHeaderComponent={
          avisos.error || errorMarcar ? (
            <View style={{ gap: espacio.m }}>
              {avisos.error ? <MensajeError error={avisos.error} onReintentar={() => void avisos.refetch()} /> : null}
              {errorMarcar ? <MensajeError error={errorMarcar} onReintentar={reiniciarMarcar} /> : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          avisos.isPending ? (
            <Cargando texto="Cargando avisos…" />
          ) : avisos.error ? undefined : (
            <Vacio texto="No tienes avisos." />
          )
        }
        renderItem={({ item }) => <FilaAviso a={item} nuevo={esNuevo(item)} onPress={() => abrir(item)} />}
        refreshControl={<RefreshControl refreshing={avisos.isRefetching} onRefresh={() => void avisos.refetch()} colors={[c.acento]} />}
      />
    </View>
  );
}
