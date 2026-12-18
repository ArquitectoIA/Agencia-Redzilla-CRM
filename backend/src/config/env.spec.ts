import { parseEnv } from './env.js';

const bold = { BOLD_SECRET_KEY: 'bold-secret' };
const base = {
  DATABASE_URL: 'postgresql://x:x@localhost:5433/x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseEnv: reloj de difusiones (BROADCASTS_CLOCK_ENABLED)', () => {
  it('por defecto está activado', () => {
    expect(parseEnv(base).BROADCASTS_CLOCK_ENABLED).toBe(true);
  });
  it('solo `false` lo apaga y `true` lo activa', () => {
    expect(parseEnv({ ...base, BROADCASTS_CLOCK_ENABLED: 'false' }).BROADCASTS_CLOCK_ENABLED).toBe(false);
    expect(parseEnv({ ...base, BROADCASTS_CLOCK_ENABLED: 'true' }).BROADCASTS_CLOCK_ENABLED).toBe(true);
  });
  it('un valor que no es true ni false se rechaza con su nombre (no se apaga por un error de escritura)', () => {
    expect(() => parseEnv({ ...base, BROADCASTS_CLOCK_ENABLED: 'no' })).toThrow(/BROADCASTS_CLOCK_ENABLED/);
    expect(() => parseEnv({ ...base, BROADCASTS_CLOCK_ENABLED: '0' })).toThrow(/BROADCASTS_CLOCK_ENABLED/);
  });
});

describe('parseEnv: secreto de firma de Meta (A4, A5)', () => {
  it('A4: en producción sin META_APP_SECRET se niega a arrancar con un mensaje claro', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(/META_APP_SECRET/);
  });

  it('A4: en producción con un META_APP_SECRET de solo espacios también se niega a arrancar', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', META_APP_SECRET: '   ' })).toThrow(/META_APP_SECRET/);
  });

  it('A4: en producción con META_APP_SECRET arranca y lo guarda sin espacios sobrantes', () => {
    const parsed = parseEnv({ ...base, NODE_ENV: 'production', ...bold, META_APP_SECRET: ' s3cret ' });
    expect(parsed.META_APP_SECRET).toBe('s3cret');
  });

  it('A4: en producción se niega a arrancar si alguien activa ALLOW_UNSIGNED_WEBHOOKS', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', ...bold, META_APP_SECRET: 's3cret', ALLOW_UNSIGNED_WEBHOOKS: 'true' })).toThrow(
      /ALLOW_UNSIGNED_WEBHOOKS/,
    );
  });

  it('A5: en desarrollo sin secreto arranca, y el opt-in queda apagado si no se pide', () => {
    const parsed = parseEnv({ ...base, NODE_ENV: 'development' });
    expect(parsed.ALLOW_UNSIGNED_WEBHOOKS).toBe(false);
  });

  it('A5: sin NODE_ENV (vale development) el opt-in sigue apagado', () => {
    expect(parseEnv({ ...base }).ALLOW_UNSIGNED_WEBHOOKS).toBe(false);
  });

  it('A5: cualquier valor distinto de "true" deja el opt-in apagado (false, 0, TRUE, vacío)', () => {
    for (const value of ['false', '0', 'TRUE', 'no', '']) {
      const parsed = parseEnv({ ...base, NODE_ENV: 'development', ALLOW_UNSIGNED_WEBHOOKS: value });
      expect(parsed.ALLOW_UNSIGNED_WEBHOOKS, `valor: "${value}"`).toBe(false);
    }
  });

  it('A5: en desarrollo el opt-in explícito queda activo', () => {
    expect(parseEnv({ ...base, NODE_ENV: 'development', ALLOW_UNSIGNED_WEBHOOKS: 'true' }).ALLOW_UNSIGNED_WEBHOOKS).toBe(true);
  });

  it('A5: en pruebas sin secreto arranca', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'test' })).not.toThrow();
  });
});

