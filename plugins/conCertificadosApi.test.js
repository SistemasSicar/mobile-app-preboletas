/**
 * Pruebas del plugin de certificados (node --test plugins/). No compilan la app: ejecutan los mods del
 * plugin sobre carpetas temporales con certificados FALSOS (texto cualquiera, no son certificados reales).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const conCertificadosApi = require("./conCertificadosApi");
const { certificadosEn, xmlConfiguracion } = conCertificadosApi;

const HOST = "189.254.214.110";

function proyecto(archivos) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "pb-certs-"));
  const carpeta = path.join(raiz, "certificados");
  fs.mkdirSync(carpeta);
  fs.writeFileSync(path.join(carpeta, "LEEME.md"), "no es certificado");
  for (const a of archivos) fs.writeFileSync(path.join(carpeta, a), `falso ${a}`);
  return raiz;
}

/** Ejecuta los mods (manifiesto y archivos) como lo haría el prebuild. */
async function aplicar(raiz) {
  const config = conCertificadosApi({ name: "x", slug: "x" }, { hosts: [HOST, HOST] });
  const android = path.join(raiz, "android");
  const modRequest = { projectRoot: raiz, platformProjectRoot: android, platform: "android", introspect: false };
  const manifiesto = { manifest: { application: [{ $: { "android:name": ".MainApplication" } }] } };
  const conManifiesto = await config.mods.android.manifest({ ...config, modResults: manifiesto, modRequest });
  await config.mods.android.dangerous({ ...config, modResults: {}, modRequest });
  return { android, aplicacion: conManifiesto.modResults.manifest.application[0] };
}

test("acepta los nombres api_preboletas_AAAAMMDD.crt e ignora otros archivos", () => {
  const raiz = proyecto(["api_preboletas_20281126.crt", "api_preboletas_20271126.crt"]);
  assert.deepEqual(certificadosEn(path.join(raiz, "certificados")), [
    "api_preboletas_20271126.crt",
    "api_preboletas_20281126.crt",
  ]);
});

test("rechaza certificados mal nombrados", () => {
  for (const malo of ["api.crt", "Api_Preboletas_20271126.crt", "api_preboletas_20271126.pem", "otro.cer"]) {
    const raiz = proyecto([malo]);
    assert.throws(() => certificadosEn(path.join(raiz, "certificados")), /Nombre inválido/);
  }
});

test("el XML confía SOLO en los certificados para el host de la API, sin tráfico sin cifrar", () => {
  const xml = xmlConfiguracion([HOST], ["api_preboletas_20271126.crt", "api_preboletas_20281126.crt"]);
  const dominio = xml.slice(xml.indexOf("<domain-config"));
  assert.match(dominio, /<domain includeSubdomains="false">189\.254\.214\.110<\/domain>/);
  assert.match(dominio, /<certificates src="@raw\/api_preboletas_20271126" \/>/);
  assert.match(dominio, /<certificates src="@raw\/api_preboletas_20281126" \/>/);
  assert.doesNotMatch(dominio, /src="system"/);
  assert.doesNotMatch(dominio, /src="user"/);
  assert.doesNotMatch(xml, /cleartextTrafficPermitted="true"/);
});

test("copia los certificados, genera el XML y lo declara en el manifiesto", async () => {
  const raiz = proyecto(["api_preboletas_20271126.crt"]);
  const { android, aplicacion } = await aplicar(raiz);
  const res = path.join(android, "app", "src", "main", "res");
  assert.equal(aplicacion.$["android:networkSecurityConfig"], "@xml/network_security_config");
  assert.ok(fs.existsSync(path.join(res, "raw", "api_preboletas_20271126.crt")));
  const xml = fs.readFileSync(path.join(res, "xml", "network_security_config.xml"), "utf8");
  assert.equal((xml.match(/<domain /g) || []).length, 1, "el host repetido va una sola vez");
  assert.match(xml, /@raw\/api_preboletas_20271126/);
});

test("sin certificados, o con más de dos, el build se detiene", async () => {
  await assert.rejects(aplicar(proyecto([])), /No hay certificados/);
  await assert.rejects(
    aplicar(proyecto(["api_preboletas_20271126.crt", "api_preboletas_20281126.crt", "api_preboletas_20291126.crt"])),
    /máximo 2/,
  );
});

test("sin host de la API no se puede usar", () => {
  assert.throws(() => conCertificadosApi({ name: "x", slug: "x" }, { hosts: [] }), /Falta el host/);
});
