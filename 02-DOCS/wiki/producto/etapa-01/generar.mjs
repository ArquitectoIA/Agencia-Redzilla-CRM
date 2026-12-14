// Genera las páginas y los Markdown de la etapa 01 a partir de datos.mjs.
// Uso: node 02-DOCS/wiki/producto/etapa-01/generar.mjs
// Para sacar las páginas sueltas (con las imágenes incrustadas, listas para publicar): PUBLICAR=carpeta node .../generar.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as D from "./datos.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../../../..");
const SALIDA = process.env.PUBLICAR ? path.resolve(process.env.PUBLICAR) : null;
const e = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
// En el repositorio las imágenes se enlazan; en la página suelta van incrustadas.
const src = (carpeta, relativa, f) => SALIDA
  ? "data:" + MIME[f.split(".").pop()] + ";base64," + fs.readFileSync(path.join(carpeta, f)).toString("base64")
  : relativa + f;
const marca = (f) => src(path.join(RAIZ, "frontend/public/brand"), "../../../../frontend/public/brand/", f);
const pose = (k) => src(path.join(AQUI, "redzy"), "redzy/", k + ".webp");
const captura = (k) => src(path.join(AQUI, "crm"), "crm/", k + ".jpg");
// Redzy se pinta como fondo de un bloque: así cada pose se carga una sola vez aunque aparezca muchas veces.
const redzy = (k, size = 150) => `<span class="rz rz-${k}" style="width:${size}px" role="img" aria-label="Redzy ${e(k)}"></span>`;
const CSS_POSES = () => ["saluda", "guia", "ensena", "atiende", "trabaja", "celebra"].map((k) => `.rz-${k}{background-image:url(${pose(k)})}`).join("\n");

const DONDE = { P: "Plataforma", A: "Administrador", T: "Trámite" };
const TAREAS_SOLO = D.TAREAS.filter((t) => t.tipo !== "arreglo");
const ARREGLOS = D.TAREAS.filter((t) => t.tipo === "arreglo");
const ancla = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");
const POSE_PERSONA = { Edwin: "trabaja", "Juan Pablo": "celebra", Diego: "ensena", Fabián: "guia" };

// ───────────────────────── Maquetas con el aspecto del CRM
// Colores fijos de la app (contenido claro, barra lateral oscura), para que la propuesta se vea como el producto real.
const MENU = ["Resumen", "Bandeja", "Contactos", "Embudo", "Seguimientos", "Flujos", "Difusiones", "Informes"];
const NUEVOS = ["Redzy", "Ayuda"];
function crm(activo, cuerpo, { encima = "", pie = "Suscripción" } = {}) {
  const item = (n, nuevo) => `<span class="${n === activo ? "on" : ""}">${e(n)}${nuevo ? "<i>nuevo</i>" : ""}</span>`;
  return `<div class="crm" role="img" aria-label="Propuesta de pantalla: ${e(activo)}"><div class="crm-s"><b class="crm-l">Redzilla</b>${MENU.map((n) => item(n)).join("")}<hr>${NUEVOS.map((n) => item(n, true)).join("")}<em>${e(pie)}</em></div>
<div class="crm-m"><div class="crm-t"><b>${e(activo.toUpperCase())}</b><span>Básico · Tu negocio</span><span class="kp av">Quedan 2 días</span></div><div class="crm-c">${cuerpo}</div>${encima}</div></div>`;
}
const libre = (cuerpo, oscuro = false) => `<div class="crm libre ${oscuro ? "osc" : ""}" role="img" aria-label="Propuesta de pantalla"><div class="crm-c centro">${cuerpo}</div></div>`;
const tel = (titulo, cuerpo, { barra = true } = {}) => `<figure class="tel"><div class="tel-in"><div class="tel-h"><b>${e(titulo.toUpperCase())}</b><span>Básico</span></div><div class="tel-c">${cuerpo}</div>${barra ? `<div class="tel-b"><span>Bandeja</span><span>Contactos</span><span class="on">Redzy</span><span>Ayuda</span><span>Más</span></div>` : ""}</div></figure>`;
const kb = (t, c = "") => `<span class="kb ${c}">${e(t)}</span>`;
const kbar = (n, v, p) => `<div class="kbar"><small>${e(n)}<b>${e(v)}</b></small><i><u style="width:${p}%"></u></i></div>`;
const kc = (h, c = "") => `<div class="kc ${c}">${h}</div>`;
const krow = (a, b, c = "") => `<div class="kr">${a}<span class="kp ${c}">${e(b)}</span></div>`;

