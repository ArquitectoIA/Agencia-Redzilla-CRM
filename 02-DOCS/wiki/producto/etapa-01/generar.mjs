// Genera las páginas y los Markdown de la etapa 01 a partir de datos.mjs.
// Uso: node 02-DOCS/wiki/producto/etapa-01/generar.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as D from "./datos.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../../../..");
const MARCA = path.join(RAIZ, "frontend/public/brand");
const e = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// En el repositorio las imágenes se enlazan; para publicar la página suelta (PUBLICAR=carpeta) van incrustadas.
const SALIDA = process.env.PUBLICAR ? path.resolve(process.env.PUBLICAR) : null;
const img = (f) => {
  if (!SALIDA) return "../../../../frontend/public/brand/" + f;
  const ext = f.split(".").pop();
  const mime = ext === "jpg" ? "image/jpeg" : "image/" + ext;
  return "data:" + mime + ";base64," + fs.readFileSync(path.join(MARCA, f)).toString("base64");
};
const DONDE = { P: "Plataforma", A: "Administrador", T: "Trámite" };
const tarea = (id) => D.TAREAS.find((t) => t.id === id);
const TAREAS_SOLO = D.TAREAS.filter((t) => t.tipo !== "arreglo");
const ARREGLOS = D.TAREAS.filter((t) => t.tipo === "arreglo");

