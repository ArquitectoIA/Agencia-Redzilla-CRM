export type StageKind = "OPEN" | "WON" | "LOST";

export interface Stage {
  id: string;
  pipelineId: string;
  name: string;
  position: number;
  probability: number;
  staleDays: number;
  kind: StageKind;
  isQualified: boolean;
  color: string | null;
}

export interface Pipeline {
  id: string;
  name: string;
  isDefault: boolean;
  stages: Stage[];
}

export interface Opportunity {
  id: string;
  pipelineId: string;
  stageId: string;
  personId: string;
  conversationId: string | null;
  ownerId: string | null;
  title: string;
  value: number;
  currency: string;
  score: number | null;
  stageEnteredAt: string;
  closedAt: string | null;
  lostReason: string | null;
  createdAt: string;
  updatedAt: string;
  stage?: Stage;
}

export interface BoardCard extends Opportunity {
  daysInStage: number;
  isStale: boolean;
  person: { id: string; name: string | null; identifiers: { type: string; value: string }[]; tags: { tag: { id: string; name: string; color: string } }[] };
}

export interface BoardColumn {
  stage: Stage;
  cards: BoardCard[];
  count: number;
  total: number;
  expected: number;
}

export interface Board {
  pipeline: Pipeline;
  columns: BoardColumn[];
}

export interface MoveInput {
  stageId: string;
  value?: number;
  lostReason?: string;
  lostNote?: string;
}
