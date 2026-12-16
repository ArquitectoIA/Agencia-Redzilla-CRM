import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AccountScoped, PermitidoBloqueada, PlatformAdmin } from '../../common/decorators/auth.decorators.js';
import { TenancyService } from './tenancy.service.js';
import {
  createAccountSchema,
  createAgencySchema,
  updateAccountPlanSchema,
  updateAccountPlanDueSchema,
  updateAccountPlanPeriodSchema,
  updateAccountSettingsSchema,
  updateTenantStatusSchema,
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
  createAgency(@Body({ schema: createAgencySchema }) body: CreateAgencyInput) {
    return this.tenancy.createAgency(body);
  }

  @Patch('agencies/:id/status')
  setAgencyStatus(@Param('id') id: string, @Body({ schema: updateTenantStatusSchema }) body: { status: 'ACTIVE' | 'SUSPENDED' }) {
    return this.tenancy.setAgencyStatus(id, body.status);
  }

  @Get('accounts')
  listAccounts(@Query('agencyId') agencyId?: string) {
    return this.tenancy.listAccounts(agencyId);
  }

  @Post('accounts')
  createAccount(@Body({ schema: createAccountSchema }) body: CreateAccountInput) {
    return this.tenancy.createAccount(body);
  }

  @Patch('accounts/:id/plan')
  setAccountPlan(@Param('id') id: string, @Body({ schema: updateAccountPlanSchema }) body: { plan: string }) {
    return this.tenancy.setAccountPlan(id, body.plan);
  }

  @Patch('accounts/:id/plan-vence')
  setAccountPlanDue(@Param('id') id: string, @Body({ schema: updateAccountPlanDueSchema }) body: { vence: string | null }) {
    return this.tenancy.setAccountPlanDue(id, body.vence);
  }

  @Patch('accounts/:id/plan-periodo')
  setAccountPlanPeriod(@Param('id') id: string, @Body({ schema: updateAccountPlanPeriodSchema }) body: { periodo: string }) {
    return this.tenancy.setAccountPlanPeriod(id, body.periodo);
  }

  @Patch('accounts/:id/status')
  setAccountStatus(@Param('id') id: string, @Body({ schema: updateTenantStatusSchema }) body: { status: 'ACTIVE' | 'SUSPENDED' }) {
    return this.tenancy.setAccountStatus(id, body.status);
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
