import assert from "node:assert/strict";
import { test } from "node:test";
import { slug } from "../src/slug.js";

test("makes a slug", () => {
	assert.equal(slug("hello world"), "hello-world");
});
