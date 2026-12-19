import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AccountScoped, CurrentUser, PermitidoBloqueada, PlatformAdmin, type AuthUser } from '../../common/decorators/auth.decorators.js';
import { TenancyService } from './tenancy.service.js';
import {
  createAccountSchema,
  createAgencySchema,
  updateAccountPlanSchema,
  updateAccountPlanDueSchema,
  updateAccountPlanPeriodSchema,
  updateAccountSettingsSchema,
  updateTenantStatusSchema,
  activarCuentaSchema,
  extenderPruebaSchema,
  suspenderCuentaSchema,
  entrarCuentaSchema,
  type CreateAccountInput,
  type CreateAgencyInput,
  type UpdateAccountSettingsInput,
} from './tenancy.schemas.js';

/** Panel central: administra agencias y cuentas con sus datos separados. */
@PlatformAdmin()
@Controller('admin')
export class PlatformAdminController {
  constructor(private readonly tenancy: TenancyService) {}

  @Get('agencies')
  listAgencies() {
    return this.tenancy.listAgencies();
  }

  @Post('agencies')
  createAgency(@CurrentUser() user: AuthUser, @Body({ schema: createAgencySchema }) body: CreateAgencyInput) {
    return this.tenancy.createAgency(body, user.id);
  }

  @Patch('agencies/:id/status')
  setAgencyStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateTenantStatusSchema }) body: { status: 'ACTIVE' | 'SUSPENDED' }) {
    return this.tenancy.setAgencyStatus(id, body.status, user.id);
  }

  @Get('accounts')
  listAccounts(@Query('agencyId') agencyId?: string) {
    return this.tenancy.listAccounts(agencyId);
  }

  @Post('accounts')
  createAccount(@CurrentUser() user: AuthUser, @Body({ schema: createAccountSchema }) body: CreateAccountInput) {
    return this.tenancy.createAccount(body, user.id);
  }

  @Patch('accounts/:id/plan')
  setAccountPlan(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateAccountPlanSchema }) body: { plan: string }) {
    return this.tenancy.setAccountPlan(id, body.plan, user.id);
  }

  @Patch('accounts/:id/plan-vence')
  setAccountPlanDue(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateAccountPlanDueSchema }) body: { vence: string | null }) {
    return this.tenancy.setAccountPlanDue(id, body.vence, user.id);
  }

  @Patch('accounts/:id/plan-periodo')
  setAccountPlanPeriod(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateAccountPlanPeriodSchema }) body: { periodo: string }) {
    return this.tenancy.setAccountPlanPeriod(id, body.periodo, user.id);
  }

  /** A6 · Las tres acciones del equipo sobre una empresa. Cada una pide su motivo y deja quién la hizo en la auditoría. */
  @Post('accounts/:id/suspender')
  suspender(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: suspenderCuentaSchema }) body: { motivo: string }) {
    return this.tenancy.suspenderCuenta(id, body.motivo, user.id);
  }

  /** G3 · Entrar a ver una cuenta pide el motivo y lo anota; sin esto el servidor no deja entrar al operador que no es miembro. */
  @Post('accounts/:id/entrar')
  @HttpCode(200)
  entrar(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: entrarCuentaSchema }) body: { motivo: string }) {
    return this.tenancy.entrarACuenta(id, body.motivo, user.id);
  }

  @Post('accounts/:id/extender-prueba')
  extenderPrueba(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: extenderPruebaSchema }) body: { dias: number; motivo: string }) {
    return this.tenancy.extenderPrueba(id, body.dias, body.motivo, user.id);
  }

  @Post('accounts/:id/activar')
  activar(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: activarCuentaSchema }) body: { hasta: string; motivo: string }) {
    return this.tenancy.activarCuenta(id, body.hasta, body.motivo, user.id);
  }
}

/** Ajustes de la cuenta activa. */
@Controller('account')
export class AccountController {
  constructor(private readonly tenancy: TenancyService) {}

  @AccountScoped()
  @PermitidoBloqueada()
  @Get()
  get() {
    return this.tenancy.getCurrentAccount();
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch()
  update(@Body({ schema: updateAccountSettingsSchema }) body: UpdateAccountSettingsInput) {
    return this.tenancy.updateCurrentAccount(body);
  }
}
