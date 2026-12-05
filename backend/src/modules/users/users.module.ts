import { Module } from '@nestjs/common';
import { UsersController } from './users.controller.js';
import { MemberChangeGuards } from './member-change-guards.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController],
  providers: [UsersService, MemberChangeGuards],
  exports: [UsersService, MemberChangeGuards],
})
export class UsersModule {}