const PROPUESTA = {
  M1: () => libre(`<div class="dos-col"><div>${kc(`<b class="kt">Crea tu cuenta</b><small>5 días gratis. Sin tarjeta.</small><label class="kf">Nombre del negocio</label><label class="kf">Correo</label><label class="kf">Contraseña</label>${kb("Crear cuenta")}<div class="kg">${kb("Google", "g")}${kb("Facebook", "g")}</div><small class="c">¿Ya tienes cuenta? Ingresa</small>`)}</div><div class="c">${redzy("saluda", 150)}</div></div>`, true),
  M2: () => crm("Suscripción", kc(`<div class="kr"><div><small>Plan</small><b class="kt">Básico</b></div><span class="kp av">En prueba · quedan 2 días</span></div><div class="kg"><div><small>Precio mensual</small><b>$ 80.000</b></div><div><small>Renovación</small><b>Automática con Bold</b></div></div>${kbar("Personas", "2 de 3", 66)}${kbar("Contactos activos", "1.240 de 5.000", 25)}${kbar("IA de hoy", "28 %", 28)}${kb("Pagar con Bold")}<small>Al pagar, el equipo crea tu grupo de soporte dedicado.</small>`)),
  M3: () => libre(`<div class="dos-col"><div class="c">${redzy("atiende", 140)}</div><div>${kc(`<b class="kt">Tu cuenta está en pausa</b><small>Tu prueba terminó. Paga y todo vuelve como estaba: chats, contactos y la IA.</small>${kb("Pagar $ 80.000")}${kb("Desconectar mi WhatsApp", "g")}${kb("Escribir a asistencia", "v")}`)}</div></div>`),
  M4: () => crm("Resumen", kc(`<div class="kr"><b class="kt">Primeros pasos</b><span class="kp">2 de 5</span></div><div class="kbar"><i><u style="width:40%"></u></i></div>${krow("<span>Crear tu cuenta</span>", "Listo", "ok")}${krow("<span>Conocer a Redzy</span>", "Listo", "ok")}${krow("<span>Conectar tu WhatsApp</span>", "Conectar", "r")}${krow("<span>Revisar la IA</span>", "Pendiente")}${krow("<span>Invitar a tu equipo</span>", "Pendiente")}`),
    { encima: `<div class="modal"><div class="modal-c">${redzy("saluda", 96)}<b class="kt">Hola, soy Redzy</b><small>Te ayudo a dejar todo listo en pocos minutos.</small>${kb("Hacer el tour")}${kb("Agendar llamada gratis", "g")}${kb("Explorar por mi cuenta", "t")}</div></div>` }),
  M5: () => crm("Canales", `<div class="dos-col">${kc(`<b class="kt">Conecta tu WhatsApp</b><small>Sin copiar códigos. Conservas la app de tu teléfono.</small>${kb("Conectar con Meta")}<div class="kpasos"><span><i>1</i>Inicia sesión en Facebook</span><span><i>2</i>Elige tu número</span><span><i>3</i>Listo: Redzy empieza a atender</span></div>${kb("¿Te trabaste? Escríbenos por WhatsApp", "v")}<small class="c">Avanzado: conectar con datos de Meta</small>`)}<div class="c">${redzy("ensena", 130)}<small>Mira el tutorial (2 min)</small></div></div>`, { pie: "Ajustes" }),
  M9: () => crm("Bandeja", `<div class="dos-col lado"><div class="tenue">${kc("<small>Karito · Interesado</small>")}${kc("<small>elDani · Pregunta precio</small>")}${kc("<small>Laura · Listo para comprar</small>")}</div>${kc(`<div class="kr izq">${redzy("trabaja", 44)}<b class="kt">Redzy</b></div><span class="bur">Etiqueta como interesados a los que preguntaron por precio esta semana</span><div class="prev"><b>Voy a hacer esto</b><small>14 chats · etiqueta «Interesado»</small><small>Ej.: Karito, elDani…</small></div><div class="kg">${kb("Sí, hazlo")}${kb("Cancelar", "g")}</div><small>Queda en la auditoría y se puede deshacer.</small>`, "panel")}</div>`),
  M10: () => crm("Redzy", `<div class="dos-col arriba">${kc(`${krow("<b>IA incluida</b>", "Activa", "ok")}<small>Redzy ya responde sin que configures nada.</small>${kbar("Uso de hoy", "28 %", 28)}`)}${kc(`${krow("<b>Mi propia IA</b>", "Gratis")}<small>Conecta tu llave en 3 pasos y deja de depender del tope.</small>${kb("Conectar mi IA", "g")}`)}</div>${kc(`${krow("<b>Modo entrenamiento</b>", "12 de 30 revisadas")}${kbar("Acierto", "83 %", 83)}<small>Se suelta sola al llegar a 30 respuestas revisadas y 90 % de acierto.</small>`)}`),
  M11: () => crm("Informes", `<div class="kpis"><div class="kc"><small>Ventas</small><b>$ 450.000</b></div><div class="kc"><small>Chats atendidos</small><b>128</b></div><div class="kc"><small>1.ª respuesta</small><b>4 min</b></div><div class="kc"><small>Resueltos por la IA</small><b>71 %</b></div></div>${kc(`<div class="kr izq">${redzy("trabaja", 40)}<b class="kt">Lo que hicieron la IA y Redzy</b></div><div class="kg"><div><small>Chats resueltos sin humano</small><b>91</b></div><div><small>Tareas hechas por Redzy</small><b>23</b></div></div>`)}${kc(`<b>¿Dónde se pierde la venta?</b>${kbar("Propuesta", "3", 80)}${kbar("Calificado", "2", 50)}`)}`),
  M12: () => crm("Auditoría", kc(`<div class="kr"><b class="kt">Auditoría</b><span class="kp">Persona · Fecha · Acción</span></div>${krow("<span><b>Redzy</b> etiquetó 14 chats como «Interesado»<small>Aprobó: Laura · hoy 10:42</small></span>", "Redzy", "r")}${krow("<span><b>IA</b> entregó el chat de Karito a un asesor<small>hoy 10:15</small></span>", "IA", "az")}${krow("<span><b>Camilo</b> movió «Plan Pro» a Ganado<small>ayer 17:03</small></span>", "Persona")}${krow("<span><b>Laura</b> envió la difusión «Promo diciembre»<small>ayer 09:30</small></span>", "Persona")}`), { pie: "Ajustes" }),
  M13: () => crm("Ayuda", `<div class="dos-col arriba">${kc(`<div class="kr izq">${redzy("atiende", 54)}<div><b class="kt">¿Necesitas ayuda?</b><small>Te ayudamos a conectar y a lo que necesites.</small></div></div>${kb("Escribir a asistencia por WhatsApp", "v")}<small>Al pagar tendrás un grupo de soporte dedicado.</small>${kb("Repetir el tour", "g")}`)}${kc(`<b class="kt">Aprende</b><div class="vids"><span>Conectar WhatsApp</span><span>Usar la bandeja</span><span>Pedirle tareas a Redzy</span><span>Enviar una difusión</span></div>`)}</div>`),
  M15: () => crm("Empresas", `<div class="dos-col arriba">${kc(`${krow("<b>Clínica Sonrisa</b>", "En prueba · 2 días", "av")}<small>Básico · 1 persona · sin pagos</small><div class="kg3">${kb("Extender", "g")}${kb("Activar", "g")}${kb("Suspender", "g")}</div>`)}${kc(`${krow("<b>Tienda Aurora</b>", "Activa", "ok")}<small>Pagó $ 80.000 el 12 dic · renueva 12 ene</small><span class="kp r">Pendiente: crear grupo de soporte</span>${kb("Pegar enlace del grupo")}`)}</div>`, { pie: "Administrador" }),
};
// Capturas reales de la app para «así se ve hoy».
const HOY = { M2: ["suscripcion"], M4: ["inicio"], M6: ["bandeja"], M7: ["contactos", "embudo"], M8: ["flujos", "difusiones"], M9: ["bandeja"], M10: ["agente-ia"], M11: ["informes"], M15: ["empresas"] };
const foto = (k) => `<div class="foto"><img src="${captura(k)}" alt="Pantalla actual de Redzy: ${e(k)}" loading="lazy"></div>`;

const MOVIL = {
  registro: () => tel("Crear cuenta", `<div class="c">${redzy("saluda", 70)}</div>${kb("Continuar con Google", "g")}${kb("Continuar con Facebook", "g")}<label class="kf">Correo</label>${kb("Crear cuenta")}<small class="c">5 días gratis</small>`, { barra: false }),
  bienvenida: () => tel("Bienvenida", `<div class="c">${redzy("saluda", 96)}</div><b class="kt c">Hola, soy Redzy</b><small class="c">Te ayudo a dejar todo listo.</small>${kb("Hacer el tour")}${kb("Agendar llamada gratis", "g")}${kb("Explorar por mi cuenta", "t")}`, { barra: false }),
  pasos: () => tel("Resumen", `<b class="kt">Primeros pasos</b><div class="kbar"><i><u style="width:40%"></u></i></div>${krow("<span>Crear tu cuenta</span>", "Listo", "ok")}${krow("<span>Conocer a Redzy</span>", "Listo", "ok")}${krow("<span>Conectar WhatsApp</span>", "Conectar", "r")}${krow("<span>Revisar la IA</span>", "Pendiente")}`),
  conectar: () => tel("Canales", `<div class="c">${redzy("ensena", 78)}</div><b class="kt">Conecta tu WhatsApp</b>${kb("Conectar con Meta")}<div class="kpasos"><span><i>1</i>Inicia sesión</span><span><i>2</i>Elige tu número</span><span><i>3</i>Listo</span></div>${kb("Escribir a asistencia", "v")}`),
  ia: () => tel("Redzy", `${kc(`${krow("<b>IA incluida</b>", "Activa", "ok")}${kbar("Uso de hoy", "28 %", 28)}`)}${kc(`<b>Modo entrenamiento</b>${kbar("Revisadas", "12 de 30", 40)}`)}${kb("Conectar mi propia IA", "g")}`),
  chat: () => tel("Bandeja", `<span class="bur in">Hola, ¿qué precio tiene?</span><span class="bur ia">Con gusto. El plan cuesta…</span><small class="c">Redzy etiquetó: Interesado</small><span class="bur in">Quiero hablar con alguien</span><small class="c">Redzy entregó el chat a un asesor</small><span class="kf">Escribe un mensaje</span>`, { barra: false }),
  redzy: () => tel("Redzy", `<span class="bur">Etiqueta como interesados a los que preguntaron por precio</span><div class="prev"><b>Voy a hacer esto</b><small>14 chats · etiqueta «Interesado»</small></div>${kb("Sí, hazlo")}${kb("Cancelar", "g")}<small class="c">Queda anotado y se puede deshacer.</small>`),
  pago: () => tel("Suscripción", `<span class="kp av">Te queda 1 día de prueba</span><b class="kt">Plan Básico</b><b class="precio">$ 80.000 <small>al mes</small></b>${kb("Pagar con Bold")}<small>Al pagar tendrás un grupo de soporte dedicado.</small><div class="c">${redzy("celebra", 70)}</div>`),
  bloqueo: () => tel("Cuenta en pausa", `<div class="c">${redzy("atiende", 84)}</div><b class="kt c">Tu cuenta está en pausa</b><small class="c">Paga y todo vuelve como estaba.</small>${kb("Pagar")}${kb("Desconectar mi WhatsApp", "g")}${kb("Escribir a asistencia", "v")}`, { barra: false }),
};

