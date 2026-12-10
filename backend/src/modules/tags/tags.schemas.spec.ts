import { crearSchema, tagSchema } from './tags.schemas.js';

describe('Etiquetas: lo que se acepta del cliente', () => {
  it('al crear deja pasar system: true', () => {
    expect(crearSchema.parse({ name: 'Pide factura', system: true })).toMatchObject({ system: true });
  });

  it('al editar descarta system, así una etiqueta no cambia de grupo', () => {
    expect(tagSchema.partial().parse({ name: 'Otra', system: true })).not.toHaveProperty('system');
  });

  it('nunca acepta una clave del sistema puesta por el cliente', () => {
    expect(crearSchema.parse({ name: 'X', systemKey: 'URGENTE' })).not.toHaveProperty('systemKey');
    expect(tagSchema.partial().parse({ systemKey: 'URGENTE' })).not.toHaveProperty('systemKey');
  });

  it('system tiene que ser verdadero o falso', () => {
    expect(() => crearSchema.parse({ name: 'X', system: 'si' })).toThrow();
  });
});
