import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeYamlString, mergeNote, REGION_END, REGION_START, splitFrontmatter } from "../src/note-merge";

interface H { id: string; text: string; annotation?: string }

const renderHighlight = (h: H) =>
	`> ${h.text}${h.annotation ? `\n\n**Note:** ${h.annotation}` : ""}\n---\n`;

const toRendered = (hs: H[]) => hs.map((h) => ({ id: h.id, text: h.text, rendered: renderHighlight(h) }));

const renderNote = (lastRead: string) => (region: string) =>
	`---\ntitle: "Book"\nlast_read: ${lastRead}\n---\n# Book\n${region}`;

const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

void test("new note contains every highlight once", () => {
	const hs: H[] = [{ id: "a", text: "line one\nline two" }, { id: "b", text: "single" }];
	const { content, added } = mergeNote(null, renderNote("2026-01-01"), toRendered(hs));
	assert.equal(added, 2);
	assert.equal(count(content, "line two"), 1);
	assert.equal(count(content, REGION_START), 1);
	assert.equal(count(content, REGION_END), 1);
});

void test("re-syncing is stable: no duplicate highlights or template text", () => {
	const hs: H[] = [{ id: "a", text: "line one\nline two" }, { id: "b", text: "single" }];
	let content = mergeNote(null, renderNote("2026-01-01"), toRendered(hs)).content;
	for (let i = 0; i < 3; i++) {
		const result = mergeNote(content, renderNote("2026-01-01"), toRendered(hs));
		assert.equal(result.added, 0);
		assert.equal(result.content, content);
		content = result.content;
	}
	assert.equal(count(content, "# Book"), 1);
	assert.equal(count(content, "line two"), 1);
});

void test("new highlights are appended, frontmatter refreshed, user text kept", () => {
	const first: H[] = [{ id: "a", text: "first" }];
	let content = mergeNote(null, renderNote("2026-01-01"), toRendered(first)).content;
	content = content.replace("# Book\n", "# Book\nMy own thoughts.\n") + "\n## Review\nGreat book.\n";

	const second: H[] = [...first, { id: "b", text: "second" }];
	const result = mergeNote(content, renderNote("2026-02-01"), toRendered(second));
	assert.equal(result.added, 1);
	assert.match(result.content, /last_read: 2026-02-01/);
	assert.doesNotMatch(result.content, /2026-01-01/);
	assert.match(result.content, /My own thoughts\./);
	assert.match(result.content, /## Review\nGreat book\./);
	assert.ok(result.content.indexOf("first") < result.content.indexOf("second"));
});

void test("annotation added later on Kobo updates the existing highlight", () => {
	let content = mergeNote(null, renderNote("x"), toRendered([{ id: "a", text: "quote" }])).content;
	const result = mergeNote(content, renderNote("x"), toRendered([{ id: "a", text: "quote", annotation: "my note" }]));
	assert.equal(result.added, 0);
	assert.equal(count(result.content, "quote"), 1);
	assert.match(result.content, /\*\*Note:\*\* my note/);
});

void test("highlights deleted on Kobo stay in the note", () => {
	let content = mergeNote(null, renderNote("x"), toRendered([{ id: "a", text: "kept" }, { id: "b", text: "other" }])).content;
	const result = mergeNote(content, renderNote("x"), toRendered([{ id: "b", text: "other" }]));
	assert.match(result.content, /kept/);
	assert.equal(count(result.content, "other"), 1);
});

void test("custom highlight templates without '> ' do not duplicate", () => {
	const plain = (hs: H[]) => hs.map((h) => ({ id: h.id, text: h.text, rendered: `- ${h.text}` }));
	const hs: H[] = [{ id: "a", text: "one" }];
	const content = mergeNote(null, renderNote("x"), plain(hs)).content;
	const result = mergeNote(content, renderNote("x"), plain(hs));
	assert.equal(result.content, content);
});

void test("legacy note without markers is migrated without duplicates", () => {
	const legacy =
		`---\ntitle: "Book"\nlast_read: 2025-01-01\n---\n# Book\n` +
		`> line one\nline two\n---\n\n> single\n---\n\nMy own note at the end.\n`;
	const hs: H[] = [
		{ id: "a", text: "line one\nline two" },
		{ id: "b", text: "single" },
		{ id: "c", text: "brand new" },
	];
	const migrated = mergeNote(legacy, renderNote("2026-03-01"), toRendered(hs));
	assert.equal(migrated.added, 1);
	assert.equal(count(migrated.content, "line two"), 1);
	assert.equal(count(migrated.content, "single"), 1);
	assert.equal(count(migrated.content, "brand new"), 1);
	assert.equal(count(migrated.content, "# Book"), 1);
	assert.match(migrated.content, /My own note at the end\./);
	assert.match(migrated.content, /last_read: 2026-03-01/);

	const again = mergeNote(migrated.content, renderNote("2026-03-01"), toRendered(hs));
	assert.equal(again.added, 0);
	assert.equal(again.content, migrated.content);
});

void test("splitFrontmatter handles notes with and without frontmatter", () => {
	assert.deepEqual(splitFrontmatter("no fm\n---\nx"), { frontmatter: null, body: "no fm\n---\nx" });
	assert.deepEqual(splitFrontmatter("---\na: 1\n---\nbody"), { frontmatter: "---\na: 1\n---\n", body: "body" });
});

void test("escapeYamlString keeps double-quoted YAML valid", () => {
	assert.equal(escapeYamlString('He said "Hi"'), 'He said \\"Hi\\"');
	assert.equal(escapeYamlString("a\\b\nc"), "a\\\\b\\nc");
});
