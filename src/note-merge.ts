// Pure helpers for merging Kobo highlights into an existing note.
//
// The plugin keeps the highlights it manages between two hidden markers:
//
//   %% kobo-note-sync:start %%
//   %% kobo-note-sync:id=<BookmarkID> %%
//   ...rendered highlight...
//   %% kobo-note-sync:end %%
//
// Every highlight carries its Kobo BookmarkID, so a re-sync can tell which
// highlights are already in the note no matter what the templates look like.
// Everything outside the markers belongs to the user and is never rewritten,
// apart from the frontmatter, which is refreshed from the note template.

export const REGION_START = "%% kobo-note-sync:start %%";
export const REGION_END = "%% kobo-note-sync:end %%";

const ID_LINE = /^%% kobo-note-sync:id=(\S+) %%$/;
const LEGACY_LINE = /^%% kobo-note-sync:legacy-ids=(.*) %%$/;

export interface RenderedHighlight {
	/** Kobo BookmarkID. */
	id: string;
	/** The highlight rendered with the highlight template. */
	rendered: string;
	/** The raw highlighted text, used only to migrate notes written before IDs existed. */
	text: string;
}

export interface MergeResult {
	content: string;
	/** Highlights that were not in the note before. */
	added: number;
}

interface Block {
	id: string;
	content: string;
}

interface Region {
	/** Content kept verbatim before the first highlight (notes migrated from older versions). */
	preamble: string;
	/** IDs of highlights that already appear in the preamble. */
	legacyIds: string[];
	blocks: Block[];
}

function idLine(id: string): string {
	return `%% kobo-note-sync:id=${id} %%`;
}

function trimBlankLines(text: string): string {
	return text.replace(/^\s*\n/, "").replace(/\s+$/, "");
}

export function buildRegion(region: Region): string {
	const parts = [REGION_START];
	const preamble = trimBlankLines(region.preamble);
	if (preamble) parts.push(preamble);
	if (region.legacyIds.length > 0) {
		parts.push(`%% kobo-note-sync:legacy-ids=${region.legacyIds.join(" ")} %%`);
	}
	for (const block of region.blocks) {
		parts.push(`${idLine(block.id)}\n${trimBlankLines(block.content)}`);
	}
	parts.push(REGION_END);
	return parts.join("\n\n");
}

export function parseRegion(inner: string): Region {
	const preamble: string[] = [];
	const legacyIds: string[] = [];
	const blocks: { id: string; lines: string[] }[] = [];

	for (const line of inner.split(/\r?\n/)) {
		const trimmed = line.trim();
		const legacy = LEGACY_LINE.exec(trimmed);
		if (legacy) {
			legacyIds.push(...legacy[1].split(/\s+/).filter(Boolean));
			continue;
		}
		const id = ID_LINE.exec(trimmed);
		if (id) {
			blocks.push({ id: id[1], lines: [] });
			continue;
		}
		if (blocks.length > 0) blocks[blocks.length - 1].lines.push(line);
		else preamble.push(line);
	}

	return {
		preamble: preamble.join("\n"),
		legacyIds,
		blocks: blocks.map((b) => ({ id: b.id, content: b.lines.join("\n") })),
	};
}

/** Splits leading YAML frontmatter (including its closing `---` line) from the body. */
export function splitFrontmatter(content: string): { frontmatter: string | null; body: string } {
	const open = /^---[ \t]*\r?\n/.exec(content);
	if (!open) return { frontmatter: null, body: content };
	const close = /(^|\r?\n)---[ \t]*(\r?\n|$)/.exec(content.slice(open[0].length));
	if (!close) return { frontmatter: null, body: content };
	const end = open[0].length + close.index + close[0].length;
	return { frontmatter: content.slice(0, end), body: content.slice(end) };
}

function withFrontmatter(content: string, frontmatter: string | null): string {
	if (frontmatter === null) return content;
	const fm = frontmatter.endsWith("\n") ? frontmatter : frontmatter + "\n";
	const current = splitFrontmatter(content);
	if (current.frontmatter !== null) return fm + current.body;
	return fm + content;
}

function normalizeText(text: string): string {
	return text
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*(>\s?)+/, ""))
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Merges the book's current Kobo highlights into a note.
 *
 * @param existing  The note's current content, or null for a new note.
 * @param renderNote Renders the whole note template with the given highlights region.
 * @param highlights The book's highlights as Kobo has them now.
 */
export function mergeNote(
	existing: string | null,
	renderNote: (highlightsRegion: string) => string,
	highlights: RenderedHighlight[],
): MergeResult {
	if (existing === null) {
		const region = buildRegion({
			preamble: "",
			legacyIds: [],
			blocks: highlights.map((h) => ({ id: h.id, content: h.rendered })),
		});
		return { content: renderNote(region), added: highlights.length };
	}

	const startIdx = existing.indexOf(REGION_START);
	const endIdx = startIdx === -1 ? -1 : existing.indexOf(REGION_END, startIdx);

	let region: Region;
	let before: string;
	let after: string;
	let added = 0;

	if (startIdx !== -1 && endIdx !== -1) {
		region = parseRegion(existing.slice(startIdx + REGION_START.length, endIdx));
		before = existing.slice(0, startIdx);
		after = existing.slice(endIdx + REGION_END.length);

		const current = new Map(highlights.map((h) => [h.id, h]));
		const known = new Set([...region.legacyIds, ...region.blocks.map((b) => b.id)]);

		// Refresh highlights Kobo still has (e.g. an annotation added later);
		// keep the ones that were deleted on Kobo.
		region.blocks = region.blocks.map((b) => {
			const h = current.get(b.id);
			return h ? { id: b.id, content: h.rendered } : b;
		});
		for (const h of highlights) {
			if (!known.has(h.id)) {
				region.blocks.push({ id: h.id, content: h.rendered });
				added++;
			}
		}
	} else {
		// Note written by a version without IDs: keep its body as-is and only
		// add the highlights it does not already contain.
		const { frontmatter, body } = splitFrontmatter(existing);
		const haystack = normalizeText(body);
		const legacyIds: string[] = [];
		const blocks: Block[] = [];
		for (const h of highlights) {
			const needle = normalizeText(h.text);
			if (needle && haystack.includes(needle)) legacyIds.push(h.id);
			else blocks.push({ id: h.id, content: h.rendered });
		}
		added = blocks.length;
		region = { preamble: body, legacyIds, blocks };
		before = frontmatter !== null ? frontmatter + "\n" : "";
		after = "\n";
	}

	const regionText = buildRegion(region);
	const merged = before + regionText + after;
	const freshFrontmatter = splitFrontmatter(renderNote(regionText)).frontmatter;
	return { content: withFrontmatter(merged, freshFrontmatter), added };
}

/** Escapes a value for use inside a double-quoted YAML string. */
export function escapeYamlString(value: string): string {
	return value
		.replace(/\\/g, "\\\\")
		.replace(/"/g, '\\"')
		.replace(/\r?\n/g, "\\n")
		.replace(/\t/g, "\\t");
}
