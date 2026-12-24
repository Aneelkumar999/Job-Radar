import fs from 'node:fs';
import path from 'node:path';

const IN_FILE = process.env.IN_FILE || path.join('data', 'all_jobs_deduped.json');
const LIMIT = Number(process.env.LIMIT || 20);
const OUT_FILE = process.env.OUT_FILE || path.join('data', 'checked_jobs.json');

const CLOSED_RE = /(no longer accepting applications|job is no longer available|position has been filled|this job has expired|page not found|404 not found|posting has closed|job closed|expired job)/i;

async function checkOne(job) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    let apiStatus = null;
    if (job.slug) {
      try {
        const apiRes = await fetch(`https://freehire.me/api/v1/jobs/${job.slug}`, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (apiRes.ok) {
          const d = (await apiRes.json()).data || {};
          apiStatus = d.closed_at ? 'CLOSED' : 'OPEN';
        } else if (apiRes.status === 404) {
          apiStatus = 'CLOSED';
        }
      } catch { /* ignore */ }
    }

    let httpStatus = null;
    let finalUrl = job.url;
    let pageClosed = false;
    try {
      const res = await fetch(job.url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36' },
        signal: controller.signal,
      });
      httpStatus = res.status;
      finalUrl = res.url || job.url;
      const body = (await res.text()).slice(0, 12000);
      if (res.status === 404 || res.status === 410 || CLOSED_RE.test(body)) {
        pageClosed = true;
      }
    } catch (e) {
      httpStatus = e.name === 'AbortError' ? 'TIMEOUT' : 'ERR';
    }

    clearTimeout(timer);
    const isInternal = /_internal\b|\/internal\//i.test(finalUrl);
    let status = 'UNKNOWN';
    if (apiStatus === 'CLOSED' || pageClosed) status = 'CLOSED';
    else if (isInternal) status = 'INTERNAL_ONLY';
    else if (httpStatus >= 200 && httpStatus < 400) status = 'OPEN';
    else if (apiStatus === 'OPEN') status = 'OPEN_BOT_BLOCKED';

    return { ...job, status, httpStatus, finalUrl };
  } catch (e) {
    clearTimeout(timer);
    return { ...job, status: 'ERR', error: e.message };
  }
}

const jobs = JSON.parse(fs.readFileSync(IN_FILE, 'utf8')).slice(0, LIMIT);
const results = [];
for (let i = 0; i < jobs.length; i += 4) {
  results.push(...(await Promise.all(jobs.slice(i, i + 4).map(checkOne))));
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(results, null, 2));
const open = results.filter((r) => r.status.startsWith('OPEN')).length;
const closed = results.filter((r) => r.status === 'CLOSED').length;
console.log(`Checked ${results.length} jobs: ${open} open, ${closed} closed -> ${OUT_FILE}`);
