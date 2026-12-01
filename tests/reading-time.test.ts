import assert from "node:assert/strict";
import { test } from "node:test";
import { useReadingTime } from "../app/composables/useReadingTime";

const readingTime = useReadingTime();

test("reading time preserves the established word/image estimate and formatting", () => {
  assert.equal(readingTime(Array(200).fill("word").join(" ")), "1 min");
  assert.equal(readingTime("![image](photo.jpg)"), "13 sec");
  assert.equal(readingTime("word"), "1 sec");
  assert.equal(readingTime(""), "<1 min");
});

test("reading time cleans NFKC, code, images and markdown markers as before", () => {
  const markdown = "word ".repeat(200) + "\n\n a `code` ![image](photo.jpg) **bold**";
  assert.equal(readingTime(markdown), "1 min 14 sec");
  assert.equal(readingTime("１２３"), "1 sec");
});

test("missing and invalid rawbody inputs remain absent at presentation boundary", () => {
  assert.throws(() => readingTime(null), TypeError);
});
