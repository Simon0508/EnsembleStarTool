# 夢幻祭小幫手

《偶像夢幻祭2》台服玩家自製的非官方工具，免費、不用登入，打開網頁就能用。

**開始使用：<https://simon0508.github.io/EnsembleStarTool/>**

[更新歷程](CHANGELOG.md)

## 功能

| 分頁 | 可以做什麼 |
|---|---|
| 排程 | 查看台服的卡池和活動時間，可以依偶像篩選、把還沒開始的項目整批延後、自己新增項目 |
| 我的推 | 選好自己的推，只看有推的卡池和活動 |
| 活動 pt | 填目前 pt、BP 和通行證，算出每天要打幾首、要花多久、還要補多少 BP 和鑽石 |
| 回憶幣 | 搜尋回憶幣商店的活動卡，計算想換的卡需要多少回憶幣 |
| 生日 | 依月份查看偶像生日，並倒數下一位壽星 |
| 每日 | 每日、每週和每月的任務清單，時間到自動重置 |

右上角的齒輪可以做個人化設定：主題色（可以套用推的代表色）、頁首人物（可以放自己的圖）、暱稱、頁簽的顯示和順序。

## 在手機上使用

- **Android**：用 Chrome 開啟網頁，在選單選「加到主畫面」或「安裝應用程式」。
- **iPhone、iPad**：用 Safari 開啟網頁，按分享，選「加入主畫面」。要收通知的話，必須從主畫面打開，系統要 iOS 16.4 以上。

從 LINE、Facebook 等 App 裡點開時無法開啟通知，請改用 Chrome 或 Safari。

## 通知

在「每日」分頁可以開啟通知，並選擇要收哪些：

- 卡池或活動開始前一天、結束前一天
- 每日任務：只列還沒打勾的，全部完成就不會通知
- 新活動當天凌晨，提醒 SOLO LIVE 留到中午 12 點後再打
- 打 pt 的活動、巡演和特別通告結束前 1 小時（21:00），所有開啟通知的人都會收到

## Windows 版

另外有可以獨立執行的 Windows 程式，不用安裝，沒網路也能使用。目前沒有公開下載，請先使用網頁版。

- 紀錄和設定存在 EXE 旁邊的 `data` 資料夾，搬家時兩個一起搬。
- 開啟時會自動換上最新的網頁內容，也可以按頁面最下方的「檢查更新」。
- 開啟通知後，關閉視窗會縮到右下角繼續執行。要完全關閉，請在圖示上按右鍵，選「結束程式」。

## 你的資料

- 你填的內容只存在自己的裝置上，不會上傳，也不會自動同步到其他裝置。要換裝置時，可以用頁面最下方的「搬移紀錄到其他裝置」。
- 開啟手機通知時，推播服務會保存這台裝置的通知識別碼和通知設定；如果選了只通知我的推，也會保存推的名單和星級；每日任務全部完成時，會保存到幾點前不用提醒，不會上傳勾了哪些項目。關閉通知就會刪除。
- 通知區的暱稱可以不填，有填會傳給作者；發送紀錄留 30 天，關閉通知就會刪除。

## 資料來源與準確度

- [巴哈姆特：台服全卡池活動未來視](https://forum.gamer.com.tw/C.php?bsn=37584&snA=269)（吐司去冰不要烤 整理）
- [灰機 wiki：繁中服時間表](https://ensemblestars.huijiwiki.com/p/65489)
- [偶像夢幻祭2 台服官方 Facebook](https://www.facebook.com/enstarsTW)
- 回憶幣枚數參考[英文 wiki](https://ensemble-stars.fandom.com/wiki/Memorial_Coin_Exchange) 和[日服攻略 wiki](https://gamerch.com/ensemble-star-music/258171)
- 偶像和團體的代表色參考 [gamerch あんスタMusic攻略wiki](https://gamerch.com/ensemble-star-music/125837)
- 活動 pt 的算法參考 @princeyume 的「ES2 箱活&洗牌活動 PT 計算器」

還沒公布的排程是依日服進度推估，日期可能會變。所有試算僅供參考，實際以遊戲內為準。

發現日期或數字不對，歡迎到 [Issues](https://github.com/Simon0508/EnsembleStarTool/issues) 回報。

## 給開發者

每個頁簽和版本號怎麼更新，請看 [維護說明](MAINTENANCE.md)。

| 檔案 | 用途 |
|---|---|
| `index.html` | 整個網頁，沒有使用框架，不用編譯 |
| `schedule.json` | 排程資料，網頁、推播服務和 Windows 版共用 |
| `sw.js`、`manifest.webmanifest` | 離線使用、加到主畫面和接收推播 |
| `push/worker.js`、`wrangler.jsonc` | 推播服務（Cloudflare Workers 和 D1） |
| `desktop/` | Windows 版（Electron） |
| `docs/` | 每個頁簽的維護說明 |
| `tools/check.mjs` | 檢查排程格式、版本號和每日任務，每次推送時由 GitHub Actions 執行 |

推到 `main` 之後，網頁會由 GitHub Pages 更新，推播服務由 Cloudflare 自動部署。

### 更新流程

```mermaid
flowchart TD
    A["修改 index.html 或 schedule.json"] --> B["更新 VER 和 CHANGELOG.md"]
    B --> C["推到 GitHub 的 main"]
    C --> D["GitHub Pages 更新網站"]
    C --> E["Cloudflare 重新部署推播服務"]
    D --> F["網頁和手機：重新整理就是新版"]
    D --> G["Windows 版：開啟時、每 30 分鐘或按檢查更新時抓新版"]
    E --> H["推播使用新的排程"]
    I["修改 desktop/ 的程式"] --> J["重新打包 EXE"]
    J --> K["使用者換上新的 EXE"]
```

### 通知流程

```mermaid
flowchart TD
    A["使用者開啟通知"] --> B{"使用哪一種？"}
    B -->|網頁或手機| C["推播服務把裝置識別碼和設定存進 D1"]
    C --> D["每分鐘檢查一次"]
    D --> E{"有該通知的項目？"}
    E -->|沒有| D
    E -->|有| F["每分鐘最多送 15 台，送過的不重複"]
    F --> G["瀏覽器的推播服務"]
    G --> H["sw.js 顯示通知"]
    B -->|Windows 版| I["設定存在 EXE 旁邊的 data"]
    I --> J["程式在背景每 30 秒檢查一次"]
    J --> K["顯示 Windows 通知"]
```

### 排程資料

`schedule.json` 每一列的格式：

```
[開始日, 結束日, 類型, ★5, ★4, ★3, 名稱, 灰機 wiki 頁面]
```

- 日期是 `YYYY-MM-DD`，依開始日排列；同星級有多位偶像時用「、」分隔，沒有的欄位留空字串。
- 類型含有「活動」、「箱活」或「通告」的，會當成打 pt 的活動並觸發提醒；其他全服活動請用含有「限定」的類型，例如「新年限定」。

更新網頁時，請一起修改 `index.html` 裡的版本號 `VER` 和 `CHANGELOG.md`。

打包 Windows 版（需要 Node.js）：

```
cd desktop
npm install
npm run build
```

完成後，檔案在 `desktop/dist/夢幻祭小幫手.exe`。

## 聲明

本工具由玩家自製，與 Happy Elements 及台服營運商無關。遊戲名稱、角色和相關內容的權利屬於原權利人。本工具不提供遊戲卡圖，「看卡圖」會連到外部 wiki。
