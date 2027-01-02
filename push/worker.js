// 推播服務：保存裝置的通知識別碼與設定，每分鐘檢查誰該收到今天的提醒
import DATA from '../schedule.json';

const SITE = 'https://simon0508.github.io';
const PAGE = SITE + '/EnsembleStarTool/';
const BATCH = 15;      // 免費方案每次執行的 CPU 時間和對外連線有限，分批送
const LATE = 180;      // 超過設定時間 180 分鐘就不補送
const HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)+notify\.windows\.com)$/;

const te = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const raw = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o };

const setup = new WeakMap();
const init = env => {
  if (!setup.has(env.DB)) setup.set(env.DB, prepare(env).catch(e => { setup.delete(env.DB); throw e }));
  return setup.get(env.DB);
};
async function prepare({ DB }) {
  await DB.batch([
    DB.prepare('CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, mins INTEGER NOT NULL, st INTEGER NOT NULL, en INTEGER NOT NULL, daily INTEGER NOT NULL, last INTEGER NOT NULL, tested INTEGER NOT NULL DEFAULT 0)'),
    DB.prepare('CREATE INDEX IF NOT EXISTS subs_due ON subs (mins, last)'),
    // 發送紀錄，保留 30 天：at 是時間（毫秒）、dev 是裝置識別碼的末 16 碼、svc 是哪家的推播、ok 是對方有沒有收下
    DB.prepare('CREATE TABLE IF NOT EXISTS log (at INTEGER NOT NULL, dev TEXT NOT NULL, nick TEXT NOT NULL, svc TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, ok INTEGER NOT NULL)'),
    DB.prepare('CREATE TABLE IF NOT EXISTS keys (id INTEGER PRIMARY KEY, pub TEXT NOT NULL, jwk TEXT NOT NULL)'),
  ]);
  // 後來才加的欄位：dtil 是每日任務都完成了，到這個時間（毫秒）以前不用提醒；fav 是推的名單（空白代表全部都通知），nick 是以前的暱稱，已不使用，固定空白，star 是要通知的星級：3 到 5 代表最低星級（舊版），11 到 17 是 10 加上勾選組合（★5=4、★4=2、★3=1）
  const { results: cols } = await DB.prepare("SELECT name FROM pragma_table_info('subs')").all();
  for (const [c, def] of [['fav', "TEXT NOT NULL DEFAULT ''"], ['star', 'INTEGER NOT NULL DEFAULT 3'], ['solo', 'INTEGER NOT NULL DEFAULT 0'], ['slast', 'INTEGER NOT NULL DEFAULT 0'], ['elast', 'INTEGER NOT NULL DEFAULT 0'], ['olast', 'INTEGER NOT NULL DEFAULT 0'], ['dtil', 'INTEGER NOT NULL DEFAULT 0'], ['nick', "TEXT NOT NULL DEFAULT ''"]])
    if (!cols.some(x => x.name === c)) await DB.prepare(`ALTER TABLE subs ADD COLUMN ${c} ${def}`).run().catch(e => { if (!/duplicate column/i.test(e.message)) throw e });
  // 清掉以前存的暱稱（2027-01-01）
  await DB.batch([DB.prepare("UPDATE subs SET nick = '' WHERE nick <> ''"), DB.prepare("UPDATE log SET nick = '' WHERE nick <> ''")]);
  let k = await DB.prepare('SELECT pub, jwk FROM keys WHERE id = 1').first();
  if (!k) {
    const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    await DB.prepare('INSERT OR IGNORE INTO keys VALUES (1, ?, ?)').bind(b64(await crypto.subtle.exportKey('raw', p.publicKey)), JSON.stringify(await crypto.subtle.exportKey('jwk', p.privateKey))).run();
    k = await DB.prepare('SELECT pub, jwk FROM keys WHERE id = 1').first();
  }
  return { pub: k.pub, key: await crypto.subtle.importKey('jwk', JSON.parse(k.jwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), jwt: {} };
}

async function auth(v, origin) {
  const now = Math.floor(Date.now() / 1000), c = v.jwt[origin];
  if (c && c.exp > now + 3600) return c.h;
  const exp = now + 12 * 3600;
  const t = b64(te.encode('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(te.encode(JSON.stringify({ aud: origin, exp, sub: PAGE })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, te.encode(t));
  const h = `vapid t=${t}.${b64(sig)}, k=${v.pub}`;
  v.jwt[origin] = { exp, h };
  return h;
}

// RFC 8291 / RFC 8188 (aes128gcm)
async function encrypt(sub, text) {
  const ua = raw(sub.p256dh), secret = raw(sub.auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const me = await crypto.subtle.generateKey(curve, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, curve, false, []) }, me.privateKey, 256);
  const hkdf = async (ikm, s, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hkdf(shared, secret, cat(te.encode('WebPush: info\0'), ua, mine), 32);
  const cek = await hkdf(ikm, salt, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, te.encode('Content-Encoding: nonce\0'), 12);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(te.encode(text), new Uint8Array([2])));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), mine, new Uint8Array(body));
}

