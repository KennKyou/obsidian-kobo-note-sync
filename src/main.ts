import { App, Notice, Plugin, PluginSettingTab, Setting, TFile, moment, normalizePath } from "obsidian";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { Eta } from "eta";
import initSqlJs from "sql.js";
import sqlWasmBinary from "sql.js/dist/sql-wasm.wasm";
import { escapeYamlString, mergeNote, splitFrontmatter } from "./note-merge";

const eta = new Eta({ autoEscape: false, rmWhitespace: false, autoTrim: [false, false] });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface KoboHighlight {
	id: string;
	highlightText: string;
	annotation: string;
	dateCreated: string;
	chapter: string;
	chapterProgress: number;
}

interface BookMeta {
	bookTitle: string;
	bookAuthor: string;
	publisher: string;
	isbn: string;
	series: string;
	seriesNumber: string;
	subtitle: string;
	language: string;
	description: string;
	progress: number;
	status: string;
	numPages: number;
	wordCount: number;
	averageRating: number;
	ratingCount: number;
	timeSpentReading: number;
	timesStartedReading: number;
	dateAdded: string;
	dateCreated: string;
	lastRead: string;
	lastFinished: string;
}

interface BookData {
	meta: BookMeta;
	highlights: KoboHighlight[];
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

type KoboSyncSource = "desktop" | "custom";

interface KoboHighlighterSettings {
	syncSource: KoboSyncSource;
	desktopDbPath: string;
	customDbPath: string;
	outputFolder: string;
	noteTemplate: string;
	highlightTemplate: string;
}

const DEFAULT_NOTE_TEMPLATE = `---
title: "<%= it.bookTitle %>"
author: "<%= it.bookAuthor %>"
publisher: "<%= it.publisher %>"
last_read: <%= it.lastRead %>
highlight_count: <%= it.highlightCount %>
source: Kobo
---
<%= it.highlights %>`;

const DEFAULT_HIGHLIGHT_TEMPLATE = `*<%= it.dateCreated %>*<% if (it.chapter) { %> | <%= it.chapter %><% } %>

> <%= it.highlightText %>
<% if (it.annotation) { %>
**Note:** <%= it.annotation %>
<% } %>
---
`;

function getDefaultDbPath(): string {
	const platform = os.platform();
	if (platform === "win32") {
		return path.join(os.homedir(), "AppData", "Local", "Kobo", "Kobo Desktop Edition", "Kobo.sqlite");
	}
	// macOS and Linux
	return "~/Library/Application Support/Kobo/Kobo Desktop Edition/Kobo.sqlite";
}

const DEFAULT_SETTINGS: KoboHighlighterSettings = {
	syncSource: "desktop",
	desktopDbPath: getDefaultDbPath(),
	customDbPath: "",
	outputFolder: "Kobo Note Sync",
	noteTemplate: DEFAULT_NOTE_TEMPLATE,
	highlightTemplate: DEFAULT_HIGHLIGHT_TEMPLATE,
};

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

type LocaleStrings = {
	settingsTitle: string;
	syncSource: string;
	syncSourceDesc: string;
	desktopSource: string;
	customSource: string;
	desktopDbPath: string;
	desktopDbPathDesc: string;
	customDbPath: string;
	customDbPathDesc: string;
	detectKoboReader: string;
	detectKoboReaderDesc: string;
	detectFound: (path: string) => string;
	detectNotFound: string;
	outputFolder: string;
	outputFolderDesc: string;
	noteTemplate: string;
	noteTemplateDesc: string;
	highlightTemplate: string;
	highlightTemplateDesc: string;
	noteVarsTitle: string;
	highlightVarsTitle: string;
	syncing: string;
	noHighlights: string;
	syncDone: (added: number, notes: number) => string;
	error: (msg: string) => string;
};

const locales: Record<string, LocaleStrings> = {
	en: {
		settingsTitle: "Kobo Note Sync Settings",
		syncSource: "Sync source",
		syncSourceDesc: "Choose whether to read from Kobo Desktop App or a SQLite database file you copied yourself.",
		desktopSource: "Kobo Desktop App",
		customSource: "Custom SQLite file",
		desktopDbPath: "Kobo Desktop database path",
		desktopDbPathDesc: "Path to Kobo.sqlite from Kobo Desktop App (supports ~ for home directory)",
		customDbPath: "Custom database file path",
		customDbPathDesc: "Path to a copied Kobo SQLite database, such as .kobo/KoboReader.sqlite from your device",
		detectKoboReader: "Detect Kobo reader",
		detectKoboReaderDesc: "Find a connected Kobo reader on this computer and fill the custom database path.",
		detectFound: (path) => `Kobo Note Sync: Found Kobo database at ${path}`,
		detectNotFound: "Kobo Note Sync: No connected Kobo reader database found.",
		outputFolder: "Output folder",
		outputFolderDesc: "Folder in your vault to save highlight notes",
		noteTemplate: "Note template",
		noteTemplateDesc: "Eta.js template for each book note. Use <%= it.varName %> for variables.",
		highlightTemplate: "Highlight template",
		highlightTemplateDesc: "Eta.js template for each highlight. Use <%= it.varName %> for variables.",
		noteVarsTitle: "Note template variables",
		highlightVarsTitle: "Highlight template variables",
		syncing: "Kobo Note Sync: Syncing...",
		noHighlights: "Kobo Note Sync: No highlights found.",
		syncDone: (added, notes) => `Kobo Note Sync: Added ${added} new highlight(s), updated ${notes} note(s).`,
		error: (msg) => `Kobo Note Sync: Error — ${msg}`,
	},
	"zh-TW": {
		settingsTitle: "Kobo Note Sync 設定",
		syncSource: "同步來源",
		syncSourceDesc: "選擇要讀取 Kobo Desktop App，或是你自行複製出來的 SQLite 資料庫檔案。",
		desktopSource: "Kobo Desktop App",
		customSource: "自訂 SQLite 檔案",
		desktopDbPath: "Kobo Desktop 資料庫路徑",
		desktopDbPathDesc: "Kobo Desktop App 的 Kobo.sqlite 路徑（支援 ~ 代表家目錄）",
		customDbPath: "自訂資料庫檔案路徑",
		customDbPathDesc: "自行複製出的 Kobo SQLite 資料庫，例如閱讀器中的 .kobo/KoboReader.sqlite",
		detectKoboReader: "偵測 Kobo 閱讀器",
		detectKoboReaderDesc: "尋找已連接到這台電腦的 Kobo 閱讀器，並填入自訂資料庫路徑。",
		detectFound: (path) => `Kobo Note Sync：找到 Kobo 資料庫：${path}`,
		detectNotFound: "Kobo Note Sync：找不到已連接的 Kobo 閱讀器資料庫。",
		outputFolder: "輸出資料夾",
		outputFolderDesc: "在 Vault 中儲存畫線筆記的資料夾",
		noteTemplate: "筆記模板",
		noteTemplateDesc: "每本書的 Eta.js 模板。使用 <%= it.varName %> 插入變數。",
		highlightTemplate: "畫線模板",
		highlightTemplateDesc: "每條畫線的 Eta.js 模板。使用 <%= it.varName %> 插入變數。",
		noteVarsTitle: "筆記模板可用變數",
		highlightVarsTitle: "畫線模板可用變數",
		syncing: "Kobo Note Sync：同步中…",
		noHighlights: "Kobo Note Sync：未找到任何畫線。",
		syncDone: (added, notes) => `Kobo Note Sync：新增 ${added} 條畫線，更新 ${notes} 篇筆記。`,
		error: (msg) => `Kobo Note Sync：錯誤 — ${msg}`,
	},
};

function getLocaleKey(): keyof typeof locales {
	const lang = moment.locale().toLowerCase();
	return lang.startsWith("zh") ? "zh-TW" : "en";
}

function getLocale(): LocaleStrings {
	return locales[getLocaleKey()];
}

// ---------------------------------------------------------------------------
// Variable reference (for settings UI)
// ---------------------------------------------------------------------------

interface VarInfo {
	name: string;
	en: string;
	zhTW: string;
}

const NOTE_VARS: VarInfo[] = [
	{ name: "bookTitle", en: "Book title", zhTW: "書名" },
	{ name: "bookAuthor", en: "Author", zhTW: "作者" },
	{ name: "publisher", en: "Publisher", zhTW: "出版社" },
	{ name: "isbn", en: "ISBN", zhTW: "ISBN" },
	{ name: "series", en: "Series name", zhTW: "系列名稱" },
	{ name: "seriesNumber", en: "Series number", zhTW: "系列編號" },
	{ name: "subtitle", en: "Subtitle", zhTW: "副標題" },
	{ name: "language", en: "Language", zhTW: "語言" },
	{ name: "description", en: "Book description (HTML stripped)", zhTW: "書籍簡介（已去 HTML）" },
	{ name: "progress", en: "Reading progress %", zhTW: "閱讀進度 %" },
	{ name: "status", en: "Reading status (unread/reading/finished)", zhTW: "閱讀狀態（unread/reading/finished）" },
	{ name: "numPages", en: "Number of pages", zhTW: "頁數" },
	{ name: "wordCount", en: "Word count", zhTW: "字數" },
	{ name: "averageRating", en: "Average rating on Kobo", zhTW: "Kobo 平均評分" },
	{ name: "ratingCount", en: "Rating count", zhTW: "評分數量" },
	{ name: "timeSpentReading", en: "Time spent reading (seconds)", zhTW: "閱讀花費時間（秒）" },
	{ name: "timesStartedReading", en: "Times started reading", zhTW: "開始閱讀次數" },
	{ name: "dateAdded", en: "Date added to library", zhTW: "加入書庫日期" },
	{ name: "dateCreated", en: "Book creation date", zhTW: "書籍建立日期" },
	{ name: "lastRead", en: "Last read date", zhTW: "最後閱讀日期" },
	{ name: "lastFinished", en: "Finished reading date", zhTW: "完成閱讀日期" },
	{ name: "highlightCount", en: "Number of highlights", zhTW: "畫線數量" },
	{ name: "highlights", en: "Rendered highlights content", zhTW: "渲染後的畫線內容" },
];

const HIGHLIGHT_VARS: VarInfo[] = [
	{ name: "highlightText", en: "Highlighted text", zhTW: "畫線原文" },
	{ name: "annotation", en: "Your note/annotation", zhTW: "你的筆記備註" },
	{ name: "dateCreated", en: "Highlight date", zhTW: "畫線日期" },
	{ name: "chapter", en: "Chapter title", zhTW: "章節名稱" },
	{ name: "chapterProgress", en: "Progress within chapter (0-1)", zhTW: "章節內進度（0-1）" },
];

// ---------------------------------------------------------------------------
// Database (cross-platform via sql.js WASM)
// ---------------------------------------------------------------------------

function expandHome(p: string): string {
	if (p.startsWith("~/") || p === "~") {
		return p.replace("~", os.homedir());
	}
	return p;
}

function readStatusToString(status: number): string {
	switch (status) {
		case 2: return "finished";
		case 1: return "reading";
		default: return "unread";
	}
}

function parseDate(d: unknown): string {
	if (!d || typeof d !== "string" || d.startsWith("0000")) return "";
	return d.split("T")[0];
}

function strVal(v: unknown): string {
	if (v == null) return "";
	return String(v);
}

function numVal(v: unknown, fallback = 0): number {
	if (v == null) return fallback;
	const n = Number(v);
	return isNaN(n) ? fallback : n;
}

function getActiveDbPath(settings: KoboHighlighterSettings): string {
	return settings.syncSource === "custom" ? settings.customDbPath : settings.desktopDbPath;
}

function detectKoboReaderDbPath(): string | null {
	const platform = os.platform();

	if (platform === "darwin") {
		const volumesDir = "/Volumes";
		if (!fs.existsSync(volumesDir)) return null;

		try {
			const volumes = fs.readdirSync(volumesDir).sort((a, b) => a.localeCompare(b));
			for (const volume of volumes) {
				const candidate = path.join(volumesDir, volume, ".kobo", "KoboReader.sqlite");
				if (fs.existsSync(candidate)) {
					return candidate;
				}
			}
		} catch {
			return null;
		}
	}

	if (platform === "win32") {
		for (let code = 65; code <= 90; code++) {
			const drive = `${String.fromCharCode(code)}:\\`;
			const candidate = path.join(drive, ".kobo", "KoboReader.sqlite");
			if (fs.existsSync(candidate)) {
				return candidate;
			}
		}
	}

	return null;
}

async function readKoboDb(dbPath: string): Promise<BookData[]> {
	if (!dbPath.trim()) {
		throw new Error("Database path is empty.");
	}

	const resolvedPath = expandHome(dbPath);

	if (!fs.existsSync(resolvedPath)) {
		throw new Error(`Database not found: ${resolvedPath}`);
	}

	// Copy to temp to avoid locking issues
	const tmpDir = process.env.TMPDIR || os.tmpdir();
	const tmpPath = path.join(tmpDir, `kobo-highlighter-${Date.now()}.sqlite`);
	fs.copyFileSync(resolvedPath, tmpPath);

	let buffer: Buffer;
	try {
		buffer = fs.readFileSync(tmpPath);
	} finally {
		try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
	}
	const SQL = await initSqlJs({ wasmBinary: sqlWasmBinary as unknown as ArrayBuffer });
	const db = new SQL.Database(buffer);

	try {
		// Query book metadata
		const metaStmt = db.prepare(`
			SELECT
				c.ContentID,
				c.Title,
				c.Attribution,
				c.Publisher,
				c.ISBN,
				c.Series,
				c.SeriesNumber,
				c.Subtitle,
				c.Language,
				c.Description,
				c.ReadStatus,
				c.___PercentRead,
				c.___NumPages,
				c.WordCount,
				c.AverageRating,
				c.RatingCount,
				c.TimeSpentReading,
				c.TimesStartedReading,
				c.DateCreated,
				c.DateLastRead,
				c.DateAdded,
				c.LastTimeFinishedReading
			FROM content c
			WHERE c.ContentType = 6
			  AND c.ContentID IN (SELECT DISTINCT VolumeID FROM Bookmark WHERE Text IS NOT NULL AND Text <> '')
			ORDER BY c.Title
		`);

		const metaRows: Record<string, unknown>[] = [];
		while (metaStmt.step()) {
			const row = metaStmt.getAsObject();
			metaRows.push(row);
		}
		metaStmt.free();

		if (metaRows.length === 0) return [];

		// Query highlights with chapter info
		const hlStmt = db.prepare(`
			SELECT
				b.BookmarkID,
				b.VolumeID,
				b.Text,
				b.Annotation,
				b.DateCreated,
				b.ChapterProgress,
				b.ContentID,
				(SELECT c2.Title FROM content c2 WHERE c2.ContentID = b.ContentID || '-1') AS ChapterTitle
			FROM Bookmark b
			WHERE b.Text IS NOT NULL AND b.Text <> ''
			ORDER BY b.DateCreated
		`);

		const highlightMap = new Map<string, KoboHighlight[]>();
		while (hlStmt.step()) {
			const row = hlStmt.getAsObject();
			const volumeId = strVal(row.VolumeID);
			if (!highlightMap.has(volumeId)) {
				highlightMap.set(volumeId, []);
			}
			highlightMap.get(volumeId)!.push({
				id: strVal(row.BookmarkID),
				highlightText: strVal(row.Text),
				annotation: strVal(row.Annotation),
				dateCreated: parseDate(row.DateCreated),
				chapter: strVal(row.ChapterTitle),
				chapterProgress: numVal(row.ChapterProgress),
			});
		}
		hlStmt.free();

		// Build BookData
		const books: BookData[] = [];
		for (const row of metaRows) {
			const contentId = strVal(row.ContentID);
			const highlights = highlightMap.get(contentId) || [];
			if (highlights.length === 0) continue;

			const desc = strVal(row.Description).replace(/<[^>]*>/g, "").trim();

			books.push({
				meta: {
					bookTitle: strVal(row.Title) || "Unknown",
					bookAuthor: strVal(row.Attribution) || "Unknown",
					publisher: strVal(row.Publisher),
					isbn: strVal(row.ISBN),
					series: strVal(row.Series),
					seriesNumber: strVal(row.SeriesNumber),
					subtitle: strVal(row.Subtitle),
					language: strVal(row.Language),
					description: desc,
					progress: numVal(row.___PercentRead),
					status: readStatusToString(numVal(row.ReadStatus)),
					numPages: numVal(row.___NumPages, -1),
					wordCount: numVal(row.WordCount, -1),
					averageRating: numVal(row.AverageRating),
					ratingCount: numVal(row.RatingCount),
					timeSpentReading: numVal(row.TimeSpentReading),
					timesStartedReading: numVal(row.TimesStartedReading),
					dateAdded: parseDate(row.DateAdded),
					dateCreated: parseDate(row.DateCreated),
					lastRead: parseDate(row.DateLastRead),
					lastFinished: parseDate(row.LastTimeFinishedReading),
				},
				highlights,
			});
		}

		return books;
	} finally {
		db.close();
	}
}

// ---------------------------------------------------------------------------
// Filename sanitizer
// ---------------------------------------------------------------------------

function sanitizeFilename(name: string): string {
	return name.replace(/[\\/:*?"<>|]/g, "_").trim();
}

// ---------------------------------------------------------------------------
// Note rendering
// ---------------------------------------------------------------------------

/**
 * Renders the note template. String values used inside the template's
 * frontmatter are escaped for double-quoted YAML, so a title such as
 * `He said "Hi"` keeps the frontmatter valid.
 */
function renderNoteTemplate(template: string, vars: Record<string, unknown>): string {
	const { frontmatter, body } = splitFrontmatter(template);
	if (frontmatter === null) return eta.renderString(template, vars);

	const yamlVars: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(vars)) {
		yamlVars[key] = typeof value === "string" ? escapeYamlString(value) : value;
	}
	return eta.renderString(frontmatter, yamlVars) + eta.renderString(body, vars);
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

export default class KoboHighlighterPlugin extends Plugin {
	settings: KoboHighlighterSettings = DEFAULT_SETTINGS;

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: "sync-kobo-highlights",
			name: "Kobo Note Sync",
			callback: () => this.syncHighlights(),
		});

		this.addRibbonIcon("book-open", "Kobo Note Sync", () => {
			this.syncHighlights();
		});

		this.addSettingTab(new KoboHighlighterSettingTab(this.app, this));
	}

