import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6380'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET debe tener al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET debe tener al menos 32 caracteres'),
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY debe ser 32 bytes en base64'),
  WHATSAPP_VERIFY_TOKEN: z.string().default('redzy-verify-token'),
  // `.trim()`: un secreto de solo espacios cuenta como vacío.
  META_APP_SECRET: z
    .string()
    .optional()
    .default('')
    .transform((v) => v.trim()),
  META_GRAPH_VERSION: z.string().default('v23.0'),
  /** Bold (cobro de la suscripción). Llave de identidad: la que crea el link de pago. No es la secreta. */
  BOLD_IDENTITY_KEY: z.string().optional().default('').transform((v) => v.trim()),
  /** Bold: llave secreta con la que se verifica la firma de cada aviso. Obligatoria en producción (falla cerrado). */
  BOLD_SECRET_KEY: z.string().optional().default('').transform((v) => v.trim()),
  /** Bold con llaves de pruebas: ahí los avisos se firman con secreto vacío. Nunca vale en producción. */
  BOLD_SANDBOX: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** Carpeta privada del servidor donde se guardan los archivos que se envían por las conversaciones. */
  MEDIA_DIR: z.string().default('./data/media'),
  /** Programa ffmpeg con el que se convierten las grabaciones del navegador en notas de voz de WhatsApp. */
  FFMPEG_PATH: z.string().trim().min(1).default('ffmpeg'),
  /** Programa ffprobe (viene con ffmpeg): mide la duración de un video antes de comprimirlo para reenviarlo. */
  FFPROBE_PATH: z.string().trim().min(1).default('ffprobe'),
  /** Opcional: el App ID de Meta, para subir archivos de muestra de plantillas. Sin él, se le pregunta a Meta con el token. No es secreto. */
  META_APP_ID: z
    .string()
    .trim()
    .regex(/^\d{0,32}$/)
    .optional(),
  /** B1 · Id de la configuración del asistente de Meta («Embedded Signup»). No es secreto: la pantalla lo usa para abrir el asistente. */
  META_EMBEDDED_CONFIG_ID: z
    .string()
    .trim()
    .regex(/^\d{0,32}$/)
    .optional()
    .default(''),
  /** Publica la documentación OpenAPI de /v1 (página y JSON), también en producción. Solo el texto `false` la apaga. */
  PUBLIC_API_DOCS: z
    .string()
    .optional()
    .transform((v) => v?.trim().toLowerCase() !== 'false'),
  /** Conexiones que el servidor abre a la base como máximo (R35). Mínimo 12: el motor de difusiones usa hasta ~10 y el chat necesita las demás. */
  DB_POOL_MAX: z.coerce.number().int().min(12).max(100).default(20),
  /** Nombre de la cola del motor de difusiones. Solo se cambia en pruebas, para no compartir cola con otro proceso. */
  BROADCASTS_QUEUE_NAME: z.string().trim().regex(/^[a-z0-9-]+$/, 'solo minúsculas, números y guiones').default('broadcasts'),
  /**
   * Si el programador automático de difusiones (el reloj de cada minuto y el recuento de cada hora) corre en este proceso.
   * Por defecto sí. Las pruebas e2e lo apagan: así ninguna `AppModule` recorre las cuentas de la base compartida, y el reloj
   * solo corre cuando la prueba llama a `runDue`. Solo vale `true` o `false`: otro texto se rechaza al arrancar.
   */
  BROADCASTS_CLOCK_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Si el reloj de las secuencias (cada minuto) corre en este proceso. Las pruebas e2e lo apagan y llaman a `tick`. */
  SEQUENCES_CLOCK_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Tope de peticiones por minuto de cada llave de la API pública. */
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(120),
  // Avisos push de la PWA (Web Push, VAPID). Sin las tres variables los avisos quedan apagados.
  VAPID_PUBLIC_KEY: z.string().optional().default('').transform((v) => v.trim()),
  VAPID_PRIVATE_KEY: z.string().optional().default('').transform((v) => v.trim()),
  /** `mailto:` o `https:` de contacto que exige el estándar para identificar al emisor. */
  VAPID_SUBJECT: z.string().optional().default('').transform((v) => v.trim()),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),
  /** Llaves gratuitas de la plataforma para la cadena por defecto. Sin llave, ese proveedor no entra solo en la cadena. */
  GROQ_API_KEY: z.string().optional().default('').transform((v) => v.trim()),
  GEMINI_API_KEY: z.string().optional().default('').transform((v) => v.trim()),
  OPENROUTER_API_KEY: z.string().optional().default('').transform((v) => v.trim()),
  /** Llamadas al día que una cuenta puede gastar con la llave compartida de la plataforma. */
  AI_PLATFORM_DAILY_CAP: z.coerce.number().int().min(0).max(1_000_000).default(300),
  /** Llave de la API de geocodificación de Google (solo ese servicio). Sin ella, «Enviar ubicación» no busca direcciones nuevas. */
  GOOGLE_MAPS_API_KEY: z.string().optional().default('').transform((v) => v.trim()),
  /** Ingreso con Google (A8): ID y secreto del «cliente OAuth» de Google Cloud. Sin los dos, el botón avisa que no está disponible. */
  GOOGLE_CLIENT_ID: z.string().optional().default('').transform((v) => v.trim()),
  GOOGLE_CLIENT_SECRET: z.string().optional().default('').transform((v) => v.trim()),
  /** Solo pruebas: dirección de un «Google» falso (`/auth` y `/token`). En producción se ignora. */
  GOOGLE_OAUTH_BASE_URL: z.string().optional().default('').transform((v) => v.trim().replace(/\/$/, '')),
  /** Solo pruebas (A9): dirección de un «Facebook» falso (`/dialog/oauth`, `/<versión>/oauth/access_token` y `/<versión>/me`). En producción se ignora. */
  FACEBOOK_OAUTH_BASE_URL: z.string().optional().default('').transform((v) => v.trim().replace(/\/$/, '')),
  /**
   * A9 · Aplicación de Meta propia del ingreso con Facebook (tipo Consumidor). Opcionales: sin ellas se usan `META_APP_ID` y `META_APP_SECRET`.
   * El identificador no se valida por formato: un valor mal pegado no debe impedir que arranque toda la API; Meta lo rechaza en el ingreso.
   */
  FACEBOOK_LOGIN_APP_ID: z.string().optional().default('').transform((v) => v.trim()),
  FACEBOOK_LOGIN_APP_SECRET: z.string().optional().default('').transform((v) => v.trim()),
  AI_DEFAULT_PROVIDER: z.string().default('mock'),
  // Correo saliente (registro y contraseña). Con Google Workspace bastan usuario y «contraseña de aplicación».
  SMTP_HOST: z.string().trim().min(1).default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_USER: z.string().optional().default('').transform((v) => v.trim()),
  /** Google la muestra en grupos con espacios: se quitan. */
  SMTP_PASSWORD: z.string().optional().default('').transform((v) => v.replace(/\s/g, '')),
  /** Remitente, p. ej. `Redzy <no-responder@empresa.com>`. Vacío: el usuario SMTP. */
  MAIL_FROM: z.string().optional().default('').transform((v) => v.trim()),
  /** Fuera de producción y sin credenciales, los correos se escriben aquí en vez de enviarse. */
  MAIL_DIR: z.string().trim().min(1).default('./data/mail'),
  ENABLE_DEV_TOOLS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** Solo para desarrollo local: acepta webhooks de Meta sin firma. Nunca en producción. */
  ALLOW_UNSIGNED_WEBHOOKS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
}).superRefine((value, ctx) => {
  // Regla 9 de la constitución: un webhook sin firma verificable no puede entrar. Falla cerrado.
  if (value.NODE_ENV === 'production' && !value.META_APP_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['META_APP_SECRET'],
      message: 'META_APP_SECRET es obligatorio en producción: sin él no se puede verificar la firma de los webhooks de Meta',
    });
  }
  // A3: un aviso de Bold sin firma verificable no puede activar una cuenta. Falla cerrado.
  if (value.NODE_ENV === 'production') {
    if (!value.BOLD_SECRET_KEY) {
      ctx.addIssue({ code: 'custom', path: ['BOLD_SECRET_KEY'], message: 'BOLD_SECRET_KEY es obligatorio en producción: sin él no se puede verificar la firma de los avisos de Bold' });
    }
    if (value.BOLD_SANDBOX) {
      ctx.addIssue({ code: 'custom', path: ['BOLD_SANDBOX'], message: 'BOLD_SANDBOX no se permite en producción' });
    }
  }
  // M31: el chat y las difusiones nunca comparten cola.
  if (value.BROADCASTS_QUEUE_NAME === 'inbound-messages') {
    ctx.addIssue({ code: 'custom', path: ['BROADCASTS_QUEUE_NAME'], message: 'BROADCASTS_QUEUE_NAME no puede ser la cola de entrada de mensajes (inbound-messages)' });
  }
  // Un par VAPID a medias haría fallar cada envío: o están las tres variables o ninguna.
  const vapid = [value.VAPID_PUBLIC_KEY, value.VAPID_PRIVATE_KEY, value.VAPID_SUBJECT];
  if (vapid.some(Boolean) && !vapid.every(Boolean)) {
    ctx.addIssue({
      code: 'custom',
      path: ['VAPID_PUBLIC_KEY'],
      message: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT deben definirse juntas (o ninguna)',
    });
  }
  if (value.VAPID_SUBJECT && !/^(mailto:|https:\/\/)/.test(value.VAPID_SUBJECT)) {
    ctx.addIssue({
      code: 'custom',
      path: ['VAPID_SUBJECT'],
      message: 'VAPID_SUBJECT debe empezar por mailto: o https://',
    });
  }
  if (value.NODE_ENV === 'production' && value.ALLOW_UNSIGNED_WEBHOOKS) {
    ctx.addIssue({
      code: 'custom',
      path: ['ALLOW_UNSIGNED_WEBHOOKS'],
      message: 'ALLOW_UNSIGNED_WEBHOOKS no se permite en producción',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Valida un conjunto de variables de entorno. Falla con un mensaje claro si falta algo crítico. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida:\n${issues}`);
  }
  return parsed.data;
}

/** Variables de entorno validadas. Falla al arrancar si falta algo crítico. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