async function push(env, v, sub, msg, ttl = 10800) {
  const r = await fetch(sub.endpoint, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { authorization: await auth(v, new URL(sub.endpoint).origin), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' },
    body: await encrypt(sub, JSON.stringify(msg)),
  });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(sub.endpoint).run();
  return r.ok;
}

const dev = e => e.slice(-16);
// 送出一批並留下紀錄；紀錄寫不進去也不影響發送。jobs 是 [裝置, 訊息, 有效秒數]，回傳成功幾則
async function sendAll(env, v, jobs) {
  const out = (await Promise.allSettled(jobs.map(([s, msg, ttl]) => push(env, v, s, msg, ttl)))).map(o => o.value === true), at = Date.now();
  await env.DB.batch(jobs.map(([s, m], i) => env.DB.prepare('INSERT INTO log VALUES (?,?,?,?,?,?,?)').bind(at, dev(s.endpoint), '', /apple/.test(s.endpoint) ? 'Apple' : /mozilla/.test(s.endpoint) ? 'Firefox' : /windows/.test(s.endpoint) ? 'Windows' : 'Google', m.title, m.body, out[i] ? 1 : 0))).catch(e => console.error('log', e));
  return out.filter(Boolean).length;
}

const day = s => Date.parse(s + 'T00:00:00Z') / 864e5;
const clock = ms => { const m = Math.floor(ms / 6e4) + 480; return { d: Math.floor(m / 1440), m: m % 1440 } }; // 台灣時間
// 開始時間（從 0 點算起第幾分鐘）：寫在第 8 欄，例如「官方|10:00|卡圖頁」，沒寫就是中午 12 點
const sm = r => { const t = /^(?:官方\|)?([01]\d|2[0-3]):([0-5]\d)(?:\||$)/.exec(r[7] || ''); return t ? t[1] * 60 + +t[2] : 720 };
const since = r => day(r[0]) * 1440 + sm(r);
const hm = n => n % 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : n === 720 ? '中午 12 點' : `${n / 60} 點`;
// 卡池和團體活動直接顯示名稱；巡演、特別通告等保留種類
const title = r => !r[6] ? r[2] : /卡池|箱活/.test(r[2]) ? r[6] : `${r[2]}「${r[6]}」`;
// 只通知推的人：挑出有推的檔期，並寫出是哪位推、幾星
const pick = (list, s) => {
  if (!s.fav) return list.map(label);
  const fav = JSON.parse(s.fav), want = n => s.star > 10 ? (s.star - 10) & (1 << (n - 3)) : n >= s.star;
  return list.flatMap(r => { const h = [3, 4, 5].flatMap(i => !want(8 - i) ? [] : (r[i] || '').split('、').filter(n => fav.includes(n)).map(n => `★${8 - i} ${n}`)); return h.length ? [title(r) + ' ' + h.join('、')] : [] });
};
const label = r => r[3] ? title(r) + ' ★5 ' + r[3] : r[2] + (r[6] ? ' ' + r[6] : '');