// ───────────────────────── Redzy en vector: bocetos de poses nuevas
function redzy(pose, size = 150) {
  const R = "#e52228", C = "#fbe9dc", T = "#18181b", W = "#ffffff", V = "#16a34a";
  const brazo = (d) => `<path d="${d}" fill="none" stroke="${R}" stroke-width="17" stroke-linecap="round"/>`;
  const ojos = pose === "celebra"
    ? `<path d="M84 92q8-12 16 0M118 92q8-12 16 0" fill="none" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`
    : `<rect x="87" y="72" width="11" height="27" rx="5.5" fill="${W}"/><rect x="121" y="72" width="11" height="27" rx="5.5" fill="${W}"/>`;
  const boca = pose === "celebra" || pose === "saluda"
    ? `<path d="M92 108q18 20 36 0z" fill="${W}"/>`
    : `<path d="M93 110q17 13 34 0" fill="none" stroke="${W}" stroke-width="5" stroke-linecap="round"/>`;
  let extra = "", brazos = "";
  if (pose === "saluda") {
    brazos = brazo("M158 126q32-8 36-48") + brazo("M56 134q-18 14-16 36");
    extra = `<path d="M204 62l10-8M208 78h12M196 50l4-12" stroke="${R}" stroke-width="4" stroke-linecap="round"/>`
      + `<circle cx="40" cy="52" r="24" fill="${R}"/><path d="M52 70l14 12-4-18z" fill="${R}"/><text x="40" y="61" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-weight="900" font-size="24" fill="${W}">IA</text>`;
  } else if (pose === "guia") {
    brazos = brazo("M158 122h44") + brazo("M56 138q-20 4-14 30");
    extra = `<circle cx="216" cy="122" r="6" fill="${R}"/><circle cx="216" cy="122" r="15" fill="none" stroke="${R}" stroke-width="3" stroke-dasharray="5 6"/>`
      + `<rect x="6" y="20" width="62" height="40" rx="10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M18 34h38M18 46h24" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`;
  } else if (pose === "ensena") {
    brazos = brazo("M158 130q22 4 30-18") + brazo("M56 134q-18 14-16 36");
    extra = `<rect x="168" y="44" width="62" height="46" rx="9" fill="${T}"/><path d="M192 56v22l18-11z" fill="${W}"/><rect x="176" y="96" width="46" height="5" rx="2.5" fill="currentColor" opacity=".35"/>`;
  } else if (pose === "soporte") {
    brazos = brazo("M158 134q26 6 28 34") + brazo("M56 130q-24-6-30-34");
    extra = `<path d="M54 86a56 56 0 0 1 112 0" fill="none" stroke="${T}" stroke-width="7" stroke-linecap="round"/>`
      + `<rect x="44" y="78" width="17" height="30" rx="8" fill="${T}"/><rect x="159" y="78" width="17" height="30" rx="8" fill="${T}"/>`
      + `<path d="M52 108q2 26 36 24" fill="none" stroke="${T}" stroke-width="5" stroke-linecap="round"/><circle cx="90" cy="132" r="6" fill="${T}"/>`
      + `<rect x="2" y="30" width="56" height="42" rx="14" fill="${V}"/><path d="M20 70l-6 16 20-14z" fill="${V}"/><path d="M17 51l9 9 17-18" fill="none" stroke="${W}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (pose === "celebra") {
    brazos = brazo("M158 122q30-14 28-52") + brazo("M56 122q-30-14-28-52");
    extra = `<circle cx="20" cy="40" r="6" fill="${V}"/><rect x="196" y="30" width="12" height="12" rx="3" fill="${V}" transform="rotate(20 202 36)"/><circle cx="212" cy="96" r="5" fill="${T}"/>`
      + `<rect x="6" y="100" width="10" height="10" rx="2" fill="${R}" transform="rotate(-18 11 105)"/><path d="M104 8v14M72 14l6 12M138 12l-6 12" stroke="${R}" stroke-width="4" stroke-linecap="round"/>`;
  }
  return `<svg class="rz" viewBox="0 0 232 214" width="${size}" role="img" aria-label="Redzy ${e(pose)}">`
    + `<path d="M152 176q48 8 56-36-22 22-52 10z" fill="${R}"/>`
    + `<path d="M58 70l-28-10 18 28zM52 104l-30 2 26 18zM54 140l-28 10 28 12zM84 40l6-28 17 24zM116 36l15-26 10 28z" fill="${R}" stroke="${R}" stroke-width="5" stroke-linejoin="round"/>`
    + `<rect x="50" y="34" width="112" height="162" rx="52" fill="${R}"/>`
    + `<ellipse cx="108" cy="154" rx="35" ry="34" fill="${C}"/>`
    + `<rect x="66" y="188" width="32" height="17" rx="8.5" fill="${R}"/><rect x="118" y="188" width="32" height="17" rx="8.5" fill="${R}"/>`
    + ojos + boca + brazos + extra + `</svg>`;
}

// ───────────────────────── Maquetas de pantalla (ilustran, no son el diseño final)
const tel = (titulo, cuerpo) => `<figure class="tel"><div class="tel-in"><div class="tel-h">${e(titulo)}</div>${cuerpo}</div></figure>`;
const btn = (t, c = "") => `<span class="mb ${c}">${e(t)}</span>`;
const lin = (w = 100) => `<i class="ml" style="width:${w}%"></i>`;
const MOCK = {
  registro: () => tel("Crear cuenta", `<div class="mz">${redzy("saluda", 64)}</div><label class="mf">Nombre del negocio</label><label class="mf">Correo</label><label class="mf">Contraseña</label>${btn("Crear cuenta", "p")}<small>5 días gratis, sin tarjeta*</small>`),
  bienvenida: () => tel("Bienvenida", `<div class="mz">${redzy("saluda", 86)}</div><b class="mt">Hola, soy Redzy</b><small>Te ayudo a dejar todo listo.</small>${btn("Hacer el tour", "p")}${btn("Agendar llamada gratis")}${btn("Explorar por mi cuenta", "t")}`),
  pasos: () => tel("Primeros pasos", `<div class="mbar"><i style="width:40%"></i></div><small>2 de 5 listos</small><span class="mc ok">Crear tu cuenta</span><span class="mc ok">Conocer a Redzy</span><span class="mc">Conectar WhatsApp ${btn("Conectar", "p s")}</span><span class="mc">Revisar la IA</span><span class="mc">Invitar al equipo</span>`),
  conectar: () => tel("Conectar WhatsApp", `<div class="mz">${redzy("ensena", 70)}</div>${btn("Conectar con Meta", "p")}<span class="mc">1. Inicia sesión</span><span class="mc">2. Elige tu número</span><span class="mc">3. Listo</span>${btn("Escribir a asistencia", "v")}`),
  ia: () => tel("Tu IA", `<span class="mc ok">IA incluida: activa</span><div class="mbar"><i style="width:28%"></i></div><small>28 % del tope de hoy</small><b class="mt">Modo entrenamiento</b><small>12 de 30 respuestas revisadas</small>${btn("Conectar mi propia IA")}`),
  chat: () => tel("Bandeja", `<span class="bb in">Hola, ¿qué precio tiene?</span><span class="bb ia">Con gusto. El plan cuesta…</span><span class="nota">Redzy etiquetó: Interesado</span><span class="bb in">Quiero hablar con alguien</span><span class="nota">Redzy entregó el chat a un asesor</span><span class="mesc">Escribe un mensaje</span>`),
  redzy: () => tel("Redzy", `<span class="bb out">Etiqueta como interesados a los que preguntaron por precio</span><div class="prev"><b>Voy a hacer esto</b><small>14 chats · etiqueta «Interesado»</small>${lin(90)}${lin(70)}</div>${btn("Sí, hazlo", "p")}${btn("Cancelar", "t")}<small>Queda anotado y se puede deshacer.</small>`),
  pago: () => tel("Suscripción", `<span class="mc av">Te queda 1 día de prueba</span><b class="mt">Plan Básico</b><b class="precio">$80.000 <small>al mes</small></b>${btn("Pagar con Bold", "p")}<small>Al pagar tendrás un grupo de soporte dedicado.</small>`),
  bloqueo: () => tel("Cuenta en pausa", `<div class="mz">${redzy("soporte", 76)}</div><b class="mt">Tu cuenta está en pausa</b><small>Paga y todo vuelve como estaba.</small>${btn("Pagar", "p")}${btn("Desconectar mi WhatsApp")}${btn("Escribir a asistencia", "v")}`),
};

// ───────────────────────── Estilos compartidos
const CSS = `
:root{ /* Marca Redzilla: rojo de la app, Montserrat para títulos, Inter para texto. Una columna de lectura con índice lateral en computador. */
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
img,svg{max-width:100%} .rz{height:auto;color:var(--tinta);flex:none}
:focus-visible{outline:3px solid var(--rojo);outline-offset:2px;border-radius:6px}
.heroe{background:var(--rojo);color:#fff;padding:28px 20px 34px}
.heroe-in{max-width:1120px;margin:0 auto;display:grid;gap:22px;grid-template-columns:1fr auto;align-items:center}
.heroe .logo{height:34px;width:auto;display:block;margin-bottom:22px}
.heroe p{font-size:1.08rem;max-width:60ch;margin-top:14px;color:#ffe9e9}
.heroe .rz{color:#fff;filter:drop-shadow(0 10px 0 rgba(0,0,0,.12))} .heroe .rz ellipse{fill:#fff}
.heroe .rz path[fill="#e52228"],.heroe .rz rect[fill="#e52228"],.heroe .rz circle[fill="#e52228"]{fill:#8d0d12}
.heroe .rz path[stroke="#e52228"]{stroke:#8d0d12}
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
.pil{display:inline-flex;align-items:center;gap:6px;font:700 .74rem var(--tit);padding:4px 10px;border-radius:999px;white-space:nowrap;width:fit-content}
.pil.c{background:var(--tinte);color:var(--rojo-2)} .pil.y{background:var(--ok-f);color:var(--ok)} .pil.a{background:var(--av-f);color:var(--av)} .pil.z{background:var(--azul-f);color:var(--azul)} .pil.n{background:var(--linea);color:var(--tinta)}
.tabla{overflow-x:auto;border:1px solid var(--linea);border-radius:14px;background:var(--sup)}
table{border-collapse:collapse;width:100%;min-width:620px;font-size:.94rem} th,td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--linea);vertical-align:top}
th{font:800 .76rem var(--tit);letter-spacing:.06em;text-transform:uppercase;color:var(--mudo);background:var(--papel)} tr:last-child td{border-bottom:0}
td:first-child{font-weight:700}
.linea{display:grid;gap:0}
.paso{display:grid;grid-template-columns:44px 1fr;gap:16px;padding-bottom:26px;position:relative}
.paso:not(:last-child)::before{content:"";position:absolute;left:21px;top:44px;bottom:0;width:2px;background:var(--linea)}
.paso .num{width:44px;height:44px;border-radius:50%;background:var(--rojo);color:#fff;display:grid;place-items:center;font:900 1.05rem var(--tit)}
.paso-c{display:grid;gap:22px;grid-template-columns:1fr auto;align-items:start;min-width:0;max-width:780px}
.paso-t{display:grid;gap:6px;padding-top:6px}
.tel{margin:0;width:198px;flex:none;border-radius:26px;background:var(--tinta);padding:7px}
.tel-in{background:var(--sup);color:var(--tinta);border-radius:20px;padding:12px 11px 14px;display:grid;gap:7px;font-size:.72rem;line-height:1.3;min-height:290px;align-content:start}
.tel-h{font:800 .78rem var(--tit);padding-bottom:7px;border-bottom:1px solid var(--linea)}
.mz{display:grid;place-items:center} .mt{font:800 .86rem var(--tit)} .tel small{color:var(--mudo)}
.mb{display:block;text-align:center;border:1px solid var(--linea);border-radius:10px;padding:8px 6px;font:700 .72rem var(--tit)}
.mb.p{background:var(--rojo);border-color:var(--rojo);color:#fff} .mb.t{border-color:transparent;color:var(--mudo)} .mb.v{background:var(--ok-f);border-color:transparent;color:var(--ok)} .mb.s{display:inline-block;padding:3px 8px;margin-left:auto}
.mf{display:block;border:1px solid var(--linea);border-radius:9px;padding:8px;color:var(--mudo)}
.mc{display:flex;align-items:center;gap:6px;border:1px solid var(--linea);border-radius:9px;padding:7px 8px}
.mc.ok{background:var(--ok-f);border-color:transparent;color:var(--ok);font-weight:700} .mc.ok::before{content:"✓"} .mc.av{background:var(--av-f);border-color:transparent;color:var(--av);font-weight:700}
.mbar{height:7px;border-radius:9px;background:var(--linea);overflow:hidden} .mbar i{display:block;height:100%;background:var(--rojo)}
.ml{display:block;height:6px;border-radius:6px;background:var(--linea);margin-top:5px}
.bb{display:block;padding:7px 9px;border-radius:12px;max-width:88%} .bb.in{background:var(--papel);border:1px solid var(--linea)} .bb.ia{background:var(--azul-f);color:var(--azul);margin-left:auto} .bb.out{background:var(--tinte);margin-left:auto}
.nota{display:block;text-align:center;color:var(--mudo);font-size:.66rem} .mesc{display:block;border:1px solid var(--linea);border-radius:999px;padding:7px 10px;color:var(--mudo);margin-top:auto}
.prev{border:1px dashed var(--rojo);border-radius:10px;padding:8px;display:grid;gap:2px} .precio{font:900 1.3rem var(--tit)} .precio small{font:600 .7rem var(--txt)}
.mod{background:var(--sup);border:1px solid var(--linea);border-radius:20px;overflow:hidden}
.mod-h{display:grid;grid-template-columns:1fr auto;gap:16px;align-items:center;padding:22px 22px 18px;border-bottom:1px solid var(--linea)}
.mod-h .id{font:900 .8rem var(--tit);color:var(--rojo-2);letter-spacing:.08em}
.mod-h .fila{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
.mod-b{display:grid;gap:22px;padding:22px}
.dos{display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.bl{display:grid;gap:8px;align-content:start;min-width:0}
.hoy{background:var(--papel);border-left:4px solid var(--linea);border-radius:0 12px 12px 0;padding:12px 14px;color:var(--mudo)}
.obj{font:600 1.05rem/1.45 var(--txt);max-width:70ch}
.cod{display:inline-flex;font:800 .76rem var(--tit);background:var(--tinta);color:var(--papel);border-radius:7px;padding:3px 8px;text-decoration:none}
a.cod:hover{background:var(--rojo);color:#fff}
.poses{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))}
.pose{background:var(--sup);border:1px solid var(--linea);border-radius:16px;padding:16px;display:grid;gap:8px;justify-items:center;text-align:center}
.pose img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px}
.lista-c{list-style:none;padding:0;display:grid;gap:8px} .lista-c li{display:grid;grid-template-columns:22px 1fr;gap:10px;margin:0}
.lista-c li::before{content:"";width:18px;height:18px;border:2px solid var(--linea);border-radius:5px;margin-top:3px}
.lista-c.h li::before{content:"✓";border-color:var(--ok);background:var(--ok-f);color:var(--ok);font:900 .7rem/14px var(--tit);text-align:center}
.pie{border-top:1px solid var(--linea);padding:26px 20px 40px;color:var(--mudo);font-size:.9rem;text-align:center}
.filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.filtros button{font:700 .86rem var(--tit);min-height:44px;padding:8px 14px;border-radius:999px;border:1px solid var(--linea);background:var(--sup);color:var(--tinta);cursor:pointer}
.filtros button[aria-pressed="true"]{background:var(--tinta);color:var(--papel);border-color:var(--tinta)}
.tk{background:var(--sup);border:1px solid var(--linea);border-radius:18px;display:grid;gap:0;min-width:0}
.tk[hidden]{display:none}
.tk-h{padding:18px 18px 14px;display:grid;gap:10px;border-bottom:1px solid var(--linea)}
.tk-h .fila{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.tk-b{padding:16px 18px 18px;display:grid;gap:14px}
.cel{background:var(--azul-f);color:var(--tinta);border-radius:12px;padding:12px 14px;display:grid;gap:4px}
.cel h4{color:var(--azul)} .hecha{background:var(--ok-f);border-radius:12px;padding:12px 14px;display:grid;gap:4px} .hecha h4{color:var(--ok)}
.ojo{background:var(--av-f);border-radius:12px;padding:10px 14px;color:var(--tinta);font-size:.93rem} .ojo b{color:var(--av)}
.tandas{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
.tanda .n{font:900 2.2rem var(--tit);color:var(--rojo-2);line-height:1}
.vacio{color:var(--mudo);padding:18px;text-align:center;border:1px dashed var(--linea);border-radius:14px}
@media (max-width:760px){ .heroe-in{grid-template-columns:1fr} .heroe .rz{width:120px} .paso-c{grid-template-columns:1fr} .tel{width:100%;max-width:240px} .mod-h{grid-template-columns:1fr} .mod-h .rz{display:none} main{gap:48px} }
@media (prefers-reduced-motion:reduce){ html{scroll-behavior:auto} }
`;

const pilEstado = (s) => `<span class="pil ${s === "Ya existe" ? "y" : s === "Se construye" ? "c" : "a"}">${e(s)}</span>`;
const lista = (a) => `<ul>${a.map((x) => `<li>${e(x)}</li>`).join("")}</ul>`;
const cabeza = (titulo, busca) => `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(titulo)}</title>
<meta name="claude:search" content="${e(busca)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Montserrat:wght@700;800;900&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body>`;
const heroe = (ceja, titulo, texto, pose, cifras) => `<header class="heroe"><div class="heroe-in"><div>
<img class="logo" alt="Redzilla" src="${img("logo-horizontal-white.png")}">
<div class="ceja" style="color:#ffd9d9">${e(ceja)}</div><h1>${e(titulo)}</h1><p>${e(texto)}</p>
<div class="cifras">${cifras.map((c) => `<span>${e(c)}</span>`).join("")}</div></div>${redzy(pose, 190)}</div></header>`;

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
  const mod = (m) => `<article class="mod" id="${m.id.toLowerCase()}"><div class="mod-h"><div><div class="id">${m.id}${m.admin ? " · PANEL DEL EQUIPO" : ""}</div><h3 style="font-size:1.35rem;margin-top:4px">${e(m.n)}</h3>
<div class="fila">${pilEstado(m.estado)}${m.tareas.map((t) => `<span class="cod">${t}</span>`).join("")}</div></div>${redzy(m.pose, 96)}</div>
<div class="mod-b"><div class="bl"><h4>Objetivo</h4><p class="obj">${e(m.obj)}</p></div>
<div class="bl"><h4>Cómo está hoy</h4><p class="hoy">${e(m.hoy)}</p></div>
<div class="dos"><div class="bl"><h4>${m.admin ? "Qué ve el equipo" : "Qué ve el cliente"}</h4>${lista(m.ve)}</div><div class="bl"><h4>Paso a paso</h4><ol>${m.flujo.map((x) => `<li>${e(x)}</li>`).join("")}</ol></div></div>
<div class="dos"><div class="bl"><h4>Reglas</h4>${lista(m.reglas)}</div><div class="bl"><h4>Casos especiales</h4>${lista(m.borde)}</div></div>
<div class="dos"><div class="bl"><h4>Qué hacen la IA y Redzy</h4>${lista(m.redzy)}</div><div class="cel"><h4>En celular</h4>${lista(m.movil)}</div></div>
<div class="hecha"><h4>Se da por terminado cuando</h4>${lista(m.ok)}</div></div></article>`;
  return cabeza("PRD del plan Básico de Redzy", "Documento de producto de la etapa 01 de Redzy, el plan Básico. Explica módulo por módulo qué verá el cliente, cómo trabaja Redzy como asistente, las reglas, los casos especiales y los criterios de aceptación. Página larga con la marca Redzilla, maquetas de pantalla y bocetos de la mascota.")
    + heroe("Etapa 01 · Documento de producto", "Plan Básico de Redzy", "Qué va a tener el plan, cómo lo vive el cliente paso a paso y qué se construye en cada módulo. Actualizado el " + D.FECHA + ".", "saluda", [D.PLAN.precio, D.PLAN.prueba, D.PLAN.numero, "IA desde el primer minuto"])
    + `<nav class="nav" aria-label="Secciones"><div class="nav-in">${nav.map(([h, t]) => `<a href="#${h}">${t}</a>`).join("")}</div></nav><main>
<section id="plan"><div class="intro"><div class="ceja">1 · El plan</div><h2>Qué incluye el Básico</h2><p>El Básico cuesta ${e(D.PLAN.precio)}, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende, Redzy hace las tareas y la persona aprueba.</p></div>
<div class="rej">${incluye.map(([t, d, s]) => `<div class="tar"><h3>${e(t)}</h3><p>${e(d)}</p>${pilEstado(s)}</div>`).join("")}</div>
<div class="tabla"><table><thead><tr><th>Límite</th><th>Plan Básico</th><th>Estado</th></tr></thead><tbody>
<tr><td>Números de WhatsApp</td><td>1</td><td>Definido</td></tr><tr><td>Personas del equipo</td><td>3</td><td>Por confirmar</td></tr><tr><td>Contactos activos al mes</td><td>5.000</td><td>Por confirmar</td></tr><tr><td>IA incluida</td><td>IA de arranque con tope diario; llave propia sin tope de Redzy</td><td>Tope por confirmar</td></tr></tbody></table></div></section>

<section id="recorrido"><div class="intro"><div class="ceja">2 · El recorrido</div><h2>Del registro al pago, en nueve pasos</h2><p>Así vive el cliente sus primeros cinco días. Las pantallas son ilustraciones para explicar la idea, no el diseño final.</p></div>
<div class="linea">${D.RECORRIDO.map((p, i) => `<div class="paso"><div class="num">${i + 1}</div><div class="paso-c"><div class="paso-t"><h3>${e(p.t)}</h3><p>${e(p.d)}</p><a class="cod" href="#${p.mod.toLowerCase()}" style="width:fit-content">Ver módulo ${p.mod}</a></div>${MOCK[p.mock]()}</div></div>`).join("")}</div></section>

<section id="arm"><div class="intro"><div class="ceja">3 · Comportamiento ARM</div><h2>Cómo trabaja Redzy</h2><p>En Redzy cada cosa se puede hacer de tres formas: la IA la hace sola, Redzy la hace cuando se le pide, o la persona la hace a mano. La persona siempre puede ver, corregir y deshacer.</p></div>
<div class="tabla"><table><thead><tr><th>Módulo</th><th>La IA lo hace sola</th><th>Redzy lo hace cuando se le pide</th><th>La persona aprueba</th></tr></thead><tbody>${D.ARM.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<div class="rej">${[["Redzy es la mascota y el asistente", "Una sola cara, un solo nombre y un lugar fijo en la app."], ["No crea funciones nuevas", "Ejecuta lo que la plataforma ya permite hacer a mano, con los permisos de quien se lo pide."], ["Propone y espera el «sí»", "Muestra lo que hará y a cuántos afecta. Nada que envíe mensajes sale sin aprobación."], ["Deja rastro y se deshace", "Cada acción queda en la auditoría y lo reversible tiene botón de deshacer."], ["La IA se gana la confianza", "Empieza en modo entrenamiento y se suelta sola tras 30 respuestas revisadas y 90 % de acierto."], ["Nunca finge", "Si la IA no está disponible, el chat queda para la persona con un aviso."]].map(([t, d]) => `<div class="tar"><h3>${e(t)}</h3><p>${e(d)}</p></div>`).join("")}</div></section>

<section id="modulos"><div class="intro"><div class="ceja">4 · Módulo por módulo</div><h2>Qué se va a tener y qué se va a hacer</h2><p>Cada módulo explica su objetivo, cómo está hoy, qué ve el cliente, el paso a paso, las reglas, los casos especiales, cómo debe verse en celular y cuándo se da por terminado. Los códigos son las tareas del documento de Tareas.</p></div>
<div class="tabla"><table><thead><tr><th>Módulo</th><th>Estado</th><th>Tareas</th></tr></thead><tbody>${D.MODULOS.map((m) => `<tr><td><a href="#${m.id.toLowerCase()}">${m.id} · ${e(m.n)}</a></td><td>${pilEstado(m.estado)}</td><td>${m.tareas.join(", ")}</td></tr>`).join("")}</tbody></table></div>
${D.MODULOS.map(mod).join("")}</section>

<section id="mascota"><div class="intro"><div class="ceja">5 · La mascota</div><h2>Redzy: poses nuevas</h2><p>La app ya usa seis imágenes de Redzy. La etapa 01 necesita cinco poses más para que Redzy acompañe cada momento. Estos son bocetos en vector con la línea del isotipo: sirven para decidir la pose y el uso; el arte final lo produce quien lleva la marca.</p></div>
<div class="poses">${D.POSES_NUEVAS.map((p) => `<div class="pose">${redzy(p.k, 150)}<h3>${e(p.n)}</h3><p>${e(p.uso)}</p><span class="pil c">Pose nueva</span></div>`).join("")}</div>
<div class="intro"><h3>Poses que ya están en la app</h3></div>
<div class="poses">${D.POSES_EXISTENTES.map(([f, n, u]) => `<div class="pose"><img alt="Redzy, pose ${e(n)}" src="${img(f)}"><h3>${e(n)}</h3><p>${e(u)}</p><span class="pil y">Ya existe</span></div>`).join("")}</div></section>

<section id="celular"><div class="intro"><div class="ceja">6 · Celular</div><h2>Estándar para que todo se vea bien en celular</h2><p>Las pantallas funcionan igual de bien en computador y en celular. Toda pantalla nueva o tocada en la etapa cumple esta lista antes de cerrarse.</p></div>
<ul class="lista-c h">${D.ESTANDAR_MOVIL.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>

<section id="fuera"><div class="intro"><div class="ceja">7 · Fuera de alcance</div><h2>Lo que queda para planes superiores</h2><p>Nada de lo ya construido se borra: lo que queda fuera del Básico se oculta o se limita por plan.</p></div>
<div class="rej">${D.FUERA.map((x) => `<div class="tar"><p>${e(x)}</p></div>`).join("")}</div></section>

<section id="decisiones"><div class="intro"><div class="ceja">8 · Decisiones</div><h2>Lo decidido y lo que falta decidir</h2></div>
<div class="dos"><div class="bl"><h4>Ya decidido</h4><ul class="lista-c h">${D.DECIDIDO.map((x) => `<li>${e(x)}</li>`).join("")}</ul></div><div class="bl"><h4>Pendiente</h4><ul class="lista-c">${D.PENDIENTE.map((x) => `<li>${e(x)}</li>`).join("")}</ul></div></div></section>
</main><footer class="pie">Redzilla · Problemas para tu competencia · Etapa 01, plan Básico</footer></body></html>`;
}

// ───────────────────────── Página 2: Tareas
function tareasHtml() {
  const cuenta = (p) => [TAREAS_SOLO.filter((t) => t.p === p).length, ARREGLOS.filter((t) => t.p === p).length];
  const tk = (t) => `<article class="tk" id="${t.id.toLowerCase()}" data-p="${e(t.p)}" data-n="${t.n}" data-k="${t.tipo === "arreglo" ? "arreglo" : "tarea"}"><div class="tk-h"><div class="fila"><span class="cod">${t.id}</span><span class="pil n">${e(t.p)}</span><span class="pil c">Tanda ${t.n}</span><span class="pil ${t.w === "A" ? "a" : t.w === "T" ? "z" : "y"}">${DONDE[t.w]}</span>${t.tipo === "arreglo" ? `<span class="pil n">Arreglo</span>` : ""}</div><h3>${e(t.t)}</h3></div>
<div class="tk-b"><div class="bl"><h4>Qué se construye</h4>${lista(t.q)}</div>
<div class="hecha"><h4>Se da por hecha cuando</h4><p>${e(t.ok)}</p></div>
<div class="cel"><h4>En celular</h4><p>${e(t.m)}</p></div>
${t.nota ? `<div class="ojo"><b>Ojo:</b> ${e(t.nota)}</div>` : ""}
<div class="fila" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:.9rem;color:var(--mudo)"><span>Módulo ${t.mod}</span>${t.dep.length ? `<span>· Depende de</span>${t.dep.map((d) => `<a class="cod" href="#${d.toLowerCase()}">${d}</a>`).join("")}` : `<span>· Sin dependencias</span>`}</div></div></article>`;
  const orden = [...D.TAREAS].sort((a, b) => a.n - b.n || a.p.localeCompare(b.p) || a.id.localeCompare(b.id, "es", { numeric: true }));
  return cabeza("Tareas de la etapa 01 de Redzy", "Reparto de tareas de la etapa 01 de Redzy, el plan Básico. Cada tarjeta dice qué se construye, cuándo se da por hecha, cómo debe verse en celular, de qué depende y quién la lleva. Se filtra por persona y por tanda. Página con la marca Redzilla.")
    + heroe("Etapa 01 · Reparto del trabajo", "Tareas del plan Básico", "Cada tarea dice qué se construye, cuándo se da por hecha y cómo debe verse en celular. Cada una es un PR hacia desarrollo. Actualizado el " + D.FECHA + ".", "guia", [TAREAS_SOLO.length + " tareas", ARREGLOS.length + " arreglos", "4 personas", "4 tandas"])
    + `<nav class="nav" aria-label="Secciones"><div class="nav-in"><a href="#orden">Orden</a><a href="#personas">Personas</a><a href="#celular">Estándar de celular</a><a href="#lista">Todas las tareas</a></div></nav><main>
<section id="orden"><div class="intro"><div class="ceja">1 · El orden</div><h2>Cuatro tandas</h2><p>La primera deja a Redzy cobrando solo y con IA real. Dentro de cada tanda, cada persona avanza su frente sin pisar el de otra.</p></div>
<div class="tandas">${D.TANDAS.map((t) => `<div class="tar tanda"><div class="n">${t.n}</div><h3>${e(t.nombre)}</h3><p>${e(t.deja)}</p><p style="color:var(--mudo);font-size:.9rem">${D.TAREAS.filter((x) => x.n === t.n).map((x) => x.id).join(" · ")}</p></div>`).join("")}</div>
<div class="tar"><h3>Dependencias que mandan</h3><ul><li>B0 se envía primero: la respuesta depende de Meta y B1 no se puede publicar sin ella.</li><li>A3 necesita A1 y A2; A4 y A6 necesitan A3.</li><li>C2 necesita B1 para marcar «conecta tu WhatsApp».</li><li>D2 va junto con D1; G2 necesita D2.</li><li>D5 queda lista antes de abrir el registro.</li><li>C5 necesita B1 para el tutorial y A7 para cargar los videos.</li></ul></div></section>

<section id="personas"><div class="intro"><div class="ceja">2 · Quién lleva qué</div><h2>Un frente completo por persona</h2><p>Todo el equipo tiene el mismo perfil, así que el reparto se hizo por tema y por carga pareja.</p></div>
<div class="rej">${Object.entries(D.PERSONAS).map(([p, f]) => { const [a, b] = cuenta(p); return `<div class="tar"><h3>${e(p)}</h3><p>${e(f)}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><span class="pil c">${a} tareas</span><span class="pil n">${b} arreglos</span></div><p style="color:var(--mudo);font-size:.9rem">${D.TAREAS.filter((t) => t.p === p).map((t) => t.id).join(" · ")}</p></div>`; }).join("")}</div></section>

<section id="celular"><div class="intro"><div class="ceja">3 · Celular</div><h2>Estándar que cumple cada tarea</h2><p>Además de su punto propio de «En celular», toda tarea cumple esta lista. Va en la descripción del PR con sus capturas a 375 px y a 1366 px.</p></div>
<ul class="lista-c">${D.ESTANDAR_MOVIL.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>

<section id="lista"><div class="intro"><div class="ceja">4 · Todas las tareas</div><h2>Tarjeta por tarea</h2><p>Filtra por persona o por tanda. Los códigos enlazan a la tarea de la que dependen.</p></div>
<div class="filtros" role="group" aria-label="Filtrar por persona"><button type="button" data-f="p" data-v="" aria-pressed="true">Todas</button>${Object.keys(D.PERSONAS).map((p) => `<button type="button" data-f="p" data-v="${e(p)}" aria-pressed="false">${e(p)}</button>`).join("")}</div>
<div class="filtros" role="group" aria-label="Filtrar por tanda"><button type="button" data-f="n" data-v="" aria-pressed="true">Todas las tandas</button>${D.TANDAS.map((t) => `<button type="button" data-f="n" data-v="${t.n}" aria-pressed="false">Tanda ${t.n}</button>`).join("")}</div>
<p id="conteo" style="color:var(--mudo)" aria-live="polite"></p>
<div class="rej" id="rejilla" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">${orden.map(tk).join("")}</div><p class="vacio" id="vacio" hidden>No hay tareas con ese filtro.</p></section>
</main><footer class="pie">Redzilla · Problemas para tu competencia · Etapa 01, plan Básico</footer>
<script>
(function(){var f={p:"",n:""};var ts=[].slice.call(document.querySelectorAll(".tk"));
function pinta(){var v=0;ts.forEach(function(t){var ok=(!f.p||t.dataset.p===f.p)&&(!f.n||t.dataset.n===f.n);t.hidden=!ok;if(ok)v++;});
document.getElementById("conteo").textContent=v+" de "+ts.length+" tarjetas";document.getElementById("vacio").hidden=v>0;}
document.querySelectorAll(".filtros button").forEach(function(b){b.addEventListener("click",function(){f[b.dataset.f]=b.dataset.v;
document.querySelectorAll('.filtros button[data-f="'+b.dataset.f+'"]').forEach(function(o){o.setAttribute("aria-pressed",o===b?"true":"false");});pinta();});});
// Un enlace a una tarea oculta por el filtro la vuelve a mostrar.
window.addEventListener("hashchange",function(){var t=document.getElementById(location.hash.slice(1));if(t&&t.hidden){f={p:"",n:""};document.querySelectorAll(".filtros button").forEach(function(o){o.setAttribute("aria-pressed",o.dataset.v===""?"true":"false");});pinta();t.scrollIntoView();}});
pinta();})();
</script></body></html>`;
}

// ───────────────────────── Markdown para el repositorio
const ml = (a) => a.map((x) => "- " + x).join("\n");
function prdMd() {
  const m = (x) => `### ${x.id} · ${x.n}\n\n**Estado:** ${x.estado} · **Tareas:** ${x.tareas.join(", ")}\n\n**Objetivo.** ${x.obj}\n\n**Cómo está hoy.** ${x.hoy}\n\n**${x.admin ? "Qué ve el equipo" : "Qué ve el cliente"}**\n\n${ml(x.ve)}\n\n**Paso a paso**\n\n${x.flujo.map((f, i) => i + 1 + ". " + f).join("\n")}\n\n**Reglas**\n\n${ml(x.reglas)}\n\n**Casos especiales**\n\n${ml(x.borde)}\n\n**Qué hacen la IA y Redzy**\n\n${ml(x.redzy)}\n\n**En celular**\n\n${ml(x.movil)}\n\n**Se da por terminado cuando**\n\n${ml(x.ok)}\n`;
  return `# PRD · Etapa 01 · Plan Básico de Redzy

Actualizado el ${D.FECHA}. Versión visual, con maquetas y bocetos de la mascota: [etapa-01/prd.html](etapa-01/prd.html). Reparto del trabajo: [Tareas](etapa-01-tareas.md).

> Este archivo se genera desde \`etapa-01/datos.mjs\`. Para cambiarlo, editar ese archivo y correr \`node 02-DOCS/wiki/producto/etapa-01/generar.mjs\`.

El Básico cuesta ${D.PLAN.precio}, se prueba gratis 5 días y se cobra solo cada mes con Bold. Incluye un número de WhatsApp y a Redzy trabajando desde el primer día: la IA atiende, Redzy hace las tareas y la persona aprueba.

## 1. El plan

| Límite | Plan Básico | Estado |
| --- | --- | --- |
| Números de WhatsApp | 1 | Definido |
| Personas del equipo | 3 | Por confirmar |
| Contactos activos al mes | 5.000 | Por confirmar |
| IA incluida | IA de arranque con tope diario; llave propia sin tope de Redzy | Tope por confirmar |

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
## 5. Redzy: poses nuevas

La app ya usa seis imágenes de Redzy (${D.POSES_EXISTENTES.map((p) => p[1]).join(", ")}). La etapa necesita cinco poses más; los bocetos están en la versión visual y el arte final lo produce quien lleva la marca.

| Pose | Dónde se usa |
| --- | --- |
${D.POSES_NUEVAS.map((p) => `| ${p.n} | ${p.uso} |`).join("\n")}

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
  const t = (x) => `### ${x.id} · ${x.t}\n\n**${x.tipo === "arreglo" ? "Arreglo" : "Tarea"}** · ${DONDE[x.w]} · Tanda ${x.n} · Módulo ${x.mod} · ${x.dep.length ? "Depende de " + x.dep.join(", ") : "Sin dependencias"}\n\n**Qué se construye**\n\n${ml(x.q)}\n\n**Se da por hecha cuando:** ${x.ok}\n\n**En celular:** ${x.m}\n${x.nota ? "\n**Ojo:** " + x.nota + "\n" : ""}`;
  return `# Tareas · Etapa 01 · Plan Básico de Redzy

Actualizado el ${D.FECHA}. Versión visual, con filtros por persona y por tanda: [etapa-01/tareas.html](etapa-01/tareas.html). Qué se construye y por qué: [PRD](etapa-01-prd.md).

> Este archivo se genera desde \`etapa-01/datos.mjs\`. Para cambiarlo, editar ese archivo y correr \`node 02-DOCS/wiki/producto/etapa-01/generar.mjs\`.

Son ${TAREAS_SOLO.length} tareas y ${ARREGLOS.length} arreglos. Cada una es un PR hacia \`desarrollo\` y se da por hecha solo cuando cumple su criterio, probada en computador y en celular.

## Orden

| Tanda | Qué deja funcionando | Tareas |
| --- | --- | --- |
${D.TANDAS.map((x) => `| ${x.n}. ${x.nombre} | ${x.deja} | ${D.TAREAS.filter((y) => y.n === x.n).map((y) => y.id).join(", ")} |`).join("\n")}

- B0 se envía primero: la respuesta depende de Meta y B1 no se puede publicar sin ella.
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

${Object.keys(D.PERSONAS).map((p) => `## ${p}\n\n${D.TAREAS.filter((x) => x.p === p).sort((a, b) => a.n - b.n).map(t).join("\n")}`).join("\n")}`;
}

// ───────────────────────── Comprobaciones y escritura
const ids = new Set(D.TAREAS.map((t) => t.id));
for (const t of D.TAREAS) for (const d of t.dep) if (!ids.has(d)) throw new Error(t.id + " depende de una tarea que no existe: " + d);
for (const m of D.MODULOS) for (const x of m.tareas) if (!ids.has(x)) throw new Error(m.id + " nombra una tarea que no existe: " + x);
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
console.log("Tareas:", TAREAS_SOLO.length, "· Arreglos:", ARREGLOS.length, "· Módulos:", D.MODULOS.length);
for (const p of Object.keys(D.PERSONAS)) console.log(" ", p, D.TAREAS.filter((t) => t.p === p).length);
