import assert from "node:assert/strict";
import { test } from "node:test";
import { hooksConfig } from "../config/hooks";

test("manifest retains the Nuxt async entry dependency that supplies initial CSS", async () => {
  const dynamicImports = ["node_modules/nuxt/dist/app/entry.js", "pages/index.vue"];
  const manifest = { entry: { file: "entry.async.js", isEntry: true, dynamicImports: [...dynamicImports] } };
  const hook = hooksConfig.hooks?.["build:manifest"];
  assert.equal(typeof hook, "function");
  if (typeof hook !== "function") return;
  await hook(manifest);
  assert.deepEqual(manifest.entry.dynamicImports, dynamicImports);
});
