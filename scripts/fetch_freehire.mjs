import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://freehire.me/api/v1/jobs/search';
const DAYS = Number(process.env.DAYS || 7);
const COUNTRY = process.env.COUNTRY || 'IN';
const OUT_FILE = process.env.OUT_FILE || path.join('data', 'freehire_results.json');

const QUERIES = [
  'Software Developer Intern',
  'Software Engineer Intern',
  'SDE Intern',
  'AI Intern',
  'ML Intern',
  'Machine Learning Intern',
  'GenAI Intern',
  'Applied AI',
  'Full Stack Developer',
  'Backend Developer',
  'Python Developer',
  'FastAPI',
  'React Developer',
  'Java Developer',
  'DevOps Intern',
  'Graduate Engineer Trainee',
];

const TARGET_TITLE_RE = /\b(software\s*(engineer|developer|dev|development)?|sde|swe|ai\s*\/?\s*ml|al\s*\/?\s*ml|ai\b|ml\b|machine\s*learning|llm|gen\s*ai|generative\s*ai|applied\s*ai|nlp|agentic|full[\s-]*stack|backend|back[\s-]*end|python|fastapi|react(\.js)?|java\b|devops|kubernetes|k8s|cloud\s*(engineer|intern)|platform\s*(engineer|intern)|aiops|graduate\s*engineer(\s*trainee)?)\b/i;
const UNRELATED_TITLE_RE = /\b(graphic|fashion|interior|civil|mechanical|electrical|sales|marketing|hr\b|content|video|seo|flutter|ios\b|android|php\b|sap\b|salesforce|embedded|firmware|fpga|asic|design\s*intern|ui\s*\/?\s*ux|lead\s*gen|data\s*analyst|support|qa\b|test\s*engineer|manual\s*test|unpaid|non[\s-]*paid)\b/i;
const SENIOR_TITLE_RE = /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|vice\s*president|head\s*of|architect|distinguished|fellow|chief|iii|iv|l4|l5|l6|sde[- ]?[23]|swe[- ]?[23]|ii\b|2\+|3\+|4\+|5\+)\b/i;
const NON_INDIA_LOC_RE = /\b(philippines|makati|manila|united\s*states|usa\b|london|uk\b|canada|germany|france|singapore|australia|dubai|uae\b|netherlands|ireland|poland|romania|spain|italy|brazil|japan|korea|vietnam|indonesia|pakistan|bangladesh|nepal)\b/i;
const INDIA_LOC_RE = /\b(india|hyderabad|bengaluru|bangalore|chennai|pune|mumbai|delhi|new\s*delhi|noida|gurgaon|gurugram|kolkata|ahmedabad|kochi|trivandrum|jaipur|indore|coimbatore|nagpur|surat|chandigarh|telangana|karnataka|maharashtra|tamil\s*nadu|gujarat|west\s*bengal|kerala|haryana)\b/i;

async function fetchPage(q, offset = 0) {
  const params = new URLSearchParams({
    q,
    countries: COUNTRY,
    seniority: 'intern,junior',
    seniority_exclude: 'middle,senior,lead,staff,principal,c_level',
    posted_within_days: String(DAYS),
    sort: 'posted_at',
    order: 'desc',
    limit: '100',
    offset: String(offset),
  });
  const res = await fetch(`${BASE}?${params}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'job-hunt-pipeline/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for "${q}"`);
  return res.json();
}

const raw = [];
for (const q of QUERIES) {
  let offset = 0;
  while (offset < 500) {
    const json = await fetchPage(q, offset);
    const items = Array.isArray(json.data) ? json.data : [];
    const total = json.meta?.total ?? items.length;
    for (const item of items) raw.push({ ...item, _query: q });
    if (items.length < 100 || offset + items.length >= total) break;
    offset += items.length;
  }
}

const filtered = [];
for (const j of raw) {
  const loc = `${j.location || ''} ${(j.cities || []).join(' ')}`;
  if (COUNTRY === 'IN' && NON_INDIA_LOC_RE.test(loc) && !INDIA_LOC_RE.test(loc)) continue;
  const countries = Array.isArray(j.countries) ? j.countries.map((c) => String(c).toUpperCase()) : [];
  if (COUNTRY === 'IN' && !countries.includes('IN') && !INDIA_LOC_RE.test(loc)) continue;
  const title = String(j.title || '');
  if (!TARGET_TITLE_RE.test(title) || UNRELATED_TITLE_RE.test(title) || SENIOR_TITLE_RE.test(title)) continue;
  if (typeof j.experience_years_min === 'number' && j.experience_years_min >= 2) continue;
  filtered.push({
    source: 'FreeHire',
    company: j.company?.name || j.company_name || j.company_slug || '',
    title,
    city: j.location || (j.cities || []).join(', ') || COUNTRY,
    work_mode: j.work_mode || '',
    posted_at: j.posted_at ? String(j.posted_at).slice(0, 10) : '',
    url: j.apply_url || (j.public_slug ? `https://freehire.me/jobs/${j.public_slug}` : ''),
    slug: j.public_slug || '',
  });
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(filtered, null, 2));
console.log(`Fetched ${raw.length} raw -> saved ${filtered.length} filtered rows to ${OUT_FILE}`);