	async loadSettings() {
		const loaded = await this.loadData();
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);

		if (loaded?.dbPath && !loaded.desktopDbPath) {
			this.settings.desktopDbPath = loaded.dbPath;
		}

		if (this.settings.syncSource !== "desktop" && this.settings.syncSource !== "custom") {
			this.settings.syncSource = "desktop";
		}
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async syncHighlights() {
		const t = getLocale();
		try {
			new Notice(t.syncing);

			const books = await readKoboDb(getActiveDbPath(this.settings));
			if (books.length === 0) {
				new Notice(t.noHighlights);
				return;
			}

			const folder = normalizePath(this.settings.outputFolder);
			if (!this.app.vault.getAbstractFileByPath(folder)) {
				await this.app.vault.createFolder(folder);
			}

			let added = 0;
			let changed = 0;

			for (const book of books) {
				const filename = sanitizeFilename(book.meta.bookTitle) + ".md";
				const filePath = normalizePath(`${folder}/${filename}`);
				const file = this.app.vault.getAbstractFileByPath(filePath);
				const existing = file instanceof TFile ? await this.app.vault.read(file) : null;

				const highlights = book.highlights.map((h) => ({
					id: h.id,
					text: h.highlightText,
					rendered: eta.renderString(this.settings.highlightTemplate, h),
				}));

				const result = mergeNote(
					existing,
					(region) => renderNoteTemplate(this.settings.noteTemplate, {
						...book.meta,
						highlightCount: book.highlights.length,
						highlights: region,
					}),
					highlights,
				);
				added += result.added;

				if (file instanceof TFile) {
					if (result.content !== existing) {
						await this.app.vault.modify(file, result.content);
						changed++;
					}
				} else {
					await this.app.vault.create(filePath, result.content);
					changed++;
				}
			}

			new Notice(t.syncDone(added, changed));
		} catch (e) {
			console.error("Kobo Note Sync error:", e);
			new Notice(t.error(e instanceof Error ? e.message : String(e)));
		}
	}
}

