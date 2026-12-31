import assert from "node:assert/strict";
import test from "node:test";
import { hooksConfig } from "../config/hooks";
import { siteBaseUrl } from "../shared/publication";

test("the public website supplies only an origin, and Nuxt supplies the deployment base once", () => {
  assert.equal(siteBaseUrl("https://owner.example/?source=a&medium=b", "/"), "https://owner.example");
  assert.equal(siteBaseUrl("https://owner.example/portfolio/?view=recent#about", "/portfolio/"), "https://owner.example/portfolio");
  assert.equal(siteBaseUrl("http://localhost:3000/", "/"), "http://localhost:3000");
  assert.throws(() => siteBaseUrl("file:///example", "/"), /HTTP/);
});

test("before-parse publication filter replaces draft source with an inert database record", () => {
  const hook = hooksConfig.hooks["content:file:beforeParse"];
  assert.equal(typeof hook, "function");
  const file = { id: "blog/secret.md", path: "/content/blog/secret.md", body: "---\ntitle: Secret title\ndescription: private\nrawbody: private body\npublication: draft\n---\nprivate body" };
  hook({ file } as never);
  assert.doesNotMatch(file.body, /Secret title|private body/);
  assert.match(file.body, /publication: draft/);
});