describe('parseEnv: aplicación de Meta propia del ingreso con Facebook (A9)', () => {
  it('sin las variables propias quedan vacías (el ingreso usa entonces la aplicación de WhatsApp)', () => {
    const parsed = parseEnv(base);
    expect(parsed.FACEBOOK_LOGIN_APP_ID).toBe('');
    expect(parsed.FACEBOOK_LOGIN_APP_SECRET).toBe('');
  });

  it('se guardan sin espacios sobrantes, y un valor de solo espacios cuenta como vacío', () => {
    const parsed = parseEnv({ ...base, FACEBOOK_LOGIN_APP_ID: ' 2318750079049031 ', FACEBOOK_LOGIN_APP_SECRET: ' s3cret ' });
    expect(parsed.FACEBOOK_LOGIN_APP_ID).toBe('2318750079049031');
    expect(parsed.FACEBOOK_LOGIN_APP_SECRET).toBe('s3cret');
    expect(parseEnv({ ...base, FACEBOOK_LOGIN_APP_ID: '   ', FACEBOOK_LOGIN_APP_SECRET: '   ' }).FACEBOOK_LOGIN_APP_ID).toBe('');
  });

  it('un identificador mal pegado (comillas o letras) no impide arrancar la API', () => {
    expect(() => parseEnv({ ...base, FACEBOOK_LOGIN_APP_ID: '"123abc"' })).not.toThrow();
  });
});

describe('parseEnv: tope de la API pública (C7)', () => {
  it('por defecto son 120 peticiones por minuto', () => {
    expect(parseEnv({ ...base }).API_RATE_LIMIT_PER_MINUTE).toBe(120);
  });

  it('se puede cambiar con un entero entre 1 y 100000', () => {
    expect(parseEnv({ ...base, API_RATE_LIMIT_PER_MINUTE: '600' }).API_RATE_LIMIT_PER_MINUTE).toBe(600);
    expect(parseEnv({ ...base, API_RATE_LIMIT_PER_MINUTE: '1' }).API_RATE_LIMIT_PER_MINUTE).toBe(1);
    expect(parseEnv({ ...base, API_RATE_LIMIT_PER_MINUTE: '100000' }).API_RATE_LIMIT_PER_MINUTE).toBe(100000);
  });

  it.each(['0', '-5', '100001', '12.5', 'muchas', ''])('un valor inválido (%s) impide arrancar', (value) => {
    expect(() => parseEnv({ ...base, API_RATE_LIMIT_PER_MINUTE: value })).toThrow(/API_RATE_LIMIT_PER_MINUTE/);
  });
});

describe('parseEnv: claves VAPID de los avisos push', () => {
  const vapid = { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:equipo@redzilla.co' };

  it('sin ninguna variable arranca y los avisos quedan apagados', () => {
    const parsed = parseEnv({ ...base, NODE_ENV: 'production', ...bold, META_APP_SECRET: 's3cret' });
    expect(parsed.VAPID_PUBLIC_KEY).toBe('');
  });

  it('con las tres arranca, también en producción', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', ...bold, META_APP_SECRET: 's3cret', ...vapid })).not.toThrow();
  });

  it('con un https:// como contacto también vale', () => {
    expect(() => parseEnv({ ...base, ...vapid, VAPID_SUBJECT: 'https://redzilla.co' })).not.toThrow();
  });

  it.each(['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const)('si falta solo %s se niega a arrancar', (missing) => {
    expect(() => parseEnv({ ...base, ...vapid, [missing]: '' })).toThrow(/VAPID_/);
  });

  it('una variable de solo espacios cuenta como vacía', () => {
    expect(() => parseEnv({ ...base, ...vapid, VAPID_PRIVATE_KEY: '   ' })).toThrow(/VAPID_/);
  });

  it('un contacto que no es mailto: ni https:// se rechaza', () => {
    expect(() => parseEnv({ ...base, ...vapid, VAPID_SUBJECT: 'equipo@redzilla.co' })).toThrow(/VAPID_SUBJECT/);
    expect(() => parseEnv({ ...base, ...vapid, VAPID_SUBJECT: 'http://redzilla.co' })).toThrow(/VAPID_SUBJECT/);
  });
});

