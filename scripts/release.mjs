import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Release只发布与package.json一致的稳定版本标签，禁止分支或任意ref发布。 */
export function validateRelease(tag, pkg) {
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag || "");
  if (
    !match ||
    match.slice(1).some((x) => !Number.isSafeInteger(Number(x))) ||
    tag !== `v${pkg.version}`
  )
    throw new Error("发布标签必须为v<package.json版本>，且使用稳定版本号");
  if (
    pkg.name !== "@double-coding-lab/pixelprint-cli" ||
    pkg.repository?.url !==
      "https://github.com/double-coding-lab/PixelPrintCLI.git"
  )
    throw new Error("发布包名或仓库不匹配");
  return tag;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const tag = validateRelease(
    process.env.RELEASE_TAG,
    JSON.parse(readFileSync("package.json", "utf8")),
  );
  const commit = execFileSync("git", ["rev-parse", `${tag}^{commit}`], {
    encoding: "utf8",
  }).trim();
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (commit !== head) throw new Error("工作目录不是待发布标签");
  execFileSync("git", ["merge-base", "--is-ancestor", commit, "origin/main"], {
    stdio: "inherit",
  });
  console.log(`发布版本验证通过：${tag}`);
}
