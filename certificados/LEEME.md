# Certificados de la API de Preboletas (confianza de la app)

La API de Preboletas se publica en `https://189.254.214.110:7202` con un **certificado autofirmado**.
En los builds `preview` y `production`, la app confía **solo** en el certificado (o los dos certificados)
que estén en esta carpeta, y solo para el host de la API (`EXPO_PUBLIC_API_URL` de `eas.json`).
Lo arma `plugins/conCertificadosApi.js` al compilar: copia los archivos a `res/raw` y genera
`res/xml/network_security_config.xml`. El resto de los dominios (Microsoft, Expo, Firebase) usa las CA del sistema.

**Hoy esta carpeta está vacía a propósito:** sin certificado, el build de `preview`/`production` se detiene
con un mensaje claro. El build de `development` no lo necesita.

## Qué va aquí

- **Solo el certificado PÚBLICO** del servidor, el mismo que entrega Apache en el puerto 7202.
  **Nunca** la llave privada (`.key`): esa se queda en el servidor.
- **Nombre:** `api_preboletas_AAAAMMDD.crt`, donde `AAAAMMDD` es la fecha de **vencimiento** del certificado
  (`notAfter`). Ejemplo: `api_preboletas_20271126.crt`. Así se sabe cuál quitar al renovar.
  Otro nombre detiene el build (Android solo acepta minúsculas, números y `_` en los recursos).
- **Formato:** PEM (texto `-----BEGIN CERTIFICATE-----`) o DER, pero siempre con extensión **`.crt`**:
  `*.pem` está en `.gitignore` y no llegaría al build de EAS.
- **Va en Git:** es público y EAS compila desde lo que está en el repositorio.
- Máximo **dos** a la vez (el actual y el siguiente).

## Requisitos del certificado (para que Android lo acepte)

Revísalos con `openssl x509 -in api_preboletas_AAAAMMDD.crt -noout -text` antes de agregarlo:

1. **`X509v3 Subject Alternative Name: IP Address:189.254.214.110`.** Android verifica el host **solo** contra
   el SAN; el CN no cuenta. Sin la IP en el SAN, la conexión falla aunque el certificado sea de confianza.
2. Si trae `Extended Key Usage`, debe incluir `TLS Web Server Authentication` (serverAuth).
3. Si trae `Key Usage`, debe incluir `Digital Signature` (y `Key Encipherment` si la llave es RSA).
4. Llave RSA de 2048 bits o más (o ECDSA P-256) y firma SHA-256 o mejor. Fechas vigentes en el teléfono.
5. Apache debe entregar **exactamente** este certificado como hoja (`SSLCertificateFile`).

Sobre `basicConstraints CA:FALSE`: en `network_security_config`, cada `<certificates src="@raw/…">` es un
**ancla de confianza**. Si el servidor presenta justo ese certificado, Android lo acepta por ser el ancla, sin
armar una cadena hacia una CA, así que `CA:FALSE` no lo impide. Aun así, **hay que comprobarlo en un teléfono
real** (ver abajo), porque depende de la versión de Android y de cómo esté hecho el certificado.

## Cómo comprobar que funciona

1. `eas build --profile preview --platform android` con el `.crt` en esta carpeta.
2. Instala el APK en un teléfono e inicia sesión: deben cargar Inicio (REST) y el indicador "En línea" (WebSocket).
3. Prueba negativa: un build con otro certificado (o el servidor con otro) **no** debe conectar.
   En `adb logcat` aparece `Trust anchor for certification path not found` o un error de hostname.

## Renovar sin cortar el servicio (dos certificados)

La app solo confía en los certificados que trae dentro. Por eso el **siguiente** certificado debe llegar a
los teléfonos **antes** de que Apache lo empiece a usar:

1. En el servidor, genera el certificado siguiente (con su llave nueva), **sin** activarlo en Apache todavía.
2. Copia aquí **solo su `.crt`** con su propio nombre (`api_preboletas_<vencimiento nuevo>.crt`).
   Quedan dos archivos: el actual y el siguiente.
3. Compila y reparte la app (`preview`) a todos los teléfonos. Esa versión confía en los dos.
4. Cuando todos tengan la versión nueva, cambia el certificado en Apache (y reinicia Apache).
5. En la siguiente versión de la app, borra de aquí el `.crt` viejo.

Si Apache cambia de certificado antes del paso 3, los teléfonos con la versión anterior dejan de conectar
hasta que instalen la nueva.
