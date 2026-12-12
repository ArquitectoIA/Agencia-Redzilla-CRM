/**
 * Visor de la exportación: un `index.html` suelto (sin internet ni programas) que va en la raíz del .zip y se abre con doble clic.
 * Muestra los contactos en una lista con buscador y, al elegir uno, sus datos, la conversación como burbujas de chat y sus archivos
 * (fotos, videos, audios y documentos) enlazados a los archivos de las carpetas del mismo .zip.
 *
 * Todo lo que viene de personas (nombres, mensajes) se pasa como datos JSON y se pinta con `textContent`: nunca se mete como HTML.
 */

export interface VisorMensaje {
  /** Fecha y hora ya formateadas. */
  f: string;
  /** Quién lo dijo. */
  q: string;
  /** Canal. */
  c: string;
  /** Dirección: entra (cliente), sale (equipo o IA) o nota interna. */
  e: 'in' | 'out' | 'nota';
  /** Texto (vacío si solo había archivo o no se pidieron los mensajes). */
  t: string;
  /** Archivo adjunto: tipo, nombre y, si va en el .zip, su ruta relativa. */
  a?: { tipo: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'; n: string; r?: string };
}

export interface VisorContacto {
  nombre: string;
  telefono: string;
  /** Datos del contacto: los mismos que lleva la hoja (columna → valor), sin los vacíos. */
  datos: { k: string; v: string }[];
  mensajes: VisorMensaje[];
}

export interface VisorEntrada {
  /** Cuándo se generó, ya formateado. */
  generado: string;
  contactos: VisorContacto[];
}

/** JSON apto para ir dentro de un <script>: ni `</script>` ni separadores de línea raros pueden romperlo. */
export function jsonSeguro(valor: unknown): string {
  return JSON.stringify(valor).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const ESTILOS = `
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1c1c1f;background:#f4f4f6;display:flex;flex-direction:column}
header{background:#e52228;color:#fff;padding:10px 16px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
header h1{font-size:16px;margin:0}header span{opacity:.85;font-size:12.5px}
main{flex:1;min-height:0;display:grid;grid-template-columns:300px 1fr}
aside{background:#fff;border-right:1px solid #e4e4e8;display:flex;flex-direction:column;min-height:0}
aside input{margin:10px;padding:8px 10px;border:1px solid #d6d6db;border-radius:8px;font:inherit}
#lista{overflow:auto;flex:1}
#lista button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #f0f0f3;background:none;padding:9px 14px;cursor:pointer;font:inherit}
#lista button:hover{background:#f7f7f9}#lista button[aria-current=true]{background:#fdeced;box-shadow:inset 3px 0 #e52228}
#lista b{display:block;font-weight:600}#lista small{color:#6b6b73}
section{overflow:auto;padding:16px 20px;min-height:0}
.vacio{color:#6b6b73;text-align:center;margin-top:60px}
h2{margin:0 0 2px;font-size:20px}
.datos{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px 18px;margin:12px 0 18px;padding:12px;background:#fff;border:1px solid #e4e4e8;border-radius:10px}
.datos div{min-width:0}.datos dt{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#6b6b73}.datos dd{margin:0;overflow-wrap:anywhere}
.chat{display:flex;flex-direction:column;gap:6px;max-width:760px}
.dia{align-self:center;font-size:11.5px;color:#6b6b73;background:#e9e9ed;border-radius:999px;padding:2px 10px;margin:8px 0 2px}
.m{max-width:80%;padding:7px 10px;border-radius:12px;background:#fff;border:1px solid #e4e4e8;overflow-wrap:anywhere;white-space:pre-wrap}
.m.out{align-self:flex-end;background:#e52228;color:#fff;border-color:#e52228}
.m.in{align-self:flex-start}.m.nota{align-self:center;background:#fff7d6;border-color:#f0e0a0;font-style:italic}
.m .q{display:block;font-size:11px;opacity:.75;margin-bottom:2px}
.m a{color:inherit}.m.out a{color:#fff}
.m img{display:block;max-width:100%;max-height:260px;border-radius:8px;margin-top:4px;cursor:zoom-in}
.m video{display:block;max-width:100%;max-height:260px;border-radius:8px;margin-top:4px}
.m audio{display:block;max-width:100%;margin-top:4px}
.ar{display:inline-block;margin-top:4px;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,.08)}
.m.out .ar{background:rgba(255,255,255,.2)}
@media(max-width:760px){main{grid-template-columns:1fr;grid-template-rows:200px 1fr}aside{border-right:0;border-bottom:1px solid #e4e4e8}}
`;

const SCRIPT = `
(function(){
  var D=JSON.parse(document.getElementById('datos').textContent);
  var lista=document.getElementById('lista'),panel=document.getElementById('panel'),q=document.getElementById('q'),cuenta=document.getElementById('cuenta');
  var botones=[];
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
  function ruta(r){return r.split('/').map(encodeURIComponent).join('/')}
  function pintar(i){
    var c=D.contactos[i];panel.textContent='';
    panel.appendChild(el('h2','',c.nombre));
    if(c.telefono)panel.appendChild(el('div','',c.telefono)).style.color='#6b6b73';
    if(c.datos.length){var dl=el('dl','datos');c.datos.forEach(function(d){var w=el('div');w.appendChild(el('dt','',d.k));w.appendChild(el('dd','',d.v));dl.appendChild(w)});panel.appendChild(dl)}
    if(!c.mensajes.length){panel.appendChild(el('p','vacio','Sin mensajes ni archivos en esta exportación.'));return}
    var chat=el('div','chat'),dia='';
    c.mensajes.forEach(function(m){
      var d=m.f.slice(0,10);if(d!==dia){dia=d;chat.appendChild(el('div','dia',d))}
      var b=el('div','m '+m.e);b.appendChild(el('span','q',m.q+' · '+m.f.slice(11)+' · '+m.c));
      if(m.t)b.appendChild(document.createTextNode(m.t));
      if(m.a){
        var u=m.a.r?ruta(m.a.r):null,k=m.a.tipo,x;
        if(u&&k==='IMAGE'){x=el('img');x.loading='lazy';x.src=u;x.alt=m.a.n;x.onclick=function(){window.open(u)}}
        else if(u&&k==='VIDEO'){x=el('video');x.controls=true;x.preload='none';x.src=u}
        else if(u&&k==='AUDIO'){x=el('audio');x.controls=true;x.preload='none';x.src=u}
        else if(u){x=el('a','ar','Abrir '+m.a.n);x.href=u;x.target='_blank'}
        else{x=el('span','ar',m.a.n+' (no incluido en el archivo)')}
        b.appendChild(x)}
      chat.appendChild(b)});
    panel.appendChild(chat);panel.scrollTop=0
  }
  function elegir(i){botones.forEach(function(b){b.setAttribute('aria-current',b.dataset.i==i)});pintar(i)}
  D.contactos.forEach(function(c,i){
    var b=el('button');b.dataset.i=i;b.appendChild(el('b','',c.nombre));b.appendChild(el('small','',(c.telefono||'Sin teléfono')+' · '+c.mensajes.length+' mensajes'));
    b.onclick=function(){elegir(i)};lista.appendChild(b);botones.push(b)});
  function filtrar(){var t=q.value.trim().toLowerCase(),n=0;botones.forEach(function(b){var c=D.contactos[b.dataset.i],ok=!t||(c.nombre+' '+c.telefono).toLowerCase().indexOf(t)>-1;b.style.display=ok?'':'none';if(ok)n++});cuenta.textContent=n+' de '+D.contactos.length+' contactos'}
  q.oninput=filtrar;filtrar();
  if(D.contactos.length)elegir(0);else panel.appendChild(el('p','vacio','No hay contactos en esta exportación.'));
})();
`;

/** Arma el `index.html` completo. */
export function construirVisor(entrada: VisorEntrada): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Exportación de contactos</title>
<style>${ESTILOS}</style>
</head>
<body>
<header><h1>Exportación de contactos</h1><span id="cuenta"></span><span>Generado el ${entrada.generado.replace(/[<>&"]/g, '')}</span></header>
<main>
<aside><input id="q" type="search" placeholder="Buscar por nombre o teléfono" aria-label="Buscar contacto"><div id="lista"></div></aside>
<section id="panel" aria-live="polite"></section>
</main>
<script id="datos" type="application/json">${jsonSeguro({ contactos: entrada.contactos })}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
