import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";

/** 只安装刚打包的tarball；独立安装只访问公开registry，无需拉服务仓或执行安装脚本。 */
const info = JSON.parse(
  readFileSync(".runtime/pack/package-info.json", "utf8"),
);
if (!/^[a-z0-9.-]+\.tgz$/.test(info.filename))
  throw new Error("安装包名称无效");
const prefix = path.resolve(".runtime/smoke-install");
rmSync(prefix, { recursive: true, force: true });
execFileSync(
  "npm",
  [
    "install",
    "--global",
    "--ignore-scripts",
    "--registry=https://registry.npmjs.org",
    "--no-audit",
    "--no-fund",
    "--prefix",
    prefix,
    path.resolve(".runtime/pack", info.filename),
  ],
  { stdio: "inherit" },
);
const entry = path.join(
  prefix,
  "lib/node_modules/@double-coding/pixelprint-cli/bin/pixelprint.mjs",
);
const output = execFileSync(process.execPath, [entry, "--help"], {
  encoding: "utf8",
});
if (
  !output.includes("credentials model") ||
  !output.includes("generate") ||
  !output.includes("update") ||
  !output.includes("sessions") ||
  !output.includes("--verbose") ||
  !output.includes("开源")
)
  throw new Error("独立安装后的CLI帮助无效");
const sessionsHelp = execFileSync(process.execPath, [entry, "sessions", "--help"], { encoding: "utf8" });
if (!sessionsHelp.includes("--all") || !sessionsHelp.includes("--active"))
  throw new Error("独立安装后的会话筛选帮助无效");
const version = execFileSync(process.execPath, [entry, "--version"], {
  encoding: "utf8",
}).trim();
if (version !== info.version) throw new Error("安装后CLI版本与安装包不一致");
console.log("独立安装、版本及命令入口验证通过");
