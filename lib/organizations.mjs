import { pause } from "./http.mjs";

/** 只把单个业务 ID 放入平台路径或筛选条件。 */
function id(value, label) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)
  )
    throw new Error(`${label}格式无效`);
  return value;
}

/** 创建名称与平台的长度和控制字符限制一致。 */
function name(value, label) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > 200 ||
    /[\x00-\x1f\x7f]/.test(value)
  )
    throw new Error(`${label}名称需为1～200字符，不能包含控制字符`);
  return value.trim();
}

function teamSummary(row) {
  return {
    teamId: id(row?.teamId, "团队ID"),
    name: name(row.name, "团队"),
    isPublic: row.isPublic === true,
    isOwner: row.isOwner === true,
    ...(Number.isSafeInteger(row.memberCount) && row.memberCount >= 0
      ? { memberCount: row.memberCount }
      : {}),
  };
}

/** undefined 表示未限定归属，null 明确限定个人工作区。 */
function workspaceSummary(row, expectedTeam, expectedId) {
  const workspaceId = id(row?.workspaceId, "工作区ID");
  if (expectedId !== undefined && workspaceId !== expectedId)
    throw new Error("平台返回的工作区ID与指定工作区不符");
  const teamId = row.teamId === null ? null : id(row.teamId, "工作区团队ID");
  if (expectedTeam !== undefined && teamId !== expectedTeam)
    throw new Error("工作区归属不符，请重新查询工作区");
  if (!["ready", "preparing", "failed"].includes(row.status))
    throw new Error("工作区状态无效");
  return {
    workspaceId,
    name: name(row.name, "工作区"),
    teamId,
    status: row.status,
  };
}

/** 不缓存成员资格，使用本次命令的身份检查所选团队。 */
async function checkTeam(client, teamId) {
  if (
    teamId &&
    (await client.data(`/api/d2c/teams/${teamId}`))?.teamId !== teamId
  )
    throw new Error("平台返回的团队ID与指定团队不符");
}

function pageNumber(value, limit, label) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > limit)
    throw new Error(`${label}需为1～${limit}的整数`);
  return Number(value);
}

/** 只读取当前页，保留列表所需字段，不透传成员、配置或最近会话。 */
async function list(client, resource, flags, teamId) {
  const page = pageNumber(flags.page ?? "1", 1000000, "--page");
  const pageSize = pageNumber(flags["page-size"] ?? "20", 100, "--page-size");
  const query = new URLSearchParams({ page, pageSize });
  if (teamId === null) query.set("scope", "personal");
  else if (teamId) query.set("teamId", teamId);
  const { rows, total } = await client.json(`/api/d2c/${resource}?${query}`);
  if (
    !Array.isArray(rows) ||
    rows.length > pageSize ||
    !Number.isSafeInteger(total) ||
    total < rows.length
  )
    throw new Error("平台列表格式无效");
  return {
    page,
    pageSize,
    total,
    teamId,
    rows:
      resource === "teams"
        ? rows.map(teamSummary)
        : rows.map((row) => workspaceSummary(row, teamId)),
  };
}

/** 创建个人工作区必须显式提交 null，服务端省略 teamId 时会选择公共空间。 */
async function createWorkspace(client, workspaceName, teamId) {
  const row = await client.data("/api/d2c/workspaces", {
    name: workspaceName,
    teamId,
  });
  const workspace = workspaceSummary(row, teamId);
  if (workspace.status === "failed") throw new Error("工作区初始化失败");
  return workspace;
}

