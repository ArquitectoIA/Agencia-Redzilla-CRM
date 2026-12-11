import { HIT_TARGET, HIT_WINDOW, MIN_RESOLVED, SIMILARITY_EDITED_MIN, SIMILARITY_HIT_MIN, classify, isHit, normalize, similarity, summarize } from './suggestion-metrics.js';

describe('Normalizar el texto', () => {
  it('quita espacios de los bordes y junta los repetidos, sin cambiar mayúsculas', () => {
    expect(normalize('  Hola   que\n\ttal  ')).toBe('Hola que tal');
  });
});

describe('Parecido entre dos textos (0 a 1)', () => {
  it('textos iguales dan 1 y vacíos dan 0', () => {
    expect(similarity('Con gusto te ayudo', 'Con gusto te ayudo')).toBe(1);
    expect(similarity('', 'Hola')).toBe(0);
    expect(similarity('', '')).toBe(0);
  });

  it('ignora mayúsculas y espacios de más', () => {
    expect(similarity('Hola  MUNDO', 'hola mundo')).toBe(1);
  });

  it('una edición pequeña da un parecido alto y un texto sin relación da uno bajo', () => {
    expect(similarity('Con gusto te ayudo con tu pedido', 'Con gusto te ayudo con tu pedido hoy')).toBeGreaterThan(0.9);
    expect(similarity('Con gusto te ayudo con tu pedido', 'Nos vemos mañana en la reunión')).toBeLessThan(0.3);
  });

  it('un texto de un solo carácter solo se parece a sí mismo', () => {
    expect(similarity('a', 'a')).toBe(1);
    expect(similarity('a', 'b')).toBe(0);
  });

  it('es simétrico', () => {
    expect(similarity('buenos días señor', 'buenas tardes señora')).toBeCloseTo(similarity('buenas tardes señora', 'buenos días señor'), 10);
  });
});

describe('Clasificar lo que la persona envió frente a lo propuesto', () => {
  it('el mismo texto (tras normalizar) es «enviada igual»', () => {
    expect(classify('Hola, con gusto.', '  Hola,  con gusto. ')).toEqual({ status: 'SENT_AS_IS', similarity: 1 });
  });

  it('solo cambiar mayúsculas cuenta como editada, con parecido 1', () => {
    expect(classify('Hola, con gusto.', 'hola, con gusto.')).toEqual({ status: 'EDITED', similarity: 1 });
  });

  it('un cambio pequeño es «editada» y guarda el parecido', () => {
    const r = classify('Con gusto te ayudo con tu pedido', 'Con gusto te ayudo con tu pedido hoy');
    expect(r.status).toBe('EDITED');
    expect(r.similarity).toBeGreaterThan(0.9);
  });

  it('un texto sin relación es «no usada»', () => {
    expect(classify('Con gusto te ayudo con tu pedido', 'Nos vemos mañana en la reunión').status).toBe('UNUSED');
  });

  it('justo en el límite de 0.3 ya es «editada» y justo debajo es «no usada»', () => {
    // Textos de bigramas conocidos: «abcd» / «abxy» comparten solo «ab» → 2*1/(3+3)=0.333.. ; «abcd» / «wxyz» no comparten nada.
    expect(similarity('abcd', 'abxy')).toBeCloseTo(1 / 3, 10);
    expect(classify('abcd', 'abxy').status).toBe('EDITED');
    expect(classify('abcd', 'wxyz')).toEqual({ status: 'UNUSED', similarity: 0 });
    expect(SIMILARITY_EDITED_MIN).toBe(0.3);
  });
});

describe('Qué cuenta como acierto', () => {
  it('«enviada igual» es acierto siempre', () => {
    expect(isHit({ status: 'SENT_AS_IS', similarity: 1 })).toBe(true);
  });

  it('«editada» es acierto solo con parecido de 0.8 o más', () => {
    expect(isHit({ status: 'EDITED', similarity: SIMILARITY_HIT_MIN })).toBe(true);
    expect(isHit({ status: 'EDITED', similarity: 0.79 })).toBe(false);
    expect(isHit({ status: 'EDITED', similarity: null })).toBe(false);
  });

  it('«no usada», «reemplazada» y «pendiente» no son acierto', () => {
    for (const status of ['UNUSED', 'SUPERSEDED', 'PENDING'] as const) expect(isHit({ status, similarity: 1 })).toBe(false);
  });
});

describe('Resumen del acierto', () => {
  const filas = (hits: number, total: number) =>
    Array.from({ length: total }, (_, i) => ({ status: i < hits ? ('SENT_AS_IS' as const) : ('UNUSED' as const), similarity: i < hits ? 1 : 0 }));

  it('sin resueltas no hay porcentaje ni recomendación', () => {
    expect(summarize([])).toEqual({ resolved: 0, hits: 0, accuracy: null, ready: false });
  });

  it('las pendientes no cuentan como resueltas', () => {
    expect(summarize([{ status: 'PENDING', similarity: null }]).resolved).toBe(0);
  });

  it('con 30 resueltas y 90 % exacto ya está lista; con 29 resueltas no', () => {
    expect(summarize(filas(27, 30))).toMatchObject({ resolved: 30, hits: 27, accuracy: 0.9, ready: true });
    expect(summarize(filas(26, 29)).ready).toBe(false);
    expect(MIN_RESOLVED).toBe(30);
    expect(HIT_TARGET).toBe(0.9);
  });

  it('con 30 resueltas y menos de 90 % no está lista', () => {
    expect(summarize(filas(26, 30)).ready).toBe(false);
  });

  it('solo cuenta las primeras 50 filas que recibe (las más recientes)', () => {
    const r = summarize([...filas(0, 50), ...filas(50, 50)]);
    expect(HIT_WINDOW).toBe(50);
    expect(r.resolved).toBe(50);
    expect(r.hits).toBe(0);
  });
});
