import assert from "node:assert/strict";
import test from "node:test";
import { hooksConfig } from "../config/hooks";

test("before-parse publication filter replaces draft source with an inert database record", () => {
  const hook = hooksConfig.hooks["content:file:beforeParse"];
  assert.equal(typeof hook, "function");
  const file = { id: "blog/secret.md", path: "/content/blog/secret.md", body: "---\ntitle: Secret title\ndescription: private\nrawbody: private body\npublication: draft\n---\nprivate body" };
  hook({ file } as never);
  assert.doesNotMatch(file.body, /Secret title|private body/);
  assert.match(file.body, /publication: draft/);
});