/** 团队和工作区命令只使用当前平台权限，不依赖生成凭据。 */
export async function manageOrganizations(client, command, args, flags, emit) {
  const teams = command !== "workspaces";
  const [action = "list", ...rest] = args;
  if (!["list", "create"].includes(action))
    throw new Error(`${command} 支持 list、create`);
  const allowed = ["server", "json", "verbose", "no-update", "timeout"];
  if (!teams) allowed.push("team", "personal");
  if (action === "list") allowed.push("page", "page-size");
  else allowed.push("name");
  for (const key of Object.keys(flags))
    if (!allowed.includes(key))
      throw new Error(`${command} ${action} 不支持 --${key}`);
  if (flags.personal && flags.team !== undefined)
    throw new Error("--personal 与 --team 互斥");
  const teamId =
    flags.team !== undefined
      ? id(flags.team, "团队ID")
      : flags.personal
        ? null
        : undefined;
  if (action === "list") {
    if (rest.length) throw new Error("list 不接受额外参数");
    const resource = teams ? "teams" : "workspaces";
    emit(resource, await list(client, resource, flags, teamId));
    return 0;
  }
  if (rest.length > 1 || (rest.length && flags.name !== undefined))
    throw new Error("create 只接受一个名称");
  const title = name(flags.name ?? rest[0], teams ? "团队" : "工作区");
  if (teams) {
    const team = teamSummary(
      await client.data("/api/d2c/teams", { name: title }),
    );
    emit("team", {
      ...team,
      message: `已创建团队 ${team.name} · 团队 ID：${team.teamId}`,
    });
  } else {
    await checkTeam(client, teamId);
    const workspace = await createWorkspace(client, title, teamId ?? null);
    emit("workspace", {
      ...workspace,
      message: `已创建工作区 ${workspace.name} · 工作区 ID：${workspace.workspaceId} · ${teamId ?? "个人"} · ${workspace.status}`,
    });
  }
  return 0;
}

/** 在任何生成请求前拒绝歧义选择，防止误用默认个人工作区。 */
export function workspaceSelection(flags) {
  const existing = flags.workspace !== undefined;
  const creating = flags["new-workspace"] !== undefined;
  if (existing && creating)
    throw new Error("--workspace 与 --new-workspace 互斥");
  if (flags.team !== undefined && !existing && !creating)
    throw new Error("--team 必须与 --workspace 或 --new-workspace 一起使用");
  return {
    workspaceId: existing ? id(flags.workspace, "工作区ID") : undefined,
    title: creating ? name(flags["new-workspace"], "工作区") : undefined,
    teamId:
      flags.team !== undefined
        ? id(flags.team, "团队ID")
        : existing
          ? undefined
          : null,
  };
}

/** 创建后及每次轮询都复核归属，只有已激活资源的工作区才能发起会话。 */
export async function readyWorkspace(
  client,
  selection,
  target,
  emit,
  timeoutMs,
  sleep = pause,
) {
  const { title, teamId } = selection;
  let { workspaceId } = selection;
  await checkTeam(client, teamId);
  if (!workspaceId) {
    const row = title
      ? await createWorkspace(client, title, teamId)
      : await client.data("/api/d2c/workspaces/cli", { target });
    if (!title && row?.cliTarget !== target)
      throw new Error("平台未确认对应目标的 CLI 工作区，请先升级服务端后重试");
    workspaceId = id(row?.workspaceId, "平台工作区ID");
    if (row.teamId !== teamId) throw new Error("工作区归属不符");
    emit("workspace", {
      workspaceId,
      teamId,
      message: title
        ? `已创建${teamId ? "团队" : "个人"}工作区 ${workspaceId}`
        : `使用个人CLI工作区 ${workspaceId}`,
    });
  }
  const deadline = Date.now() + Math.min(timeoutMs, 120000);
  for (;;) {
    const row = await client.data(`/api/d2c/workspaces/${workspaceId}`);
    const workspace = workspaceSummary(row, teamId, workspaceId);
    if (workspace.status === "ready") {
      if (!row.activeResourceRevisionId) throw new Error("工作区资源尚未就绪");
      return workspace;
    }
    if (workspace.status === "failed")
      throw new Error("工作区初始化失败，请在平台查看资源状态");
    if (Date.now() >= deadline)
      throw new Error(
        `工作区仍在初始化，稍后使用 --workspace ${workspaceId}${teamId ? " --team " + teamId : ""} 继续`,
      );
    await sleep(1000, client.signal);
  }
}