// 內建的每日任務，和 index.html 的 TASKS 一致；on 是只在那種活動期間才有，wk 是只在星期幾才有（0 是星期日），s 是幾點開始。伺服器不知道每個人勾了什麼，先全部列出，再由裝置上的 sw.js 拿掉已經完成的
const DAILY = [{ t: '初夢挑戰', on: '初夢限定' }, { t: '新年抽籤', on: '新年限定' }, { t: '合奏演唱會', on: '固定星期', wk: [5, 6, 0], s: '19:00' }, { t: '聯合演唱會', on: '固定星期', wk: [6, 0], s: '22:00' }, { t: 'SOLO LIVE' }, { t: '工作日誌' }, { t: '星光演唱會' }, { t: '好友送禮' }, { t: '寫真投票' }, { t: '特別通告簽到', on: '特別通告' }, { t: 'STARS 3TRACK 歌單 3 首', on: '歌單限定' }];
const running = (t, d) => DATA.some(r => r[2] === t && day(r[0]) <= d && day(r[1]) >= d);
const dot = x => '・' + x;

// 新活動當天凌晨提醒 SOLO LIVE 先留著。有送出就回傳 true
async function soloFirst(env, d, m) {
  const ev = m < LATE ? DATA.filter(r => day(r[0]) === d && sm(r) >= LATE && /活動|箱活|通告/.test(r[2])) : []; // 半夜就開始的不用留
  if (!ev.length) return false;
  const v = await init(env);
  const { results } = await env.DB.prepare('SELECT * FROM subs WHERE solo = 1 AND slast < ? LIMIT ?').bind(d, BATCH).all();
  if (!results.length) return false;
  await env.DB.prepare(`UPDATE subs SET slast = ? WHERE endpoint IN (${results.map(() => '?').join()})`).bind(d, ...results.map(r => r.endpoint)).run();
  const body = ['今天開始的新活動：', ...ev.map(r => dot(`${hm(sm(r))} ${r[6] || r[2]}`))].join('\n');
  const n = await sendAll(env, v, results.map(s => [s, { title: `SOLO LIVE 留到${hm(Math.min(...ev.map(sm))).replace('中午', '').replace(/^ ?/, ' ')}後再打`, tag: 'es2-solo-' + d, hash: '#daily', body }]));
  console.log(`solo sent ${n}/${results.length}`);
  return true;
}

// 卡池和活動開始的當下通知，只看我的推也適用。olast 是已經通知到哪個時間（台灣時間的總分鐘數）。有送出就回傳 true
async function opened(env, d, m) {
  const now = d * 1440 + m, st = DATA.filter(r => since(r) <= now && since(r) > now - LATE);
  if (!st.length) return false;
  const v = await init(env);
  const { results } = await env.DB.prepare('SELECT * FROM subs WHERE st = 1 AND olast < ? LIMIT ?').bind(Math.max(...st.map(since)), BATCH).all();
  if (!results.length) return false;
  await env.DB.prepare(`UPDATE subs SET olast = ? WHERE endpoint IN (${results.map(() => '?').join()})`).bind(now, ...results.map(r => r.endpoint)).run();
  const jobs = results.map(s => [s, pick(st.filter(r => since(r) > s.olast), s).map(dot)]).filter(j => j[1].length);
  if (!jobs.length) return false;
  const n = await sendAll(env, v, jobs.map(([s, l]) => [s, { title: '卡池和活動開始了', tag: 'es2-open-' + now, hash: s.fav ? '#oshi' : '#schedule', body: l.join('\n') }]));
  console.log(`opened sent ${n}/${jobs.length}`);
  return true;
}

// 結束前 1 小時要通知的活動：打 pt 的活動、巡演和特別通告，都在結束日 22:00 結束。Live Fes、超育成、登入類活動和卡池不通知
const lastDay = (r, d) => day(r[1]) === d && /活動|箱活|通告/.test(r[2]) && !/Live Fes|超育成/.test(r[2]);

