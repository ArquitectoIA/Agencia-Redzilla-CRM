import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { AccountScoped } from '../../common/decorators/auth.decorators.js';
import { TenantContext } from '../../common/context/tenant-context.js';
import { SequencesService } from './sequences.service.js';
import { enrollSchema, patchSequenceSchema, sequenceSchema, type SequenceInput, type SequencePatch } from './sequences.schema.js';
import { z } from 'zod';

@Controller('sequences')
export class SequencesController {
  constructor(private readonly sequences: SequencesService) {}

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get()
  list() {
    return this.sequences.list();
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id')
  get(@Param('id') id: string) {
    return this.sequences.get(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post()
  create(@Body({ schema: sequenceSchema }) body: SequenceInput) {
    return this.sequences.create(body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: patchSequenceSchema }) body: SequencePatch) {
    return this.sequences.update(id, body);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.sequences.remove(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Get(':id/enrollments')
  enrollments(@Param('id') id: string) {
    return this.sequences.enrollments(id);
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/enroll')
  @HttpCode(200)
  enroll(@Param('id') id: string, @Body({ schema: enrollSchema }) body: z.infer<typeof enrollSchema>) {
    return this.sequences.enroll(TenantContext.current().accountId, id, body.personIds, 'MANUAL');
  }

  @AccountScoped('OWNER', 'ADMIN', 'MANAGER')
  @Post(':id/enrollments/:enrollmentId/stop')
  @HttpCode(204)
  stop(@Param('id') id: string, @Param('enrollmentId') enrollmentId: string) {
    return this.sequences.stop(id, enrollmentId);
  }
}
