# Kobo Note Sync

[English](README.md)

一款 Obsidian 插件，將 Kobo 電子書的畫線與筆記匯入 Obsidian。

## 功能

- 從 Kobo Desktop App 的 SQLite 資料庫，或自訂 Kobo SQLite 檔案匯入畫線與筆記
- 使用 [Eta.js](https://eta.js.org/) 語法自訂筆記與畫線模板
- 不重複同步 — 以 Kobo ID 追蹤每條畫線，即使在 Kobo 上刪除畫線，Obsidian 中的紀錄仍會保留
- 豐富的 metadata 支援（23 個書籍變數 + 5 個畫線變數）
- 跨平台：macOS 與 Windows
- 多語系：英文與繁體中文（自動跟隨 Obsidian 語言設定）

## 運作原理

```
Kobo 閱讀器 / App → Kobo 雲端 → Kobo Desktop App → Kobo.sqlite → 本插件 → Obsidian 筆記
Kobo 閱讀器 → 複製出的 KoboReader.sqlite → 本插件 → Obsidian 筆記
```

插件可以讀取 Kobo Desktop App 建立的本機 `Kobo.sqlite`，也可以讀取你自行複製到指定路徑的 Kobo SQLite 資料庫檔案，並將畫線生成為 Markdown 筆記。

## 安裝

### 手動安裝

1. 從 [最新版本](https://github.com/KennKyou/obsidian-kobo-note-sync/releases) 下載 `main.js`、`manifest.json` 和 `styles.css`
2. 在 Vault 的 `.obsidian/plugins/` 目錄下建立 `kobo-note-sync` 資料夾
3. 將下載的檔案複製到該資料夾
4. 重新啟動 Obsidian，在 設定 → 社群插件 中啟用

### 前置需求

- 使用 Desktop App 同步：安裝 [Kobo Desktop App](https://www.kobo.com/desktop) 並登入你的 Kobo 帳號
- 使用自訂 SQLite 同步：從閱讀器複製 Kobo SQLite 資料庫檔案，例如 `.kobo/KoboReader.sqlite`，到一個固定的本機路徑

## 使用方式

1. 在插件設定中選擇同步來源：**Kobo Desktop App** 或 **自訂 SQLite 檔案**
2. 確認該來源的資料庫路徑。在 macOS 或 Windows 的 **自訂 SQLite 檔案** 模式下，可以使用 **偵測 Kobo 閱讀器** 自動填入路徑。
3. 開啟命令面板（`Cmd/Ctrl + P`）執行 **Kobo Note Sync: 同步畫線**
4. 或點擊左側工具列的書本圖示

畫線會以 Markdown 檔案儲存在設定的輸出資料夾中（預設：`Kobo Note Sync/`）。

## 同步如何更新筆記

每條畫線都以 Kobo 的書籤 ID 追蹤，所以不論模板怎麼寫，重複同步都不會產生重複的畫線。

- 外掛管理的畫線放在兩個隱藏標記 `%% kobo-note-sync:start %%` 與 `%% kobo-note-sync:end %%` 之間，每條畫線前面還有一行隱藏的 `%% kobo-note-sync:id=… %%`。這些註解在閱讀模式下看不到，請保留在筆記中。
- 新畫線會加在區塊最後。之後在 Kobo 上補的註記，會直接更新到原本那條畫線。在 Kobo 上刪除的畫線會留在筆記裡。
- 區塊以外你自己寫的內容永遠不會被改動。frontmatter 則會在每次同步時依筆記模板重新產生。
- 區塊內的文字會依畫線模板重新產生，個人筆記請寫在區塊外。
- 1.0.2 以前版本產生的筆記，會在第一次同步時自動轉換：原有內容完整保留，只補上筆記中還沒有的畫線。
- 寫入 frontmatter 的值會依雙引號 YAML 規則跳脫，書名含有 `"` 時 frontmatter 也不會壞掉。

## 隱私

本插件會讀取你在設定中指定的本機 Kobo SQLite 資料庫，並在你的 Obsidian Vault 中建立或更新筆記。插件不會將你的閱讀資料傳送到任何外部伺服器。

### 檔案系統存取

Kobo 的資料庫存放在 Vault 以外的位置，因此插件只在以下情況使用 Node.js 的檔案存取（`fs`）：

- 讀取你在設定中指定的 Kobo SQLite 檔案：先複製成暫存檔再讀取，讀完立即刪除
- 按下 **偵測 Kobo 閱讀器** 時，檢查已連接的磁碟上是否有 `.kobo/KoboReader.sqlite`

筆記一律透過 Obsidian 的 Vault API 寫入。除了上述暫存檔，插件不會寫入 Kobo 資料庫或 Vault 以外的任何檔案。

## 第三方授權聲明

本插件包含 `sql.js`，其授權條款為 MIT License。詳見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 設定

| 設定項目 | 說明 |
|---------|------|
| **同步來源** | 選擇 Kobo Desktop App 或自訂 SQLite 檔案 |
| **Kobo Desktop 資料庫路徑** | `Kobo.sqlite` 的路徑，會根據作業系統自動偵測 |
| **自訂資料庫檔案路徑** | 自行複製出的 Kobo SQLite 資料庫，例如 `.kobo/KoboReader.sqlite` |
| **偵測 Kobo 閱讀器** | 在 macOS 尋找 `/Volumes/*/.kobo/KoboReader.sqlite`，或在 Windows 尋找 `?:\.kobo\KoboReader.sqlite`，並填入自訂資料庫路徑 |
| **輸出資料夾** | Vault 中儲存畫線筆記的資料夾 |
| **筆記模板** | 每本書的 Eta.js 模板 |
| **畫線模板** | 每條畫線的 Eta.js 模板 |

### 預設資料庫路徑

| 作業系統 | 路徑 |
|---------|------|
| macOS | `~/Library/Application Support/Kobo/Kobo Desktop Edition/Kobo.sqlite` |
| Windows | `%LOCALAPPDATA%\Kobo\Kobo Desktop Edition\Kobo.sqlite` |

## 模板

模板使用 [Eta.js](https://eta.js.org/) 語法：`<%= it.variableName %>` 輸出變數，`<% if (it.condition) { %>` 做條件判斷。

### 筆記模板變數

| 變數 | 說明 |
|------|------|
| `it.bookTitle` | 書名 |
| `it.bookAuthor` | 作者 |
| `it.publisher` | 出版社 |
| `it.isbn` | ISBN |
| `it.series` | 系列名稱 |
| `it.seriesNumber` | 系列編號 |
| `it.subtitle` | 副標題 |
| `it.language` | 語言 |
| `it.description` | 書籍簡介（已去除 HTML 標籤） |
| `it.progress` | 閱讀進度 % |
| `it.status` | 閱讀狀態（`unread` / `reading` / `finished`） |
| `it.numPages` | 頁數 |
| `it.wordCount` | 字數 |
| `it.averageRating` | Kobo 平均評分 |
| `it.ratingCount` | 評分數量 |
| `it.timeSpentReading` | 閱讀花費時間（秒） |
| `it.timesStartedReading` | 開始閱讀次數 |
| `it.dateAdded` | 加入書庫日期 |
| `it.dateCreated` | 書籍建立日期 |
| `it.lastRead` | 最後閱讀日期 |
| `it.lastFinished` | 完成閱讀日期 |
| `it.highlightCount` | 畫線數量 |
| `it.highlights` | 渲染後的畫線內容 |

### 畫線模板變數

| 變數 | 說明 |
|------|------|
| `it.highlightText` | 畫線原文 |
| `it.annotation` | 你的筆記備註 |
| `it.dateCreated` | 畫線日期 |
| `it.chapter` | 章節名稱 |
| `it.chapterProgress` | 章節內進度（0-1） |

### 模板範例

**筆記模板：**

```
---
title: "<%= it.bookTitle %>"
author: "<%= it.bookAuthor %>"
publisher: "<%= it.publisher %>"
last_read: <%= it.lastRead %>
highlight_count: <%= it.highlightCount %>
source: Kobo
---
<%= it.highlights %>
```

**畫線模板：**

```
*<%= it.dateCreated %>*<% if (it.chapter) { %> | <%= it.chapter %><% } %>

> <%= it.highlightText %>
<% if (it.annotation) { %>
**Note:** <%= it.annotation %>
<% } %>
---
```
