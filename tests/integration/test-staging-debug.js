// Quick test to verify staging stores full work items

import { stageDeletion, getStagedDeletion } from './dist/cache/staging-cache.js';

const mockWorkItem = {
  workItemId: 999,
  title: "Test Item",
  categoryId: 1,
  stageId: 2,
  isCompleted: false,
  description: "Test description",
  tags: [1, 2],
  importanceLevelId: 3
};

const input = {
  projectId: 123458,
  workItemIds: [999],
  workItems: [mockWorkItem]
};

const preview = {
  totalItems: 1,
  exceedsCache: false,
  itemsAtRisk: 0,
  breakdown: { completed: 0, inProgress: 0, inClosedSprints: 0, withLoggedHours: 0 },
  samples: []
};

const token = stageDeletion(input, preview);
console.log('Token:', token);

const staged = getStagedDeletion(token);
console.log('Staged workItems[0]:', JSON.stringify(staged.workItems[0], null, 2));
console.log('Has categoryId?', 'categoryId' in staged.workItems[0]);
console.log('Has description?', 'description' in staged.workItems[0]);
