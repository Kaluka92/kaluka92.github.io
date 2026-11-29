import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDeImagen } from "../api/_imagen.mjs";

const UA = "Mozilla/5.0 (Linux; Android 14; Redmi Note 13) Chrome/141";

test("una imagen del sitio que no carga genera un aviso agrupado por día e imagen", () => {
  const a = avisoDeImagen({ tipo: "imagen", recurso: "/capturas/gestion-panel.webp", pagina: "/", conexion: "4g" }, UA, "2026-10-22");
  assert.equal(a.clave, "2026-10-22|imagen|/capturas/gestion-panel.webp");
  assert.match(a.asunto, /gestion-panel\.webp/);
  assert.match(a.texto, /Redmi Note 13/);
});

test("el mismo aviso con otro navegador cae en la misma clave (no gasta más mails)", () => {
  const a = avisoDeImagen({ tipo: "imagen", recurso: "/marca/marca.svg" }, "uno", "2026-10-22");
  const b = avisoDeImagen({ tipo: "imagen", recurso: "/marca/marca.svg?v=2" }, "otro", "2026-10-22");
  assert.equal(a.clave, b.clave);
});

test("rechaza rutas que no son imágenes del sitio", () => {
  for (const recurso of ["https://otro.com/x.png", "/capturas/x.exe", "/../secreto.png", "", "/capturas/inventada-123.webp", "/a".repeat(80) + ".png"]) {
    assert.equal(avisoDeImagen({ tipo: "imagen", recurso }, UA), null, recurso);
  }
});

test("los bloqueos de seguridad se agrupan solo por directiva", () => {
  const a = avisoDeImagen({ tipo: "seguridad", recurso: "https://cualquiera.example/x.js", detalle: "script-src-elem" }, UA, "2026-10-22");
  const b = avisoDeImagen({ tipo: "seguridad", recurso: "https://otro.example/y.js", detalle: "script-src-elem" }, UA, "2026-10-22");
  assert.equal(a.clave, b.clave);
  assert.equal(avisoDeImagen({ tipo: "seguridad", detalle: "<script>" }, UA), null);
  assert.equal(avisoDeImagen({ tipo: "seguridad", detalle: "directiva-inventada" }, UA), null);
});

test("tipos desconocidos o datos rotos no generan aviso", () => {
  assert.equal(avisoDeImagen({ tipo: "otra-cosa", recurso: "/a.png" }, UA), null);
  assert.equal(avisoDeImagen(null, UA), null);
});

test("tope diario: todas las imágenes y directivas juntas gastan como mucho CUPO_DIARIO mails por día", async () => {
  const { CUPO_DIARIO } = await import("../api/_imagen.mjs");
  const imagenes = (await import("../api/_imagenes.json", { with: { type: "json" } })).default;
  const directivas = ["default-src", "script-src", "script-src-elem", "style-src", "img-src", "font-src", "connect-src", "form-action", "frame-ancestors", "base-uri"];
  const claves = new Set();
  for (const recurso of imagenes) for (const tipo of ["imagen", "imagen-vacia"]) claves.add(avisoDeImagen({ tipo, recurso }, UA, "2026-11-29").idempotencia);
  for (const detalle of directivas) claves.add(avisoDeImagen({ tipo: "seguridad", detalle }, UA, "2026-11-29").idempotencia);
  assert.ok(Number.isInteger(CUPO_DIARIO) && CUPO_DIARIO > 0 && CUPO_DIARIO <= 5, `CUPO_DIARIO=${CUPO_DIARIO}`);
  assert.ok(claves.size <= CUPO_DIARIO, `${claves.size} mails posibles por día`);
  // El mismo problema cae siempre en el mismo lugar, y otro día es otra clave.
  const a = avisoDeImagen({ tipo: "imagen", recurso: imagenes[0] }, UA, "2026-11-29");
  assert.equal(a.idempotencia, avisoDeImagen({ tipo: "imagen", recurso: imagenes[0] }, "otro", "2026-11-29").idempotencia);
  assert.notEqual(a.idempotencia, avisoDeImagen({ tipo: "imagen", recurso: imagenes[0] }, UA, "2026-11-30").idempotencia);
});

test("el endpoint manda a Resend la clave del cupo diario, no la del detalle", async () => {
  const fuente = (await import("node:fs")).readFileSync(new URL("../api/imagen-rota.mjs", import.meta.url), "utf8");
  assert.match(fuente, /"Idempotency-Key": aviso\.idempotencia/);
});
