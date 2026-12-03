/**
 * Emojis para responder: una selección corta de los que más se usan atendiendo clientes, con palabras para buscarlos.
 * Propia y liviana (sin librería): si algún día hace falta el catálogo completo, se cambia este archivo y el selector.
 */
export interface CategoriaDeEmojis {
  id: string;
  nombre: string;
  /** Nombre corto para la pestaña. */
  corto: string;
  icono: string;
  /** [emoji, palabras para buscarlo] */
  items: [string, string][];
}

export const CATEGORIAS_DE_EMOJIS: CategoriaDeEmojis[] = [
  {
    id: "caras",
    nombre: "Caritas", corto: "Caras",
    icono: "😀",
    items: [
      ["😀", "feliz sonrisa alegre"], ["😃", "feliz contento"], ["😄", "risa feliz"], ["😁", "sonrisa dientes"], ["😆", "risa carcajada"],
      ["😅", "risa nervios sudor"], ["😂", "risa lagrimas gracioso"], ["🤣", "carcajada suelo gracioso"], ["🙂", "sonrisa leve"], ["😉", "guiño"],
      ["😊", "sonrojo feliz amable"], ["😇", "angel bueno"], ["🥰", "amor cariño enamorado"], ["😍", "amor ojos corazon"], ["😘", "beso"],
      ["😋", "rico delicioso"], ["😎", "genial lentes gafas"], ["🤩", "asombro estrellas increible"], ["🤔", "pensando duda"], ["🤗", "abrazo"],
      ["😐", "serio neutral"], ["😴", "dormir sueño"], ["😌", "alivio tranquilo"], ["😢", "triste llorar"], ["😭", "llanto triste"],
      ["😮", "sorpresa"], ["😳", "pena sonrojo"], ["😬", "incomodo"], ["🙄", "ojos fastidio"], ["😅", "ups disculpa"],
    ],
  },
  {
    id: "gestos",
    nombre: "Gestos", corto: "Gestos",
    icono: "👍",
    items: [
      ["👍", "bien ok si listo aprobado"], ["👎", "mal no"], ["👌", "perfecto ok"], ["✌️", "paz victoria"], ["🤞", "suerte dedos cruzados"],
      ["🤝", "trato acuerdo saludo"], ["🙏", "gracias por favor"], ["👏", "aplausos bravo"], ["🙌", "celebrar manos arriba"], ["💪", "fuerza animo"],
      ["👋", "hola chao saludo"], ["🤙", "llamame"], ["☝️", "uno arriba"], ["👉", "señalar derecha"], ["👇", "abajo señalar"],
      ["✍️", "escribir firmar"], ["🫡", "saludo respeto"], ["🤷", "no se"], ["🙋", "levantar mano"], ["🙇", "reverencia disculpa"],
    ],
  },
  {
    id: "corazones",
    nombre: "Corazones y fiesta", corto: "Fiesta",
    icono: "❤️",
    items: [
      ["❤️", "corazon amor rojo"], ["🧡", "corazon naranja"], ["💛", "corazon amarillo"], ["💚", "corazon verde"], ["💙", "corazon azul"],
      ["💜", "corazon morado"], ["🖤", "corazon negro"], ["💖", "corazon brillante"], ["💯", "cien perfecto"], ["🔥", "fuego genial"],
      ["✨", "brillo magia"], ["⭐", "estrella"], ["🌟", "estrella brillante"], ["🎉", "fiesta celebrar felicidades"], ["🎊", "confeti fiesta"],
      ["🎁", "regalo"], ["🥳", "fiesta cumpleaños"], ["🏆", "premio trofeo"], ["🥇", "primer lugar oro"], ["🎯", "meta objetivo"],
    ],
  },
  {
    id: "trabajo",
    nombre: "Trabajo", corto: "Trabajo",
    icono: "💼",
    items: [
      ["💼", "maletin trabajo negocio"], ["📞", "telefono llamada"], ["📱", "celular movil"], ["💬", "mensaje chat"], ["📧", "correo email"],
      ["📅", "calendario fecha cita"], ["🗓️", "agenda calendario"], ["⏰", "alarma hora"], ["🕒", "hora reloj"], ["📍", "ubicacion lugar direccion"],
      ["📎", "adjunto clip"], ["📄", "documento hoja"], ["📋", "lista tablero"], ["📊", "grafico reporte"], ["📈", "crecimiento sube"],
      ["💰", "dinero pago precio"], ["💳", "tarjeta pago"], ["🧾", "factura recibo"], ["🛒", "compra carrito"], ["📦", "paquete envio pedido"],
      ["🚚", "envio camion entrega"], ["🏠", "casa hogar"], ["🏢", "oficina empresa"], ["🔧", "herramienta arreglo"], ["💡", "idea"],
      ["🔒", "seguro candado"], ["🔑", "llave acceso"], ["📝", "nota escribir"], ["✅", "listo hecho confirmado"], ["❌", "no cancelar error"],
      ["⚠️", "aviso atencion cuidado"], ["❓", "pregunta duda"], ["❗", "importante"], ["➡️", "siguiente derecha"], ["🔔", "aviso notificacion"],
    ],
  },
  {
    id: "naturaleza",
    nombre: "Comida y naturaleza", corto: "Comida",
    icono: "☕",
    items: [
      ["☕", "cafe"], ["🍕", "pizza"], ["🍔", "hamburguesa"], ["🥗", "ensalada"], ["🍰", "pastel torta"],
      ["🍎", "manzana fruta"], ["🍌", "banano fruta"], ["🥑", "aguacate"], ["🍷", "vino"], ["🍺", "cerveza"],
      ["🌞", "sol dia"], ["🌙", "luna noche"], ["🌈", "arcoiris"], ["🌹", "rosa flor"], ["🌻", "girasol flor"],
      ["🌳", "arbol"], ["🐶", "perro"], ["🐱", "gato"], ["🚗", "carro auto"], ["✈️", "avion viaje"],
    ],
  },
];

/** Todas las categorías aplanadas, para buscar por palabra. */
export function buscarEmojis(consulta: string): string[] {
  const q = consulta
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (!q) return [];
  const vistos = new Set<string>();
  for (const c of CATEGORIAS_DE_EMOJIS) {
    for (const [emoji, palabras] of c.items) {
      const texto = palabras.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (texto.includes(q)) vistos.add(emoji);
    }
  }
  return [...vistos];
}
