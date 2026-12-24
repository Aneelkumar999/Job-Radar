import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '..', '.env.telegram');

const env = { ...process.env };
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
    if (m && !env[m[1]]) env[m[1]] = m[2];
  }
}

const token = env.TELEGRAM_BOT_TOKEN;
const chatId = env.TELEGRAM_CHAT_ID;
if (!token || !chatId) {
  console.error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.telegram or environment.');
  process.exit(1);
}

const text = process.argv.slice(2).join(' ').trim() || fs.readFileSync(0, 'utf8').trim();
if (!text) {
  console.error('Usage: node scripts/notify_telegram.mjs "<message>"');
  process.exit(1);
}

const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    chat_id: chatId,
    text: text.slice(0, 4000),
    disable_web_page_preview: true,
  }),
});

const data = await res.json();
if (!data.ok) {
  console.error('Telegram API error:', data.description || res.status);
  process.exit(1);
}
console.log(`Telegram alert sent (message_id: ${data.result?.message_id})`);
