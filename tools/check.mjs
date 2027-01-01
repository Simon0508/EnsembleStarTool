// 檢查 schedule.json 的格式和日期，還有版本號有沒有一起改。用法：node tools/check.mjs
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const errors = [], warns = [];
const html = read('index.html'), log = read('CHANGELOG.md');

const ver = html.match(/const VER='([^']+)'/)?.[1], now = log.match(/網頁 \*\*([\d.]+)\*\*/)?.[1];
if (!ver || ver !== now) errors.push(`版本號不一致：index.html 是 ${ver}，CHANGELOG.md 的目前版本是 ${now}`);

const all = [...html.slice(0, html.lastIndexOf('<script>')).matchAll(/\bid="([^"$]+)"/g)].map(m => m[1]), dup = [...new Set(all.filter((x, i) => all.indexOf(x) !== i))];
if (dup.length) errors.push(`index.html 有重複的 id：${dup.join('、')}`);

// 每日任務寫在三個地方，名稱、順序和活動條件要一樣
const daily = (s, a, b) => { const i = s.indexOf(a), t = s.slice(i, s.indexOf(b, i)); return [...t.matchAll(/\{[^{}]*\}/g)].map(m => m[0]).filter(x => !/\bp:'[wm]'/.test(x)).map(x => (x.match(/\bt: ?'([^']+)'/)?.[1] ?? '?') + '/' + (x.match(/\bon: ?'([^']+)'/)?.[1] ?? '')).join('、') };
const want = daily(html, 'const TASKS=', '];');
for (const f of ['push/worker.js', 'desktop/main.js']) if (daily(read(f), 'const DAILY =', '];') !== want) errors.push(`${f} 的 DAILY 和 index.html 的 TASKS 不一樣`);
const ids = [...html.slice(html.indexOf('const TASKS='), html.indexOf('];', html.indexOf('const TASKS='))).matchAll(/id:'([^']+)'/g)].map(m => m[1]);
if (new Set(ids).size !== ids.length) errors.push('TASKS 有重複的 id');
for (const id of ['d1', 'd3']) if (!ids.includes(id)) errors.push(`TASKS 少了 ${id}，活動 pt 頁會用到`);

const part = html.slice(html.indexOf('const UNITS='), html.indexOf('IDOLS=UNITS'));
const idols = new Set([...part.matchAll(/\['[^']+','([^']+)'\]/g)].flatMap(m => m[1].split(',')));
if (idols.size < 50) errors.push('讀不到偶像名單，請檢查 index.html 的 UNITS');

const cols = n => html.match(new RegExp(`${n}='([^']+)'`))?.[1].split(' ') ?? [], units = [...part.matchAll(/\['[^']+','[^']+'\]/g)].length;
if (cols('ICOL').length !== idols.size || cols('UCOL').length !== units || [...cols('ICOL'), ...cols('UCOL')].some(c => !/^[0-9a-f]{6}$/.test(c))) errors.push('代表色的數量或格式不對，ICOL 要和偶像一樣多、UCOL 要和團體一樣多');
if (cols('BD').length !== idols.size + 2) errors.push('BD 的生日數量不對，要是偶像人數加 2 位教師');

const text = read('schedule.json');
let rows = null;
try { rows = JSON.parse(text) } catch (e) {
  const at = Number(e.message.match(/position (\d+)/)?.[1]);
  errors.push(`schedule.json 不是正確的 JSON${at >= 0 ? `，問題在第 ${text.slice(0, at).split('\n').length} 行附近（也看一下前一行）` : ''}，通常是少了或多了逗號、引號`);
}
if (rows && !Array.isArray(rows)) { errors.push('schedule.json 最外層要是 [ ]'); rows = null }
const real = s => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);
const seen = new Set(); let last = '';
(rows ?? []).forEach((r, i) => {
  if (!Array.isArray(r) || r.length < 7 || r.length > 8 || r.some(x => typeof x !== 'string')) { errors.push(`第 ${i + 1} 筆：要有 7 或 8 欄，而且每一欄都要用引號包起來`); return }
  const [a, b, type, s5, s4, s3, name, wiki] = r, who = `第 ${i + 1} 筆「${name || type}」`;
  if (!real(a) || !real(b)) errors.push(`${who}：日期要寫成 2027-01-05，而且要真的有這一天`);
  else if (b < a) errors.push(`${who}：結束日比開始日早`);
  if (a < last) warns.push(`${who}：沒有依開始日排列`); else last = a;
  if (!/卡池|活動|箱活|通告|限定|每月/.test(type)) errors.push(`${who}：類型「${type}」認不出來，要含有 卡池、活動、箱活、通告、限定 或 每月`);
  for (const n of [s5, s4, s3].join('、').split('、').filter(Boolean)) if (!idols.has(n)) errors.push(`${who}：找不到偶像「${n}」，請確認寫法（姓和名中間要空一格）`);
  if (s5 && !(wiki ?? '').replace(/^官方\|?/, '').replace(/^\d\d:\d\d\|?/, '')) warns.push(`${who}：沒有填第 8 欄，不會出現「看卡圖」`);
  if (/(^|\|)\d{1,2}[:：]\d/.test(wiki ?? '') && !/^(官方\|)?([01]\d|2[0-3]):[0-5]\d(\||$)/.test(wiki)) errors.push(`${who}：第 8 欄的開始時間要寫成 09:30 這樣，放在「官方|」後面`);
  const key = a + type + name; if (seen.has(key)) errors.push(`${who}：重複了`); seen.add(key);
});

const gh = process.env.GITHUB_ACTIONS;
for (const w of warns) console.log(gh ? `::warning::${w}` : `提醒：${w}`);
for (const e of errors) console.log(gh ? `::error::${e}` : `錯誤：${e}`);
console.log(errors.length ? `有 ${errors.length} 個錯誤要修正` : `檢查通過，共 ${rows.length} 筆排程，版本 ${ver}`);
process.exitCode = errors.length ? 1 : 0;
