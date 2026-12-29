import { DEFAULT_SERVER } from "./config.mjs";

const common = `通用参数：
  --server <地址>  平台根地址，使用 HTTPS；本机开发允许回环 HTTP。
                   优先级：本参数 → PIXELPRINT_SERVER → 最近登录的平台 → ${DEFAULT_SERVER}
  --json           按行输出 JSON 事件，供脚本读取，不合并进度事件。
  --verbose        普通终端逐项显示可读进度，不展开工具参数和源码正文。
  --timeout <秒>   本机等待预算，整数 1～86400；登录默认300，其他等待默认10800。
                   不修改服务端执行预算；工作区、版本打包有各自较短等待上限。
  --no-update      禁用本次命令成功结束后的自动更新检查。
  --help, -h       查看帮助，不登录、不提交任务、不调用模型。

退出码：0 成功或只读查询完成；1 失败；2 等待回答；130 退出本机等待。
Ctrl+C、关闭终端和本机等待超时只停止查看，平台任务继续。`;

/** 帮助仅使用静态说明，按命令返回；不读取登录文件、不触发网络或业务请求。 */
export function commandHelp(command, subcommand) {
  const pages = {
    login: `登录平台并在本机保存按站点隔离的授权。
用法：pixelprint login [--no-open] [--server <地址>]

浏览器登录当前平台，支持部署方启用的 GitHub、本地账号和访客身份。
  --no-open  不自动打开浏览器，复制输出的链接完成授权。
  --timeout  授权默认等待300秒，过期后重新执行login。
授权到期后重新登录。退出终端不会停止已提交任务。
临时访客有身份有效期，模型和Figma仍使用自己的凭据。

示例：pixelprint login --no-open`,
    logout: `清除所选平台的本机登录授权。
用法：pixelprint logout [--server <地址>]

不停止远程任务，也不撤销其他客户端的登录。
示例：pixelprint logout`,
    update: `检查或更新当前 npm 全局安装的 CLI，无需平台登录。
用法：pixelprint update [--check]

  --check  只查询当前npm仓库的latest稳定版，不安装。
省略--check会校验全局安装位置，再更新到精确稳定版本，下次启动生效。
源码、本地项目和链接安装沿原安装方式更新；失败会给出提示。
示例：pixelprint update --check`,
    sessions: `跨有权访问的工作区查找会话，取得ID与在线地址。
用法：pixelprint sessions [--active | --all] [--page <页码>] [--page-size <数量>]

  --active          仅进行中：排队、执行、等待回答、停止中；也是默认行为。
  --all             全部状态，包括已完成、失败、中断和空闲；与--active互斥。
  --page <页码>     整数1～1000000，默认1。
  --page-size <数量> 整数1～50，默认20；不会自动加载全部页。
列表包含名称、工作区、会话ID、状态、最近活动时间和在线地址。
最近活动时间不是开始时间。查询不创建任务，不要求模型或Figma已配置。
示例：pixelprint sessions --all --page 2 --page-size 20
继续查看：pixelprint progress '<会话ID>' --watch`,
    generate: `从Figma设计稿创建生成会话，输出在线地址并跟踪进度。
用法：pixelprint generate <Figma地址> [选项]

  <Figma地址>            必填HTTPS设计链接，支持figma.com的/design/或/file/，可带node-id。
  --target <目标>        h5|rn；默认h5。
  --prompt <需求>        补充功能或交互要求；省略时使用平台默认生成需求。
  --name <名称>          设置会话名称，省略时使用平台默认名称。
  --workspace <ID>       在已有、有权限的工作区创建会话。
  --new-workspace <名称> 新建工作区（1～200字符），默认个人，与--workspace互斥。
                        两者均省略时按目标首次创建、后续复用个人CLI工作区。
                        h5使用WEB CLI 工作区，rn使用RN CLI 工作区。
  --team <团队ID>        必须搭配--workspace或--new-workspace。
                        已有工作区须属于该团队，新工作区直接建在该团队下。
                        用pixelprint workspaces list --team <团队ID>查找已就绪的工作区。
  --credential <ID>      本人已保存的Figma凭据ID，不是Token；省略时自动取得本人凭据。
  --out <新目录>         生成成功后下载冻结版本源码；目录必须不存在。
                        省略时源码保存在平台，不自动下载。
  --no-watch            会话提交后立即返回；与--out互斥，完成后单独pull。
前置：使用credentials model配置本人模型地址、模型名和API Key；使用credentials figma配置本人Figma Token。
创建成功立即输出会话ID、在线地址和重连命令，不必等待生成结束。
Figma链接、需求和有空格的路径请用引号包裹，FILE_KEY需替换为真实值。

示例：
  pixelprint generate 'https://www.figma.com/design/FILE_KEY/demo?node-id=1-2' \\
    --target h5 --prompt '实现按钮点击切换' --out ./generated-home
  pixelprint generate '<Figma地址>' --team '<团队ID>' --workspace '<工作区ID>'`,
    chat: `向已有会话提交新需求、回答问题或继续原中断轮次。
用法：pixelprint chat <会话ID> <需求或回答> [--no-watch] [--request-id <ID>]
      pixelprint chat <会话ID> --resume [--no-watch] [--request-id <ID>]

  <会话ID>        来自generate、sessions输出或网页/sessions/后的标识。
  <需求或回答>    正在等待回答时提交当前问题的答案，否则作为新需求。
  --resume        继续原中断轮次，不接受新需求文字；是否可恢复由平台校验。
  --no-watch      请求提交成功后立即返回，默认持续查看本轮进度。
  --request-id    幂等请求标识，默认生成UUID；不确定提交结果时可用原ID和原内容重试。
查看进度本身不会发送“继续”，请使用progress；不同需求应使用不同请求ID。
示例：pixelprint chat '<会话ID>' '把按钮改为蓝色，保留交互'
      pixelprint chat '<会话ID>' --resume`,
    progress: `只读查看已有会话历史和当前状态，不创建新轮次。
用法：pixelprint progress <会话ID> [--watch] [--after <序号>]

  --watch         持续订阅，适合重开终端后重新连接；省略时查询后返回。
  --after <序号>  只读取该序号后的事件，整数0～4294967295，默认0。
  --verbose       查看每条可读文件、阶段和工具事件。
  --json          逐行JSON事件，保留seq，供脚本消费。
断线从已接收游标补读并去重；错误和待回答提示始终保留。
“本次查看用时”是本机等待时间，不是任务总耗时。
示例：pixelprint progress '<会话ID>' --watch --after 120`,
    pull: `下载已有会话的固定版本源码到本机新目录。
用法：pixelprint pull <会话ID> --out <新目录> [--version <版本ID>] [--request-id <ID>]

  --out <新目录>     必填，本机相对或绝对路径；已存在的目录会被拒绝。
  --version <版本ID> 可选的平台源码版本ID，不是npm包版本号。
                     省略时冻结当前文件修订、等待打包，然后下载ZIP并解压。
  --request-id <ID>  创建冻结版本时的幂等标识，默认UUID；指定--version时不使用。
不会在本机执行生成代码；下载验证路径、文件类型和解压体积。
示例：pixelprint pull '<会话ID>' --out ./generated-home-v2
      pixelprint pull '<会话ID>' --version '<版本ID>' --out ./saved-version`,
  };
  if (command === "credentials") pages.credentials = credentialHelp(subcommand);
  if (["team", "teams", "workspaces"].includes(command))
    pages[command] = organizationHelp(command, subcommand);
  if (command) {
    if (!Object.hasOwn(pages, command))
      throw new Error("未知命令，请运行 pixelprint --help");
    return `${pages[command]}\n\n${common}`;
  }
  return `PixelPrint 开源平台远程 D2C CLI（Node.js 24+）
用法：pixelprint <命令> [参数] [选项]

命令：
  login       浏览器登录授权；--no-open可手动打开链接。
  logout      清除所选平台的本机登录授权，任务继续。
  update [--check]  更新npm全局CLI；--check只检查版本。
  sessions [--active | --all]  列出有权限的会话和在线地址，默认进行中。
  team list | create  列出可用团队或创建团队，亦可用 teams。
  workspaces list | create  查询或创建个人、团队工作区。
  credentials 配置或查询自己的模型连接与Figma凭据。
  generate    从Figma创建生成会话，显示在线地址；--out在成功后下载源码。
  chat        提交新需求、回答问题；--resume继续原中断轮次。
  progress    只读查看会话进度；--watch持续查看，断开后可重新连接。
  pull        下载固定版本源码到新的本地目录。

  --version   显示当前CLI版本，无需登录。

参数可选值、默认值与示例：pixelprint <命令> --help
例如：pixelprint generate --help；pixelprint credentials model --help

${common}`;
}

