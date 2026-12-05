import assert from "node:assert/strict";
import { test } from "node:test";
import { slug } from "../src/slug.js";

test("lowercases and joins words with single dashes", () => {
	assert.equal(slug("Hello World"), "hello-world");
	assert.equal(slug("a  --  b"), "a-b");
});

test("drops accents", () => {
	assert.equal(slug("Crème Brûlée"), "creme-brulee");
});

test("no dashes at the ends", () => {
	assert.equal(slug("  ¡Hola!  "), "hola");
});