// 全員推播：活動結束前 1 小時，所有開啟通知的裝置都送，不看個人設定。有送出就回傳 true
async function lastCall(env, d, m) {
  const ev = m >= 1260 && m < 1320 ? DATA.filter(r => lastDay(r, d)) : [];
  if (!ev.length) return false;
  const v = await init(env);
  const { results } = await env.DB.prepare('SELECT * FROM subs WHERE elast < ? LIMIT ?').bind(d, BATCH).all();
  if (!results.length) return false;
  await env.DB.prepare(`UPDATE subs SET elast = ? WHERE endpoint IN (${results.map(() => '?').join()})`).bind(d, ...results.map(r => r.endpoint)).run();
  const body = ev.map(r => dot(title(r))).join('\n');
  // 活動結束後就不用再送達
  const n = await sendAll(env, v, results.map(s => [s, { title: '活動今晚 22:00 結束', tag: 'es2-end-' + d, hash: '#schedule', body }, Math.max(60, (1320 - m) * 60)]));
  console.log(`last call sent ${n}/${results.length}`);
  return true;
}

async function remind(env, now) {
  const { d, m } = clock(now);
  if (m === 720) { await init(env); await env.DB.prepare('DELETE FROM log WHERE at < ?').bind(now - 30 * 864e5).run() }
  if (await lastCall(env, d, m)) return; // 有時效，先送
  if (await soloFirst(env, d, m)) return; // 一次只送一批，其他的下一分鐘再送
  if (await opened(env, d, m)) return;
  const en = DATA.filter(r => day(r[1]) === d + 1 && day(r[0]) <= d);
  const v = await init(env);
  const { results } = await env.DB.prepare('SELECT * FROM subs WHERE mins <= ?1 AND mins > ?2 AND last < ?3 AND (daily = 1 OR (en = 1 AND ?4)) ORDER BY mins LIMIT ?5')
    .bind(m, m - LATE, d, en.length ? 1 : 0, BATCH).all();
  if (!results.length) return;
  // 先標記再送，避免重複通知
  await env.DB.prepare(`UPDATE subs SET last = ? WHERE endpoint IN (${results.map(() => '?').join()})`).bind(d, ...results.map(r => r.endpoint)).run();
  const on = [...new Set(DATA.map(r => r[2]))].filter(t => running(t, d));
  const tasks = DAILY.filter(x => x.wk ? x.wk.includes((d + 4) % 7) : !x.on || running(x.on, d)).map(x => dot(x.t + (x.s ? `（${x.s} 開始）` : '')));
  const jobs = results.map(s => {
    const daily = s.daily && s.dtil <= now, ev = s.en ? pick(en, s).map(x => dot('明天結束：' + x)) : [];
    return [s, daily ? [...ev, ...(ev.length ? ['每日任務：'] : []), ...tasks] : ev, !daily ? '卡池和活動提醒' : ev.length ? '今天的提醒' : '今天的每日任務', daily ? { ev, on } : {}];
  }).filter(j => j[1].length);
  if (!jobs.length) return;
  const n = await sendAll(env, v, jobs.map(([s, lines, title, more]) => [s, { ...more, title, tag: 'es2-' + (d * 1440 + m), // 每次都不同，同一天再送才會跳出來，不會默默換掉前一則
    hash: s.fav ? '#oshi' : s.daily ? '#daily' : '#schedule', body: lines.join('\n') }]));
  console.log(`sent ${n}/${jobs.length}`);
}

function endpointOk(s) { try { const u = new URL(s); return s.length < 1000 && u.protocol === 'https:' && !u.port && HOSTS.test(u.hostname) } catch { return false } }
function subOk(s) { try { return endpointOk(s.endpoint) && raw(s.keys.p256dh).length === 65 && raw(s.keys.auth).length === 16 } catch { return false } }

