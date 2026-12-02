import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

/** 构建可发布的白名单包，保存校验和；不包含测试、流水线或本地配置。 */
export function pack() {
  rmSync(".runtime/pack", { recursive: true, force: true });
  mkdirSync(".runtime/pack", { recursive: true });
  const [result] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--json", "--pack-destination", ".runtime/pack"],
      { encoding: "utf8" },
    ),
  );
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (
    result.name !== pkg.name ||
    result.version !== pkg.version ||
    !/^[a-z0-9.-]+\.tgz$/.test(result.filename)
  )
    throw new Error("npm打包身份无效");
  if (
    result.files.some(
      (file) =>
        ![
          "package.json",
          "README.md",
          "CHANGELOG.md",
          "assets/pixelprint-mark.svg",
        ].includes(file.path) &&
        !/^(bin|lib)\/[A-Za-z0-9-]+\.mjs$/.test(file.path),
    )
  )
    throw new Error("安装包包含白名单外文件");
  const sha256 = createHash("sha256")
    .update(readFileSync(path.join(".runtime/pack", result.filename)))
    .digest("hex");
  writeFileSync(".runtime/pack/SHA256SUMS", `${sha256}  ${result.filename}\n`);
  writeFileSync(
    ".runtime/pack/package-info.json",
    JSON.stringify({
      filename: result.filename,
      version: pkg.version,
      sha256,
    }) + "\n",
  );
  console.log(`已打包 ${result.filename}`);
  return result;
}
pack();
