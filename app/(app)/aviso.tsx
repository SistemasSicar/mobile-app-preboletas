/**
 * Pantalla puente al tocar un aviso (push o campana). Pregunta a la API si la persona puede atenderlo AHORA
 * (`destinoDeAviso`) y abre la pantalla donde se atiende: la conciliación, la incidencia o la propuesta; si ya
 * está resuelta o no tiene permiso, el detalle de la preboleta. Se reemplaza a sí misma para que "regresar"
 * no vuelva aquí. Recibe los ids como parámetros (`rutaDeAviso`).
 */
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

import { CargaConLogo } from "@/componentes/CargaConLogo";
import { Encabezado } from "@/componentes/Encabezado";
import { Boton, MensajeError } from "@/componentes/ui";
import { datosDeAviso, destinoDeAviso } from "@/push/push";
import { useYo } from "@/sesion/Sesion";
import { useTema } from "@/tema/tema";
import { espacio } from "@/tema/tipografia";

export default function AbrirAviso() {
  const { c } = useTema();
  const yo = useYo();
  const router = useRouter();
  const params = useLocalSearchParams<{ preboleta?: string; incidencia?: string; propuesta?: string; tipo?: string }>();
  const datos = datosDeAviso({
    preboleta_id: params.preboleta,
    incidencia_id: params.incidencia,
    propuesta_id: params.propuesta,
    incidencia_tipo: params.tipo,
  });

  // Sin caché: el destino depende del estado de ese momento (pendiente o ya resuelta).
  const destino = useQuery({
    queryKey: ["aviso-destino", datos.preboletaId, datos.incidenciaId, datos.propuestaId, datos.tipo],
    queryFn: () => destinoDeAviso(datos, yo),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    if (destino.data) router.replace(destino.data as Href);
  }, [destino.data, router]);

  if (!destino.error) return <CargaConLogo texto="Abriendo el aviso…" />;

  return (
    <View style={{ flex: 1, backgroundColor: c.fondo }}>
      <Encabezado onAtras={() => (router.canGoBack() ? router.back() : router.replace("/"))} etiqueta="Aviso" titulo="No se pudo abrir" />
      <View style={{ padding: espacio.l, gap: espacio.m }}>
        <MensajeError error={destino.error} onReintentar={() => void destino.refetch()} />
        {datos.preboletaId ? (
          <Boton texto="Ver la preboleta" variante="secundario" onPress={() => router.replace(`/preboleta/${datos.preboletaId}` as Href)} />
        ) : null}
      </View>
    </View>
  );
}
