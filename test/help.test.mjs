import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { main } from "../lib/main.mjs";
const community = existsSync(
  new URL("../lib/credentials.mjs", import.meta.url),
);

async function help(args) {
  const lines = [];
  const forbidden = () => {
    throw new Error("帮助不应读取身份、访问网络或调用更新");
  };
  const code = await main(args, {
    output: (x) => lines.push(x),
    store: { load: forbidden },
    fetch: forbidden,
    openBrowser: forbidden,
    updateCli: forbidden,
  });
  assert.equal(code, 0);
  return lines.join("\n");
}

test("总览帮助说明命令用途、通用参数和退出行为，未登录也可查看", async () => {
  for (const args of [[], ["--help"], ["-h"]]) {
    const text = await help(args);
    for (const command of [
      "login",
      "logout",
      "update",
      "team",
      "workspaces",
      "sessions",
      "generate",
      "chat",
      "progress",
      "pull",
    ])
      assert.ok(text.includes(command), command);
    for (const flag of [
      "--server",
      "--json",
      "--verbose",
      "--timeout",
      "--no-update",
      "--help",
    ])
      assert.ok(text.includes(flag), flag);
    assert.match(text, /10800/);
    assert.match(text, /300/);
    assert.match(text, /平台任务继续/);
    assert.equal(text.includes("--version"), community);
  }
});

test("每条命令提供自己的参数含义、默认值及示例，帮助不执行命令", async () => {
  const cases = {
    login: ["--no-open", "300", "授权"],
    logout: ["清除", "不停止"],
    update: ["--check", "不安装", "npm"],
    team: ["list", "create", "1～100", "--page-size", "--name"],
    teams: ["list", "create", "--page"],
    workspaces: ["list", "create", "--personal", "--team", "互斥", "默认20"],
    sessions: ["--active", "--all", "互斥", "--page-size", "默认20", "1～50"],
    generate: [
      "--prompt",
      "--out",
      "--target",
      "--credential",
      "不是Token",
      "--team",
      "--workspace",
      "--new-workspace",
      "--no-watch",
      "默认h5",
      "互斥",
      "在线地址",
      "按目标",
      "WEB CLI 工作区",
      "RN CLI 工作区",
    ],
    chat: ["--resume", "--request-id", "--no-watch", "幂等", "问题", "新需求"],
    progress: ["--watch", "--after", "4294967295", "默认0", "只读"],
    pull: ["--version", "--request-id", "--out", "冻结", "不是npm", "目录"],
  };
  for (const [command, terms] of Object.entries(cases)) {
    const text = await help([command, "--help"]);
    assert.ok(text.includes(`用法：pixelprint ${command}`));
    for (const term of terms)
      assert.ok(text.includes(term), `${command}缺少${term}`);
    assert.match(text, /示例/);
    if (command === "generate")
      assert.equal(text.includes("xtaro"), !community);
  }
  for (const command of ["team", "teams", "workspaces"]) {
    assert.match(await help([command, "create", "-h"]), /--name/);
    assert.match(await help([command, "list", "--help"]), /--page-size/);
    await assert.rejects(help([command, "delete", "--help"]), /list、create/);
  }
  await assert.rejects(help(["unknown", "--help"]), /未知命令/);
});

test("社区凭据帮助完整说明密钥输入和模型参数，内网不提供不存在的凭据命令", async () => {
  if (!community) {
    await assert.rejects(help(["credentials", "--help"]), /未知命令/);
    return;
  }
  const overview = await help(["credentials", "--help"]);
  for (const name of ["status", "model", "figma"])
    assert.ok(overview.includes(name));
  const model = await help(["credentials", "model", "--help"]);
  for (const term of [
    "--base-url",
    "--model",
    "--token-stdin",
    "隐藏输入",
    "加密保存",
    "不落盘",
  ])
    assert.ok(model.includes(term), term);
  const figma = await help(["credentials", "figma", "-h"]);
  assert.match(figma, /--token-stdin/);
  assert.match(figma, /不是命令参数|不能通过--credential传入Token/);
  const status = await help(["credentials", "status", "--help"]);
  assert.match(status, /不返回密钥/);
  await assert.rejects(
    help(["credentials", "unknown", "--help"]),
    /status、model、figma/,
  );
});
