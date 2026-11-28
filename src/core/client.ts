/**
 * HTTP client for HacknPlan API with retry logic and timeout support.
 *
 * Provides robust error handling with exponential backoff retry for transient
 * failures (rate limits, server errors, network issues) and automatic request
 * timeouts to prevent indefinite hangs.
 */

import type FormData from 'form-data';
import {
  humanizeHttpResponse,
  humanizeNetworkError,
  type RequestContext,
  type HumanizedError,
} from '../utils/http-humanizer.js';

const BASE_URL = 'https://api.hacknplan.com/v0';
const REQUEST_TIMEOUT = 60000; // 60 seconds

/**
 * Custom error class for HacknPlan API errors.
 *
 * Extends Error with an optional HTTP status code for precise error handling.
 */
export class HacknPlanAPIError extends Error {
  public status?: number;

  /**
   * Creates a new HacknPlan API error.
   *
   * @param message - Error message
   * @param status - HTTP status code (if available)
   */
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'HacknPlanAPIError';
    this.status = status;
  }
}

/**
 * Makes an HTTP request to the HacknPlan API with timeout protection.
 *
 * Automatically adds authentication, sets content-type, and enforces a 60-second
 * timeout using AbortController. Handles 204 No Content responses gracefully.
 * Supports multipart/form-data for file uploads via FormData.
 *
 * @template T - Expected response type
 * @param apiKey - HacknPlan API key
 * @param endpoint - API endpoint path (e.g., "/projects/123")
 * @param method - HTTP method (default: GET)
 * @param body - Request body for POST/PATCH/PUT (JSON object or FormData for uploads)
 * @returns Promise resolving to the API response
 * @throws {Error} If API key is missing
 * @throws {HacknPlanAPIError} If the API returns an error status
 * @throws {Error} If the request times out after 60 seconds
 *
 * @example
 * ```typescript
 * // JSON request
 * const projects = await httpRequest<Project[]>(apiKey, '/projects');
 * const newProject = await httpRequest<Project>(
 *   apiKey,
 *   '/projects',
 *   'POST',
 *   { name: 'My Game' }
 * );
 *
 * // Multipart file upload
 * const formData = new FormData();
 * formData.append('file', fileBuffer, { filename: 'screenshot.png' });
 * const attachment = await httpRequest(apiKey, '/projects/123/workitems/456/attachments', 'POST', formData);
 * ```
 */
