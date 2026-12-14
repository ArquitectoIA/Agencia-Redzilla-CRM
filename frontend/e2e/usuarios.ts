/** Usuarios de la base de demostración (`pnpm db:seed` en backend/; la contraseña está en el README). */
export const USUARIOS = {
  gerente: "gerente@redzilla.co",
  propietario: "daniel@redzilla.co",
  asesor: "asesor1@redzilla.co",
  asesor2: "asesor2@redzilla.co",
  observador: "observador@redzilla.co",
  otraEmpresa: "dueno@sonrisa.co",
  /** Equipo de la plataforma: entra al administrador. */
  operador: "operador@redzy.app",
} as const;

export type Rol = keyof typeof USUARIOS;
