import test from "node:test";
import assert from "node:assert/strict";
import { validateRelease } from "../scripts/release.mjs";
const pkg = {
  name: "@double-coding-lab/pixelprint-cli",
  version: "0.1.0",
  repository: { url: "https://github.com/double-coding-lab/PixelPrintCLI.git" },
};
test("发布拒绝版本错配、分支、预发布、非法标签及其他仓库", () => {
  assert.equal(validateRelease("v0.1.0", pkg), "v0.1.0");
  for (const tag of [
    "v0.1.1",
    "main",
    "v0.1.0-beta.1",
    "v00.1.0",
    "v0.1.0\n",
    "v0.1.0;echo bad",
  ])
    assert.throws(() => validateRelease(tag, pkg));
  assert.throws(() =>
    validateRelease("v0.1.0", { ...pkg, name: "@another/pkg" }),
  );
  assert.throws(() =>
    validateRelease("v0.1.0", {
      ...pkg,
      repository: { url: "https://evil.example" },
    }),
  );
});
