import test from "node:test";
import assert from "node:assert/strict";
import { createDisplay } from "../lib/display.mjs";
import { activeSessions, sessionUrl } from "../lib/sessions.mjs";
import { watchProgress } from "../lib/progress.mjs";

test("批量切图和常规读写压缩展示，错误、排查编号和待答问题保留", () => {
  const lines = [];
  const ui = createDisplay({
    output: (line) => lines.push(line),
    now: () => 1000,
  });
  for (let i = 1; i <= 100; i++) {
    ui.emit("event", {
      kind: "stage",
      display: {
        stage: "slices",
        phase: "saving",
        total: 100,
        completed: i,
        failed: 0,
      },
    });
    ui.emit("event", {
      kind: "file_changed",
      display: { path: `static/icon-${i}.png` },
    });
    ui.emit("event", {
      kind: "tool_result",
      display: { name: "read_file", status: "completed" },
    });
  }
  ui.emit("event", {
    kind: "tool_result",
    display: {
      name: "edit_file",
      status: "failed",
      feedback: {
        message: "文件已变更，请重新读取",
        code: "REVISION_CONFLICT",
        errorId: "error-a",
      },
    },
  });
  ui.emit("event", {
    kind: "stage",
    display: {
      stage: "subagent",
      status: "failed",
      diagnosticFailure: undefined,
      failure: {
        code: "MODEL_TIMEOUT",
        message: "子任务模型超时",
        errorId: "error-b",
      },
    },
  });
  ui.emit("progress", {
    sessionId: "s1",
    status: "waiting_input",
    pendingQuestion: {
      question: "请选择交互方案",
      options: ["弹窗", { label: "跳转详情" }],
    },
  });
  const text = lines.join("\n");
  assert.ok(
    lines.length < 55,
    `100批文件和阶段应明显压缩，实际${lines.length}行`,
  );
  assert.match(text, /完成 100\/100/);
  assert.equal(
    [...text.matchAll(/文件更新 (\d+) 次/g)].reduce(
      (n, m) => n + Number(m[1]),
      0,
    ),
    100,
  );
  assert.match(text, /REVISION_CONFLICT/);
  assert.match(text, /error-a/);
  assert.match(text, /MODEL_TIMEOUT/);
  assert.match(text, /error-b/);
  assert.match(text, /请选择交互方案/);
  assert.match(text, /跳转详情/);
  assert.match(text, /pixelprint chat s1/);
});

test("详细模式保留逐项输出，不同子任务不被同阶段去重，连接恢复后可再提示断连", () => {
  const lines = [];
  const ui = createDisplay({
    output: (line) => lines.push(line),
    verbose: true,
  });
  for (let i = 0; i < 2; i++)
    ui.emit("event", { kind: "stage", display: { stage: "slices" } });
  ui.emit("event", { kind: "file_changed", text: "文件更新：static/a.png" });
  ui.emit("event", {
    kind: "tool_result",
    display: { name: "read_file", status: "completed" },
  });
  assert.equal(lines.filter((x) => x.includes("准备切图")).length, 2);
  assert.match(lines.join("\n"), /static\/a.png/);
  assert.match(lines.join("\n"), /读取文件/);
  const compact = createDisplay({ output: (line) => lines.push(line) });
  for (const agentId of ["a", "b"])
    compact.emit("event", {
      kind: "stage",
      display: { stage: "subagent", role: "ui", status: "completed", agentId },
    });
  assert.equal(lines.filter((x) => x.includes("UI实现")).length, 2);
  compact.emit("connection", { message: "连接已断开" });
  compact.emit("connection", { message: "连接已断开" });
  compact.emit("event", { kind: "message", text: "恢复后的消息" });
  compact.emit("connection", { message: "连接已断开" });
  assert.equal(lines.filter((x) => x === "连接已断开").length, 2);
});

test("无图形终端可读、文件缓冲可清空、名称不能注入终端控制符", () => {
  const lines = [];
  const ui = createDisplay({
    output: (line) => lines.push(line),
    color: false,
  });
  ui.emit("session", {
    target: "h5",
    sessionId: "s1",
    name: "\x1b[31m危险\n标题",
    url: "https://example.test/workbench/w1/sessions/s1",
  });
  ui.emit("event", { kind: "file_changed", display: { path: "static/a.png" } });
  ui.flush();
  ui.flush();
  assert.equal(lines.filter((x) => x.includes("文件更新")).length, 1);
  assert.equal(
    lines.some((x) => x.includes("\x1b")),
    false,
  );
  assert.ok(lines.includes("https://example.test/workbench/w1/sessions/s1"));
  assert.equal(
    lines.some((x) => x.includes("危险\n标题")),
    false,
  );
});

