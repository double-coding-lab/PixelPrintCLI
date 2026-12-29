import { safeText } from "./http.mjs";

const statusLabels = {
  queued: "排队中",
  running: "生成中",
  stopping: "停止中",
  waiting_input: "等待回答",
  succeeded: "已完成",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
  interrupted: "已中断",
  idle: "空闲",
  started: "开始",
  paused: "已暂停",
};
const stageLabels = {
  slices: "准备切图",
  subagent: "子任务",
  queued: "等待后台执行",
  claimed: "后台已领取",
  design: "读取设计稿",
  implement: "生成代码",
  validation: "规则校验",
  preview: "构建预览",
  screenshot: "截图验证",
};
const phaseLabels = {
  starting: "准备切图",
  fetching: "读取设计稿",
  exporting: "导出切图",
  saving: "保存切图",
};
const tools = {
  read_file: "读取文件",
  list_files: "列出文件",
  write_file: "写入文件",
  edit_file: "编辑文件",
  prepare_slices: "准备切图",
  figma: "读取设计稿",
  check_rules: "规则检查",
  build_preview: "构建预览",
  screenshot: "截图验证",
  delegate_agent: "委派子任务",
  wait_subagents: "等待子任务",
};
const roles = {
  ui: "UI实现",
  design: "设计分析",
  review: "代码审查",
  rule_scan: "规则扫描",
};
const routine = new Set(["read_file", "list_files", "write_file", "edit_file"]);
const oneLine = (value) => safeText(value).replace(/[\r\n\t]/g, " ");
const target = (value) =>
  ({ h5: "H5", rn: "RN", xtaro: "xTaro" })[value] || oneLine(value || "—");
const status = (value) => statusLabels[value] || oneLine(value || "未知状态");

