import { createSchema } from './contacts.controller.js';

/** Lo que acepta el alta manual de contactos: todo opcional, salvo un teléfono o un correo. */
describe('Alta manual: datos que se aceptan', () => {
  it('con solo teléfono basta', () => {
    expect(createSchema.safeParse({ phone: '300 111 2233' }).success).toBe(true);
  });

  it('con solo correo basta', () => {
    expect(createSchema.safeParse({ email: 'ana@correo.co' }).success).toBe(true);
  });

  it('sin teléfono ni correo se rechaza, aunque haya nombre', () => {
    const r = createSchema.safeParse({ firstName: 'Ana', lastName: 'Gómez', gender: 'FEMALE' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe('Escribe un teléfono o un correo');
  });

  it('un campo en blanco no cuenta: teléfono y correo vacíos se rechazan', () => {
    expect(createSchema.safeParse({ phone: '', email: '' }).success).toBe(false);
  });

  it('un correo en blanco junto a un teléfono se acepta y se trata como sin correo', () => {
    const r = createSchema.safeParse({ phone: '3001112233', email: '' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBeUndefined();
  });

  it('el nombre, los apellidos y el género son opcionales', () => {
    const r = createSchema.safeParse({ phone: '3001112233' });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.firstName).toBeUndefined();
      expect(r.data.lastName).toBeUndefined();
      expect(r.data.gender).toBeUndefined();
    }
  });

  it('recorta espacios', () => {
    const r = createSchema.safeParse({ phone: ' 3001112233 ', firstName: '  Ana ', lastName: ' Gómez  ' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ phone: '3001112233', firstName: 'Ana', lastName: 'Gómez' });
  });

  it('acepta los géneros de la lista y rechaza cualquier otro', () => {
    for (const gender of ['FEMALE', 'MALE', 'OTHER']) expect(createSchema.safeParse({ phone: '3001112233', gender }).success).toBe(true);
    expect(createSchema.safeParse({ phone: '3001112233', gender: 'UNKNOWN' }).success).toBe(false);
  });

  it('rechaza un correo mal escrito y textos demasiado largos', () => {
    expect(createSchema.safeParse({ email: 'no-es-correo' }).success).toBe(false);
    expect(createSchema.safeParse({ phone: '3001112233', firstName: 'a'.repeat(61) }).success).toBe(false);
    expect(createSchema.safeParse({ phone: '3001112233', lastName: 'a'.repeat(61) }).success).toBe(false);
  });
});