export default {
  async scheduled(e, env) { await remind(env, e.scheduledTime) },
  async fetch(req, env) {
    const h = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' };
    const say = (o, status = 200) => Response.json(o, { status, headers: h });
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    const p = new URL(req.url).pathname;
    try {
      if (req.method === 'GET' && p === '/') return say({ ok: true, service: 'push' });
      if (req.method === 'GET' && p === '/key') return say({ key: (await init(env)).pub });
      if (req.method !== 'POST') return say({ error: 'not found' }, 404);
      const t = await req.text();
      if (t.length > 4000) return say({ error: 'too large' }, 413);
      let b; try { b = JSON.parse(t) } catch { return say({ error: 'bad json' }, 400) }
      if (p === '/subscribe') {
        if (!subOk(b?.sub) || !Number.isInteger(b.mins) || b.mins < 0 || b.mins > 1439) return say({ error: 'bad subscription' }, 400);
        const mine = b.fav !== undefined, set = Array.isArray(b.stars) && b.stars.length <= 3 && b.stars.every(n => [3, 4, 5].includes(n)) ? 10 + [...new Set(b.stars)].reduce((t, n) => t + (1 << (n - 3)), 0) : 0, star = !mine ? 3 : b.stars === undefined ? b.star : set;
        if (mine && !(Array.isArray(b.fav) && b.fav.length <= 80 && b.fav.every(n => typeof n === 'string' && n.length <= 20) && ([3, 4, 5].includes(star) || star > 10))) return say({ error: 'bad favourites' }, 400);
        await init(env);
        const { d, m } = clock(Date.now()), last = b.mins <= m ? d : d - 1; // 今天的時間已過，就從明天開始
        await env.DB.prepare('INSERT INTO subs (endpoint, p256dh, auth, mins, st, en, daily, last, fav, star, solo, slast, olast) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13) ON CONFLICT (endpoint) DO UPDATE SET last = CASE WHEN mins = ?4 THEN last ELSE ?8 END, p256dh = ?2, auth = ?3, mins = ?4, olast = CASE WHEN st = 1 THEN olast ELSE ?13 END, st = ?5, en = ?6, daily = ?7, fav = ?9, star = ?10, slast = CASE WHEN solo = 1 THEN slast ELSE ?12 END, solo = ?11')
          .bind(b.sub.endpoint, b.sub.keys.p256dh, b.sub.keys.auth, b.mins, b.start ? 1 : 0, b.end ? 1 : 0, b.daily ? 1 : 0, last, mine ? JSON.stringify(b.fav) : '', star, b.solo ? 1 : 0, d, d * 1440 + m).run();
        return say({ ok: true });
      }
      if (!endpointOk(b?.endpoint)) return say({ error: 'bad endpoint' }, 400);
      if (p === '/unsubscribe') { await init(env); await env.DB.batch([env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(b.endpoint), env.DB.prepare('DELETE FROM log WHERE dev = ?').bind(dev(b.endpoint))]); return say({ ok: true }) }
      if (p === '/done') { // 每日任務都完成了：到 until 以前不用提醒；0 代表還有沒做的
        if (!Number.isInteger(b.until) || b.until < 0 || b.until > Date.now() + 2 * 864e5) return say({ error: 'bad time' }, 400);
        await init(env); await env.DB.prepare('UPDATE subs SET dtil = ? WHERE endpoint = ?').bind(b.until, b.endpoint).run(); return say({ ok: true });
      }
      if (p === '/test') {
        const v = await init(env), now = Date.now();
        const s = await env.DB.prepare('UPDATE subs SET tested = ?1 WHERE endpoint = ?2 AND tested < ?3 RETURNING *').bind(now, b.endpoint, now - 30000).first();
        if (!s) return say({ error: 'wait or not subscribed' }, 429);
        return await sendAll(env, v, [[s, { title: '夢幻祭小幫手', body: '通知設定成功！之後會在你選的時間提醒你。', tag: 'es2-test-' + now, hash: '#daily' }]]) ? say({ ok: true }) : say({ error: 'push failed' }, 502);
      }
      return say({ error: 'not found' }, 404);
    } catch (e) { console.error(e); return say({ error: 'server error' }, 500) }
  },
};
