import { randomUUID } from 'node:crypto';

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'closed';

export interface Tenant {
  id: string;
  slug: string;
  apiKey: string;
  webhookSecret: string;
}

export interface Lead {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  source: string;
  status: LeadStatus;
  score: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  tenantId: string;
  leadId: string;
  dueAt: string;
  sentAt: string | null;
}

export interface NewLead {
  email: string;
  name: string;
  source: string;
}

export interface LeadPage {
  items: Lead[];
  nextCursor: string | null;
}

export class LeadNotFoundError extends Error {
  constructor(tenantId: string, leadId: string) {
    super(`lead ${leadId} not found for tenant ${tenantId}`);
    this.name = 'LeadNotFoundError';
  }
}

function clampPageSize(raw: unknown): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(parsed), MAX_PAGE_SIZE);
}

/**
 * In-memory store. Stands in for a database so the service runs with no
 * infrastructure. Every method is synchronous, like a single statement.
 */
export class Store {
  private readonly tenants = new Map<string, Tenant>();
  private readonly leads = new Map<string, Lead>();
  private readonly reminders = new Map<string, Reminder>();
  private readonly webhookEvents = new Set<string>();

  addTenant(tenant: Tenant): void {
    this.tenants.set(tenant.id, tenant);
  }

  findTenantByApiKey(apiKey: string): Tenant | undefined {
    for (const tenant of this.tenants.values()) {
      if (tenant.apiKey === apiKey) return tenant;
    }
    return undefined;
  }

  findTenantBySlug(slug: string): Tenant | undefined {
    for (const tenant of this.tenants.values()) {
      if (tenant.slug === slug) return tenant;
    }
    return undefined;
  }

  createLead(tenantId: string, input: NewLead, now: Date = new Date()): Lead {
    const timestamp = now.toISOString();
    const lead: Lead = {
      id: randomUUID(),
      tenantId,
      email: input.email,
      name: input.name,
      source: input.source,
      status: 'new',
      score: null,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.leads.set(lead.id, lead);
    return { ...lead };
  }

  listLeads(tenantId: string, opts: { limit?: unknown; after?: string } = {}): LeadPage {
    const size = clampPageSize(opts.limit);
    const all = [...this.leads.values()]
      .filter((lead) => lead.tenantId === tenantId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

    const start = opts.after ? all.findIndex((lead) => lead.id === opts.after) + 1 : 0;
    const items = all.slice(start, start + size).map((lead) => ({ ...lead }));
    const last = items.at(-1);
    const hasMore = start + size < all.length;
    return { items, nextCursor: hasMore && last ? last.id : null };
  }

  getLead(tenantId: string, leadId: string): Lead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead || lead.tenantId !== tenantId) return undefined;
    return { ...lead };
  }

  getLeadById(leadId: string): Lead | undefined {
    const lead = this.leads.get(leadId);
    return lead ? { ...lead } : undefined;
  }

  requireLead(tenantId: string, leadId: string): Lead {
    const lead = this.getLead(tenantId, leadId);
    if (!lead) throw new LeadNotFoundError(tenantId, leadId);
    return lead;
  }

  saveLead(lead: Lead, now: Date = new Date()): Lead {
    const saved: Lead = { ...lead, updatedAt: now.toISOString() };
    this.leads.set(saved.id, saved);
    return { ...saved };
  }

  deleteLead(tenantId: string, leadId: string): boolean {
    const lead = this.leads.get(leadId);
    if (!lead || lead.tenantId !== tenantId) return false;
    return this.leads.delete(leadId);
  }

  recordWebhookEvent(tenantId: string, eventId: string): void {
    this.webhookEvents.add(`${tenantId}:${eventId}`);
  }

  hasWebhookEvent(tenantId: string, eventId: string): boolean {
    return this.webhookEvents.has(`${tenantId}:${eventId}`);
  }

  createReminder(tenantId: string, leadId: string, dueAt: Date): Reminder {
    const reminder: Reminder = {
      id: randomUUID(),
      tenantId,
      leadId,
      dueAt: dueAt.toISOString(),
      sentAt: null,
    };
    this.reminders.set(reminder.id, reminder);
    return { ...reminder };
  }

  /** Unsent reminders due at or before `now`, across all tenants, oldest first. */
  dueReminders(now: Date): Reminder[] {
    const cutoff = now.toISOString();
    return [...this.reminders.values()]
      .filter((reminder) => reminder.sentAt === null && reminder.dueAt <= cutoff)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id))
      .map((reminder) => ({ ...reminder }));
  }

  markReminderSent(reminderId: string, at: Date): void {
    const reminder = this.reminders.get(reminderId);
    if (reminder) this.reminders.set(reminderId, { ...reminder, sentAt: at.toISOString() });
  }

  listReminders(tenantId: string): Reminder[] {
    return [...this.reminders.values()]
      .filter((reminder) => reminder.tenantId === tenantId)
      .map((reminder) => ({ ...reminder }));
  }
}
