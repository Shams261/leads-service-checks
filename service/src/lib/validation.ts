import type { LeadStatus, NewLead } from '../store.js';

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'qualified', 'closed'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

export interface LeadWebhookPayload extends NewLead {
  eventId: string;
}

export function parseLeadWebhook(body: unknown): Parsed<LeadWebhookPayload> {
  if (!isRecord(body)) return { ok: false, error: 'body must be an object' };
  const { eventId, email, name, source } = body;
  if (!nonEmptyString(eventId, 128)) return { ok: false, error: 'eventId is required' };
  if (!nonEmptyString(email, 254) || !EMAIL.test(email)) return { ok: false, error: 'email is invalid' };
  if (!nonEmptyString(name, 200)) return { ok: false, error: 'name is required' };
  if (!nonEmptyString(source, 64)) return { ok: false, error: 'source is required' };
  return { ok: true, value: { eventId, email: email.toLowerCase(), name: name.trim(), source } };
}

export interface LeadPatch {
  /** Version the client last read. Required on every update. */
  version: number;
  changes: { name?: string; status?: LeadStatus };
}

export function parseLeadPatch(body: unknown): Parsed<LeadPatch> {
  if (!isRecord(body)) return { ok: false, error: 'body must be an object' };
  const { version, name, status } = body;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'version is required' };
  }

  const changes: LeadPatch['changes'] = {};
  if (name !== undefined) {
    if (!nonEmptyString(name, 200)) return { ok: false, error: 'name is invalid' };
    changes.name = name.trim();
  }
  if (status !== undefined) {
    if (typeof status !== 'string' || !STATUSES.includes(status as LeadStatus)) {
      return { ok: false, error: 'status is invalid' };
    }
    changes.status = status as LeadStatus;
  }
  if (Object.keys(changes).length === 0) return { ok: false, error: 'no changes supplied' };
  return { ok: true, value: { version, changes } };
}