// ───────────────────────── Estilos compartidos
const CSS = `
:root{ /* Marca Redzilla: rojo de la app, Montserrat en títulos, Inter en texto. Lectura en una columna ancha; las propuestas se dibujan con el aspecto real del CRM. */
  --rojo:#e52228; --rojo-2:#b9161c; --tinta:#18181b; --papel:#f7f7f5; --sup:#ffffff; --mudo:#62626b; --linea:#e4e2df;
  --tinte:#fdecec; --ok:#157a3a; --ok-f:#e2f4e6; --av:#a65a05; --av-f:#fdf0d5; --azul:#1d5fd1; --azul-f:#e3effd;
  --tit:"Montserrat",ui-sans-serif,system-ui,sans-serif; --txt:"Inter",ui-sans-serif,system-ui,sans-serif; }
@media (prefers-color-scheme:dark){ :root:not([data-theme="light"]){ color-scheme:dark;
  --tinta:#f4f4f5; --papel:#0c0c0d; --sup:#17171a; --mudo:#a8a8b0; --linea:#2b2b30; --tinte:#2c1315; --rojo-2:#ff6b70;
  --ok:#6fd08c; --ok-f:#12301c; --av:#f0b454; --av-f:#33260d; --azul:#8fb8ff; --azul-f:#14233d; } }
:root[data-theme="dark"]{ color-scheme:dark;
  --tinta:#f4f4f5; --papel:#0c0c0d; --sup:#17171a; --mudo:#a8a8b0; --linea:#2b2b30; --tinte:#2c1315; --rojo-2:#ff6b70;
  --ok:#6fd08c; --ok-f:#12301c; --av:#f0b454; --av-f:#33260d; --azul:#8fb8ff; --azul-f:#14233d; }
*{box-sizing:border-box} html{scroll-behavior:smooth;scroll-padding-top:72px}
body{margin:0;background:var(--papel);color:var(--tinta);font:16px/1.6 var(--txt);-webkit-text-size-adjust:100%}
h1,h2,h3,h4{font-family:var(--tit);text-wrap:balance;line-height:1.15;margin:0}
h1{font-size:clamp(1.9rem,5vw,3.1rem);font-weight:900;letter-spacing:-.02em}
h2{font-size:clamp(1.45rem,3.2vw,2rem);font-weight:800;letter-spacing:-.01em}
h3{font-size:1.15rem;font-weight:800} h4{font-size:.78rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--mudo)}
p{margin:0;max-width:68ch} a{color:var(--rojo-2)} ul,ol{margin:0;padding-left:1.15rem} li{margin:.2rem 0}
img{max-width:100%;height:auto} .rz{flex:none;display:block;max-width:100%;aspect-ratio:1;background:center/contain no-repeat}
:focus-visible{outline:3px solid var(--rojo);outline-offset:2px;border-radius:6px}
.heroe{background:var(--rojo);color:#fff;padding:28px 20px 0;overflow:hidden}
.heroe-in{max-width:1120px;margin:0 auto;display:grid;gap:22px;grid-template-columns:1fr auto;align-items:end}
.heroe-t{padding-bottom:34px} .heroe .logo{height:36px;width:auto;display:block;margin-bottom:22px}
.heroe p{font-size:1.08rem;max-width:60ch;margin-top:14px;color:#ffe9e9}
.heroe .rz{width:min(300px,34vw)!important;margin-bottom:-8px;filter:drop-shadow(0 18px 24px rgba(0,0,0,.28))}
.cifras{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
.cifras span{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);border-radius:999px;padding:7px 14px;font:700 .9rem var(--tit)}
.nav{position:sticky;top:0;z-index:5;background:var(--sup);border-bottom:1px solid var(--linea)}
.nav-in{max-width:1120px;margin:0 auto;display:flex;gap:6px;overflow-x:auto;padding:10px 20px;scrollbar-width:none}
.nav a{flex:none;text-decoration:none;color:var(--tinta);font:700 .86rem var(--tit);padding:8px 13px;border-radius:999px;border:1px solid var(--linea);min-height:40px;display:inline-flex;align-items:center}
.nav a:hover{border-color:var(--rojo);color:var(--rojo-2)}
main{max-width:1120px;margin:0 auto;padding:8px 20px 80px;display:grid;gap:64px}
section{display:grid;gap:22px;padding-top:28px} .intro{display:grid;gap:10px}
.ceja{font:800 .78rem var(--tit);letter-spacing:.1em;text-transform:uppercase;color:var(--rojo-2)}
.rej{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}
.tar{background:var(--sup);border:1px solid var(--linea);border-radius:16px;padding:18px;display:grid;gap:10px;align-content:start;min-width:0}
.pil{display:inline-flex;align-items:center;gap:6px;font:700 .74rem var(--tit);padding:4px 10px;border-radius:999px;width:fit-content}
.pil.c{background:var(--tinte);color:var(--rojo-2)} .pil.y{background:var(--ok-f);color:var(--ok)} .pil.a{background:var(--av-f);color:var(--av)} .pil.z{background:var(--azul-f);color:var(--azul)} .pil.n{background:var(--linea);color:var(--tinta)}
.tabla{overflow-x:auto;border:1px solid var(--linea);border-radius:14px;background:var(--sup)}
table{border-collapse:collapse;width:100%;min-width:620px;font-size:.94rem} th,td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--linea);vertical-align:top}
th{font:800 .76rem var(--tit);letter-spacing:.06em;text-transform:uppercase;color:var(--mudo);background:var(--papel)} tr:last-child td{border-bottom:0} td:first-child{font-weight:700}
.linea{display:grid}
.paso{display:grid;grid-template-columns:44px 1fr;gap:16px;padding-bottom:26px;position:relative}
.paso:not(:last-child)::before{content:"";position:absolute;left:21px;top:44px;bottom:0;width:2px;background:var(--linea)}
.paso .num{width:44px;height:44px;border-radius:50%;background:var(--rojo);color:#fff;display:grid;place-items:center;font:900 1.05rem var(--tit)}
.paso-c{display:grid;gap:22px;grid-template-columns:1fr auto;align-items:start;min-width:0;max-width:780px} .paso-t{display:grid;gap:6px;padding-top:6px}
.mod{background:var(--sup);border:1px solid var(--linea);border-radius:20px;overflow:hidden}
.mod-h{display:grid;grid-template-columns:1fr auto;gap:16px;align-items:center;padding:18px 22px;border-bottom:1px solid var(--linea)}
.mod-h .id{font:900 .8rem var(--tit);color:var(--rojo-2);letter-spacing:.08em} .mod-h .fila{margin-top:8px}
.mod-b{display:grid;gap:22px;padding:22px}
.dos{display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))} .bl{display:grid;gap:8px;align-content:start;min-width:0}
.hoy{background:var(--papel);border-left:4px solid var(--linea);border-radius:0 12px 12px 0;padding:12px 14px;color:var(--mudo)}
.obj{font:600 1.05rem/1.45 var(--txt);max-width:70ch}
.cod{display:inline-flex;font:800 .76rem var(--tit);background:var(--tinta);color:var(--papel);border-radius:7px;padding:3px 8px;text-decoration:none} a.cod:hover{background:var(--rojo);color:#fff}
.fila{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.vista{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));align-items:start}
.vista figure{margin:0;display:grid;gap:8px;min-width:0} .vista figcaption{font:800 .76rem var(--tit);letter-spacing:.08em;text-transform:uppercase;color:var(--mudo)} .vista figcaption b{color:var(--rojo-2)}
.foto{aspect-ratio:800/468;overflow:hidden;border-radius:14px;border:1px solid var(--linea);background:#141414} .foto img{width:100%;display:block}
.casos{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))} .caso{border:1px dashed var(--linea);border-radius:12px;padding:12px 14px;font-style:italic;max-width:none}
.poses{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))}
.pose{background:var(--sup);border:1px solid var(--linea);border-radius:16px;padding:16px;display:grid;gap:8px;justify-items:center;text-align:center}
.pose .rz{width:100%!important;max-width:190px} .pose .ya{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px}
.lista-c{list-style:none;padding:0;display:grid;gap:8px} .lista-c li{display:grid;grid-template-columns:22px 1fr;gap:10px;margin:0}
.lista-c li::before{content:"";width:18px;height:18px;border:2px solid var(--linea);border-radius:5px;margin-top:3px}
.lista-c.h li::before{content:"✓";border-color:var(--ok);background:var(--ok-f);color:var(--ok);font:900 .7rem/14px var(--tit);text-align:center}
.pie{border-top:1px solid var(--linea);padding:26px 20px 40px;color:var(--mudo);font-size:.9rem;text-align:center}
.filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.filtros button{font:700 .86rem var(--tit);min-height:44px;padding:8px 14px;border-radius:999px;border:1px solid var(--linea);background:var(--sup);color:var(--tinta);cursor:pointer}
.filtros button[aria-pressed="true"]{background:var(--tinta);color:var(--papel);border-color:var(--tinta)}
.tk{background:var(--sup);border:1px solid var(--linea);border-radius:18px;display:grid;min-width:0;align-content:start}
.tk-h{padding:18px 18px 14px;display:grid;gap:10px;border-bottom:1px solid var(--linea)}
.tk-b{padding:16px 18px 18px;display:grid;gap:14px}
.cel{background:var(--azul-f);border-radius:12px;padding:12px 14px;display:grid;gap:4px} .cel h4{color:var(--azul)}
.hecha{background:var(--ok-f);border-radius:12px;padding:12px 14px;display:grid;gap:4px} .hecha h4{color:var(--ok)}
.ojo{background:var(--av-f);border-radius:12px;padding:10px 14px;font-size:.93rem} .ojo b{color:var(--av)}
.tandas{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))} .tanda .n{font:900 2.2rem var(--tit);color:var(--rojo-2);line-height:1}
.per{background:#18181b;color:#f7f7f5;border-radius:22px;display:grid;grid-template-columns:auto 1fr;gap:20px;align-items:center;padding:8px 24px 8px 8px;overflow:hidden}
.per .rz{width:170px} .per h2{color:#fff} .per p{color:#d4d4d8} .per .fila{margin-top:10px} .per .pil.n{background:#3f3f46;color:#fff} .per .pil.c{background:#e52228;color:#fff}
.grupo{display:grid;gap:14px} .grupo[hidden]{display:none} .grupo>h3{display:flex;flex-wrap:wrap;gap:10px;align-items:baseline} .grupo>h3 span{font:600 .9rem var(--txt);color:var(--mudo)}
/* — Maqueta del CRM: colores fijos de la app — */
.crm,.tel{--k-b:#f7f7f5;--k-s:#fff;--k-t:#18181b;--k-m:#71717a;--k-l:#e7e5e4}
.crm{display:grid;grid-template-columns:104px 1fr;background:#141414;border-radius:14px;overflow:hidden;border:1px solid var(--linea);font:500 11px/1.35 var(--txt);color:var(--k-t);min-width:0}
.crm b,.tel b{font-weight:700}
.crm-s{padding:10px 8px;display:grid;gap:3px;align-content:start;color:#d4d4d8} .crm-l{font:900 italic 13px var(--tit);color:#fff;padding:2px 6px 8px}
.crm-s span{padding:5px 7px;border-radius:7px;display:flex;justify-content:space-between;gap:4px;align-items:center} .crm-s span.on{background:#e52228;color:#fff;font-weight:700}
.crm-s i{font:700 8px var(--tit);background:#16a34a;color:#fff;border-radius:99px;padding:1px 5px} .crm-s hr{border:0;border-top:1px solid #2b2b30;margin:4px 0;width:100%}
.crm-s em{font-style:normal;margin-top:6px;border:1px solid #16a34a;color:#6fd08c;border-radius:7px;padding:4px 6px;text-align:center}
.crm-m{position:relative;display:grid;grid-template-rows:auto 1fr;min-width:0} .crm-t{display:flex;gap:8px;align-items:center;padding:7px 12px;color:#d4d4d8;font-size:10px} .crm-t b{color:#ff5a5f;font-family:var(--tit)} .crm-t .kp{margin-left:auto}
.crm-c{background:var(--k-b);border-radius:12px 0 0 0;padding:14px;display:grid;gap:10px;align-content:start;min-height:260px}
.crm.libre{grid-template-columns:1fr;background:var(--k-b)} .crm.libre .crm-c{border-radius:0;min-height:240px} .crm.libre.osc,.crm.libre.osc .crm-c{background:#141414}
.centro{align-content:center}
.kc{background:var(--k-s);border:1px solid var(--k-l);border-radius:11px;padding:11px;display:grid;gap:7px;align-content:start;min-width:0} .crm small,.tel small{color:var(--k-m);display:block}
.kc.panel{border-color:#e52228;box-shadow:0 8px 22px rgba(0,0,0,.14)} .kt{font:800 13px var(--tit)!important}
.kr{display:flex;gap:8px;align-items:center;justify-content:space-between;min-width:0} .kr.izq{justify-content:flex-start} .kr>span:first-child{min-width:0}
.kg{display:grid;grid-template-columns:1fr 1fr;gap:8px} .kg3{display:grid;grid-template-columns:repeat(3,1fr);gap:5px} .kg div b{font:800 13px var(--tit)}
.kb{display:block;text-align:center;background:#e52228;color:#fff;border-radius:8px;padding:7px 8px;font:700 10.5px var(--tit)}
.kb.g{background:var(--k-s);color:var(--k-t);border:1px solid var(--k-l)} .kb.t{background:transparent;color:var(--k-m)} .kb.v{background:#e2f4e6;color:#157a3a}
.kp{font:700 9.5px var(--tit);padding:3px 7px;border-radius:99px;background:#f1f1ef;color:#3f3f46;white-space:nowrap;width:fit-content}
.kp.ok{background:#e2f4e6;color:#157a3a} .kp.av{background:#fdf0d5;color:#a65a05} .kp.r{background:#fdecec;color:#b9161c} .kp.az{background:#e3effd;color:#1d5fd1}
.kf{display:block;border:1px solid #a8a29e;border-radius:8px;padding:7px 8px;color:var(--k-m);background:var(--k-s)}
.kbar{display:grid;gap:3px} .kbar small{display:flex!important;justify-content:space-between} .kbar small b{color:var(--k-t)} .kbar i{display:block;height:6px;border-radius:6px;background:#ecebe8;overflow:hidden} .kbar u{display:block;height:100%;background:#e52228}
.kpasos{display:grid;gap:5px} .kpasos span{display:flex;gap:7px;align-items:center} .kpasos i{font:800 9px var(--tit);width:17px;height:17px;border-radius:50%;background:#18181b;color:#fff;display:grid;place-items:center;flex:none}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:7px} .kpis b{font:800 13px var(--tit)}
.dos-col{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:center} .dos-col.arriba{align-items:start} .dos-col.lado{grid-template-columns:.8fr 1.2fr;align-items:start}
.tenue{display:grid;gap:7px;opacity:.5} .c{text-align:center;justify-items:center;display:grid;gap:4px}
.bur{display:block;background:#fdecec;border-radius:10px;padding:7px 9px;margin-left:auto;max-width:92%} .bur.in{background:var(--k-s);border:1px solid var(--k-l);margin:0} .bur.ia{background:#e3effd;color:#1d5fd1}
.prev{border:1px dashed #e52228;border-radius:9px;padding:8px;display:grid;gap:2px}
.vids{display:grid;grid-template-columns:1fr 1fr;gap:6px} .vids span{background:#18181b;color:#fff;border-radius:8px;padding:18px 6px 6px;font-size:9.5px;position:relative} .vids span::before{content:"▶";position:absolute;top:4px;left:7px;font-size:9px}
.modal{position:absolute;inset:0;background:rgba(10,10,10,.55);display:grid;place-items:center;padding:12px}
.modal-c{background:#fff;border-radius:14px;padding:12px;display:grid;gap:6px;justify-items:stretch;text-align:center;width:min(220px,100%)} .modal-c .rz{justify-self:center}
.precio{font:900 20px var(--tit)!important} .precio small{display:inline!important;font:600 10px var(--txt)}
.tel{margin:0;width:206px;flex:none;border-radius:28px;background:#18181b;padding:7px;border:1px solid var(--linea)}
.tel-in{background:var(--k-b);color:var(--k-t);border-radius:21px;overflow:hidden;display:grid;grid-template-rows:auto 1fr auto;min-height:340px;font:500 11px/1.35 var(--txt)}
.tel-h{background:#141414;color:#d4d4d8;padding:8px 12px;display:flex;justify-content:space-between;font-size:10px} .tel-h b{color:#ff5a5f;font-family:var(--tit)}
.tel-c{padding:11px;display:grid;gap:7px;align-content:start}
.tel-b{background:#141414;color:#a1a1aa;display:grid;grid-template-columns:repeat(5,1fr);text-align:center;font-size:8.5px;padding:8px 2px} .tel-b .on{color:#ff5a5f;font-weight:700}
@media (max-width:760px){ .heroe-in{grid-template-columns:1fr} .heroe .rz{width:170px!important;justify-self:center} .heroe-t{padding-bottom:6px} .paso-c{grid-template-columns:1fr} .tel{width:100%;max-width:250px} .mod-h .rz{width:64px!important} main{gap:48px}
  .crm{grid-template-columns:1fr} .crm-s{display:none} .crm-c{border-radius:0} .kpis{grid-template-columns:1fr 1fr} .dos-col,.dos-col.lado{grid-template-columns:1fr} .tenue{display:none} .per{grid-template-columns:1fr;padding:18px} .per .rz{width:120px!important} }
@media (prefers-reduced-motion:reduce){ html{scroll-behavior:auto} }
`;