test("活动列表空页和参数响应校验，URL忽略远端任意跳转", async () => {
  const client = {
    server: "https://platform.example.test",
    json: async () => ({ rows: [], total: 0 }),
  };
  const empty = await activeSessions(client);
  const lines = [];
  createDisplay({ output: (x) => lines.push(x) }).emit("sessions", empty);
  assert.match(lines.join("\n"), /暂无进行中/);
  for (const page of ["0", "-1", "1.5", "1&fake=2", "1000001"])
    await assert.rejects(activeSessions(client, { page }), /--page/);
  await assert.rejects(
    activeSessions({
      ...client,
      json: async () => ({ data: { rows: [], total: 0 } }),
    }),
    /格式无效/,
  );
  await assert.rejects(
    activeSessions({
      ...client,
      json: async () => ({
        rows: [{ sessionId: "../admin", workspaceId: "w1" }],
        total: 1,
      }),
    }),
    /ID无效/,
  );
  assert.equal(
    sessionUrl(client.server, "w1", "s1"),
    "https://platform.example.test/workbench/w1/sessions/s1",
  );
});

test("JSON事件保留每次文件与阶段，元数据不暴露工具参数和源码", async () => {
  const events = [];
  const rows = [
    { seq: 1, kind: "file_changed", data: { path: "a.png" } },
    { seq: 2, kind: "file_changed", data: { path: "b.png" } },
    {
      seq: 3,
      kind: "stage",
      data: { stage: "slices", total: 2, completed: 2, failed: 0 },
    },
    {
      seq: 4,
      kind: "tool_result",
      data: {
        name: "edit_file",
        status: "failed",
        args: { token: "must-not-print" },
        source: "must-not-print",
        feedback: {
          code: "INVALID_ARGUMENT",
          message: "请检查SHA",
          errorId: "error-c",
          raw: "must-not-print",
        },
      },
    },
  ];
  const client = {
    data: async (route) =>
      route.includes("/timeline")
        ? { entries: rows, hasMore: false }
        : { activeRunStatus: "waiting_input" },
  };
  await watchProgress(client, "s1", {
    follow: false,
    emit: (type, data) => events.push({ type, ...data }),
  });
  assert.deepEqual(
    events.filter((x) => x.type === "event").map((x) => x.seq),
    [1, 2, 3, 4],
  );
  assert.equal(events[3].display.feedback.errorId, "error-c");
  assert.equal(JSON.stringify(events).includes("must-not-print"), false);
});

test("NO_COLOR禁止交互终端颜色，待回答反馈仍可读", (t) => {
  const previous = process.env.NO_COLOR;
  process.env.NO_COLOR = "1";
  t.after(() => {
    if (previous === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = previous;
  });
  const lines = [];
  createDisplay({ output: (x) => lines.push(x), color: true }).emit(
    "progress",
    {
      sessionId: "s1",
      status: "waiting_input",
      pendingQuestion: { question: "请选择方案" },
    },
  );
  assert.ok(lines.some((x) => x.includes("请选择方案")));
  assert.equal(lines.join("\n").includes("\x1b["), false);
});

test("全部会话标题、空状态及翻页命令保留all筛选", () => {
  const lines = [];
  const view = createDisplay({ output: (line) => lines.push(line) });
  view.emit("sessions", {
    all: true,
    rows: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  assert.match(lines.join("\n"), /全部会话/);
  assert.match(lines.join("\n"), /暂无会话/);
  lines.length = 0;
  view.emit("sessions", {
    all: true,
    rows: [],
    total: 21,
    page: 1,
    pageSize: 20,
  });
  assert.match(lines.join("\n"), /sessions --all --page 2/);
  assert.doesNotMatch(lines.join("\n"), /sessions --active/);
});

test("all模式保留多个工作区的完成和空闲会话，沿用可信平台链接", async () => {
  let route;
  const result = await activeSessions(
    {
      server: "https://platform.example.test",
      json: async (path) => {
        route = path;
        return {
          total: 2,
          rows: [
            { workspaceId: "w1", sessionId: "done", status: "succeeded" },
            { workspaceId: "w2", sessionId: "empty", status: "idle" },
          ],
        };
      },
    },
    { all: true },
  );
  assert.equal(route, "/api/d2c/sessions?page=1&pageSize=20");
  assert.deepEqual(
    result.rows.map((r) => r.status),
    ["succeeded", "idle"],
  );
  assert.deepEqual(
    result.rows.map((r) => r.workspaceId),
    ["w1", "w2"],
  );
  assert.equal(
    result.rows[1].url,
    "https://platform.example.test/workbench/w2/sessions/empty",
  );
});
