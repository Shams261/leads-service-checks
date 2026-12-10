import type { Lead } from '../store.js';

/** Scores a lead 0-100. In production this is a call to another service. */
export interface Scorer {
  score(lead: Pick<Lead, 'email' | 'source' | 'status'>): Promise<number>;
}

export interface MailMessage {
  to: string;
  subject: string;
  body: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Local stand-in for the scoring service, with a small delay like a network hop. */
export class HeuristicScorer implements Scorer {
  constructor(private readonly delayMs = 20) {}

  async score(lead: Pick<Lead, 'email' | 'source' | 'status'>): Promise<number> {
    await sleep(this.delayMs);
    let score = 40;
    if (lead.source === 'referral') score += 30;
    if (!/@(gmail|yahoo|outlook)\./i.test(lead.email)) score += 15;
    if (lead.status === 'qualified') score += 15;
    return Math.min(score, 100);
  }
}

export class ConsoleMailer implements Mailer {
  async send(message: MailMessage): Promise<void> {
    console.log(JSON.stringify({ event: 'mail.sent', subject: message.subject }));
  }
}
