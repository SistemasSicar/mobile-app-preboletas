/**
 * Botón flotante de Inicio (abajo a la derecha, al alcance del pulgar).
 * - Con UNA opción (Comprador: nueva preboleta; Basculista: escanear QR) es un círculo solo con el ícono.
 * - Con DOS (Admin, o quien sea Comprador y Basculista) el círculo abre las dos opciones, con ícono y texto,
 *   sobre un velo oscuro. Tocar el velo, el botón (ahora "cerrar") o "regresar" de Android las cierra.
 * Sin texto en el círculo, el `accessibilityLabel` dice qué hace.
 *
 * Se ve igual en claro y oscuro: verde SiCar (#00833E) con ícono y texto blancos, y sombra.
 * - El fondo y la sombra van en un `View` y el `Pressable` va adentro. En Android, `android_ripple` con
 *   `borderless: true` reemplaza el fondo de la vista: así el botón se veía transparente.
 * - `elevation` solo dibuja sombra en la vista que tiene el fondo.
 */
import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";

import { useTema } from "@/tema/tema";
import { TACTIL_MIN, espacio, radio } from "@/tema/tipografia";
import { Icono, type NombreIcono } from "./Iconos";
import { Texto } from "./ui";

export interface OpcionFlotante {
  icono: NombreIcono;
  /** Texto junto al ícono cuando hay varias opciones. */
  texto: string;
  /** Lo que lee el lector de pantalla. */
  etiqueta: string;
  onPress: () => void;
}

/** Diámetro del círculo (más que los 48 dp mínimos: es la acción principal de Inicio). */
const DIAMETRO = 56;

/** Alto del círculo + margen: lo que la lista de abajo debe dejar libre para que la última tarjeta no quede tapada. */
export const ALTO_BOTON_FLOTANTE = DIAMETRO + espacio.l;

function Circulo({ icono, etiqueta, onPress, expandido }: { icono: NombreIcono; etiqueta: string; onPress: () => void; expandido?: boolean }) {
  const { c } = useTema();
  return (
    <View style={{ width: DIAMETRO, height: DIAMETRO, borderRadius: DIAMETRO / 2, backgroundColor: c.flotante, elevation: 6 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={etiqueta}
        accessibilityState={expandido === undefined ? undefined : { expanded: expandido }}
        android_ripple={{ color: c.onda }}
        style={({ pressed }) => ({
          flex: 1,
          borderRadius: DIAMETRO / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Icono nombre={icono} color={c.sobreFlotante} tamano={28} />
      </Pressable>
    </View>
  );
}

/** Opción con ícono y texto (cuando hay dos): mismo verde, en píldora. */
function OpcionConTexto({ o, onPress }: { o: OpcionFlotante; onPress: () => void }) {
  const { c } = useTema();
  return (
    <View style={{ borderRadius: radio.pildora, backgroundColor: c.flotante, elevation: 6 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={o.etiqueta}
        android_ripple={{ color: c.onda }}
        style={({ pressed }) => ({
          minHeight: TACTIL_MIN,
          flexDirection: "row",
          alignItems: "center",
          gap: espacio.s,
          paddingHorizontal: espacio.l,
          borderRadius: radio.pildora,
          overflow: "hidden",
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Icono nombre={o.icono} color={c.sobreFlotante} />
        <Texto peso="negrita" color={c.sobreFlotante}>
          {o.texto}
        </Texto>
      </Pressable>
    </View>
  );
}

export function BotonFlotante({ opciones }: { opciones: OpcionFlotante[] }) {
  const { c } = useTema();
  const [abierto, setAbierto] = useState(false);

  // "Regresar" de Android cierra las opciones antes de salir de la pantalla.
  useEffect(() => {
    if (!abierto) return;
    const s = BackHandler.addEventListener("hardwareBackPress", () => {
      setAbierto(false);
      return true;
    });
    return () => s.remove();
  }, [abierto]);

  if (opciones.length === 0) return null;
  const posicion = { position: "absolute" as const, right: espacio.l, bottom: espacio.l };

  if (opciones.length === 1) {
    const o = opciones[0]!;
    return (
      <View style={posicion}>
        <Circulo icono={o.icono} etiqueta={o.etiqueta} onPress={o.onPress} />
      </View>
    );
  }

  return (
    <>
      {abierto ? (
        <Pressable
          onPress={() => setAbierto(false)}
          accessibilityRole="button"
          accessibilityLabel="Cerrar opciones"
          style={[StyleSheet.absoluteFill, { backgroundColor: c.velo }]}
        />
      ) : null}
      <View style={[posicion, { alignItems: "flex-end", gap: espacio.m }]}>
        {abierto
          ? opciones.map((o) => (
              <OpcionConTexto
                key={o.texto}
                o={o}
                onPress={() => {
                  setAbierto(false);
                  o.onPress();
                }}
              />
            ))
          : null}
        <Circulo
          icono={abierto ? "cerrar" : "agregar"}
          etiqueta={abierto ? "Cerrar opciones" : "Abrir opciones: nueva preboleta o escanear QR"}
          expandido={abierto}
          onPress={() => setAbierto((a) => !a)}
        />
      </View>
    </>
  );
}
