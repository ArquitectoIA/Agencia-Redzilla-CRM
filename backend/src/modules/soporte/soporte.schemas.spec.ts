import { describe, expect, it } from 'vitest';
import { enlaceGrupoSchema, numeroAsistenciaSchema, videoSchema } from './soporte.schemas.js';

describe('esquemas de soporte (A7)', () => {
  it('el enlace del grupo debe empezar por https://chat.whatsapp.com/ y traer código', () => {
    expect(enlaceGrupoSchema.safeParse({ url: 'https://chat.whatsapp.com/AbC123' }).success).toBe(true);
    expect(enlaceGrupoSchema.safeParse({ url: ' https://chat.whatsapp.com/AbC123 ' }).success).toBe(true);
    for (const malo of ['', 'https://chat.whatsapp.com/', 'http://chat.whatsapp.com/x', 'https://evil.com/https://chat.whatsapp.com/x', 'javascript:alert(1)', 'https://chat.whatsapp.com/a b']) {
      expect(enlaceGrupoSchema.safeParse({ url: malo }).success, malo).toBe(false);
    }
  });

  it('el número deja solo dígitos, de 8 a 15, o vacío', () => {
    expect(numeroAsistenciaSchema.parse({ numero: '+57 300-111 2233' }).numero).toBe('573001112233');
    expect(numeroAsistenciaSchema.parse({ numero: '' }).numero).toBe('');
    for (const malo of ['123', 'abc12345678', '1'.repeat(16)]) expect(numeroAsistenciaSchema.safeParse({ numero: malo }).success, malo).toBe(false);
  });

  it('el video pide título, tema y un enlace https', () => {
    expect(videoSchema.safeParse({ titulo: 'a', tema: 'b', url: 'https://youtu.be/x' }).success).toBe(true);
    expect(videoSchema.safeParse({ titulo: 'a', tema: 'b', url: 'http://youtu.be/x' }).success).toBe(false);
    expect(videoSchema.safeParse({ titulo: 'a', tema: 'b', url: 'javascript:alert(1)' }).success).toBe(false);
    expect(videoSchema.safeParse({ titulo: ' ', tema: 'b', url: 'https://x.co' }).success).toBe(false);
    expect(videoSchema.safeParse({ titulo: 'a', tema: 'b', url: 'https://usuario:clave@x.co/v' }).success).toBe(false);
  });
});