const pilEstado = (s) => `<span class="pil ${s === "Ya existe" ? "y" : s === "Se construye" ? "c" : "a"}">${e(s)}</span>`;
const lista = (a) => `<ul>${a.map((x) => `<li>${e(x)}</li>`).join("")}</ul>`;
const cabeza = (titulo, busca) => `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(titulo)}</title>
<meta name="claude:search" content="${e(busca)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Montserrat:wght@700;800;900&display=swap" rel="stylesheet">
<style>${CSS}${CSS_POSES()}</style></head><body>`;
const heroe = (ceja, titulo, texto, p, cifras) => `<header class="heroe"><div class="heroe-in"><div class="heroe-t">
<img class="logo" alt="Redzilla" src="${marca("logo-horizontal-white.png")}">
<div class="ceja" style="color:#ffd9d9">${e(ceja)}</div><h1>${e(titulo)}</h1><p>${e(texto)}</p>
<div class="cifras">${cifras.map((c) => `<span>${e(c)}</span>`).join("")}</div></div>${redzy(p, 300)}</div></header>`;
const PIE = `<footer class="pie">Redzilla · Problemas para tu competencia · Etapa 01, plan Básico</footer>`;

// ───────────────────────── Página 1: PRD
function prdHtml() {
  const nav = [["plan", "El plan"], ["recorrido", "Recorrido"], ["arm", "Cómo trabaja Redzy"], ["modulos", "Módulos"], ["mascota", "Redzy"], ["celular", "Celular"], ["fuera", "Fuera de alcance"], ["decisiones", "Decisiones"]];
  const incluye = [
    ["Vender solos", "Registro propio, prueba de 5 días, cobro recurrente con Bold y bloqueo automático.", "Se construye"],
    ["Conectar", "Un número de WhatsApp con el asistente de Meta, conservando la app del teléfono.", "Se construye"],
    ["Acompañar", "Bienvenida y tour con Redzy, primeros pasos, videos, tutorial y WhatsApp de asistencia.", "Se construye"],
    ["Atender", "Bandeja completa, contactos, embudo y seguimientos.", "Ya existe"],
    ["Enviar y automatizar", "Plantillas, difusiones y flujos; se suman secuencias y preguntas con botones.", "Existe y se amplía"],
    ["Redzy", "La IA atiende los chats y Redzy, la mascota, hace las tareas manuales cuando se le piden.", "Existe y se amplía"],
    ["Medir y controlar", "Informes básicos y auditoría de quién hizo qué.", "Existe y se amplía"],
    ["Celular", "App instalable, avisos al teléfono y todo usable con una mano.", "Existe y se amplía"],
  ];
  const vista = (m) => {
    const hoy = (HOY[m.id] || []).map((k) => `<figure><figcaption>Así se ve hoy</figcaption>${foto(k)}</figure>`).join("");
    const prop = PROPUESTA[m.id] ? `<figure><figcaption><b>Así quedará</b> · propuesta</figcaption>${PROPUESTA[m.id]()}</figure>` : "";
    return hoy || prop ? `<div class="vista">${hoy}${prop}</div>` : "";
  };
  const mod = (m) => `<article class="mod" id="${m.id.toLowerCase()}"><div class="mod-h"><div><div class="id">${m.id}${m.admin ? " · PANEL DEL EQUIPO" : ""}</div><h3 style="font-size:1.35rem;margin-top:4px">${e(m.n)}</h3>
<div class="fila">${pilEstado(m.estado)}${m.tareas.map((t) => `<span class="cod">${t}</span>`).join("")}</div></div>${redzy(m.pose, 104)}</div>
<div class="mod-b"><div class="bl"><h4>Objetivo</h4><p class="obj">${e(m.obj)}</p></div>
${vista(m)}
<div class="bl"><h4>Cómo está hoy</h4><p class="hoy">${e(m.hoy)}</p></div>
<div class="bl"><h4>Casos de uso</h4><div class="casos">${D.CASOS[m.id].map((c) => `<p class="caso">${e(c)}</p>`).join("")}</div></div>
<div class="dos"><div class="bl"><h4>${m.admin ? "Qué ve el equipo" : "Qué ve el cliente"}</h4>${lista(m.ve)}</div><div class="bl"><h4>Paso a paso</h4><ol>${m.flujo.map((x) => `<li>${e(x)}</li>`).join("")}</ol></div></div>
<div class="dos"><div class="bl"><h4>Reglas</h4>${lista(m.reglas)}</div><div class="bl"><h4>Casos especiales</h4>${lista(m.borde)}</div></div>
<div class="dos"><div class="bl"><h4>Qué hacen la IA y Redzy</h4>${lista(m.redzy)}</div><div class="cel"><h4>En celular</h4>${lista(m.movil)}</div></div>
<div class="hecha"><h4>Se da por terminado cuando</h4>${lista(m.ok)}</div></div></article>`;
  return cabeza("PRD del plan Básico de Redzy", "Documento de producto de la etapa 01 de Redzy, el plan Básico. Explica módulo por módulo cómo se ve hoy el CRM y cómo quedará, con casos de uso, reglas, casos especiales y criterios de aceptación. Página larga con la marca Redzilla, capturas reales del CRM, propuestas de pantalla y la mascota Redzy.")
    + heroe("Etapa 01 · Documento de producto", "Plan Básico de Redzy", "Qué va a tener el plan, cómo lo vive el cliente paso a paso y qué se construye en cada módulo. Actualizado el " + D.FECHA + ".", "saluda", [D.PLAN.precio, D.PLAN.prueba, D.PLAN.numero, "IA desde el primer minuto"])
    + `<nav class="nav" aria-label="Secciones"><div class="nav-in">${nav.map(([h, t]) => `<a href="#${h}">${t}</a>`).join("")}</div></nav><main>
<section id="plan"><div class="intro"><div class="ceja">1 · El plan</div><h2>Qué incluye el Básico</h2><p>El Básico cuesta ${e(D.PLAN.precio)}, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende, Redzy hace las tareas y la persona aprueba.</p></div>
<div class="rej">${incluye.map(([t, d, s]) => `<div class="tar"><h3>${e(t)}</h3><p>${e(d)}</p>${pilEstado(s)}</div>`).join("")}</div>
<div class="tabla"><table><thead><tr><th>Límite</th><th>Plan Básico</th><th>Estado</th></tr></thead><tbody>
<tr><td>Números de WhatsApp</td><td>1</td><td>Definido</td></tr><tr><td>Personas del equipo</td><td>3</td><td>Por confirmar</td></tr><tr><td>Contactos activos al mes</td><td>5.000</td><td>Por confirmar</td></tr><tr><td>IA incluida</td><td>IA de arranque con tope diario; llave propia sin tope de Redzy</td><td>400 al día</td></tr></tbody></table></div></section>

<section id="recorrido"><div class="intro"><div class="ceja">2 · El recorrido</div><h2>Del registro al pago, en nueve pasos</h2><p>Así vive el cliente sus primeros cinco días, visto en su celular. Las pantallas son propuestas dibujadas con el aspecto de la app.</p></div>
<div class="linea">${D.RECORRIDO.map((p, i) => `<div class="paso"><div class="num">${i + 1}</div><div class="paso-c"><div class="paso-t"><h3>${e(p.t)}</h3><p>${e(p.d)}</p><a class="cod" href="#${p.mod.toLowerCase()}" style="width:fit-content">Ver módulo ${p.mod}</a></div>${MOVIL[p.mock]()}</div></div>`).join("")}</div></section>

<section id="arm"><div class="intro"><div class="ceja">3 · Comportamiento ARM</div><h2>Cómo trabaja Redzy</h2><p>En Redzy cada cosa se puede hacer de tres formas: la IA la hace sola, Redzy la hace cuando se le pide, o la persona la hace a mano. La persona siempre puede ver, corregir y deshacer.</p></div>
<div class="tabla"><table><thead><tr><th>Módulo</th><th>La IA lo hace sola</th><th>Redzy lo hace cuando se le pide</th><th>La persona aprueba</th></tr></thead><tbody>${D.ARM.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<div class="rej">${[["Redzy es la mascota y el asistente", "Una sola cara, un solo nombre y un lugar fijo en la app."], ["No crea funciones nuevas", "Ejecuta lo que la plataforma ya permite hacer a mano, con los permisos de quien se lo pide."], ["Propone y espera el «sí»", "Muestra lo que hará y a cuántos afecta. Nada que envíe mensajes sale sin aprobación."], ["Deja rastro y se deshace", "Cada acción queda en la auditoría y lo reversible tiene botón de deshacer."], ["La IA se gana la confianza", "Empieza en modo entrenamiento y se suelta sola tras 30 respuestas revisadas y 90 % de acierto."], ["Nunca finge", "Si la IA no está disponible, el chat queda para la persona con un aviso."]].map(([t, d]) => `<div class="tar"><h3>${e(t)}</h3><p>${e(d)}</p></div>`).join("")}</div></section>

<section id="modulos"><div class="intro"><div class="ceja">4 · Módulo por módulo</div><h2>Qué se va a tener y qué se va a hacer</h2><p>Cada módulo muestra cómo se ve hoy en el CRM y cómo quedará, y explica su objetivo, los casos de uso, el paso a paso, las reglas, los casos especiales, cómo debe verse en celular y cuándo se da por terminado. Los códigos son las tareas del documento de Tareas.</p></div>
<div class="tabla"><table><thead><tr><th>Módulo</th><th>Estado</th><th>Tareas</th></tr></thead><tbody>${D.MODULOS.map((m) => `<tr><td><a href="#${m.id.toLowerCase()}">${m.id} · ${e(m.n)}</a></td><td>${pilEstado(m.estado)}</td><td>${m.tareas.join(", ")}</td></tr>`).join("")}</tbody></table></div>
${D.MODULOS.map(mod).join("")}</section>

<section id="mascota"><div class="intro"><div class="ceja">5 · La mascota</div><h2>Redzy: seis poses nuevas</h2><p>Redzy acompaña cada momento del cliente. Estas seis poses se generaron a partir de las imágenes oficiales de la mascota, con fondo transparente, y están guardadas junto a este documento para usarlas en la app.</p></div>
<div class="poses">${D.POSES_NUEVAS.map((p) => `<div class="pose">${redzy(p.k, 190)}<h3>${e(p.n)}</h3><p>${e(p.uso)}</p><span class="pil c">Pose nueva</span></div>`).join("")}</div>
<div class="intro"><h3>Poses que ya están en la app</h3></div>
<div class="poses">${D.POSES_EXISTENTES.map(([f, n, u]) => `<div class="pose"><img class="ya" alt="Redzy, pose ${e(n)}" src="${marca(f)}" loading="lazy"><h3>${e(n)}</h3><p>${e(u)}</p><span class="pil y">Ya existe</span></div>`).join("")}</div></section>

<section id="celular"><div class="intro"><div class="ceja">6 · Celular</div><h2>Estándar para que todo se vea bien en celular</h2><p>Las pantallas funcionan igual de bien en computador y en celular. Toda pantalla nueva o tocada en la etapa cumple esta lista antes de cerrarse.</p></div>
<ul class="lista-c h">${D.ESTANDAR_MOVIL.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>

<section id="fuera"><div class="intro"><div class="ceja">7 · Fuera de alcance</div><h2>Lo que queda para planes superiores</h2><p>Nada de lo ya construido se borra: lo que queda fuera del Básico se oculta o se limita por plan.</p></div>
<div class="rej">${D.FUERA.map((x) => `<div class="tar"><p>${e(x)}</p></div>`).join("")}</div></section>

<section id="decisiones"><div class="intro"><div class="ceja">8 · Decisiones</div><h2>Lo decidido y lo que falta decidir</h2></div>
<div class="dos"><div class="bl"><h4>Ya decidido</h4><ul class="lista-c h">${D.DECIDIDO.map((x) => `<li>${e(x)}</li>`).join("")}</ul></div><div class="bl"><h4>Pendiente</h4><ul class="lista-c">${D.PENDIENTE.map((x) => `<li>${e(x)}</li>`).join("")}</ul></div></div></section>
</main>${PIE}</body></html>`;
}

