# Kobo Note Sync

[繁體中文](https://github.com/KennKyou/obsidian-kobo-note-sync/blob/main/README.zh-TW.md)

An Obsidian plugin that imports highlights and annotations from your Kobo e-reader into Obsidian notes.

## Features

- Import highlights and annotations from Kobo Desktop App's SQLite database or a custom Kobo SQLite file
- Customizable note and highlight templates using [Eta.js](https://eta.js.org/) syntax
- Duplicate-free sync — highlights are tracked by Kobo ID, and existing highlights in Obsidian are preserved even if deleted on Kobo
- Rich metadata support (23 book variables + 5 highlight variables)
- Cross-platform: macOS and Windows
- i18n: English and Traditional Chinese (follows Obsidian language setting)

## How It Works

```
Kobo Device / App → Kobo Cloud → Kobo Desktop App → Kobo.sqlite → This Plugin → Obsidian Notes
Kobo Device → copied KoboReader.sqlite → This Plugin → Obsidian Notes
```

The plugin can read the local `Kobo.sqlite` database created by the Kobo Desktop App, or a Kobo SQLite database file you copied to a path of your choice, and generates Markdown notes in your vault.

## Installation

### Manual Installation

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/KennKyou/obsidian-kobo-note-sync/releases)
2. Create a folder `kobo-note-sync` in your vault's `.obsidian/plugins/` directory
3. Copy the downloaded files into that folder
4. Restart Obsidian and enable the plugin in Settings → Community Plugins

### Prerequisites

- For Desktop App sync: [Kobo Desktop App](https://www.kobo.com/desktop) installed and signed in with your Kobo account
- For custom SQLite sync: copy the Kobo SQLite database file from your device, such as `.kobo/KoboReader.sqlite`, to a stable local path

## Usage

1. In plugin settings, choose a sync source: **Kobo Desktop App** or **Custom SQLite file**
2. Confirm the database path for that source. In **Custom SQLite file** mode on macOS or Windows, you can use **Detect Kobo reader** to fill the path automatically.
3. Open Command Palette (`Cmd/Ctrl + P`) and run **Kobo Note Sync: Sync highlights**
4. Or click the book icon in the left sidebar

Highlights will be created as Markdown files in the configured output folder (default: `Kobo Note Sync/`).

## How Sync Updates Notes

Each highlight is tracked by its Kobo bookmark ID, so syncing again never duplicates highlights, whatever your templates look like.

- The highlights the plugin manages sit between two hidden markers, `%% kobo-note-sync:start %%` and `%% kobo-note-sync:end %%`, and each highlight starts with a hidden `%% kobo-note-sync:id=… %%` line. These comments don't show in Reading view. Keep them in the note.
- New highlights are added at the end of that block. A highlight you later annotate on Kobo is updated in place. Highlights deleted on Kobo stay in the note.
- Anything you write outside the block is never changed. The frontmatter is refreshed from the note template on every sync.
- Text inside the block is regenerated from the highlight template, so write your own notes outside it.
- Notes created by version 1.0.2 or earlier are converted on the first sync: their existing content is kept as it is, and only highlights that aren't already in the note are added.
- Values written into the frontmatter are escaped for double-quoted YAML, so titles that contain `"` keep the frontmatter valid.

## Privacy

This plugin reads the local Kobo SQLite database selected in settings and creates or updates notes in your Obsidian vault. It does not send your reading data to any external server.

### Filesystem access

Kobo keeps its database outside your vault, so the plugin uses Node.js file access (`fs`) for these reads only:

- reading the Kobo SQLite file at the path you set, after copying it to a temporary file that is deleted right after reading
- checking whether `.kobo/KoboReader.sqlite` exists on connected drives when you press **Detect Kobo reader**

Notes are always written through Obsidian's vault API. The plugin never writes to the Kobo database or to any other file outside your vault, apart from that temporary copy.

## Third Party Notices

This plugin includes `sql.js`, which is licensed under the MIT License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Settings

| Setting | Description |
|---------|-------------|
| **Sync source** | Choose Kobo Desktop App or a custom SQLite file |
| **Kobo Desktop database path** | Path to `Kobo.sqlite`. Auto-detected based on your OS. |
| **Custom database file path** | Path to a copied Kobo SQLite database, such as `.kobo/KoboReader.sqlite` |
| **Detect Kobo reader** | Finds `/Volumes/*/.kobo/KoboReader.sqlite` on macOS or `?:\.kobo\KoboReader.sqlite` on Windows and fills the custom database path |
| **Output folder** | Folder in your vault for highlight notes |
| **Note template** | Eta.js template for each book note |
| **Highlight template** | Eta.js template for each highlight |

### Default Database Paths

| OS | Path |
|----|------|
| macOS | `~/Library/Application Support/Kobo/Kobo Desktop Edition/Kobo.sqlite` |
| Windows | `%LOCALAPPDATA%\Kobo\Kobo Desktop Edition\Kobo.sqlite` |

## Templates

Templates use [Eta.js](https://eta.js.org/) syntax: `<%= it.variableName %>` for output, `<% if (it.condition) { %>` for logic.

### Note Template Variables

| Variable | Description |
|----------|-------------|
| `it.bookTitle` | Book title |
| `it.bookAuthor` | Author |
| `it.publisher` | Publisher |
| `it.isbn` | ISBN |
| `it.series` | Series name |
| `it.seriesNumber` | Series number |
| `it.subtitle` | Subtitle |
| `it.language` | Language |
| `it.description` | Book description (HTML stripped) |
| `it.progress` | Reading progress % |
| `it.status` | Reading status (`unread` / `reading` / `finished`) |
| `it.numPages` | Number of pages |
| `it.wordCount` | Word count |
| `it.averageRating` | Average rating on Kobo |
| `it.ratingCount` | Rating count |
| `it.timeSpentReading` | Time spent reading (seconds) |
| `it.timesStartedReading` | Times started reading |
| `it.dateAdded` | Date added to library |
| `it.dateCreated` | Book creation date |
| `it.lastRead` | Last read date |
| `it.lastFinished` | Finished reading date |
| `it.highlightCount` | Number of highlights |
| `it.highlights` | Rendered highlights content |

### Highlight Template Variables

| Variable | Description |
|----------|-------------|
| `it.highlightText` | Highlighted text |
| `it.annotation` | Your note/annotation |
| `it.dateCreated` | Highlight date |
| `it.chapter` | Chapter title |
| `it.chapterProgress` | Progress within chapter (0-1) |

### Example Templates

**Note template:**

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

**Highlight template:**

```
*<%= it.dateCreated %>*<% if (it.chapter) { %> | <%= it.chapter %><% } %>

> <%= it.highlightText %>
<% if (it.annotation) { %>
**Note:** <%= it.annotation %>
<% } %>
---
```