describe('parseEnv: publicación de la documentación de la API pública (F11, F13)', () => {
  it('por defecto la documentación de /v1 está publicada, también en producción', () => {
    expect(parseEnv({ ...base }).PUBLIC_API_DOCS).toBe(true);
    expect(parseEnv({ ...base, NODE_ENV: 'production', ...bold, META_APP_SECRET: 's3cret' }).PUBLIC_API_DOCS).toBe(true);
  });

  it('solo el texto «false» la apaga, sin importar mayúsculas ni espacios', () => {
    for (const value of ['false', 'FALSE', ' False ']) expect(parseEnv({ ...base, PUBLIC_API_DOCS: value }).PUBLIC_API_DOCS, value).toBe(false);
  });

  it('cualquier otro valor la deja publicada, también una variable vacía que llega desde el compose', () => {
    for (const value of ['true', '', '  ', '1', '0', 'no']) expect(parseEnv({ ...base, PUBLIC_API_DOCS: value }).PUBLIC_API_DOCS, JSON.stringify(value)).toBe(true);
  });
});

describe('parseEnv: cola y conexiones del motor de difusiones (T10)', () => {
  it('por defecto la cola se llama broadcasts y el grupo de conexiones es de 20', () => {
    const parsed = parseEnv({ ...base });
    expect(parsed.BROADCASTS_QUEUE_NAME).toBe('broadcasts');
    expect(parsed.DB_POOL_MAX).toBe(20);
  });

  it('el nombre de la cola solo admite minúsculas, números y guiones', () => {
    for (const bad of ['Broadcasts', 'con espacio', 'a:b', 'a/b', 'ñandú', 'a_b']) {
      expect(() => parseEnv({ ...base, BROADCASTS_QUEUE_NAME: bad }), bad).toThrow(/BROADCASTS_QUEUE_NAME/);
    }
    expect(parseEnv({ ...base, BROADCASTS_QUEUE_NAME: 'broadcasts-e2e-123-abc' }).BROADCASTS_QUEUE_NAME).toBe('broadcasts-e2e-123-abc');
  });

  it('el nombre de la cola no puede ser el de la cola de entrada de mensajes', () => {
    expect(() => parseEnv({ ...base, BROADCASTS_QUEUE_NAME: 'inbound-messages' })).toThrow(/BROADCASTS_QUEUE_NAME/);
  });

  it('el grupo de conexiones no baja de 12 (el motor usa hasta 10)', () => {
    expect(() => parseEnv({ ...base, DB_POOL_MAX: '11' })).toThrow(/DB_POOL_MAX/);
    expect(() => parseEnv({ ...base, DB_POOL_MAX: '5' })).toThrow(/DB_POOL_MAX/);
    expect(parseEnv({ ...base, DB_POOL_MAX: '12' }).DB_POOL_MAX).toBe(12);
  });
});

describe('parseEnv: llave secreta de Bold (A3)', () => {
  const prod = { ...base, NODE_ENV: 'production', META_APP_SECRET: 's3cret' };
  it('en producción sin BOLD_SECRET_KEY se niega a arrancar', () => {
    expect(() => parseEnv(prod)).toThrow(/BOLD_SECRET_KEY/);
    expect(() => parseEnv({ ...prod, BOLD_SECRET_KEY: '   ' })).toThrow(/BOLD_SECRET_KEY/);
  });
  it('en producción con la llave arranca y la guarda sin espacios', () => {
    expect(parseEnv({ ...prod, BOLD_SECRET_KEY: ' k ' }).BOLD_SECRET_KEY).toBe('k');
  });
  it('en producción no se permite el modo de pruebas de Bold', () => {
    expect(() => parseEnv({ ...prod, BOLD_SECRET_KEY: 'k', BOLD_SANDBOX: 'true' })).toThrow(/BOLD_SANDBOX/);
  });
  it('fuera de producción las llaves de Bold son opcionales y el modo de pruebas vale', () => {
    const p = parseEnv({ ...base, BOLD_SANDBOX: 'true' });
    expect(p.BOLD_SANDBOX).toBe(true);
    expect(p.BOLD_SECRET_KEY).toBe('');
  });
});