// ───────────────────────── Página 2: Tareas, por persona
function tareasHtml() {
  const tk = (t) => `<article class="tk" id="${t.id.toLowerCase()}"><div class="tk-h"><div class="fila"><span class="cod">${t.id}</span><span class="pil c">Tanda ${t.n}</span><span class="pil ${t.w === "A" ? "a" : t.w === "T" ? "z" : "y"}">${DONDE[t.w]}</span>${t.tipo === "arreglo" ? `<span class="pil n">Arreglo</span>` : ""}${t.hecha ? `<span class="pil y">✔ Terminada</span>` : ""}</div><h3>${e(t.t)}</h3></div>
<div class="tk-b"><div class="bl"><h4>Qué se construye</h4>${lista(t.q)}</div>
<div class="hecha"><h4>Se da por hecha cuando</h4><p>${e(t.ok)}</p></div>
<div class="cel"><h4>En celular</h4><p>${e(t.m)}</p></div>
${t.nota ? `<div class="ojo"><b>Ojo:</b> ${e(t.nota)}</div>` : ""}
<div class="fila" style="font-size:.9rem;color:var(--mudo)"><span>Módulo ${t.mod} · ${e(D.MODULOS.find((m) => m.id === t.mod).n)}</span>${t.dep.length ? `<span>· Depende de</span>${t.dep.map((d) => `<a class="cod" href="#${d.toLowerCase()}">${d}</a>`).join("")}` : `<span>· Sin dependencias</span>`}</div></div></article>`;
  const persona = (p) => {
    const mias = D.TAREAS.filter((t) => t.p === p);
    const mods = D.MODULOS.filter((m) => mias.some((t) => t.mod === m.id));
    const a = mias.filter((t) => t.tipo !== "arreglo").length, b = mias.length - a;
    return `<section id="${ancla(p)}"><div class="per">${redzy(POSE_PERSONA[p], 170)}<div><div class="ceja" style="color:#ff8a8e">Frente de trabajo</div><h2>${e(p)}</h2><p>${e(D.PERSONAS[p])}</p><div class="fila"><span class="pil c">${a} tareas</span><span class="pil n">${b} arreglos</span></div></div></div>
<div class="bl"><h4>Módulos que toca</h4><div class="fila">${mods.map((m) => `<span class="pil n">${m.id} · ${e(m.n)}</span>`).join("")}</div></div>
<div class="bl"><h4>Para qué sirve su trabajo</h4><div class="casos">${mods.slice(0, 4).map((m) => `<p class="caso">${e(D.CASOS[m.id][0])}</p>`).join("")}</div></div>
${D.TANDAS.map((td) => { const l = mias.filter((t) => t.n === td.n); return l.length ? `<div class="grupo" data-n="${td.n}"><h3>Tanda ${td.n} <span>${e(td.nombre)} · ${l.length} ${l.length === 1 ? "entrega" : "entregas"}</span></h3><div class="rej" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">${l.map(tk).join("")}</div></div>` : ""; }).join("")}</section>`;
  };
  return cabeza("Tareas de la etapa 01 de Redzy", "Reparto de tareas de la etapa 01 de Redzy, el plan Básico, separado por persona. Cada persona tiene su frente, sus módulos y sus tarjetas de tarea: qué se construye, cuándo se da por hecha, cómo debe verse en celular y de qué depende. Página con la marca Redzilla y la mascota Redzy.")
    + heroe("Etapa 01 · Reparto del trabajo", "Tareas del plan Básico", "Una sección por persona, con su frente, sus módulos y sus tareas. Cada tarea dice qué se construye, cuándo se da por hecha y cómo debe verse en celular. Actualizado el " + D.FECHA + ".", "trabaja", [TAREAS_SOLO.length + " tareas", ARREGLOS.length + " arreglos", "4 personas", "4 tandas"])
    + `<nav class="nav" aria-label="Secciones"><div class="nav-in"><a href="#orden">Orden</a>${Object.keys(D.PERSONAS).map((p) => `<a href="#${ancla(p)}">${e(p)}</a>`).join("")}<a href="#celular">Estándar de celular</a></div></nav><main>
<section id="orden"><div class="intro"><div class="ceja">El orden</div><h2>Cuatro tandas</h2><p>La primera deja a Redzy cobrando solo y con IA real. Dentro de cada tanda, cada persona avanza su frente sin pisar el de otra.</p></div>
<div class="tandas">${D.TANDAS.map((t) => `<div class="tar tanda"><div class="n">${t.n}</div><h3>${e(t.nombre)}</h3><p>${e(t.deja)}</p><p style="color:var(--mudo);font-size:.9rem">${D.TAREAS.filter((x) => x.n === t.n).map((x) => x.id).join(" · ")}</p></div>`).join("")}</div>
<div class="rej">${Object.keys(D.PERSONAS).map((p) => { const m = D.TAREAS.filter((t) => t.p === p); return `<a class="tar" href="#${ancla(p)}" style="text-decoration:none;color:inherit;justify-items:center;text-align:center">${redzy(POSE_PERSONA[p], 120)}<h3>${e(p)}</h3><p>${e(D.PERSONAS[p])}</p><span class="pil c">${m.length} entregas</span></a>`; }).join("")}</div>
<div class="tar"><h3>Dependencias que mandan</h3><ul><li>B0 se envía primero: la respuesta depende de Meta, y sin ella no se publican ni B1 ni A9.</li><li>A3 necesita A1 y A2; A4 y A6 necesitan A3.</li><li>C2 necesita B1 para marcar «conecta tu WhatsApp».</li><li>D2 va junto con D1; G2 necesita D2.</li><li>D5 queda lista antes de abrir el registro.</li><li>C5 necesita B1 para el tutorial y A7 para cargar los videos.</li></ul></div>
<div class="filtros" role="group" aria-label="Ver solo una tanda"><button type="button" data-v="" aria-pressed="true">Todas las tandas</button>${D.TANDAS.map((t) => `<button type="button" data-v="${t.n}" aria-pressed="false">Solo tanda ${t.n}</button>`).join("")}</div></section>
${Object.keys(D.PERSONAS).map(persona).join("")}
<section id="celular"><div class="intro"><div class="ceja">Celular</div><h2>Estándar que cumple cada tarea</h2><p>Además de su punto propio de «En celular», toda tarea cumple esta lista. Va en la descripción del PR con sus capturas a 375 px y a 1366 px.</p></div>
<ul class="lista-c">${D.ESTANDAR_MOVIL.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>
</main>${PIE}
<script>
(function(){var n="";var bs=[].slice.call(document.querySelectorAll(".filtros button"));
function pinta(){document.querySelectorAll(".grupo").forEach(function(g){g.hidden=!!n&&g.dataset.n!==n;});bs.forEach(function(b){b.setAttribute("aria-pressed",b.dataset.v===n?"true":"false");});}
bs.forEach(function(b){b.addEventListener("click",function(){n=b.dataset.v;pinta();});});
// Un enlace a una tarea de otra tanda quita el filtro para que se vea.
window.addEventListener("hashchange",function(){var t=document.getElementById(location.hash.slice(1));var g=t&&t.closest(".grupo");if(g&&g.hidden){n="";pinta();t.scrollIntoView();}});
})();
</script></body></html>`;
}