// ---------------------------------------------------------------------------
// Settings Tab
// ---------------------------------------------------------------------------

class KoboHighlighterSettingTab extends PluginSettingTab {
	plugin: KoboHighlighterPlugin;

	constructor(app: App, plugin: KoboHighlighterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		const t = getLocale();
		const isZh = getLocaleKey() === "zh-TW";
		containerEl.empty();

		containerEl.createEl("h2", { text: t.settingsTitle });

		// Sync source
		new Setting(containerEl)
			.setName(t.syncSource)
			.setDesc(t.syncSourceDesc)
			.addDropdown((dropdown) =>
				dropdown
					.addOption("desktop", t.desktopSource)
					.addOption("custom", t.customSource)
					.setValue(this.plugin.settings.syncSource)
					.onChange(async (value) => {
						this.plugin.settings.syncSource = value as KoboSyncSource;
						await this.plugin.saveSettings();
						this.display();
					})
			);

		if (this.plugin.settings.syncSource === "desktop") {
			new Setting(containerEl)
				.setName(t.desktopDbPath)
				.setDesc(t.desktopDbPathDesc)
				.addText((text) =>
					text
						.setPlaceholder(DEFAULT_SETTINGS.desktopDbPath)
						.setValue(this.plugin.settings.desktopDbPath)
						.onChange(async (value) => {
							this.plugin.settings.desktopDbPath = value;
							await this.plugin.saveSettings();
						})
				);
		}

		if (this.plugin.settings.syncSource === "custom") {
			new Setting(containerEl)
				.setName(t.customDbPath)
				.setDesc(t.customDbPathDesc)
				.addText((text) =>
					text
						.setPlaceholder("/path/to/KoboReader.sqlite")
						.setValue(this.plugin.settings.customDbPath)
						.onChange(async (value) => {
							this.plugin.settings.customDbPath = value;
							await this.plugin.saveSettings();
						})
				);

			new Setting(containerEl)
				.setName(t.detectKoboReader)
				.setDesc(t.detectKoboReaderDesc)
				.addButton((button) =>
					button
						.setButtonText(t.detectKoboReader)
						.onClick(async () => {
							const detectedPath = detectKoboReaderDbPath();
							if (!detectedPath) {
								new Notice(t.detectNotFound);
								return;
							}

							this.plugin.settings.customDbPath = detectedPath;
							await this.plugin.saveSettings();
							new Notice(t.detectFound(detectedPath));
							this.display();
						})
				);
		}

		// Output folder
		new Setting(containerEl)
			.setName(t.outputFolder)
			.setDesc(t.outputFolderDesc)
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.outputFolder)
					.setValue(this.plugin.settings.outputFolder)
					.onChange(async (value) => {
						this.plugin.settings.outputFolder = value;
						await this.plugin.saveSettings();
					})
			);

		// Note template
		new Setting(containerEl)
			.setName(t.noteTemplate)
			.setDesc(t.noteTemplateDesc)
			.addTextArea((text) => {
				text.inputEl.rows = 12;
				text.inputEl.cols = 50;
				text.inputEl.style.width = "100%";
				text.inputEl.style.fontFamily = "monospace";
				text.inputEl.style.fontSize = "13px";
				text
					.setPlaceholder(DEFAULT_NOTE_TEMPLATE)
					.setValue(this.plugin.settings.noteTemplate)
					.onChange(async (value) => {
						this.plugin.settings.noteTemplate = value;
						await this.plugin.saveSettings();
					});
			});

		// Note variables reference
		this.renderVarTable(containerEl, t.noteVarsTitle, NOTE_VARS, isZh);

		// Highlight template
		new Setting(containerEl)
			.setName(t.highlightTemplate)
			.setDesc(t.highlightTemplateDesc)
			.addTextArea((text) => {
				text.inputEl.rows = 8;
				text.inputEl.cols = 50;
				text.inputEl.style.width = "100%";
				text.inputEl.style.fontFamily = "monospace";
				text.inputEl.style.fontSize = "13px";
				text
					.setPlaceholder(DEFAULT_HIGHLIGHT_TEMPLATE)
					.setValue(this.plugin.settings.highlightTemplate)
					.onChange(async (value) => {
						this.plugin.settings.highlightTemplate = value;
						await this.plugin.saveSettings();
					});
			});

		// Highlight variables reference
		this.renderVarTable(containerEl, t.highlightVarsTitle, HIGHLIGHT_VARS, isZh);
	}

	private renderVarTable(container: HTMLElement, title: string, vars: VarInfo[], isZh: boolean): void {
		const details = container.createEl("details");
		details.style.marginBottom = "1em";
		details.style.fontSize = "13px";

		const summary = details.createEl("summary");
		summary.style.cursor = "pointer";
		summary.style.fontWeight = "bold";
		summary.style.color = "var(--text-muted)";
		summary.setText(title);

		const table = details.createEl("table");
		table.style.width = "100%";
		table.style.borderCollapse = "collapse";
		table.style.marginTop = "0.5em";

		const thead = table.createEl("thead");
		const headerRow = thead.createEl("tr");
		for (const h of [isZh ? "變數" : "Variable", isZh ? "說明" : "Description"]) {
			const th = headerRow.createEl("th", { text: h });
			th.style.textAlign = "left";
			th.style.padding = "4px 8px";
			th.style.borderBottom = "1px solid var(--background-modifier-border)";
		}

		const tbody = table.createEl("tbody");
		for (const v of vars) {
			const row = tbody.createEl("tr");
			const codeCell = row.createEl("td");
			codeCell.style.padding = "3px 8px";
			codeCell.style.borderBottom = "1px solid var(--background-modifier-border)";
			const code = codeCell.createEl("code");
			code.setText(`it.${v.name}`);
			code.style.fontSize = "12px";

			const descCell = row.createEl("td", { text: isZh ? v.zhTW : v.en });
			descCell.style.padding = "3px 8px";
			descCell.style.borderBottom = "1px solid var(--background-modifier-border)";
		}
	}
}
