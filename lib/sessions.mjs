/** 会话链接只使用所选平台和经过验证的业务ID，不接受服务端任意跳转地址。 */
export function sessionUrl(server, workspaceId, sessionId) {
  for (const value of [workspaceId, sessionId]) {
    if (
      typeof value !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)
    )
      throw new Error("平台返回的会话或工作区ID无效");
  }
  return `${server}/workbench/${encodeURIComponent(workspaceId)}/sessions/${encodeURIComponent(sessionId)}`;
}

/** 沿平台有权工作区范围分页，不在客户端扩大身份或把更新时间当开始时间。 */
export async function activeSessions(
  client,
  { page = "1", pageSize = "20", all = false } = {},
) {
  const number = (raw, max, label) => {
    if (
      !/^[1-9]\d*$/.test(String(raw)) ||
      !Number.isSafeInteger(Number(raw)) ||
      Number(raw) > max
    )
      throw new Error(`${label}需为1～${max}的整数`);
    return Number(raw);
  };
  const current = number(page, 1000000, "--page");
  const size = number(pageSize, 50, "--page-size");
  const result = await client.json(
    `/api/d2c/sessions${all ? "" : "/active"}?page=${current}&pageSize=${size}`,
  );
  if (
    !Array.isArray(result.rows) ||
    result.rows.length > size ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0
  )
    throw new Error("平台会话列表格式无效");
  const rows = result.rows.map((row) => ({
    sessionId: row.sessionId,
    workspaceId: row.workspaceId,
    name: typeof row.name === "string" ? row.name : "未命名会话",
    workspaceName:
      typeof row.workspaceName === "string"
        ? row.workspaceName
        : "未命名工作区",
    target: typeof row.target === "string" ? row.target : "",
    status: typeof row.status === "string" ? row.status : "unknown",
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null,
    runId: typeof row.runId === "string" ? row.runId : null,
    url: sessionUrl(client.server, row.workspaceId, row.sessionId),
  }));
  return { rows, total: result.total, page: current, pageSize: size, all };
}
