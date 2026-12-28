// BrewPage REST calls (POST/PUT /api/html) over Node https, plus note preparation.
import { request as httpsRequest } from 'node:https';

export const API_BASE = 'https://brewpage.app';
export const DEFAULT_NAMESPACE = 'my';
const TIMEOUT_MS = 60_000;

export interface HttpRequest {
  path: string;
  method: 'POST' | 'PUT';
  headers: Record<string, string>;
  body: string;
}

export interface HttpResponse {
  status: number;
  json: unknown;
}

export type Http = (request: HttpRequest) => Promise<HttpResponse>;

export interface Publication {
  namespace: string;
  id: string;
  link: string;
}

export interface PublishResult extends Publication {
  ownerToken: string;
}

export interface PublishInput {
  content: string;
  filename: string;
  namespace: string;
  ownerToken: string;
  clientVersion: string;
  existing?: Publication;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Not fetch: the plugin window has a file:// origin, which the API refuses.
export function nodeHttp(base: string = API_BASE, send: typeof httpsRequest = httpsRequest): Http {
  return ({ path, method, headers, body }) =>
    new Promise((resolve, reject) => {
      const options = { method, headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, timeout: TIMEOUT_MS };
      const request = send(new URL(path, base), options, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, json: parseJson(Buffer.concat(chunks).toString('utf8')) });
        });
      });
      request.on('timeout', () => request.destroy(new Error('BrewPage did not answer in time.')));
      request.on('error', reject);
      request.end(body);
    });
}

export function normalizeNamespace(value: string): string | null {
  const ns = value.trim().toLowerCase() || DEFAULT_NAMESPACE;
  return /^[a-z0-9-]{1,32}$/.test(ns) ? ns : null;
}

// ":/<32 hex>" is a Joplin-internal address: images go, links keep their text.
export function prepareMarkdown(title: string, source: string): string {
  const body = source
    .replace(/!\[[^\]]*\]\(:\/[0-9a-f]{32}[^)]*\)/gi, '')
    .replace(/<img\b[^>]*\bsrc=["']?:\/[0-9a-f]{32}[^>]*>/gi, '')
    .replace(/\[([^\]]*)\]\(:\/[0-9a-f]{32}[^)]*\)/gi, '$1')
    .trim();
  const heading = title.trim();
  if (!body || !heading || /^# /.test(body)) return body;
  return `# ${heading}\n\n${body}`;
}

export function noteFilename(title: string): string {
  const name = title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-').trim().slice(0, 120);
  return `${name.length >= 4 ? name : `${name || 'note'}-brewpage`}.md`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function errorText(status: number, body: Record<string, unknown>): string {
  const message = typeof body.message === 'string' ? body.message : `BrewPage answered HTTP ${status}.`;
  const wait = body.retryAfterSeconds;
  return typeof wait === 'number' && !/retry after/i.test(message) ? `${message} Retry after ${wait} s.` : message;
}

function readResult(response: HttpResponse, fallback?: Publication): PublishResult {
  const body = asRecord(response.json);
  if (response.status < 200 || response.status >= 300) throw new Error(errorText(response.status, body));
  const link = typeof body.link === 'string' ? body.link : fallback?.link;
  const id = typeof body.id === 'string' ? body.id : fallback?.id;
  if (!link || !id) throw new Error('BrewPage answered without a link.');
  return {
    link,
    id,
    namespace: typeof body.namespace === 'string' ? body.namespace : (fallback?.namespace ?? ''),
    ownerToken: typeof body.ownerToken === 'string' ? body.ownerToken : '',
  };
}

export async function publishMarkdown(input: PublishInput, http: Http): Promise<PublishResult> {
  const { content, filename, namespace, ownerToken, existing } = input;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-BrewPage-Client': `joplin/${input.clientVersion}`,
    ...(ownerToken ? { 'X-Owner-Token': ownerToken } : {}),
  };
  if (existing && ownerToken && existing.namespace === namespace) {
    const update = await http({
      path: `/api/html/${encodeURIComponent(existing.namespace)}/${encodeURIComponent(existing.id)}`,
      method: 'PUT',
      headers,
      body: JSON.stringify({ content, format: 'markdown' }),
    });
    if (update.status !== 404 && update.status !== 410) return readResult(update, existing);
  }
  const create = await http({
    path: `/api/html?ns=${encodeURIComponent(namespace)}`,
    method: 'POST',
    headers,
    body: JSON.stringify({ content, format: 'markdown', filename }),
  });
  return readResult(create);
}