/** 只合并普通展示；错误、问题及排查编号始终打印，JSON旁路不使用此渲染器。 */
export function createDisplay({
  output,
  color = false,
  verbose = false,
  now = Date.now,
}) {
  const colors =
    color && process.env.NO_COLOR === undefined && process.env.TERM !== "dumb";
  const paint = (text, code) =>
    colors ? `\x1b[${code}m${safeText(text)}\x1b[0m` : safeText(text);
  let lastStage = "",
    lastConnection = "",
    files = 0,
    lastPath = "",
    reads = 0;
  const started = now();
  const line = (text) => output(text);
  const flush = () => {
    if (files) {
      line(
        `  文件更新 ${files} 次${lastPath ? ` · 最近：${oneLine(lastPath)}` : ""}`,
      );
      files = 0;
    }
    if (reads) {
      line(`  常规工具完成 ${reads} 次（--verbose 查看详情）`);
      reads = 0;
    }
  };
  const event = (data) => {
    const d = data.display || {};
    const attention = Boolean(
      d.failure ||
        d.feedback ||
        ["failed", "tool_failed", "tool_feedback"].includes(d.status),
    );
    if (attention) {
      flush();
      line(
        paint(
          `! ${tools[d.name] || roles[d.role] || d.name || "执行反馈"}：${d.failure?.message || d.feedback?.message || data.text || status(d.status)}`,
          31,
        ),
      );
      const code = d.failure?.code || d.feedback?.code;
      if (code) line(`  错误码：${oneLine(code)}`);
      const id = d.failure?.errorId || d.feedback?.errorId;
      if (id) line(`  排查编号：${oneLine(id)}`);
      return;
    }
    if (data.kind === "file_changed" && !verbose) {
      files++;
      lastPath = d.path || "";
      if (files >= 10) flush();
      return;
    }
    if (data.kind === "stage") {
      if (
        d.stage === "subagent" &&
        !verbose &&
        !["queued", "started", "completed"].includes(d.status)
      )
        return;
      let key = `${data.runId || ""}:${d.stage}:${d.agentId || ""}:${d.status || ""}`;
      let text = `${stageLabels[d.stage] || oneLine(d.stage || "执行阶段")}${d.status ? ` · ${status(d.status)}` : ""}`;
      if (
        d.stage === "slices" &&
        Number.isSafeInteger(d.total) &&
        Number.isSafeInteger(d.completed) &&
        Number.isSafeInteger(d.failed)
      ) {
        const bucket = Math.floor(
          (d.completed + d.failed) / Math.max(1, Math.ceil(d.total / 10)),
        );
        key = `${data.runId || ""}:slices:${d.phase || ""}:${d.total}:${bucket}:${d.failed}`;
        text = `${phaseLabels[d.phase] || "准备切图"} · 完成 ${d.completed}/${d.total}${d.failed ? ` · 失败 ${d.failed}` : ""}${d.reused ? ` · 复用 ${d.reused}` : ""}`;
      } else if (d.stage === "subagent")
        text = `子任务 · ${roles[d.role] || d.role || ""} · ${status(d.status)}`;
      if (!verbose && key === lastStage) return;
      lastStage = key;
      flush();
      line(paint(`› ${text}`, d.failed ? 31 : 36));
      return;
    }
    if (
      (data.kind === "tool_call" || data.kind === "tool_result") &&
      !verbose &&
      routine.has(d.name)
    ) {
      if (d.status === "completed") reads++;
      return;
    }
    flush();
    if (data.kind === "tool_call" || data.kind === "tool_result")
      line(
        `${d.status === "completed" ? "✓" : "›"} ${tools[d.name] || oneLine(d.name)} · ${status(d.status)}`,
      );
    else if (data.kind === "run_status")
      line(
        paint(
          `● ${status(d.status)}`,
          d.status === "succeeded"
            ? 32
            : d.status === "waiting_input"
              ? 33
              : 36,
        ),
      );
    else line(safeText(data.text || ""));
  };
  return {
    flush,
    emit(type, data) {
      if (type === "event") {
        lastConnection = "";
        return event(data);
      }
      if (type === "connection" && data.message === lastConnection) return;
      if (type !== "connection") lastConnection = "";
      flush();
      if (type === "session") {
        line("");
        line(
          paint(
            `PixelPrint · ${target(data.target)}${data.name ? ` · ${oneLine(data.name)}` : ""}`,
            "1;36",
          ),
        );
        line(`会话 ID：${oneLine(data.sessionId)}`);
        if (data.workspaceName) line(`工作区：${oneLine(data.workspaceName)}`);
        line("在线查看：");
        line(safeText(data.url));
        line(
          `重新连接：pixelprint progress ${oneLine(data.sessionId)} --watch`,
        );
        line("─".repeat(42));
        return;
      }
      if (type === "teams" || type === "workspaces") {
        const label = type === "teams" ? "团队" : "工作区";
        line(
          paint(`${label} · 共 ${data.total} 项 · 第 ${data.page} 页`, "1;36"),
        );
        if (!data.rows.length)
          line(
            data.total ? "当前页为空，请调整 --page。" : `暂无可用${label}。`,
          );
        for (const row of data.rows) {
          const detail =
            type === "teams"
              ? row.isPublic
                ? "公共空间"
                : row.isOwner
                  ? "创建者"
                  : "成员"
              : `${row.teamId ? "团队 " + row.teamId : "个人"} · ${row.status}`;
          line(
            `${oneLine(row.name)} · ${label} ID：${row.workspaceId ?? row.teamId} · ${detail}`,
          );
        }
        if (data.page * data.pageSize < data.total) {
          const filter =
            data.teamId === null
              ? " --personal"
              : data.teamId
                ? " --team " + data.teamId
                : "";
          line(
            `下一页：pixelprint ${type} list${filter} --page ${data.page + 1} --page-size ${data.pageSize}`,
          );
        }
        return;
      }
      if (type === "sessions") {
        line(
          paint(
            `${data.all ? "全部会话" : "进行中的会话"} · 共 ${data.total} 项 · 第 ${data.page} 页`,
            "1;36",
          ),
        );
        if (!data.rows.length)
          line(
            data.total
              ? "当前页没有会话，请调整 --page。"
              : data.all
                ? "暂无会话。"
                : "暂无进行中的会话。",
          );
        data.rows.forEach((row, i) => {
          line(
            `\n${i + 1}. ${status(row.status)} · ${target(row.target)} · ${oneLine(row.name)}`,
          );
          line(`   工作区：${oneLine(row.workspaceName)}`);
          line(`   会话 ID：${oneLine(row.sessionId)}`);
          if (row.updatedAt && !Number.isNaN(Date.parse(row.updatedAt)))
            line(
              `   最近活动：${new Date(row.updatedAt).toLocaleString("zh-CN", { hour12: false })}`,
            );
          line(`   在线查看：${safeText(row.url)}`);
        });
        if (data.rows.length)
          line("\n查看进度：pixelprint progress <会话ID> --watch");
        if (data.page * data.pageSize < data.total)
          line(
            `下一页：pixelprint sessions ${data.all ? "--all" : "--active"} --page ${data.page + 1} --page-size ${data.pageSize}`,
          );
        return;
      }
      if (type === "progress") {
        line(
          paint(
            `\n${data.status === "succeeded" ? "✓" : "●"} ${status(data.status)} · 本次查看用时 ${Math.max(0, Math.floor((now() - started) / 1000))} 秒`,
            data.status === "succeeded"
              ? 32
              : ["failed", "interrupted"].includes(data.status)
                ? 31
                : 33,
          ),
        );
        if (data.pendingQuestion?.question) {
          line(`问题：${safeText(data.pendingQuestion.question)}`);
          for (const option of data.pendingQuestion.options || [])
            line(
              `  · ${safeText(typeof option === "string" ? option : option?.label || option?.value || "")}`,
            );
          line(`回答：pixelprint chat ${oneLine(data.sessionId)} '你的回答'`);
        }
        return;
      }
      if (type === "download") {
        line(paint("✓ 源码已下载", 32));
        line(`目录：${safeText(data.directory)}`);
        line(`文件：${data.files} · 大小：${data.bytes} 字节`);
        return;
      }
      if (type === "connection") lastConnection = data.message;
      line(
        safeText(
          data.text || data.message || `${type}: ${JSON.stringify(data)}`,
        ),
      );
    },
  };
}
