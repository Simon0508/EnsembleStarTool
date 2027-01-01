// 夢幻祭小幫手桌面版：內容包在程式裡，並會自動從 GitHub 網站更新頁面和排程
const { app, BrowserWindow, Menu, dialog, Notification, Tray, ipcMain, nativeImage, net, protocol, session, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ID = 'com.simon0508.es2helper', NAME = '夢幻祭小幫手';
const SITE = (!app.isPackaged && process.env.ES2_SITE) || 'https://simon0508.github.io/EnsembleStarTool/';
const LATEST = SITE + 'schedule.json';
const WEB = path.join(__dirname, 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const EXE = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;

// 紀錄、通知設定、視窗大小和排程都放在 EXE 旁邊的 data；不能寫入時才用使用者資料夾。要在程式其他部分之前執行
(function useData() {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE; if (!exe) return;
  const old = app.getPath('userData'), d = path.join(path.dirname(exe), 'data'), cache = path.join(d, 'cache'), t = path.join(d, '.test'), note = path.join(old, '已搬到 EXE 旁邊的 data.txt');
  try { fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(t, ''); fs.rmSync(t) } catch (e) { console.error(e); return }
  if (fs.existsSync(old) && !fs.existsSync(note)) { // 1.2.0 以前放在使用者資料夾，複製過來；data 裡已經有的不蓋掉
    let ok = true, any = false;
    const copy = (n, to) => { const a = path.join(old, n); try { if (!fs.existsSync(a)) return; any = true; if (!fs.existsSync(to)) fs.cpSync(a, to, { recursive: true, filter: x => path.basename(x) !== 'LOCK' }) } catch (e) { ok = false; console.error(e) } };
    for (const n of ['紀錄.json', '紀錄.備份.json', '紀錄.暫存.json', 'noti.json', 'window.json', 'location.json', 'schedule.json', 'page.json', 'page.html']) copy(n, path.join(d, n));
    copy('Local Storage', path.join(cache, 'Local Storage'));
    if (ok && any) try { fs.writeFileSync(note, d) } catch (e) { console.error(e) }
  }
  app.setPath('userData', d); app.setPath('sessionData', cache);
})();

let win = null, tray = null, quitting = false, told = false;
const file = n => path.join(app.getPath('userData'), n);
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return d } };
const saveJson = (n, v) => { try { fs.writeFileSync(file(n), JSON.stringify(v)) } catch (e) { console.error(e) } };

// Windows 會依路徑記住圖示，EXE 檔名不變就一直顯示舊的。圖示另外存一份，換圖時改檔名的數字
const ICON = (() => {
  const src = path.join(__dirname, 'icon.ico'); if (process.platform !== 'win32') return src;
  try { const d = path.join(app.getPath('userData'), 'cache'), t = path.join(d, 'icon-2.ico'); fs.mkdirSync(d, { recursive: true }); if (!fs.existsSync(t)) fs.writeFileSync(t, fs.readFileSync(src)); return t } catch (e) { console.error(e); return EXE }
})();

