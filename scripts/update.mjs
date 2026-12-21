#!/usr/bin/env node
// Cập nhật data.json: phiên bản mới nhất, các bản trong cửa sổ ngày, ghi chú từ changelog,
// và dò thông báo reset giới hạn dùng trên trang trạng thái. Không cần thư viện ngoài (Node 20+).
// Nhẹ nhàng với các máy chủ: mỗi nguồn gọi một lần, có thời gian chờ, không thử lại liên tục.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data.json');
const UA = 'claude-release-watch/1.0 (+daily GitHub Action, once per day)';
const TIMEOUT_MS = 15000;
const PAUSE_MS = 500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, kind = 'json') {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: kind === 'json' ? 'application/json' : 'text/plain' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await sleep(PAUSE_MS);
  return kind === 'json' ? res.json() : res.text();
}

export const cmpVer = (a, b) => {
  const pa = String(a).split(/[.+-]/).map((x) => (isNaN(+x) ? x : +x));
  const pb = String(b).split(/[.+-]/).map((x) => (isNaN(+x) ? x : +x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
};
export const isPre = (v) => /[a-z]/i.test(String(v).replace(/^v/, ''));

async function npmInfo(pkg) {
  const j = await get(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}`);
  const latest = j['dist-tags']?.latest;
  const rel = Object.entries(j.time || {})
    .filter(([v]) => v !== 'created' && v !== 'modified' && !isPre(v))
    .map(([v, t]) => [v, new Date(t).toISOString()]);
  return { latest, date: j.time?.[latest], releases: rel };
}

async function pypiInfo(pkg) {
  const j = await get(`https://pypi.org/pypi/${pkg}/json`);
  const latest = j.info?.version;
  const rel = Object.entries(j.releases || {})
    .filter(([v, files]) => files.length && !isPre(v))
    .map(([v, files]) => [v, new Date(files.map((f) => f.upload_time_iso_8601).sort()[0]).toISOString()]);
  const date = rel.find(([v]) => v === latest)?.[1];
  return { latest, date, releases: rel };
}

// Lấy các gạch đầu dòng đầu tiên của mục "## <ver>" hoặc "## [<ver>]" trong changelog.
export function notesFor(md, ver, max = 5) {
  const lines = md.split('\n');
  const esc = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = new RegExp(`^##\\s+\\[?v?${esc}\\]?(\\s|\\(|$)`);
  const start = lines.findIndex((l) => head.test(l));
  if (start < 0) return [];
  const out = [];
  for (let i = start + 1; i < lines.length && out.length < max; i++) {
    if (/^##\s/.test(lines[i])) break;
    const m = lines[i].match(/^\s{0,2}[-*]\s+(.*)/);
    if (!m) continue;
    const text = m[1]
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\(\s*[0-9a-f]{7,40}\s*\)/gi, '')
      .replace(/^(#\d+\s+)?(`[0-9a-f]{7,40}`\s+)?(Thanks\s+@[\w-]+!\s*-\s*)?/i, '')
      .replace(/\*\*/g, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (text) out.push(text.length > 220 ? text.slice(0, 217) + '…' : text);
  }
  return out;
}

async function updateSource(src, windowDays, now) {
  const cutoff = now - windowDays * 864e5;
  let best = null;
  const all = [];
  for (const [type, pkg] of src.track.packages) {
    const info = type === 'npm' ? await npmInfo(pkg) : await pypiInfo(pkg);
    all.push(...info.releases);
    if (!best) best = { ...info, pkg }; // gói đầu tiên trong danh sách là gói chính
  }
  if (!best?.latest) throw new Error('không đọc được phiên bản mới nhất');
  const prev = src.latest?.version;
  const changed = prev !== best.latest;
  src.latest = { version: best.latest, date: best.date };
  const seen = new Set();
  src.releases = all
    .filter(([, t]) => Date.parse(t) >= cutoff)
    .filter(([v]) => (seen.has(v) ? false : seen.add(v)))
    .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]) || cmpVer(a[0], b[0]));
  if (changed && src.track.changelog_raw) {
    try {
      const md = await get(src.track.changelog_raw, 'text');
      const notes = notesFor(md, best.latest);
      if (notes.length) {
        src.notes = notes.map((n) => `${best.latest}: ${n}`);
        delete src.caveat;
      } else {
        src.notes = [`${best.latest}: changelog chưa có mục cho bản này, xem trang changelog.`];
      }
    } catch (e) {
      src.notes = [`${best.latest}: chưa đọc được changelog (${e.message}).`];
    }
  }
  return { changed, prev, now: best.latest };
}

// Dò thông báo reset trên trang trạng thái (API statuspage công khai).
async function scanResets(data) {
  const url = data.resets?.checked_from || 'https://status.claude.com/api/v2/incidents.json';
  const j = await get(url);
  const since = Date.now() - 30 * 864e5;
  const found = [];
  for (const inc of j.incidents || []) {
    if (Date.parse(inc.created_at) < since) continue;
    const text = [inc.name, ...(inc.incident_updates || []).map((u) => u.body)].join(' ');
    if (/\breset|usage limit|rate limit/i.test(text)) {
      found.push({ name: String(inc.name).slice(0, 200), date: inc.created_at, url: inc.shortlink || null });
    }
  }
  data.resets = { ...data.resets, checked_from: url, found };
  return found.length;
}

async function main() {
  const data = JSON.parse(await readFile(DATA, 'utf8'));
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const changes = [];
  const checks = [];
  for (const src of data.sources) {
    if (!src.track) continue;
    try {
      const r = await updateSource(src, data.window_days || 14, now);
      checks.push({ name: src.name, url: src.registry_url, ok: true, why: r.changed ? `bản mới ${r.now}` : 'không có bản mới', checked_at: nowIso });
      if (r.changed) {
        changes.push(`${src.name} ${r.now}`);
        data.history = [{ source: src.id, from: r.prev ?? null, to: r.now, seen_at: nowIso }, ...(data.history || [])].slice(0, 100);
      }
    } catch (e) {
      checks.push({ name: src.name, url: src.registry_url, ok: false, why: e.message, checked_at: nowIso });
    }
  }
  try {
    const n = await scanResets(data);
    checks.push({ name: 'Trang trạng thái (reset)', url: data.resets.checked_from, ok: true, why: n ? `${n} sự cố nhắc tới reset hoặc giới hạn` : 'không thấy thông báo reset', checked_at: nowIso });
  } catch (e) {
    checks.push({ name: 'Trang trạng thái (reset)', url: data.resets?.checked_from, ok: false, why: e.message, checked_at: nowIso });
  }
  // Giữ lại các dòng kiểm tra tay (nguồn không tự động), thay các dòng tự động.
  const autoNames = new Set(checks.map((c) => c.name));
  data.checks = [...checks, ...(data.checks || []).filter((c) => !autoNames.has(c.name) && c.manual)];
  data.checked_at = nowIso;
  if (changes.length) data.last_changes = { at: nowIso, items: changes };
  await writeFile(DATA, JSON.stringify(data, null, 1) + '\n');
  console.log(changes.length ? `Bản mới: ${changes.join(', ')}` : 'Không có bản mới.');
  console.log(checks.map((c) => `${c.ok ? 'OK ' : 'LỖI'} ${c.name}: ${c.why}`).join('\n'));
}

// Chỉ chạy khi gọi trực tiếp (node scripts/update.mjs), không chạy khi kiểm thử import vào.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
