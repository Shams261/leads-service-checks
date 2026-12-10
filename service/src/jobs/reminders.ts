import type { Mailer } from '../lib/ports.js';
import type { Store } from '../store.js';

export interface ReminderRunResult {
  sent: number;
}

/**
 * Sends follow-up reminders that are due. Runs on a timer for all tenants.
 * A reminder stays due until it is marked sent, so the next run picks up
 * anything this run did not finish.
 */
export async function runDueReminders(
  store: Store,
  mailer: Mailer,
  now: Date = new Date(),
): Promise<ReminderRunResult> {
  const due = store.dueReminders(now);
  let sent = 0;

  for (const reminder of due) {
    const lead = store.requireLead(reminder.tenantId, reminder.leadId);
    await mailer.send({
      to: lead.email,
      subject: `Follow up with ${lead.name}`,
      body: `Lead ${lead.name} came in from ${lead.source} and is still "${lead.status}".`,
    });
    store.markReminderSent(reminder.id, now);
    sent += 1;
  }

  return { sent };
}
