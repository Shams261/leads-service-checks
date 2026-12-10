import { createApp } from './app.js';
import { runDueReminders } from './jobs/reminders.js';
import { ConsoleMailer, HeuristicScorer } from './lib/ports.js';
import { Store } from './store.js';

const REMINDER_INTERVAL_MS = 60_000;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const store = new Store();
store.addTenant({
  id: 'tenant_acme',
  slug: 'acme',
  apiKey: requireEnv('ACME_API_KEY'),
  webhookSecret: requireEnv('ACME_WEBHOOK_SECRET'),
});
store.addTenant({
  id: 'tenant_globex',
  slug: 'globex',
  apiKey: requireEnv('GLOBEX_API_KEY'),
  webhookSecret: requireEnv('GLOBEX_WEBHOOK_SECRET'),
});

const mailer = new ConsoleMailer();
const app = createApp({ store, scorer: new HeuristicScorer() });
const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  console.log(JSON.stringify({ event: 'server.started', port }));
});

setInterval(() => {
  runDueReminders(store, mailer).catch((err: unknown) => {
    console.error(JSON.stringify({ event: 'reminders.failed', error: String(err) }));
  });
}, REMINDER_INTERVAL_MS);
