// Every relative link in the tracked markdown points at a file or folder that exists, and every #anchor at a heading.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");

function markdownFiles(): string[] {
	return execFileSync("git", ["ls-files", "*.md"], { cwd: ROOT, encoding: "utf8" })
		.split("\n")
		.filter((file) => file && !file.split("/").includes("node_modules") && !/^bench\/[^/]+\/results\//.test(file));
}

/** The file's lines with fenced code blocks (and their fence lines) blanked. */
function outsideFences(text: string): string[] {
	let fence: string | undefined;
	return text.split("\n").map((line) => {
		const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
		if (fence) {
			if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = undefined;
			return "";
		}
		if (marker) fence = marker;
		return marker ? "" : line;
	});
}

/** GitHub's heading anchor: lowercase, keep letters, digits, spaces, hyphens and underscores, spaces become hyphens. */
export function githubSlug(heading: string): string {
	return heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
}

const anchorCache = new Map<string, Set<string>>();

function anchors(file: string): Set<string> {
	const cached = anchorCache.get(file);
	if (cached) return cached;
	const seen = new Map<string, number>();
	const result = new Set<string>();
	// Code spans in a heading still give their text to the slug, so only fenced blocks are left out here.
	for (const line of outsideFences(readFileSync(file, "utf8"))) {
		const heading = line.match(/^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/)?.[1];
		if (heading === undefined) continue;
		const text = heading.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
		const base = githubSlug(text);
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		result.add(count === 0 ? base : `${base}-${count}`);
	}
	anchorCache.set(file, result);
	return result;
}

/** A rail's bundled skill (rails/<rail>/skills/<name>/) is an unchanged copy: its links that leave the skill's folder point into the collection it came from. */
function bundleOf(file: string): string | undefined {
	const match = file.match(/^(rails\/[^/]+\/skills\/[^/]+)\//);
	return match ? join(ROOT, match[1]) : undefined;
}

function brokenLinks(file: string): string[] {
	const path = join(ROOT, file);
	const bundle = bundleOf(file);
	const misses: string[] = [];
	outsideFences(readFileSync(path, "utf8")).forEach((line, index) => {
		const prose = line.replace(/(`+)[\s\S]*?\1/g, "");
		for (const match of prose.matchAll(/\]\(\s*(<[^>]*>|[^)\s]*)[^)]*\)/g)) {
			const raw = match[1].replace(/^<|>$/g, "");
			if (!raw || /^(https?|mailto):/i.test(raw)) continue;
			const hash = raw.indexOf("#");
			const target = decodeURIComponent(hash < 0 ? raw : raw.slice(0, hash));
			const anchor = hash < 0 ? undefined : decodeURIComponent(raw.slice(hash + 1));
			const resolved = target === "" ? path : target.startsWith("/") ? join(ROOT, target) : join(dirname(path), target);
			if (bundle && relative(bundle, resolved).startsWith("..")) continue;
			const miss = `${file}:${index + 1} -> ${raw}`;
			if (!existsSync(resolved)) misses.push(miss);
			else if (anchor !== undefined && resolved.endsWith(".md") && !anchors(resolved).has(anchor)) misses.push(miss);
		}
	});
	return misses;
}

test("githubSlug drops punctuation and emoji and turns spaces into hyphens", () => {
	assert.equal(githubSlug("Step 2: `check.sh` (one command), done."), "step-2-checksh-one-command-done");
	assert.equal(githubSlug("🚀 Launch_now / again"), "-launch_now--again");
});

test("every relative markdown link points at an existing file and heading", () => {
	const files = markdownFiles();
	assert.ok(files.length > 0, "git ls-files finds markdown");
	const misses = files.flatMap(brokenLinks);
	assert.equal(misses.length, 0, `${misses.length} broken link(s):\n${misses.join("\n")}`);
});