/** 社区凭据通过隐藏输入或显式stdin提交平台，帮助示例不包含实际密钥。 */
function credentialHelp(kind) {
  const pages = {
    status: `查询本人模型与Figma配置状态，不返回密钥。
用法：pixelprint credentials status
显示是否已配置、凭据ID，以及可公开的模型地址和名称。`,
    model: `配置当前用户自己的模型接口。
用法：pixelprint credentials model --base-url <地址> --model <名称> [--token-stdin]

  --base-url <地址> 必填，HTTP(S)模型接口根地址，例如https://model.example/v1。
                    地址不能包含账号、查询参数或片段。
  --model <名称>   必填，模型名称，1～200字符；模型需要支持工具调用。
  --token-stdin    从标准输入读取API Key；省略时终端隐藏输入。
密钥提交当前平台加密保存，CLI不落盘、不回显；密钥不是命令参数。
示例：pixelprint credentials model --base-url https://model.example/v1 --model your-model
      pixelprint credentials model --base-url https://model.example/v1 --model your-model --token-stdin < /private/path/model-key`,
    figma: `配置当前用户自己的Figma Token。
用法：pixelprint credentials figma [--token-stdin]

  --token-stdin 从标准输入读取Token；省略时终端隐藏输入。
Token需要读取所用设计稿及渲染图片的权限；不能通过--credential传入Token。
密钥提交当前平台加密保存，CLI不落盘、不回显。
示例：pixelprint credentials figma
      pixelprint credentials figma --token-stdin < /private/path/figma-token`,
  };
  if (kind) {
    if (!Object.hasOwn(pages, kind))
      throw new Error("credentials 支持 status、model、figma");
    return pages[kind];
  }
  return `管理当前账号的模型和Figma凭据（需先login）。
用法：pixelprint credentials <status|model|figma> [选项]

  status  查询本人配置状态，不返回密钥。
  model   设置本人模型地址、模型名及API Key。
  figma   设置本人Figma Token。
查看详细参数：pixelprint credentials model --help
密钥只使用隐藏输入或显式--token-stdin；生成不借用他人凭据。`;
}