// ───────────────────────── Markdown para el repositorio
const ml = (a) => a.map((x) => "- " + x).join("\n");
function prdMd() {
  const m = (x) => `### ${x.id} · ${x.n}\n\n**Estado:** ${x.estado} · **Tareas:** ${x.tareas.join(", ")}\n\n**Objetivo.** ${x.obj}\n\n**Cómo está hoy.** ${x.hoy}\n${(HOY[x.id] || []).map((k) => `\n![Pantalla actual: ${k}](etapa-01/crm/${k}.jpg)\n`).join("")}\n**Casos de uso**\n\n${ml(D.CASOS[x.id])}\n\n**${x.admin ? "Qué ve el equipo" : "Qué ve el cliente"}**\n\n${ml(x.ve)}\n\n**Paso a paso**\n\n${x.flujo.map((f, i) => i + 1 + ". " + f).join("\n")}\n\n**Reglas**\n\n${ml(x.reglas)}\n\n**Casos especiales**\n\n${ml(x.borde)}\n\n**Qué hacen la IA y Redzy**\n\n${ml(x.redzy)}\n\n**En celular**\n\n${ml(x.movil)}\n\n**Se da por terminado cuando**\n\n${ml(x.ok)}\n`;
  return `# PRD · Etapa 01 · Plan Básico de Redzy

Actualizado el ${D.FECHA}. Versión visual, con las propuestas de pantalla: [etapa-01/prd.html](etapa-01/prd.html). Reparto del trabajo: [Tareas](etapa-01-tareas.md).

> Este archivo se genera desde \`etapa-01/datos.mjs\`. Para cambiarlo, editar ese archivo y correr \`node 02-DOCS/wiki/producto/etapa-01/generar.mjs\`.

El Básico cuesta ${D.PLAN.precio}, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende, Redzy hace las tareas y la persona aprueba.

## 1. El plan

| Límite | Plan Básico | Estado |
| --- | --- | --- |
| Números de WhatsApp | 1 | Definido |
| Personas del equipo | 3 | Por confirmar |
| Contactos activos al mes | 5.000 | Por confirmar |
| IA incluida | IA de arranque con tope diario; llave propia sin tope de Redzy | 400 al día |

## 2. El recorrido del cliente

${D.RECORRIDO.map((p, i) => `${i + 1}. **${p.t}.** ${p.d} (${p.mod})`).join("\n")}

## 3. Comportamiento ARM

En Redzy cada cosa se puede hacer de tres formas: la IA la hace sola, Redzy la hace cuando se le pide, o la persona la hace a mano. La persona siempre puede ver, corregir y deshacer.

| Módulo | La IA lo hace sola | Redzy lo hace cuando se le pide | La persona aprueba |
| --- | --- | --- | --- |
${D.ARM.map((r) => "| " + r.join(" | ") + " |").join("\n")}

- Redzy es la mascota y el asistente: una sola cara, un solo nombre y un lugar fijo en la app.
- Redzy no crea funciones nuevas: ejecuta lo que la plataforma ya permite hacer a mano, con los permisos de quien se lo pide.
- Redzy propone, muestra lo que hará, la persona aprueba, queda en la auditoría y se puede deshacer.
- Nada que envíe mensajes a clientes sale sin un «sí» de la persona.
- La IA que atiende se suelta sola tras 30 respuestas revisadas y 90 % de acierto.
- Si la IA no está disponible, el chat queda para la persona con un aviso; nunca responde una IA de prueba.

## 4. Módulo por módulo

| Módulo | Estado | Tareas |
| --- | --- | --- |
${D.MODULOS.map((x) => `| ${x.id} · ${x.n} | ${x.estado} | ${x.tareas.join(", ")} |`).join("\n")}

${D.MODULOS.map(m).join("\n")}
## 5. Redzy: seis poses nuevas

Generadas a partir de las imágenes oficiales de la mascota, con fondo transparente. Están en \`etapa-01/redzy/\`.

| Pose | Dónde se usa | Imagen |
| --- | --- | --- |
${D.POSES_NUEVAS.map((p) => `| ${p.n} | ${p.uso} | ![Redzy ${p.k}](etapa-01/redzy/${p.k}.webp) |`).join("\n")}

## 6. Estándar de celular

${ml(D.ESTANDAR_MOVIL)}

## 7. Fuera de alcance

Nada de lo ya construido se borra: lo que queda fuera del Básico se oculta o se limita por plan.

${ml(D.FUERA)}

## 8. Decisiones

**Ya decidido**

${ml(D.DECIDIDO)}

**Pendiente**

${D.PENDIENTE.map((x) => "- [ ] " + x).join("\n")}
`;
}
function tareasMd() {
  const t = (x) => `#### ${x.id} · ${x.t}\n\n${x.hecha ? "**✔ Terminada** · " : ""}**${x.tipo === "arreglo" ? "Arreglo" : "Tarea"}** · ${DONDE[x.w]} · Módulo ${x.mod} · ${x.dep.length ? "Depende de " + x.dep.join(", ") : "Sin dependencias"}\n\n**Qué se construye**\n\n${ml(x.q)}\n\n**Se da por hecha cuando:** ${x.ok}\n\n**En celular:** ${x.m}\n${x.nota ? "\n**Ojo:** " + x.nota + "\n" : ""}`;
  const per = (p) => { const mias = D.TAREAS.filter((x) => x.p === p); const mods = D.MODULOS.filter((m) => mias.some((x) => x.mod === m.id));
    return `## ${p}\n\n**Frente:** ${D.PERSONAS[p]}\n\n**Módulos que toca:** ${mods.map((m) => m.id + " " + m.n).join(" · ")}\n\n${D.TANDAS.map((td) => { const l = mias.filter((x) => x.n === td.n); return l.length ? `### ${p} · Tanda ${td.n}: ${td.nombre}\n\n${l.map(t).join("\n")}` : ""; }).filter(Boolean).join("\n")}`; };
  return `# Tareas · Etapa 01 · Plan Básico de Redzy

Actualizado el ${D.FECHA}. Versión visual, por persona: [etapa-01/tareas.html](etapa-01/tareas.html). Qué se construye y por qué: [PRD](etapa-01-prd.md).

> Este archivo se genera desde \`etapa-01/datos.mjs\`. Para cambiarlo, editar ese archivo y correr \`node 02-DOCS/wiki/producto/etapa-01/generar.mjs\`.

Son ${TAREAS_SOLO.length} tareas y ${ARREGLOS.length} arreglos. Cada una es un PR hacia \`desarrollo\` y se da por hecha solo cuando cumple su criterio, probada en computador y en celular.

## Orden

| Tanda | Qué deja funcionando | Tareas |
| --- | --- | --- |
${D.TANDAS.map((x) => `| ${x.n}. ${x.nombre} | ${x.deja} | ${D.TAREAS.filter((y) => y.n === x.n).map((y) => y.id).join(", ")} |`).join("\n")}

- B0 se envía primero: la respuesta depende de Meta, y sin ella no se publican ni B1 ni A9.
- A3 necesita A1 y A2; A4 y A6 necesitan A3.
- C2 necesita B1 para marcar «conecta tu WhatsApp».
- D2 va junto con D1; G2 necesita D2.
- D5 queda lista antes de abrir el registro.
- C5 necesita B1 para el tutorial y A7 para cargar los videos.

## Quién lleva qué

| Persona | Frente | Tareas | Arreglos | Total |
| --- | --- | --- | --- | --- |
${Object.entries(D.PERSONAS).map(([p, f]) => { const a = TAREAS_SOLO.filter((x) => x.p === p).length, b = ARREGLOS.filter((x) => x.p === p).length; return `| ${p} | ${f} | ${a} | ${b} | ${a + b} |`; }).join("\n")}

## Estándar de celular que cumple cada tarea

${ml(D.ESTANDAR_MOVIL)}

${Object.keys(D.PERSONAS).map(per).join("\n")}`;
}

// ───────────────────────── Comprobaciones y escritura
const ids = new Set(D.TAREAS.map((t) => t.id));
for (const t of D.TAREAS) for (const d of t.dep) if (!ids.has(d)) throw new Error(t.id + " depende de una tarea que no existe: " + d);
for (const m of D.MODULOS) { for (const x of m.tareas) if (!ids.has(x)) throw new Error(m.id + " nombra una tarea que no existe: " + x); if (!D.CASOS[m.id]) throw new Error(m.id + " no tiene casos de uso"); }
for (const t of D.TAREAS) if (!D.MODULOS.find((m) => m.id === t.mod && m.tareas.includes(t.id))) throw new Error(t.id + " no aparece en su módulo " + t.mod);
if (SALIDA) {
  fs.mkdirSync(path.join(SALIDA, "prd"), { recursive: true });
  fs.mkdirSync(path.join(SALIDA, "tareas"), { recursive: true });
  fs.writeFileSync(path.join(SALIDA, "prd/index.html"), prdHtml());
  fs.writeFileSync(path.join(SALIDA, "tareas/index.html"), tareasHtml());
} else {
  fs.writeFileSync(path.join(AQUI, "prd.html"), prdHtml());
  fs.writeFileSync(path.join(AQUI, "tareas.html"), tareasHtml());
  fs.writeFileSync(path.join(AQUI, "../etapa-01-prd.md"), prdMd());
  fs.writeFileSync(path.join(AQUI, "../etapa-01-tareas.md"), tareasMd());
}
console.log("Tareas:", TAREAS_SOLO.length, "· Arreglos:", ARREGLOS.length, "· Módulos:", D.MODULOS.length, SALIDA ? "· páginas sueltas" : "· repositorio");