// ---- 排程：先問網站，沒網路就用上次的，再不行用內附的 ----
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const okRows = d => Array.isArray(d) && d.length > 0 && d.length < 2000 && d.every(r => Array.isArray(r) && r.length >= 3 && r.length <= 12 && DATE.test(r[0]) && DATE.test(r[1]) && r.every(x => typeof x === 'string'));
const bundled = () => readJson(path.join(WEB, 'schedule.json'), []);
const saved = () => { const s = readJson(file('schedule.json'), null); return okRows(s) ? s : bundled() };
let data = [];
async function refresh() {
  try {
    const r = await net.fetch(LATEST, { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
    const d = r.ok ? await r.json() : null;
    if (okRows(d)) { data = d; saveJson('schedule.json', d) }
  } catch { /* 沒有網路 */ }
  return data;
}

// ---- 頁面更新：抓網站的 index.html，存起來用；新頁面沒有正常啟動就退回內附的版本 ----
const PAGE = 'page.html';
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const okPage = s => s.length > 20000 && s.length < 3e6 && s.startsWith('<!DOCTYPE html>') && s.includes('<title>' + NAME + '</title>') && s.trimEnd().endsWith('</html>');
let page = '', shown = '', seen = 0, state = { hash: '', bad: '', shell: '' }, healthy = null;
const bundledPage = () => fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
function loadPage() {
  state = { ...state, ...readJson(file('page.json'), {}) };
  page = bundledPage();
  if (state.shell !== app.getVersion()) { state = { hash: '', bad: '', shell: app.getVersion() }; return } // 換了新的 EXE，先用它內附的
  try { const s = fs.readFileSync(file(PAGE), 'utf8'); if (okPage(s) && hash(s) === state.hash) page = s } catch { /* 還沒更新過 */ }
}
// 回傳 new（抓到新版）、same（已經最新）、bad（新版無法啟動過）、fail（抓不到）
async function updatePage(ms) {
  try {
    const r = await net.fetch(SITE + '?t=' + Date.now(), { // 加時間避免拿到網站快取的舊版
      cache: 'no-store', signal: AbortSignal.timeout(ms) });
    const s = r.ok ? await r.text() : '', h = hash(s);
    if (!okPage(s)) return 'fail';
    if (h === hash(page)) return 'same';
    if (h === state.bad) return 'bad';
    fs.writeFileSync(file(PAGE), s); state.hash = h; saveJson('page.json', state); page = s;
    return 'new';
  } catch { return 'fail' /* 沒有網路 */ }
}
function watch() { // 頁面啟動後會回報 ready，15 秒沒回報就當作壞掉
  clearTimeout(healthy);
  healthy = setTimeout(() => {
    if (!win || page === bundledPage()) return;
    console.error('page did not start, using the bundled one');
    state.bad = hash(page); state.hash = ''; saveJson('page.json', state); page = bundledPage(); win.reload();
  }, 15000);
}
async function checkUpdate() {
  seen = Date.now();
  if (await updatePage(15000) !== 'new' || !win) return;
  if (win.isVisible() && !win.isMinimized()) win.webContents.send('update'); // 正在用就先問，不直接重新載入
  else win.reload();
}
// 按「檢查更新」；之前抓到但還沒換上的也算新版
ipcMain.handle('update:check', async e => {
  if (!mine(e)) return null;
  seen = Date.now();
  const r = await updatePage(15000);
  return page !== shown ? 'new' : r;
});

// ---- 通知：和網站的推播服務同一套規則 ----
const OFF = { on: false, mins: 1200, start: true, end: true, daily: false, mine: false, auto: false, solo: false, slast: 0, elast: 0, olast: 0, fav: [], stars: [5, 4, 3], last: 0 };
let noti = { ...OFF };
const clock = () => { const m = Math.floor(Date.now() / 6e4) + 480; return { d: Math.floor(m / 1440), m: m % 1440 } }; // 台灣時間
const day = s => Date.parse(s + 'T00:00:00Z') / 864e5;
// 開始時間（從 0 點算起第幾分鐘）：寫在第 8 欄，例如「官方|10:00|卡圖頁」，沒寫就是中午 12 點
const sm = r => { const t = /^(?:官方\|)?([01]\d|2[0-3]):([0-5]\d)(?:\||$)/.exec(r[7] || ''); return t ? t[1] * 60 + +t[2] : 720 };
const since = r => day(r[0]) * 1440 + sm(r);
const hm = n => n % 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : n === 720 ? '中午 12 點' : `${n / 60} 點`;
const title = r => !r[6] ? r[2] : /卡池|箱活/.test(r[2]) ? r[6] : `${r[2]}「${r[6]}」`;
const label = r => r[3] ? `${title(r)} ★5 ${r[3]}` : r[2] + (r[6] ? ' ' + r[6] : '');
const pick = list => !noti.mine ? list.map(label) : list.flatMap(r => {
  const h = [3, 4, 5].flatMap(i => noti.stars.includes(8 - i) ? (r[i] || '').split('、').filter(n => noti.fav.includes(n)).map(n => `★${8 - i} ${n}`) : []);
  return h.length ? [`${title(r)} ${h.join('、')}`] : [];
});
// 結束前 1 小時要通知的活動：打 pt 的活動、巡演和特別通告，都在結束日 22:00 結束。Live Fes、超育成、登入類活動和卡池不通知
const lastDay = (r, d) => day(r[1]) === d && /活動|箱活|通告/.test(r[2]) && !/Live Fes|超育成/.test(r[2]);
const dot = x => '・' + x;
const events = d => [
  ...(noti.end ? pick(data.filter(r => day(r[1]) === d + 1 && day(r[0]) <= d)).map(x => dot('明天結束：' + x)) : []),
];
// 每日清單裡還沒打勾的項目；讀使用者自己的清單，重置時間的算法和頁面的 per() 一樣。還沒有紀錄時用內建的
const DAILY = [{ t: '初夢挑戰', on: '初夢限定' }, { t: '新年抽籤', on: '新年限定' }, { t: '合奏演唱會', on: '固定星期', h: 0, wk: [5, 6, 0], s: '19:00' }, { t: '聯合演唱會', on: '固定星期', h: 0, wk: [6, 0], s: '22:00' }, { t: 'SOLO LIVE' }, { t: '工作日誌' }, { t: '星光演唱會', h: 12 }, { t: '好友送禮', h: 4 }, { t: '寫真投票' }, { t: '特別通告簽到', on: '特別通告' }, { t: 'STARS 3TRACK 歌單 3 首', on: '歌單限定' }];
function undone(d) {
  let S = null; try { S = JSON.parse(loadData().now)?.S } catch { /* 沒有紀錄 */ }
  const own = Array.isArray(S?.todo?.items), rh = Number(S?.cfg?.rh) || 0;
  return (own ? S.todo.items.filter(x => x?.p === 'd' && typeof x.t === 'string') : DAILY)
    .filter(x => Array.isArray(x.wk) ? x.wk.includes((d + 4) % 7) : !x.on || data.some(r => r[2] === x.on && day(r[0]) <= d && day(r[1]) >= d))
    .filter(x => !own || S.todo.done?.[x.id] !== Math.floor((Date.now() + (8 - (x.h ?? rh)) * 36e5) / 864e5))
    .map(x => { const s = (own && S.todo.tm?.[x.id]) || x.s; return dot(x.t + (s ? `（${s} 開始）` : '')) });
}
// Windows 的通知最多顯示 4 行，項目多時一行放兩個
const rows4 = l => { if (l.length <= 4) return l.join('\n'); const o = []; for (let i = 0; i < l.length; i += 2) o.push(l.slice(i, i + 2).join('　')); return o.slice(0, 4).join('\n') + (o.length > 4 ? '…' : '') };
function notify(body, hash, title = NAME) {
  if (!Notification.isSupported()) { tray?.displayBalloon?.({ title, content: body }); return }
  const n = new Notification({ title, body, icon: path.join(WEB, 'icons', '192.png') });
  n.on('click', () => open(hash));
  n.on('failed', () => tray?.displayBalloon?.({ title, content: body }));
  n.show();
}
let fresh = 0;
async function tick() {
  const { d, m } = clock();
  if (noti.on && noti.solo && noti.slast < d && m < 720) {
    noti.slast = d; saveJson('noti.json', noti);
    const ev = (await refresh()).filter(r => day(r[0]) === d && sm(r) > Math.max(m, 179) && /活動|箱活|通告/.test(r[2]));
    if (ev.length) notify(['今天開始的新活動：', ...ev.map(r => dot(`${hm(sm(r))} ${r[6] || r[2]}`))].join('\n'), 'daily', `SOLO LIVE 留到${hm(Math.min(...ev.map(sm))).replace('中午', '').replace(/^ ?/, ' ')}後再打`);
  }
  // 卡池和活動開始的當下；那時電腦沒開，當天打開程式時補通知。olast 是已經通知到哪個時間（台灣時間的總分鐘數）
  if (noti.on && noti.start) {
    if (Date.now() - fresh > 36e5) { fresh = Date.now(); await refresh() } // 每小時看一次排程有沒有改
    const now = d * 1440 + m, ev = pick(data.filter(r => day(r[0]) === d && since(r) <= now && since(r) > (noti.olast || 0)));
    if (now > (noti.olast || 0)) { noti.olast = now; if (ev.length) saveJson('noti.json', noti) }
    if (ev.length) notify(ev.map(dot).join('\n'), 'schedule', '卡池和活動開始了');
  }
  // 活動結束前 1 小時，不看個人設定一律提醒
  if (noti.on && noti.elast < d && m >= 1260 && m < 1320) {
    noti.elast = d; saveJson('noti.json', noti);
    const ev = (await refresh()).filter(r => lastDay(r, d));
    if (ev.length) notify(ev.map(r => dot(title(r))).join('\n'), 'schedule', '活動今晚 22:00 結束');
  }
  if (!noti.on || noti.last >= d || m < noti.mins) return;
  noti.last = d; saveJson('noti.json', noti);
  await refresh();
  const ev = events(d), todo = noti.daily ? undone(d) : [];
  if (ev.length) notify(ev.join('\n'), 'schedule', '卡池和活動提醒');
  if (todo.length) notify(rows4(todo), 'daily', `還有 ${todo.length} 項每日任務`);
}
function clean(v) {
  const o = { ...OFF };
  for (const k of ['on', 'start', 'end', 'daily', 'mine', 'auto', 'solo']) o[k] = !!v?.[k];
  o.mins = Number.isInteger(v?.mins) && v.mins >= 0 && v.mins < 1440 ? v.mins : 1200;
  o.fav = Array.isArray(v?.fav) ? v.fav.filter(x => typeof x === 'string').slice(0, 80) : [];
  o.stars = Array.isArray(v?.stars) ? v.stars.filter(x => [3, 4, 5].includes(x)) : [5, 4, 3];
  return o;
}
function apply() {
  if (process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: noti.on && noti.auto, path: EXE, args: ['--hidden'] });
    // Windows 要在開始功能表有捷徑，才會顯示程式的通知
    const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', NAME + '.lnk');
    if (noti.on) { try { shell.writeShortcutLink(link, fs.existsSync(link) ? 'replace' : 'create', { target: EXE, appUserModelId: ID, description: NAME, icon: ICON, iconIndex: 0 }) } catch (e) { console.error(e) } }
  }
  if (noti.on && !tray) {
    tray = new Tray(process.platform === 'win32' ? path.join(__dirname, 'icon.ico') : nativeImage.createFromPath(path.join(WEB, 'icons', '192.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip(NAME);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: '開啟', click: () => open() }, { label: '結束程式', click: () => { quitting = true; app.quit() } }]));
    tray.on('click', () => open());
  } else if (!noti.on && tray) { tray.destroy(); tray = null }
}
const mine = e => e.senderFrame?.url.startsWith('app://es2/');
ipcMain.handle('noti:get', e => mine(e) ? noti : null);
ipcMain.handle('noti:set', (e, v) => {
  if (!mine(e)) return null;
  const o = clean(v), { d, m } = clock();
  o.last = noti.on && o.mins === noti.mins ? noti.last : o.mins <= m ? d : d - 1; // 今天的時間已過，就從明天開始
  o.slast = noti.on && noti.solo ? noti.slast : d;
  o.olast = noti.on && noti.start ? noti.olast || 0 : d * 1440 + m;
  o.elast = noti.elast || 0;
  noti = o; saveJson('noti.json', noti); apply();
  return noti;
});
// ---- 紀錄檔：預設存在 EXE 旁邊的 data 資料夾，也可以自己選位置；每天第一次存檔前先備份一份 ----
const DATA = '紀錄.json', BACKUP = '紀錄.備份.json', STASH = '紀錄.暫存.json';
let dir = ''; // 自己選的資料夾，空的就是預設位置
const home = () => app.getPath('userData'), at = n => path.join(dir || home(), n);
const okData = s => { try { const o = JSON.parse(s); return !!o && typeof o.S === 'object' && !!o.S?.cfg } catch { return false } };
const readData = p => { try { const s = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''); return okData(s) ? s : null } catch { return null } };
const mtime = p => { try { return fs.statSync(p).mtimeMs } catch { return 0 } };
const put = (p, s) => { fs.writeFileSync(p + '.tmp', s); fs.renameSync(p + '.tmp', p) }; // 先寫暫存檔再換上，中途斷電也不會壞掉
const info = ok => ({ ok, path: at(DATA), custom: !!dir });
function saveData(s) {
  if (typeof s !== 'string' || s.length > 5e6 || !okData(s)) return info(false);
  try {
    const old = readData(at(DATA));
    if (old !== s) {
      if (old && new Date(mtime(at(BACKUP))).toDateString() !== new Date().toDateString()) fs.writeFileSync(at(BACKUP), old);
      put(at(DATA), s);
    }
    fs.rmSync(file(STASH), { force: true });
    return info(true);
  } catch (e) { // 例如隨身碟沒插：先存在程式資料夾，等位置恢復再寫回去
    console.error(e);
    try { put(file(STASH), s) } catch (x) { console.error(x) }
    return info(false);
  }
}
function loadData() {
  const a = readData(at(DATA)), b = readData(file(STASH));
  return { now: b && (!a || mtime(file(STASH)) > mtime(at(DATA))) ? b : a, old: readData(at(BACKUP)) };
}
function setDir(d) { dir = d; saveJson('location.json', { dir }) }
async function chooseDir(s) {
  const r = await dialog.showOpenDialog(win, { title: '選擇紀錄要存放的資料夾', defaultPath: dir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : moveTo(r.filePaths[0], s);
}
async function moveTo(d, s) {
  if (!okData(s)) return null;
  if (path.resolve(d) === path.resolve(home())) d = '';
  if (path.resolve(d || home()) === path.resolve(dir || home())) return info(true);
  const p = path.join(d || home(), DATA), there = readData(p);
  if (there && there !== s) {
    const { response: n } = await dialog.showMessageBox(win, { type: 'question', title: NAME, message: '這個資料夾裡已經有一份紀錄', detail: '要改用那份紀錄，還是用現在的紀錄蓋過去？', buttons: ['改用那份紀錄', '用現在的蓋過去', '取消'], defaultId: 0, cancelId: 2, noLink: true });
    if (n === 2) return null;
    if (n === 0) { fs.rmSync(file(STASH), { force: true }); setDir(d); return { ...info(true), reload: true } }
  }
  try { // 確定寫得進去才換位置；原本的檔案留著不刪
    if (there && there !== s) fs.writeFileSync(path.join(d || home(), BACKUP), there);
    put(p, s);
  } catch (e) { console.error(e); return { ...info(false), denied: true } }
  setDir(d); fs.rmSync(file(STASH), { force: true });
  return info(true);
}
ipcMain.on('data:load', e => { e.returnValue = mine(e) ? loadData() : null });
ipcMain.handle('data:save', (e, s) => mine(e) ? saveData(s) : null);
ipcMain.handle('data:choose', (e, s) => mine(e) ? chooseDir(s) : null);
ipcMain.handle('data:reset', (e, s) => mine(e) ? moveTo(home(), s) : null);
ipcMain.handle('data:folder', e => { if (mine(e)) { if (fs.existsSync(at(DATA))) shell.showItemInFolder(at(DATA)); else shell.openPath(home()) } });
ipcMain.on('ready', e => { if (mine(e)) clearTimeout(healthy) });
ipcMain.handle('noti:test', e => { if (mine(e)) notify('通知設定成功！之後會在你選的時間提醒你。', 'daily') });

// ---- 視窗 ----
let away = false; // 按 X 後藏在右下角
function open(hash) {
  if (win) {
    if (away && !hash) win.webContents.executeJavaScript(`document.dispatchEvent(new Event('es2-open'))`).catch(() => {}); // 重新點開算「打開」，頁面會照設定換頁簽
    away = false;
    if (win.isMinimized()) win.restore(); win.show(); win.focus();
    if (Date.now() - seen > 60000) checkUpdate().catch(console.error); // 從右下角點開時也檢查一次
    if (hash) win.webContents.executeJavaScript(`location.hash=${JSON.stringify(hash)}`).catch(() => {});
    return;
  }
  const b = readJson(file('window.json'), {});
  win = new BrowserWindow({
    width: b.width || 1360, height: b.height || 900, minWidth: 380, minHeight: 560, title: NAME, backgroundColor: '#fff8ee', autoHideMenuBar: true,
    icon: process.platform === 'win32' ? path.join(__dirname, 'icon.ico') : path.join(WEB, 'icons', '512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (process.platform === 'win32') win.setAppDetails({ appId: ID, appIconPath: ICON, appIconIndex: 0, relaunchCommand: `"${EXE}"`, relaunchDisplayName: NAME });
  if (b.max) win.maximize();
  win.webContents.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) watch() });
  win.loadURL('app://es2/index.html' + (hash ? '#' + hash : ''));
  win.on('close', e => {
    session.defaultSession.flushStorageData(); // 確保紀錄寫進硬碟
    saveJson('window.json', { ...win.getNormalBounds(), max: win.isMaximized() });
    if (noti.on && !quitting) { e.preventDefault(); away = true; win.hide(); if (!told) { told = true; tray?.displayBalloon?.({ title: NAME, content: '程式還在右下角執行，才能準時通知你。要完全關閉，請在圖示上按右鍵選「結束程式」。' }) } }
  });
  win.on('closed', () => { win = null });
}
app.on('web-contents-created', (_, c) => {
  c.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' } });
  c.on('will-navigate', (e, url) => { if (!url.startsWith('app://es2/')) { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url) } });
});

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setAppUserModelId(ID);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => open());
  app.on('before-quit', () => { quitting = true; session.defaultSession.flushStorageData() });
  app.on('window-all-closed', () => { if (!noti.on || quitting) app.quit() });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    data = saved();
    loadPage();
    const l = readJson(file('location.json'), {}); if (typeof l.dir === 'string' && path.isAbsolute(l.dir)) dir = l.dir;
    const n = readJson(file('noti.json'), null);
    if (n) noti = { ...clean(n), last: Number(n.last) || 0, slast: Number(n.slast) || 0, elast: Number(n.elast) || 0, olast: Number(n.olast) || 0 };
    session.defaultSession.setPermissionRequestHandler((_, p, cb) => cb(p === 'clipboard-sanitized-write'));
    protocol.handle('app', async req => {
      const u = new URL(req.url), p = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (u.host !== 'es2' || !p.startsWith(WEB + path.sep)) return new Response('', { status: 404 });
      if (u.pathname === '/index.html') return new Response(shown = page, { headers: { 'content-type': TYPES['.html'], 'cache-control': 'no-store' } });
      if (u.pathname === '/schedule.json') return Response.json(await refresh());
      try { return new Response(await fs.promises.readFile(p), { headers: { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' } }) } catch { return new Response('', { status: 404 }) }
    });
    seen = Date.now(); await updatePage(4000); // 開啟時先更新，網路慢就先用上次的
    apply();
    if (!(process.argv.includes('--hidden') && noti.on)) open();
    setInterval(() => checkUpdate().catch(console.error), 30 * 60000);
    setInterval(() => { session.defaultSession.flushStorageData(); tick().catch(console.error) }, 30000); tick().catch(console.error);
  });
}
