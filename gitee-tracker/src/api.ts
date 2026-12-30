import type { SourceControlJsonObject, SourceControlOutboundResponse } from '@openchamber/sdk';

// One outbound call from a provider call: a request function bound to the
// call's handle, plus the instance origin (https://gitee.com by default).
export type GiteeCall = {
  instance: string;
  request: (options: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<SourceControlOutboundResponse>;
};

export class CallError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const giteeFailure = (response: SourceControlOutboundResponse): CallError => {
  if (response.status === 401) return new CallError('Gitee refused the credential.', 401);
  if (response.status === 403) return new CallError('Gitee refused the request (rate limit or forbidden).', 403);
  let message = `Gitee answered ${response.status}.`;
  try {
    const parsed: { message?: string } = JSON.parse(response.body);
    if (parsed.message) message = `Gitee answered ${response.status}: ${parsed.message}`;
  } catch {
    // The status says enough.
  }
  return new CallError(message, response.status);
};

/** JSON or form-encoded GET/POST/PATCH against the instance's Gitee API v5. */
export const giteeApi = <T>(call: GiteeCall, method: 'GET' | 'POST' | 'PATCH', path: string, options: { query?: Record<string, string>; body?: SourceControlJsonObject; form?: Record<string, string> } = {}): Promise<T> => {
  const headers: Record<string, string> = { accept: 'application/json' };
  let body: string | undefined;
  if (options.form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(options.form).toString();
  } else if (options.body) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const responseP = call.request({
    method,
    path,
    query: options.query,
    headers,
    body,
  });
  return responseP.then((response) => {
    if (response.status >= 400) throw giteeFailure(response);
    if (response.status === 204) return undefined as T;
    try {
      return JSON.parse(response.body) as T;
    } catch {
      throw new CallError('Gitee answered with something other than JSON.', 502);
    }
  });
};

/** Answer null for a 404, pass other failures through. */
export const orNull = async <T>(request: Promise<T>): Promise<T | null> => {
  try {
    return await request;
  } catch (error) {
    if (error instanceof CallError && error.status === 404) return null;
    throw error;
  }
};

export const seg = encodeURIComponent;
