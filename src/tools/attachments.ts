/**
 * File Attachment management tools
 */
import path from 'path';
import FormData from 'form-data';
import { ToolDefinition } from './types.js';
import { readFileAsBuffer, getMimeType, validateFilePath, writeBufferToFile } from '../utils/file.js';

// ============================================================================
// Type Definitions
// ============================================================================

interface UploadAttachmentArgs {
  projectId: number;
  workItemId: number;
  filePath: string;
  description?: string;
}

interface ListAttachmentsArgs {
  projectId: number;
  workItemId: number;
  offset?: number;
  limit?: number;
}

interface GetAttachmentArgs {
  projectId: number;
  workItemId: number;
  attachmentId: number;
}

interface DownloadAttachmentArgs {
  projectId: number;
  workItemId: number;
  attachmentId: number;
  savePath: string;
  overwrite?: boolean;
}

interface DeleteAttachmentArgs {
  projectId: number;
  workItemId: number;
  attachmentId: number;
}

interface SetCardPictureArgs {
  projectId: number;
  workItemId: number;
  attachmentId: number;
}

// ============================================================================
// Tool Definitions
// ============================================================================

export const uploadAttachment: ToolDefinition<UploadAttachmentArgs> = {
  name: 'upload_attachment',
  description: 'Upload a file attachment to a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      filePath: { type: 'string', description: 'Local file path to upload' },
      description: { type: 'string', description: 'Optional file description' },
    },
    required: ['workItemId', 'filePath'],
  },
  handler: async (args, ctx) => {
    // Validate file exists
    await validateFilePath(args.filePath);

    // Read file
    const fileBuffer = await readFileAsBuffer(args.filePath);
    const filename = path.basename(args.filePath);
    const mimeType = getMimeType(args.filePath);

    // Create multipart form
    const formData = new FormData();
    formData.append('file', fileBuffer, {
      filename,
      contentType: mimeType,
    });

    if (args.description) {
      formData.append('description', args.description);
    }

    // Upload (use FormData directly - httpRequest will handle multipart)
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments`,
      'POST',
      formData
    );

    // Invalidate cache
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}`);
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}/attachments`);

    return result;
  },
};

export const listAttachments: ToolDefinition<ListAttachmentsArgs> = {
  name: 'list_attachments',
  description: 'List file attachments for a work item with pagination',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 20, max: 100)', minimum: 1, maximum: 100 },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    let endpoint = `/projects/${args.projectId}/workitems/${args.workItemId}/attachments`;
    const params = new URLSearchParams();
    if (args.offset) params.append('offset', String(args.offset));
    if (args.limit) params.append('limit', String(args.limit));
    if (params.toString()) endpoint += `?${params}`;

    const data = await ctx.httpRequest<{
      totalCount: number;
      offset: number;
      limit: number;
      items: unknown[];
    }>(endpoint);

    return {
      totalCount: data.totalCount,
      offset: data.offset,
      limit: data.limit,
      items: data.items,
      hasMore: data.offset + data.items.length < data.totalCount,
    };
  },
};

export const getAttachment: ToolDefinition<GetAttachmentArgs> = {
  name: 'get_attachment',
  description: 'Get attachment metadata and download URL',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      attachmentId: { type: 'number', description: 'Attachment ID' },
    },
    required: ['workItemId', 'attachmentId'],
  },
  handler: async (args, ctx) => {
    return ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments/${args.attachmentId}`
    );
  },
};

export const downloadAttachment: ToolDefinition<DownloadAttachmentArgs> = {
  name: 'download_attachment',
  description: 'Download a file attachment to local disk',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      attachmentId: { type: 'number', description: 'Attachment ID' },
      savePath: { type: 'string', description: 'Local path to save file' },
      overwrite: { type: 'boolean', description: 'Overwrite existing file (default: false)' },
    },
    required: ['workItemId', 'attachmentId', 'savePath'],
  },
  handler: async (args, ctx) => {
    // Get attachment metadata (includes download URL)
    const metadata = await ctx.httpRequest<{
      file: {
        name: string;
        url: string;
        size: number;
      };
    }>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments/${args.attachmentId}`
    );

    // Download from pre-signed URL (no auth needed)
    const response = await fetch(metadata.file.url);
    if (!response.ok) {
      throw new Error(`Download failed: HTTP ${response.status}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    // Save to disk
    const savedPath = await writeBufferToFile(args.savePath, buffer);

    return {
      success: true,
      savedPath,
      fileSize: buffer.byteLength,
      filename: metadata.file.name,
    };
  },
};

export const deleteAttachment: ToolDefinition<DeleteAttachmentArgs> = {
  name: 'delete_attachment',
  description: 'Delete a file attachment',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      attachmentId: { type: 'number', description: 'Attachment ID' },
    },
    required: ['workItemId', 'attachmentId'],
  },
  handler: async (args, ctx) => {
    await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments/${args.attachmentId}`,
      'DELETE'
    );

    // Invalidate cache
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}`);
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}/attachments`);

    return { success: true };
  },
};

export const setAttachmentAsCardPicture: ToolDefinition<SetCardPictureArgs> = {
  name: 'set_attachment_as_card_picture',
  description: 'Set an image attachment as the work item card thumbnail (requires image file)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID' },
      workItemId: { type: 'number', description: 'Work item ID' },
      attachmentId: { type: 'number', description: 'Attachment ID' },
    },
    required: ['workItemId', 'attachmentId'],
  },
  handler: async (args, ctx) => {
    // Pre-validate that attachment is an image (optional - API will reject anyway)
    const attachment = await ctx.httpRequest<{
      file: { isImage: boolean; name: string };
    }>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments/${args.attachmentId}`
    );

    if (!attachment.file.isImage) {
      throw new Error(
        `Cannot set non-image file "${attachment.file.name}" as card picture. Upload a PNG/JPG image instead.`
      );
    }

    await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/attachments/${args.attachmentId}`,
      'PUT'
    );

    return { success: true };
  },
};
