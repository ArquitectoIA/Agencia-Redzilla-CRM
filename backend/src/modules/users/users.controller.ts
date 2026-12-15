import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { UsersService } from './users.service.js';

const roleEnum = z.enum(['OWNER', 'ADMIN', 'MANAGER', 'ADVISOR', 'VIEWER']);
const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email(), role: roleEnum });
const updateMemberSchema = z.object({ role: roleEnum.optional(), isActive: z.boolean().optional(), canManageTemplates: z.boolean().optional(), canSendBroadcasts: z.boolean().optional() });
const viewSchema = z.object({ ficha: z.boolean().nullable().optional(), menuCompacto: z.boolean().nullable().optional() });
const presenceSchema = z.object({ presence: z.enum(['ONLINE', 'BUSY', 'OFFLINE']) });

@Controller('members')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @AccountScoped()
  @Get()
  list() {
    return this.users.listMembers();
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Post('invite')
  invite(@Body({ schema: inviteSchema }) body: z.infer<typeof inviteSchema>) {
    return this.users.invite(body.email, body.role);
  }

  @AccountScoped('OWNER', 'ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateMemberSchema }) body: z.infer<typeof updateMemberSchema>) {
    return this.users.updateMember(id, body);
  }

  @AccountScoped()
  @Get('me/view')
  viewPreferences() {
    return this.users.getViewPreferences();
  }

  @AccountScoped()
  @Put('me/view')
  setViewPreferences(@Body({ schema: viewSchema }) body: z.infer<typeof viewSchema>) {
    return this.users.setViewPreferences(body);
  }

  @AccountScoped()
  @Patch('me/presence')
  presence(@Body({ schema: presenceSchema }) body: z.infer<typeof presenceSchema>) {
    return this.users.setPresence(body.presence);
  }
}
