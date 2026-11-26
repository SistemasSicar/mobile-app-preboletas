/**
 * Plugin de Expo: la app confía SOLO en el certificado autofirmado de la API de Preboletas
 * (network_security_config de Android), y solo para el host de la API.
 *
 * - Toma los certificados de `certificados/` (ver certificados/LEEME.md): 1 o 2 a la vez (el actual y el
 *   siguiente, para renovar sin cortar el servicio). Se copian a `res/raw` y se declaran como únicas anclas
 *   de confianza del host de la API (sin las CA del sistema ni las que instale el usuario).
 * - El resto de los dominios (Microsoft, Expo, Firebase) siguen con las CA del sistema.
 * - Tráfico sin cifrar prohibido.
 * - Corre al generar el proyecto nativo (prebuild en EAS). Sin certificados, el build se detiene:
 *   una app que no puede hablar con la API no debe repartirse.
 *
 * No incluye llaves privadas ni genera certificados: solo copia certificados PÚBLICOS.
 */
const fs = require("node:fs");
const path = require("node:path");

const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const CARPETA = "certificados";
/** api_preboletas_AAAAMMDD.crt, con la fecha de VENCIMIENTO del certificado (así se sabe cuál quitar). */
const PATRON_NOMBRE = /^api_preboletas_\d{8}\.crt$/;
const MAX_CERTIFICADOS = 2;
const ARCHIVO_XML = "network_security_config";

/** Certificados válidos de la carpeta, ordenados. Lanza un error claro si hay archivos mal nombrados. */
function certificadosEn(carpeta) {
  if (!fs.existsSync(carpeta)) return [];
  const archivos = fs.readdirSync(carpeta).filter((f) => /\.(crt|cer|pem|der)$/i.test(f));
  const malNombrados = archivos.filter((f) => !PATRON_NOMBRE.test(f));
  if (malNombrados.length) {
    throw new Error(
      `[conCertificadosApi] Nombre inválido en ${CARPETA}/: ${malNombrados.join(", ")}. ` +
        "Debe ser api_preboletas_AAAAMMDD.crt (fecha de vencimiento). Ver certificados/LEEME.md.",
    );
  }
  return archivos.sort();
}

/** Nombre del recurso de Android (res/raw) para un archivo: sin extensión. */
function recurso(archivo) {
  return archivo.replace(/\.crt$/, "");
}

/** Contenido de res/xml/network_security_config.xml. */
function xmlConfiguracion(hosts, archivos) {
  const dominios = hosts.map((h) => `    <domain includeSubdomains="false">${h}</domain>`).join("\n");
  const anclas = archivos.map((a) => `      <certificates src="@raw/${recurso(a)}" />`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por plugins/conCertificadosApi.js al compilar: no se edita a mano. -->
<network-security-config>
  <!-- Todo lo demás (Microsoft, Expo, Firebase): CA del sistema, nunca sin cifrar. -->
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <!-- API de Preboletas: SOLO su certificado autofirmado (actual y, al renovar, el siguiente). -->
  <domain-config cleartextTrafficPermitted="false">
${dominios}
    <trust-anchors>
${anclas}
    </trust-anchors>
  </domain-config>
</network-security-config>
`;
}

/**
 * @param {import("expo/config").ExpoConfig} config
 * @param {{ hosts: string[] }} opciones Host(s) de la API (de EXPO_PUBLIC_API_URL y EXPO_PUBLIC_WS_URL).
 */
function conCertificadosApi(config, opciones) {
  const hosts = [...new Set((opciones && opciones.hosts) || [])];
  if (!hosts.length) throw new Error("[conCertificadosApi] Falta el host de la API.");

  config = withAndroidManifest(config, (cfg) => {
    const aplicacion = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    aplicacion.$["android:networkSecurityConfig"] = `@xml/${ARCHIVO_XML}`;
    return cfg;
  });

  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const origen = path.join(cfg.modRequest.projectRoot, CARPETA);
      const archivos = certificadosEn(origen);
      if (archivos.length === 0) {
        throw new Error(
          `[conCertificadosApi] No hay certificados en ${CARPETA}/. Agrega api_preboletas_AAAAMMDD.crt ` +
            "(el certificado PÚBLICO de la API). Ver certificados/LEEME.md.",
        );
      }
      if (archivos.length > MAX_CERTIFICADOS) {
        throw new Error(
          `[conCertificadosApi] Hay ${archivos.length} certificados en ${CARPETA}/; máximo ${MAX_CERTIFICADOS} ` +
            "(el actual y el siguiente). Quita el vencido.",
        );
      }
      const res = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "res");
      fs.mkdirSync(path.join(res, "raw"), { recursive: true });
      fs.mkdirSync(path.join(res, "xml"), { recursive: true });
      for (const archivo of archivos) {
        fs.copyFileSync(path.join(origen, archivo), path.join(res, "raw", archivo));
      }
      fs.writeFileSync(path.join(res, "xml", `${ARCHIVO_XML}.xml`), xmlConfiguracion(hosts, archivos));
      return cfg;
    },
  ]);
}

module.exports = conCertificadosApi;
module.exports.certificadosEn = certificadosEn;
module.exports.xmlConfiguracion = xmlConfiguracion;
module.exports.PATRON_NOMBRE = PATRON_NOMBRE;
