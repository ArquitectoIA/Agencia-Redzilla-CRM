import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context.js';
import { createSchema, updateSchema } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';

/** Las credenciales de WhatsApp guardan el token y el identificador de la cuenta (WABA): cambiar uno no borra el otro. */
describe('ChannelsService: credenciales de un canal', () => {
  const encrypt = (plain: string) => `enc:${plain}`;
  const decrypt = (sealed: string) => {
    if (!sealed.startsWith('enc:')) throw new Error('no se puede descifrar');
    return sealed.slice(4);
  };

  function setup(stored: string | null) {
    const channel = { id: 'ch1', accountId: 'acc', type: 'WHATSAPP', credentials: stored };
    const update = vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...channel, ...data }));
    const create = vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'ch1', ...data }));
    const findFirst = vi.fn().mockResolvedValue(channel);
    const service = new ChannelsService(
      { channelConnection: { findFirst, update, create } } as never,
      { encrypt, decrypt } as never,
      { log: vi.fn() } as never,
      [],
    );
    const saved = (mock: typeof update) => {
      const value = mock.mock.calls[0]![0].data.credentials as string | undefined;
      return value ? (JSON.parse(decrypt(value)) as Record<string, unknown>) : value;
    };
    return { service, create, update, findFirst, saved };
  }
  const asOwner = <T>(fn: () => Promise<T>) => TenantContext.run({ userId: 'u', accountId: 'acc', role: 'OWNER', isPlatformAdmin: false }, fn);
  const both = encrypt(JSON.stringify({ accessToken: 'viejo', wabaId: 'waba-1' }));

  it('al crear guarda el token y el WABA', async () => {
    const { service, create, saved } = setup(null);
    await asOwner(() => service.create({ type: 'WHATSAPP', name: 'Ventas', externalId: '123', accessToken: 'tk', wabaId: 'waba-1' }));
    expect(saved(create)).toEqual({ accessToken: 'tk', wabaId: 'waba-1' });
  });

  it('cambiar el token conserva el WABA', async () => {
    const { service, update, saved } = setup(both);
    await asOwner(() => service.update('ch1', { accessToken: 'nuevo' }));
    expect(saved(update)).toEqual({ accessToken: 'nuevo', wabaId: 'waba-1' });
  });

  it('cambiar el WABA conserva el token', async () => {
    const { service, update, saved } = setup(both);
    await asOwner(() => service.update('ch1', { wabaId: 'waba-2' }));
    expect(saved(update)).toEqual({ accessToken: 'viejo', wabaId: 'waba-2' });
  });

  it('sin token ni WABA nuevos no toca las credenciales', async () => {
    const { service, update } = setup(both);
    await asOwner(() => service.update('ch1', { name: 'Otro' }));
    expect(update.mock.calls[0]![0].data.credentials).toBeUndefined();
  });

  it('rechaza guardar un WABA en un canal sin token', async () => {
    const { service, update } = setup(null);
    await expect(asOwner(() => service.update('ch1', { wabaId: 'waba-2' }))).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it('si las credenciales guardadas ya no se descifran, un token nuevo las reemplaza', async () => {
    const { service, update, saved } = setup('basura');
    await asOwner(() => service.update('ch1', { accessToken: 'nuevo' }));
    expect(saved(update)).toEqual({ accessToken: 'nuevo' });
  });

  it('la validación de entrada deja pasar el WABA, sin espacios, al crear y al actualizar', () => {
    expect(createSchema.parse({ type: 'WHATSAPP', name: 'Ventas', wabaId: ' 1001 ' }).wabaId).toBe('1001');
    expect(updateSchema.parse({ wabaId: ' 2333366284060313 ' }).wabaId).toBe('2333366284060313');
  });

  it('el ID de la cuenta son solo números: un token pegado ahí por error no se guarda ni se vuelve visible', () => {
    for (const wabaId of ['EAAGm0PX4ZCpsBAtoken', 'persona@correo.com', '12 34', '']) {
      expect(updateSchema.safeParse({ wabaId }).success).toBe(false);
      expect(createSchema.safeParse({ type: 'WHATSAPP', name: 'Ventas', wabaId }).success).toBe(false);
    }
  });

  it('un canal que no es de la cuenta activa no se modifica', async () => {
    const { service, update, findFirst } = setup(both);
    findFirst.mockResolvedValue(null);
    await expect(asOwner(() => service.update('ajeno', { name: 'x' }))).rejects.toThrow(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });

  it('busca el canal solo dentro de la cuenta activa', async () => {
    const { service, findFirst } = setup(both);
    await asOwner(() => service.update('ch1', { accessToken: 'nuevo' }));
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'ch1', accountId: 'acc' } });
  });

  it('al guardar devuelve el ID de la cuenta para verlo en pantalla, nunca el token ni lo cifrado', async () => {
    const { service } = setup(both);
    const result = await asOwner(() => service.update('ch1', { wabaId: 'cuenta-de-mensajes' }));
    expect(result).toMatchObject({ wabaId: 'cuenta-de-mensajes', hasCredentials: true });
    expect(JSON.stringify(result)).not.toMatch(/viejo|accessToken|"credentials"|enc:/);
  });
});
