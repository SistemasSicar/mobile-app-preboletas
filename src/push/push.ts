/**
 * Notificaciones push (Expo → FCM). Al iniciar sesión se registra el teléfono en la API de Preboletas
 * (`POST /dispositivos`); al cerrar sesión se da de baja (`DELETE /dispositivos/{token}`).
 *
 * - Si la persona niega el permiso, la app sigue igual: los avisos llegan a la campana.
 * - Para recibir push hacen falta el teléfono registrado Y el canal `push` que da el Admin en el panel.
 * - Canal de Android `avisos` con importancia alta. (Hoy la API no manda `channelId`; ver CLAUDE.md §6.)
 * - El push nunca trae precios ni montos.
 * - Al tocar un aviso (push o campana) se abre la pantalla donde se atiende: `rutaDeAviso` + `destinoDeAviso`.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { api } from "@/api/cliente";
import { ErrorApi } from "@/api/errores";
import type { DetalleConciliacion, IncidenciaCantidad, Ok, PropuestaLista, Yo } from "@/api/tipos";
import { puedeVerIncidencias, puedeVerPropuestas } from "@/permisos";

const LLAVE_TOKEN_PUSH = "pb_push_token";
export const CANAL_AVISOS = "avisos";

/** Se llama una vez al arrancar: cómo se muestran los avisos con la app abierta. */
export function configurarNotificaciones(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function crearCanal(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CANAL_AVISOS, {
    name: "Avisos de Preboletas",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
  });
}

function idProyecto(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Pide permiso (Android 13+), obtiene el token de Expo y lo registra en la API.
 * Nunca lanza: si algo falla, la app sigue sin push.
 */
export async function registrarDispositivo(): Promise<void> {
  try {
    if (!Device.isDevice) return; // El emulador no recibe push.
    // El canal debe existir ANTES de pedir el token para que Android 13+ muestre el permiso.
    await crearCanal();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return;

    const projectId = idProyecto();
    if (!projectId) {
      console.warn("Push: falta el id. del proyecto de EAS en app.config.ts (ID_PROYECTO_EAS).");
      return;
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.post<Ok>("/dispositivos", {
      token,
      plataforma: "android",
      nombre_dispositivo: (Device.modelName ?? "Android").slice(0, 100),
    });
    await SecureStore.setItemAsync(LLAVE_TOKEN_PUSH, token);
  } catch (e) {
    console.warn("Push: no se pudo registrar el teléfono.", e instanceof Error ? e.message : e);
  }
}

/** Al cerrar sesión: el teléfono deja de recibir los avisos de esta persona. Nunca lanza. */
export async function darDeBajaDispositivo(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(LLAVE_TOKEN_PUSH);
    if (token) await api.del<Ok>(`/dispositivos/${encodeURIComponent(token)}`);
  } catch {
    // Sin red o sesión vencida: la API dará de baja el token cuando Expo lo reporte inválido.
  } finally {
    await SecureStore.deleteItemAsync(LLAVE_TOKEN_PUSH).catch(() => undefined);
  }
}

const TIPOS_CONCILIACION = new Set(["proveedor_distinto", "sin_preboleta", "cambio_proveedor"]);
/** Incidencias de cantidad que se autorizan o rechazan (el cierre a mano solo se registra). */
const TIPOS_CANTIDAD = new Set(["sobre_entrega", "faltante"]);

function idValido(valor: unknown): number | null {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Lo que importa de un aviso para abrirlo. El push trae solo ids; la campana además trae `incidencia_tipo`. */
export interface DatosAviso {
  preboletaId: number | null;
  incidenciaId: number | null;
  propuestaId: number | null;
  /** Tipo de incidencia: solo lo trae la campana (el push no). */
  tipo: string | null;
}

export function datosDeAviso(datos: Record<string, unknown> | undefined): DatosAviso {
  const tipo = datos?.incidencia_tipo;
  return {
    preboletaId: idValido(datos?.preboleta_id),
    incidenciaId: idValido(datos?.incidencia_id),
    propuestaId: idValido(datos?.propuesta_id),
    tipo: typeof tipo === "string" && tipo ? tipo : null,
  };
}

/**
 * Ruta que abre un aviso (push o campana) al tocarlo: la pantalla puente `/aviso`, que pregunta a la API
 * dónde se atiende (ver `destinoDeAviso`). Sin ids no hay a dónde ir: `null`.
 */
export function rutaDeAviso(datos: Record<string, unknown> | undefined): string | null {
  const d = datosDeAviso(datos);
  if (!d.preboletaId && !d.incidenciaId && !d.propuestaId) return null;
  const params = new URLSearchParams();
  if (d.preboletaId) params.set("preboleta", String(d.preboletaId));
  if (d.incidenciaId) params.set("incidencia", String(d.incidenciaId));
  if (d.propuestaId) params.set("propuesta", String(d.propuestaId));
  if (d.tipo) params.set("tipo", d.tipo);
  return `/aviso?${params.toString()}`;
}

/** `null` si la API responde que no existe o no se puede ver (404/403); los demás errores (sin red) se lanzan. */
async function siExiste<T>(peticion: Promise<T>): Promise<T | null> {
  try {
    return await peticion;
  } catch (e) {
    if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 403)) return null;
    throw e;
  }
}

/**
 * Pantalla donde se ATIENDE un aviso, según lo que la persona puede resolver AHORA (lo dice la API):
 * - Propuesta de precio pendiente con `puede_resolver` → Propuestas, enfocada en esa.
 * - Conciliación (por su tipo; desde un push, `GET /conciliaciones/{id}` da 404 si la incidencia no es
 *   de conciliación) con `puede_resolver` → esa conciliación. Sin preboleta, se abre aunque solo sea para verla.
 * - Sobre-entrega o faltante pendiente (Admin o Comprador) → Incidencias, enfocada en esa.
 * - Lo demás (ya resuelta, sin permiso, cierre a mano, avisos informativos) → el detalle de la preboleta.
 */
export async function destinoDeAviso(d: DatosAviso, yo: Yo): Promise<string> {
  const detalle = d.preboletaId ? `/preboleta/${d.preboletaId}` : null;

  if (d.propuestaId) {
    if (puedeVerPropuestas(yo)) {
      const pendientes = await api.get<PropuestaLista[]>("/propuestas?estado=pendiente");
      if (pendientes.some((p) => p.id === d.propuestaId && p.puede_resolver)) return `/propuestas?id=${d.propuestaId}`;
    }
    return detalle ?? "/avisos";
  }

  if (d.incidenciaId) {
    if (!d.tipo || TIPOS_CONCILIACION.has(d.tipo)) {
      const conciliacion = await siExiste(api.get<DetalleConciliacion>(`/conciliaciones/${d.incidenciaId}`));
      if (conciliacion) return conciliacion.puede_resolver || !detalle ? `/conciliacion/${d.incidenciaId}` : detalle;
    }
    if ((!d.tipo || TIPOS_CANTIDAD.has(d.tipo)) && puedeVerIncidencias(yo)) {
      const pendientes = await api.get<IncidenciaCantidad[]>("/incidencias?estado=pendiente");
      if (pendientes.some((i) => i.id === d.incidenciaId && TIPOS_CANTIDAD.has(i.tipo))) return `/incidencias?id=${d.incidenciaId}`;
    }
  }

  return detalle ?? "/avisos";
}
