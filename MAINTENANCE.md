# 維護說明

平常只要顧排程。推到 `main` 之後，網頁、推播服務和 Windows 版都會自動用新的內容，大約一兩分鐘。

**排程、每日任務、回憶幣卡片可以用維護頁改**：<https://simon0508.github.io/EnsembleStarTool/admin.html>。第一次的設定看[排程](docs/排程.md)。改每日任務和回憶幣時，版本號、更新歷程和兩個 `DAILY` 會自動一起改。下面是直接改檔案的做法。

維護頁靠 `const TASKS=[`、`const DAILY = [`、``const MEMO=` ``、``const MEMO2=` ``、`const VER=`、`const WHO=` 和 `const UNITS=` 這幾段的寫法找資料，改程式時不要換掉這些開頭。

## 每個頁簽怎麼維護

| 頁簽 | 多久要顧一次 | 主要改哪裡 |
|---|---|---|
| [排程](docs/排程.md) | 官方有新公告時 | `schedule.json` |
| [我的推](docs/我的推.md) | 幾乎不用，新增偶像時 | `index.html` 的 `UNITS` |
| [活動 pt](docs/活動pt.md) | 幾乎不用，獎勵或數值改變時 | `index.html` 的 `RW`、`EXP`、`BON` |
| [回憶幣](docs/回憶幣.md) | 每次有新活動，可以晚一點補 | `index.html` 的 `MEMO`、`MEMO2` |
| [生日](docs/生日.md) | 幾乎不用，新增偶像時 | `index.html` 的 `BD` |
| [每日](docs/每日.md) | 限時活動有每日項目時 | `index.html` 的 `TASKS` 和兩個 `DAILY` |

一場新活動公布時，通常要做的是：**排程加一列** →（有每日項目的話）**每日加項目** →（有空再）**回憶幣補卡片**。

## 改網頁都要做的事

改了 `index.html`，下面兩個地方的版本號要一起改，格式是「年.月.日.當天第幾版」：

- `index.html` 的 `VER`
- `CHANGELOG.md` 最上面的「目前版本」，並加上這次的更新內容

只改 `schedule.json` 不用改版本號。

## 自動檢查

推送時，GitHub 會執行 `tools/check.mjs`，檢查排程的格式、日期、類型、偶像名字，版本號是否一致，還有三個地方的每日任務是否一樣。在 [Actions](https://github.com/Simon0508/EnsembleStarTool/actions) 可以看到結果。

檢查**不會擋下更新**，看到紅色要盡快修正。黃色的提醒（例如沒有填看卡圖）不影響使用。

在自己的電腦也可以先檢查（需要 Node.js）：

```
node tools/check.mjs
```

## 改壞了怎麼辦

在 GitHub 打開那個檔案，按 History 找到上一個正常的版本，把內容貼回來再 Commit。

## 不要動的東西

- **Cloudflare 的 `es2-push` 資料庫**：裡面有推播的金鑰和訂閱，刪掉的話所有人都要重新開啟通知。
- **Cloudflare 專案名稱 `ensemblestartool`**：改了推播網址會變。
- **GitHub 的 repo 名稱和 Pages 設定**：改了網站網址會變，大家的紀錄和通知都會失效。

## Windows 版

網頁內容會自動更新，**只有改 `desktop/` 裡的程式才要重新打包 EXE**。改之前先把 `desktop/package.json` 的版本號加一，再依 [README](README.md) 的步驟打包，`CHANGELOG.md` 的 EXE 版本也要一起改。

## 恢復深色模式

深色模式目前不開放，但程式都還在。要恢復時改 `index.html` 三個地方：

1. `:root` 的 `color-scheme:only light` 改回 `color-scheme:light dark`。
2. 在 `:root{…}` 後面加回 `:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}`。
3. 拿掉設定裡「深淺色」標題和 `id="lt"` 欄位的 `hidden`。