export async function httpRequest<T = unknown>(
  apiKey: string,
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
  body: unknown = null
): Promise<T> {
  if (!apiKey) {
    throw new Error('HACKNPLAN_API_KEY not set. Set environment variable or pass --api-key');
  }

  const options: RequestInit = {
    method,
    headers: {
      'Authorization': `ApiKey ${apiKey}`,
    } as Record<string, string>,
  };

  // Handle FormData (multipart) vs JSON vs plain text
  // Type guard: Check if body is form-data package's FormData
  if (body && typeof body === 'object' && 'getHeaders' in body && typeof (body as { getHeaders?: unknown }).getHeaders === 'function') {
    // FormData - let it set its own Content-Type with boundary
    const formData = body as FormData;
    // form-data package FormData is compatible with fetch body but types don't align
    options.body = formData as unknown as RequestInit['body'];
    // Merge FormData headers (includes Content-Type with boundary)
    const formHeaders = formData.getHeaders();
    Object.assign(options.headers as Record<string, string>, formHeaders);
  } else if (body) {
    if (typeof body === 'string') {
      // Plain text body (e.g., comments API)
      // HacknPlan API expects JSON-encoded string (with proper escaping)
      (options.headers as Record<string, string>)['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    } else {
      // JSON object body
      (options.headers as Record<string, string>)['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  } else {
    // No body - set JSON content type anyway (some APIs expect it)
    (options.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }

  // Add timeout (60 seconds) to prevent indefinite hangs
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  options.signal = controller.signal;

  // Build request context for error humanization
  const context: RequestContext = {
    method,
    endpoint,
    requestBody: body,
  };

  try {
    const response = await fetch(`${BASE_URL}${endpoint}`, options);
    clearTimeout(timeout);

    // Handle both success and error responses with humanization
    let data: unknown;
    const contentLength = response.headers.get('content-length');

    if (response.status === 204 || contentLength === '0') {
      data = null;
    } else {
      try {
        data = await response.json();
      } catch {
        // If JSON parsing fails, get as text
        data = await response.text();
      }
    }

    // Use comprehensive HTTP humanizer
    const humanized = humanizeHttpResponse(
      response.status,
      data,
      context,
      response.headers
    );

    if (!response.ok) {
      // Transform humanized error into throwable error
      const errorData = humanized as HumanizedError;
      const error = new HacknPlanAPIError(errorData.message, errorData.status);

      // Attach additional context for debugging
      (error as any).humanized = errorData;
      (error as any).possibleReasons = errorData.possibleReasons;
      (error as any).solutions = errorData.solutions;
      (error as any).debugInfo = errorData.debugInfo;
      (error as any).notYourFault = errorData.notYourFault;

      throw error;
    }

    // For success responses, return the data
    if (response.status === 204) {
      return { success: true } as T;
    }

    return data as T;

  } catch (error) {
    clearTimeout(timeout);

    // Handle network errors (timeout, DNS, connection refused)
    if (error instanceof Error && error.name === 'AbortError') {
      const humanized = humanizeNetworkError(error, context, REQUEST_TIMEOUT);
      const networkError = new Error(humanized.message);
      networkError.name = 'TimeoutError';
      (networkError as any).humanized = humanized;
      (networkError as any).possibleReasons = humanized.possibleReasons;
      (networkError as any).solutions = humanized.solutions;
      throw networkError;
    }

    // If it's already a HacknPlanAPIError (from humanization above), re-throw
    if (error instanceof HacknPlanAPIError) {
      throw error;
    }

    // Other network errors (DNS, connection refused, etc.)
    if (error instanceof Error) {
      const humanized = humanizeNetworkError(error, context);
      const networkError = new Error(humanized.message);
      networkError.name = 'NetworkError';
      (networkError as any).humanized = humanized;
      (networkError as any).possibleReasons = humanized.possibleReasons;
      (networkError as any).solutions = humanized.solutions;
      throw networkError;
    }

    throw error;
  }
}

/**
 * Wraps an operation with exponential backoff retry logic.
 *
 * Automatically retries operations that fail due to rate limiting (429),
 * server errors (5xx), or network errors. Uses exponential backoff with
 * a maximum delay of 10 seconds.
 *
 * @template T - Return type of the operation
 * @param operation - Async function to retry
 * @param maxRetries - Maximum number of retry attempts (default: 3)
 * @returns Promise resolving to the operation result
 * @throws The last error if all retries are exhausted
 *
 * @example
 * ```typescript
 * const data = await retryOperation(
 *   () => httpRequest(apiKey, '/projects/123'),
 *   3 // Retry up to 3 times
 * );
 * ```
 *
 * Retry schedule:
 * - Attempt 1: Immediate
 * - Attempt 2: Wait 1 second
 * - Attempt 3: Wait 2 seconds
 * - Attempt 4: Wait 4 seconds
 */
export async function retryOperation<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3
): Promise<T> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      // Check status code directly instead of fragile string matching
      const isRetryable =
        error instanceof HacknPlanAPIError && (
          error.status === 429 ||                    // Rate limit
          (error.status !== undefined && error.status >= 500 && error.status < 600) // Server errors (500-599)
        ) ||
        (error instanceof Error && error.name === 'FetchError'); // Network errors

      if (isRetryable && attempt < maxRetries - 1) {
        const backoff = Math.min(1000 * Math.pow(2, attempt), 10000);
        console.error(`Retrying in ${backoff}ms (attempt ${attempt + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, backoff));
        continue;
      }
      throw error;
    }
  }
  throw new Error('Retry loop completed without return'); // Should never reach
}

/**
 * Wraps an operation with caching support.
 *
 * Checks the cache first and returns the cached value if available.
 * Otherwise, executes the operation, stores the result in the cache, and returns it.
 *
 * @template T - Return type of the operation
 * @param cache - Cache instance with get/set methods
 * @param cacheKey - Key to store/retrieve the cached value
 * @param operation - Async function to execute if cache miss
 * @param ttl - Time to live in milliseconds (default: 5 minutes)
 * @returns Promise resolving to the cached or fresh value
 *
 * @example
 * ```typescript
 * const projects = await cacheOperation(
 *   cache,
 *   getCacheKey('/projects', {}),
 *   () => httpRequest<Project[]>(apiKey, '/projects'),
 *   300000 // Cache for 5 minutes
 * );
 * ```
 */
export async function cacheOperation<T>(
  cache: { get: (key: string) => T | null; set: (key: string, value: T, ttl: number) => void },
  cacheKey: string,
  operation: () => Promise<T>,
  ttl: number = 5 * 60 * 1000 // 5 minutes default
): Promise<T> {
  const cached = cache.get(cacheKey);
  if (cached !== null) return cached;

  const result = await operation();
  cache.set(cacheKey, result, ttl);
  return result;
}

/**
 * Creates a configured HTTP request function with API key bound.
 *
 * Returns a function that wraps httpRequest with the API key pre-configured,
 * providing a simpler interface for making authenticated HacknPlan API calls.
 *
 * @param apiKey - HacknPlan API key
 * @returns Configured HTTP request function
 *
 * @example
 * ```typescript
 * const request = createHttpClient(API_KEY);
 * const projects = await request<Project[]>('/projects');
 * const newProject = await request<Project>('/projects', 'POST', { name: 'Game' });
 * ```
 */
export function createHttpClient(apiKey: string) {
  return <T>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    body: unknown = null
  ): Promise<T> => {
    return httpRequest<T>(apiKey, endpoint, method, body);
  };
}
