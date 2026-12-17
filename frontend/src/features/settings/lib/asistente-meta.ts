/**
 * B1 · El asistente oficial de Meta («Embedded Signup»), del lado del navegador.
 * Aquí solo se abre la ventana de Meta y se recogen el código de un solo uso y los datos de la sesión.
 * El código se cambia por el token en el servidor: el token y el secreto de la app nunca pasan por el navegador.
 */

export type ResultadoAsistente = { code: string; wabaId: string; phoneNumberId?: string; coexistencia: boolean };

export type AsistenteMotivo = "CANCELADO" | "SDK" | "SIN_DATOS" | "META";

export class AsistenteError extends Error {
  constructor(
    readonly motivo: AsistenteMotivo,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

type RespuestaLogin = { authResponse?: { code?: string } | null };
type SdkMeta = {
  init: (opciones: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
  login: (alTerminar: (respuesta: RespuestaLogin) => void, opciones: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    FB?: SdkMeta;
  }
}

const SDK_URL = "https://connect.facebook.net/es_LA/sdk.js";
/** Cuánto se espera, tras el código, a que Meta avise qué cuenta y número se eligieron. */
const ESPERA_DE_SESION_MS = 15_000;

let sdkPendiente: Promise<void> | null = null;
function cargarSdk(): Promise<void> {
  if (window.FB) return Promise.resolve();
  sdkPendiente ??= new Promise<void>((resolver, rechazar) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => (window.FB ? resolver() : rechazar(new AsistenteError("SDK", "El asistente de Meta no cargó.")));
    script.onerror = () => {
      sdkPendiente = null; // un bloqueo pasajero (o de un bloqueador de anuncios) no debe quedar para siempre
      script.remove();
      rechazar(new AsistenteError("SDK", "El asistente de Meta no cargó."));
    };
    document.head.append(script);
  });
  return sdkPendiente;
}

const esDeMeta = (origen: string) => {
  try {
    const host = new URL(origen).hostname;
    return host === "facebook.com" || host.endsWith(".facebook.com");
  } catch {
    return false;
  }
};

/** El navegador desde donde se abre. Los navegadores incrustados de Facebook, Instagram o WhatsApp suelen bloquear la ventana de Meta. */
export const esNavegadorIncrustado = (agente = typeof navigator === "undefined" ? "" : navigator.userAgent) => /FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|Line\//i.test(agente);

/** Abre el asistente de Meta y devuelve lo que hace falta para que el servidor termine la conexión. */
export async function abrirAsistenteMeta(config: { appId: string; configId: string; graphVersion: string }): Promise<ResultadoAsistente> {
  await cargarSdk();
  window.FB!.init({ appId: config.appId, cookie: true, xfbml: false, version: config.graphVersion });
  return new Promise<ResultadoAsistente>((resolver, rechazar) => {
    let code: string | undefined;
    let sesion: Omit<ResultadoAsistente, "code"> | undefined;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const terminar = () => {
      window.removeEventListener("message", alLlegarMensaje);
      clearTimeout(espera);
    };
    const fallar = (error: AsistenteError) => {
      terminar();
      rechazar(error);
    };
    const probar = () => {
      if (code && sesion) {
        terminar();
        resolver({ code, ...sesion });
      }
    };
    function alLlegarMensaje(e: MessageEvent) {
      if (!esDeMeta(e.origin)) return;
      let mensaje: { type?: string; event?: string; data?: Record<string, unknown> } | undefined;
      try {
        mensaje = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (mensaje?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (mensaje.event === "CANCEL") return fallar(new AsistenteError("CANCELADO", "Cerraste el asistente de Meta."));
      if (mensaje.event === "ERROR") return fallar(new AsistenteError("META", "Meta no pudo terminar los pasos."));
      if (mensaje.event !== "FINISH" && mensaje.event !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") return;
      const wabaId = String(mensaje.data?.waba_id ?? "");
      if (!/^\d{1,32}$/.test(wabaId)) return fallar(new AsistenteError("SIN_DATOS", "Meta no entregó tu cuenta de WhatsApp."));
      const numero = String(mensaje.data?.phone_number_id ?? "");
      // En coexistencia el asistente solo entrega la cuenta: el servidor lee el número desde Meta.
      sesion = { wabaId, ...(/^\d{1,32}$/.test(numero) ? { phoneNumberId: numero } : {}), coexistencia: mensaje.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" };
      probar();
    }
    window.addEventListener("message", alLlegarMensaje);
    window.FB!.login(
      (respuesta) => {
        code = respuesta.authResponse?.code;
        if (!code) return fallar(new AsistenteError("CANCELADO", "Cerraste el asistente de Meta."));
        probar();
        if (!sesion) espera = setTimeout(() => fallar(new AsistenteError("SIN_DATOS", "Meta no avisó qué número elegiste.")), ESPERA_DE_SESION_MS);
      },
      { config_id: config.configId, response_type: "code", override_default_response_type: true, extras: { setup: {}, sessionInfoVersion: "3" } },
    );
  });
}
