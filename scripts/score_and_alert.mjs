import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECKED_FILE = process.env.IN_FILE || path.join('data', 'checked_jobs.json');
const SEEN_FILE = process.env.SEEN_FILE || path.join('data', 'seen_jobs.json');
const TOP_OUT_FILE = process.env.TOP_OUT_FILE || path.join('data', 'top_jobs.json');
const MIN_SCORE = Number(process.env.MIN_SCORE || 3.5);
const TOP_N = Number(process.env.TOP_N || 3);
const DRY_RUN = process.env.DRY_RUN === '1';

// Non-PII skill & role profile used for scoring (no phone, email, or personal identifiers).
const PREFERRED_CITIES_RE = /\b(hyderabad|bengaluru|bangalore|remote|work from home|wfh|pan\s*india)\b/i;
const SECONDARY_CITIES_RE = /\b(chennai|pune|gurugram|gurgaon|noida|mumbai|navi mumbai|delhi)\b/i;
const INTERN_ENTRY_RE = /\b(intern|internship|trainee|fresher|graduate|grad|entry|junior|jr\.?|campus|apprentice|sde[- ]?1|sde[- ]?i\b|l1)\b/i;
const SENIOR_REJECT_RE = /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|architect|head of|iii|iv|sde[- ]?[23]|swe[- ]?[23]|2\+|3\+|4\+|5\+)\b/i;
const SPAM_OR_TRAINING_RE = /\b(paid training program|not a job offer|unpaid|non[\s-]*paid|commission only)\b/i;

const CORE_ROLE_WEIGHTS = [
  [/\b(ai\s*\/?\s*ml|applied\s*ai|ai\s*engineer|ml\s*engineer|machine\s*learning|gen\s*ai|generative\s*ai|llm|agentic|langgraph|nlp|chatbot)\b/i, 1.4],
  [/\b(sde|software\s*(development\s*)?(engineer|developer)|swe)\b/i, 1.2],
  [/\b(full[\s-]*stack|backend|back[\s-]*end)\b/i, 1.0],
  [/\b(python|fastapi|react(\.js)?|node(\.js)?|java\b|mern|rest\s*api|sql|mysql|docker|aws|kubernetes|k8s)\b/i, 0.7],
  [/\b(forward\s*deployed|platform\s*engineer|cloud\s*intern|devops)\b/i, 0.5],
];

function canonicalUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    // Preserve Indeed's ?jk= job key so distinct Indeed listings do not collide.
    if (u.hostname.includes('indeed.com') && u.searchParams.has('jk')) {
      return `${u.origin}${u.pathname}?jk=${u.searchParams.get('jk')}`.toLowerCase();
    }
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return s.split('?')[0].replace(/\/+$/, '').toLowerCase();
  }
}

function normKey(job) {
  const c = String(job.company || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const t = String(job.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${c}::${t}`;
}

function scoreJob(job) {
  const title = String(job.title || '');
  const city = String(job.city || '');
  const workMode = String(job.work_mode || '');
  const text = `${title} ${city} ${workMode}`;

  if (SENIOR_REJECT_RE.test(title) || SPAM_OR_TRAINING_RE.test(text)) {
    return { score: 0, reasons: ['filtered senior/training'] };
  }

  let score = 1.6;
  const reasons = [];

  for (const [re, weight] of CORE_ROLE_WEIGHTS) {
    if (re.test(title)) {
      score += weight;
      const m = title.match(re);
      if (m) reasons.push(m[0]);
    }
  }

  if (INTERN_ENTRY_RE.test(title)) {
    score += 0.7;
    reasons.push('intern/entry-level');
  }

  if (PREFERRED_CITIES_RE.test(`${city} ${workMode}`)) {
    score += 0.5;
    reasons.push('preferred location');
  } else if (SECONDARY_CITIES_RE.test(city)) {
    score += 0.2;
  }

  if (job.status === 'OPEN') {
    score += 0.2;
  }

  return {
    score: Math.min(5.0, Math.round(score * 10) / 10),
    reasons: [...new Set(reasons)].slice(0, 4),
  };
}

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const checked = loadJson(CHECKED_FILE, []);
const seenList = loadJson(SEEN_FILE, []);
const seenSet = new Set(Array.isArray(seenList) ? seenList : []);

const candidates = [];
for (const job of checked) {
  if (!String(job.status || '').startsWith('OPEN')) continue;
  const urlKey = canonicalUrl(job.finalUrl || job.url);
  const ctKey = normKey(job);
  if ((urlKey && seenSet.has(urlKey)) || seenSet.has(ctKey)) continue;

  const { score, reasons } = scoreJob(job);
  if (score < MIN_SCORE) continue;

  candidates.push({
    company: job.company || 'Unknown',
    title: job.title || 'Untitled role',
    city: job.city || 'India',
    source: job.source || 'pipeline',
    status: job.status,
    posted_at: job.posted_at || '',
    url: job.finalUrl || job.url || '',
    urlKey,
    ctKey,
    score,
    reasons,
  });
}

candidates.sort((a, b) => b.score - a.score);
const top = candidates.slice(0, TOP_N);

fs.mkdirSync(path.dirname(TOP_OUT_FILE), { recursive: true });
const trackerPayload = top.map((j) => ({
  company: j.company,
  role: `${j.title} (${j.city})`,
  link: j.url,
  status: 'Not applied',
  note: `Auto-alert ${new Date().toISOString().slice(0, 10)}: score ${j.score}/5 (${j.source}; ${j.reasons.join(', ')}). Verify JD & apply manually.`,
}));
fs.writeFileSync(TOP_OUT_FILE, JSON.stringify(trackerPayload, null, 2), 'utf8');

const today = new Date().toISOString().slice(0, 10);
let message;
if (top.length === 0) {
  message = `Job Radar (${today}) — No brand-new open India roles scored >= ${MIN_SCORE}/5 today. Nothing applied.`;
} else {
  const lines = top.map(
    (j, i) =>
      `${i + 1}. ${j.company} - ${j.title} (${j.city}) | ${j.score}/5 [${j.source}]\n   ${j.url}`,
  );
  message = `Job Radar (${today}) — Top ${top.length} new open roles (nothing applied):\n${lines.join('\n')}`;
}

console.log(message);

if (!DRY_RUN) {
  for (const j of top) {
    if (j.urlKey) seenSet.add(j.urlKey);
    if (j.ctKey) seenSet.add(j.ctKey);
  }
  fs.mkdirSync(path.dirname(SEEN_FILE), { recursive: true });
  fs.writeFileSync(SEEN_FILE, JSON.stringify([...seenSet].slice(-2000), null, 2), 'utf8');

  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    execFileSync(process.execPath, [path.join(__dirname, 'notify_telegram.mjs'), message], {
      stdio: 'inherit',
    });
  } else {
    console.log('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set; skipping Telegram send.');
  }
}
