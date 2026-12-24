import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'data';
const FREEHIRE_FILE = path.join(DATA_DIR, 'freehire_results.json');
const JOBSPY_FILE = path.join(DATA_DIR, 'jobspy_results.json');
const CAREER_OPS_PIPELINE = process.env.CAREER_OPS_PIPELINE || '';
const OUT_CSV = path.join(DATA_DIR, 'all_jobs_deduped.csv');
const OUT_JSON = path.join(DATA_DIR, 'all_jobs_deduped.json');

function normCompany(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(pvt\.?|ltd\.?|private|limited|inc\.?|llc|llp|india|technologies|technology|solutions|software|asin)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function normTitle(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const rows = [];

if (fs.existsSync(FREEHIRE_FILE)) {
  rows.push(...JSON.parse(fs.readFileSync(FREEHIRE_FILE, 'utf8')));
}

if (fs.existsSync(JOBSPY_FILE)) {
  const jsRows = JSON.parse(fs.readFileSync(JOBSPY_FILE, 'utf8'));
  for (const r of jsRows) {
    rows.push({
      source: `JobSpy (${r.site || 'board'})`,
      company: r.company || '',
      title: r.title || '',
      city: r.location || '',
      posted_at: r.date_posted ? String(r.date_posted).slice(0, 10) : '',
      url: r.job_url_direct || r.job_url || '',
      slug: '',
    });
  }
}

if (CAREER_OPS_PIPELINE && fs.existsSync(CAREER_OPS_PIPELINE)) {
  for (const line of fs.readFileSync(CAREER_OPS_PIPELINE, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('- [ ] ')) continue;
    const [url, company, title, city, ...rest] = line.slice(6).split(' | ');
    if (!url || !company || !title) continue;
    const posted = rest.join(' | ').match(/posted:\s*(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    rows.push({
      source: 'career-ops',
      company: company.trim(),
      title: title.trim(),
      city: (city || '').trim(),
      posted_at: posted,
      url: url.trim(),
      slug: '',
    });
  }
}

const seenUrl = new Set();
const seenCT = new Set();
const deduped = [];

for (const r of rows) {
  const cleanUrl = (r.url || '').split('?')[0].toLowerCase().trim();
  const ctKey = `${normCompany(r.company)}::${normTitle(r.title)}`;
  if (cleanUrl && seenUrl.has(cleanUrl)) continue;
  if (normCompany(r.company) && seenCT.has(ctKey)) continue;
  if (cleanUrl) seenUrl.add(cleanUrl);
  if (normCompany(r.company)) seenCT.add(ctKey);
  deduped.push(r);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = [
  'source,company,title,city,posted_at,url',
  ...deduped.map((r) => [r.source, r.company, r.title, r.city, r.posted_at, r.url].map(esc).join(',')),
].join('\n');

fs.writeFileSync(OUT_CSV, csv, 'utf8');
fs.writeFileSync(OUT_JSON, JSON.stringify(deduped, null, 2), 'utf8');
console.log(`Merged ${rows.length} rows -> ${deduped.length} unique rows saved to ${OUT_CSV}`);
