import { describe, expect, it } from 'vitest';
import { SourceError, fetchPublicFile, isPrivateAddress, normalizeSourceUrl } from './source-url.js';

describe('normalizeSourceUrl', () => {
  it('una hoja de Google se descarga como CSV, con su pestaña si la trae', () => {
    expect(normalizeSourceUrl('https://docs.google.com/spreadsheets/d/1AbC_dEf-9/edit#gid=123456')).toEqual({
      kind: 'GOOGLE_SHEET',
      fetchUrl: 'https://docs.google.com/spreadsheets/d/1AbC_dEf-9/export?format=csv&gid=123456',
    });
    expect(normalizeSourceUrl('https://docs.google.com/spreadsheets/d/1AbC/edit?usp=sharing').fetchUrl).toBe('https://docs.google.com/spreadsheets/d/1AbC/export?format=csv');
    expect(normalizeSourceUrl('https://docs.google.com/spreadsheets/d/1AbC/edit?gid=77#gid=77').fetchUrl).toContain('gid=77');
  });
  it('cualquier otro enlace se deja como está', () => {
    expect(normalizeSourceUrl(' https://miempresa.co/clientes.csv ')).toEqual({ kind: 'LINK', fetchUrl: 'https://miempresa.co/clientes.csv' });
  });
  it('rechaza lo que no sirve', () => {
    for (const bad of ['', 'hola', 'ftp://x.co/a.csv', 'file:///etc/passwd', 'https://user:pass@x.co/a.csv', 'https://docs.google.com/document/d/abc/edit']) {
      expect(() => normalizeSourceUrl(bad), bad).toThrow(SourceError);
    }
  });
});

describe('isPrivateAddress', () => {
  it('las redes internas y reservadas no se visitan', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:10.0.0.5', 'no-es-ip']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });
  it('las direcciones públicas sí', () => {
    for (const ip of ['8.8.8.8', '142.250.78.14', '172.32.0.1', '172.15.0.1', '2607:f8b0:4005:80a::200e', '::ffff:8.8.8.8']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe('fetchPublicFile', () => {
  it('no sale a direcciones internas ni a puertos raros', async () => {
    await expect(fetchPublicFile('http://127.0.0.1/a.csv')).rejects.toMatchObject({ code: 'BLOCKED' });
    await expect(fetchPublicFile('http://169.254.169.254/latest/meta-data')).rejects.toMatchObject({ code: 'BLOCKED' });
    await expect(fetchPublicFile('http://[::1]/a.csv')).rejects.toMatchObject({ code: 'BLOCKED' });
    await expect(fetchPublicFile('https://ejemplo.co:8080/a.csv')).rejects.toMatchObject({ code: 'BLOCKED' });
    await expect(fetchPublicFile('http://localhost/a.csv')).rejects.toBeInstanceOf(SourceError); // el DNS lo resuelve a 127.0.0.1
  });
});
