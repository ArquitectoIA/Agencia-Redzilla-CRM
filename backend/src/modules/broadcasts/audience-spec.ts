import type { AudienceFilters, AudienceSpec } from './audience.service.js';
import type { Definition } from './definition.schema.js';

/** La audiencia guardada (fechas como texto) a la que entiende `audience.resolve`. */
export function audienceSpecOf(stored: Definition['audience']): AudienceSpec {
  const f = stored.filters;
  const filters: AudienceFilters | undefined = f && {
    ...(f.tagIds ? { tagIds: f.tagIds } : {}),
    ...(f.stageIds ? { stageIds: f.stageIds } : {}),
    ...(f.ownerIds ? { ownerIds: f.ownerIds } : {}),
    ...(f.channelIds ? { channelIds: f.channelIds } : {}),
    ...(f.lastMessage ? { lastMessage: { ...(f.lastMessage.before ? { before: new Date(f.lastMessage.before) } : {}), ...(f.lastMessage.after ? { after: new Date(f.lastMessage.after) } : {}) } } : {}),
  };
  return { ...(stored.all ? { all: true } : {}), ...(stored.importId ? { importId: stored.importId } : {}), ...(filters ? { filters } : {}) };
}
