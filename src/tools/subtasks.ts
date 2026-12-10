/**
 * Work item subtask (checklist) tools
 *
 * Subtasks are the checklist of a single work item, not child work items of a user story.
 * API v0: /projects/{projectId}/workitems/{workItemId}/subtasks. Subtasks carry no estimate field.
 */
import { ToolDefinition } from './types.js';

interface HacknPlanSubTask {
  projectId: number;
  workItemId: number;
  subTaskId: number;
  title: string;
  isCompleted: boolean;
  index: number;
  creationDate: string;
}

interface ListSubTasksArgs {
  projectId: number;
  workItemId: number;
}

interface AddSubTasksArgs {
  projectId: number;
  items: Array<{ workItemId: number; title: string }>;
}

interface UpdateSubTasksArgs {
  projectId: number;
  items: Array<{ workItemId: number; subTaskId: number; title?: string; isCompleted?: boolean; index?: number }>;
}

interface DeleteSubTasksArgs {
  projectId: number;
  items: Array<{ workItemId: number; subTaskId: number }>;
}

interface ItemError {
  index: number;
  error: string;
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const listSubTasks: ToolDefinition<ListSubTasksArgs> = {
  name: 'list_subtasks',
  description: 'List the checklist subtasks of a work item (not the child work items of a user story). Returns { items, total }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const subTasks = await ctx.httpRequest<HacknPlanSubTask[]>(`/projects/${args.projectId}/workitems/${args.workItemId}/subtasks`);
    const items = Array.isArray(subTasks) ? subTasks : [];
    return { items, total: items.length };
  },
};

export const addSubTasks: ToolDefinition<AddSubTasksArgs> = {
  name: 'add_subtasks',
  description: 'Add one or more checklist subtasks to work items (array-based, created in array order). Subtasks have no estimate field: put hours in the title if needed. Returns created subtasks and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Subtasks to add (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            title: { type: 'string', description: 'Subtask title' },
          },
          required: ['workItemId', 'title'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const created: HacknPlanSubTask[] = [];
    const errors: ItemError[] = [];

    // Sequential on purpose: the API appends each subtask, so the checklist keeps the array order
    for (const [index, item] of args.items.entries()) {
      try {
        const title = item.title.trim();
        if (title.length === 0) {
          throw new Error('Empty subtask title');
        }

        // API expects a plain string body; swagger documents the whole list as response, but the live API does not return it as an array
        const response = await ctx.httpRequest<HacknPlanSubTask[] | HacknPlanSubTask | null>(`/projects/${args.projectId}/workitems/${item.workItemId}/subtasks`, 'POST', title);
        const added = Array.isArray(response) ? response.filter((subTask) => subTask.title === title).pop() : (response !== null && typeof response === 'object' && 'subTaskId' in response ? response : undefined);
        if (added !== undefined) {
          created.push(added);
        }
      } catch (error) {
        errors.push({ index, error: toErrorMessage(error) });
      }
    }

    return { items: created, total: args.items.length, successful: args.items.length - errors.length, failed: errors.length, errors };
  },
};

export const updateSubTasks: ToolDefinition<UpdateSubTasksArgs> = {
  name: 'update_subtasks',
  description: 'Update one or more checklist subtasks (array-based, partial update): title, isCompleted (check / uncheck) and/or index (position).',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Subtasks to update (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            subTaskId: { type: 'number', description: 'The subtask ID (from list_subtasks)' },
            title: { type: 'string', description: 'New title' },
            isCompleted: { type: 'boolean', description: 'true checks the subtask, false unchecks it' },
            index: { type: 'number', description: 'New position in the checklist' },
          },
          required: ['workItemId', 'subTaskId'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const errors: ItemError[] = [];

    for (const [index, item] of args.items.entries()) {
      const { workItemId, subTaskId, ...fields } = item;
      try {
        await ctx.httpRequest(`/projects/${args.projectId}/workitems/${workItemId}/subtasks/${subTaskId}`, 'PATCH', fields);
      } catch (error) {
        errors.push({ index, error: toErrorMessage(error) });
      }
    }

    return { total: args.items.length, successful: args.items.length - errors.length, failed: errors.length, errors };
  },
};

export const deleteSubTasks: ToolDefinition<DeleteSubTasksArgs> = {
  name: 'delete_subtasks',
  description: 'Delete one or more checklist subtasks (array-based). Permanent: subtasks are not covered by the deletion cache.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Subtasks to delete (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            subTaskId: { type: 'number', description: 'The subtask ID (from list_subtasks)' },
          },
          required: ['workItemId', 'subTaskId'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const errors: ItemError[] = [];

    for (const [index, item] of args.items.entries()) {
      try {
        await ctx.httpRequest(`/projects/${args.projectId}/workitems/${item.workItemId}/subtasks/${item.subTaskId}`, 'DELETE');
      } catch (error) {
        errors.push({ index, error: toErrorMessage(error) });
      }
    }

    return { total: args.items.length, successful: args.items.length - errors.length, failed: errors.length, errors };
  },
};

export const subTaskTools: ToolDefinition[] = [
  listSubTasks,
  addSubTasks,
  updateSubTasks,
  deleteSubTasks,
];