/** 离线展示组织命令及子命令示例。 */
function organizationHelp(command, action) {
  const teams = command !== "workspaces";
  const label = teams ? "团队" : "工作区";
  const list = `用法：pixelprint ${command} list${teams ? "" : " [--personal | --team <团队ID>]"} [--page <页码>] [--page-size <数量>]
省略list也可查询。--page 为1～1000000，默认1。--page-size 为1～100，默认20。
${teams ? "列出当前账号可用的团队和公共空间，使用团队ID选择归属。" : "默认列出全部可访问工作区。--personal 仅查个人，--team 仅查指定团队，二者互斥。只有 ready 工作区可用于生成。"}
示例：pixelprint ${command} list${teams ? "" : " --team '<团队ID>'"} --page 2 --page-size 20`;
  const create = `用法：pixelprint ${command} create <名称>${teams ? "" : " [--personal | --team <团队ID>]"}
名称为1～200字符，也可用--name <名称>指定。只能提供一个名称。
${teams ? "创建后输出团队ID，供workspaces和generate使用。" : "默认创建个人工作区。--team 在指定团队中创建，与--personal互斥。创建工作区不会开始生成。"}
示例：pixelprint ${command} create ${teams ? "'设计组'" : "'首页' --team '<团队ID>'"}`;
  if (action === "create") return create;
  if (action === "list") return list;
  if (action) throw new Error(`${command} 支持 list、create`);
  return `查询或创建${label}，无需配置模型或Figma。\n${list}\n\n${create}`;
}
