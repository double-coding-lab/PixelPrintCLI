<p align="center"><img src="assets/pixelprint-mark.svg" width="64" height="64" alt="PixelPrint Logo"></p>

# PixelPrint Community CLI

从本机终端连接 [PixelPrint 在线平台](https://pp.lantao.work/) 或自行部署的开源服务，完成登录、个人凭据配置、设计稿生成、续聊、进度查看和源码下载。任务在服务器运行，本机仅需 Node.js 24+。

源码位于[独立仓库 PixelPrintCLI](https://github.com/double-coding-lab/PixelPrintCLI)，npm 包名为 `@double-coding/pixelprint-cli`，提供 `pixelprint` 命令。

## 安装

```bash
npm install --global @double-coding/pixelprint-cli
pixelprint --version
pixelprint --help
```

## 默认工作区

生成任务默认复用个人区与生成目标对应的 CLI 工作区（首次自动创建）。创建者可在平台将它转入已加入的团队，也可转回个人。转入团队后，下一次默认生成会复用或新建个人工作区。CLI 工作区不可删除，其中的会话仍可按权限删除。重命名不影响复用。`--workspace` 或 `--new-workspace` 可显式覆盖默认选择。

提交前会检查本人的模型与Figma凭据，未配置时提前提示；不会借用其他成员凭据。此能力需要服务端部署配套接口。

## 登录和个人配置

```bash
pixelprint login
# 自行部署时选择服务地址；无桌面终端可添加 --no-open
pixelprint login --server https://your-pixelprint.example --no-open

pixelprint credentials model --base-url https://your-model.example/v1 --model your-model
pixelprint credentials figma
pixelprint credentials status
```

登录会在浏览器打开同一平台的授权页，可选择部署方启用的 GitHub、本地账号或访客入口，确认当前账号后授权 CLI。`--no-open` 输出链接，由用户复制到浏览器。确认登录的是要使用的账号；不是直接把 GitHub Token 填进 CLI。

两条凭据配置命令会**隐藏输入密钥**。也可在网页中保存后直接复用，无需重复配置。模型需支持工具调用；Figma Token 需有设计稿的读取与图片渲染权限。

| 凭据         | 用途                       | 保存位置                         |
| ------------ | -------------------------- | -------------------------------- |
| CLI 登录授权 | 以当前平台账号访问 API     | 本机私有配置，按平台来源隔离     |
| 模型 API Key | 用户自己的模型调用         | 平台加密保存，CLI 不落盘、不回显 |
| Figma Token  | 用户自己的设计稿读取和切图 | 平台加密保存，CLI 不落盘、不回显 |

GitHub 和访客用户必须配置自己的模型连接。CLI 不使用平台模型或其他成员的 Key。访客授权不会延长原临时身份期限；需要长期保留数据建议用 GitHub 或本地账号。授权到期后重新登录，同一账号可访问原有数据。

非交互环境使用显式标准输入，不提供命令行密钥参数：

```bash
pixelprint credentials model --base-url https://your-model.example/v1 --model your-model \
  --token-stdin < /private/path/model-token
pixelprint credentials figma --token-stdin < /private/path/figma-token
```

密钥文件请限制读取权限。不要把真实 Token 写在命令、脚本日志或仓库中。

## 选择团队和工作区

登录后可直接查询或创建团队和工作区，无需配置模型或 Figma。用列表或创建结果中的 ID 选择目标。CLI 不保存上次选择，切换账号或平台后请重新查询。

```bash
pixelprint team list
pixelprint team create '设计组'
pixelprint workspaces list --personal
pixelprint workspaces list --team '<团队ID>' --page 1 --page-size 20
pixelprint workspaces create '个人项目'
pixelprint workspaces create '首页' --team '<团队ID>'
```

`team` 也可写成 `teams`。省略 `list` 默认查询第一页，每页 20 项。`workspaces list` 默认查询全部可访问工作区，`--personal` 和 `--team` 互斥。创建时名称为 1～200 字符，也可以通过 `--name` 传入。未指定团队时，新工作区归个人。

生成时，`--team` 必须搭配以下两种选择之一。已有工作区必须属于指定团队。CLI 会在提交会话前检查工作区归属和资源状态。使用 `--team` 时，平台在创建会话的事务内再次校验归属和权限，请先升级至支持此参数的服务端。

```bash
pixelprint generate '<Figma地址>' --team '<团队ID>' --workspace '<工作区ID>'
pixelprint generate '<Figma地址>' --team '<团队ID>' --new-workspace '活动页'
```

## 生成、续聊和下载

```bash
pixelprint generate 'https://www.figma.com/design/FILE_KEY/demo?node-id=1-2' \
  --target h5 --prompt '实现按钮点击切换' --out ./generated-home

pixelprint generate '<Figma地址>' --workspace '<工作区ID>' --target rn --no-watch
pixelprint chat '<会话ID>' '把按钮改为蓝色并保留交互'
pixelprint chat '<会话ID>' --resume
pixelprint progress '<会话ID>' --watch
pixelprint pull '<会话ID>' --out ./generated-source
```

默认复用个人区与生成目标对应的 **CLI 工作区**；指定工作区时沿平台权限校验。生成前检查本人模型及 Figma 凭据，首条需求和生成任务原子入队，避免重复生成。`--prompt` 是功能或交互的补充要求；`--out` 是成功后的本机源码目录，必须不存在。

`chat` 遇到平台正在提问时提交回答，否则发送新需求；`--resume` 继续原中断轮次，不接受新需求文字。更新模型配置不替换已绑定会话的原凭据修订，新会话使用新配置；共享会话按平台实际发起人规则处理。

关闭终端、Ctrl+C 或客户端超时只停止本机等待，后台任务继续。再次执行 `progress --watch` 可补读进度；源码下载会创建冻结版本，指定 `--version` 可复用已有版本。下载校验 ZIP 路径、文件类型和解压体积，拒绝覆盖已有目录。

## 查找会话

```bash
pixelprint sessions                       # 默认进行中
pixelprint sessions --active              # 显式查询进行中
pixelprint sessions --all                 # 所有工作区、全部状态
pixelprint sessions --all --page 2 --page-size 20
```

默认显示所有有权访问工作区中排队、生成中、等待回答和停止中的会话。`--all` 包含已完成、失败、中断和空闲等全部状态；与 `--active` 互斥。列表包含名称、工作区、会话 ID、最近活动时间和在线地址，按页查询。

`generate` 创建会话后立即分行显示在线地址和重连命令，不必等生成结束，`--no-watch` 同样会输出。例如：

```text
PixelPrint · H5 · 活动首页
会话 ID：<会话ID>
在线查看：
https://pp.lantao.work/workbench/<工作区ID>/sessions/<会话ID>
重新连接：pixelprint progress <会话ID> --watch
```

使用自建平台时，链接会使用本次 `--server` 或当前登录平台。完整地址便于终端识别为可点击链接，具体点击方式由终端设置决定；访问权限仍由平台校验。

## 查看会话聊天过程

```bash
pixelprint progress '<会话ID>' --verbose          # 读取已有聊天、工具和执行过程
pixelprint progress '<会话ID>' --verbose --watch  # 持续跟随新进展
pixelprint progress '<会话ID>' --after 100         # 从指定事件序号后读取
```

`progress` 默认从头补读会话的公开时间线；普通模式汇总常规读写，`--verbose` 展示每条已支持的工具与阶段事件。需要完整子 Agent 记录和截图时，打开列表中的在线地址，在网页中展开处理过程。

## 进度展示

默认使用中文阶段和状态，合并重复阶段，按平台实际切图数量显示进展，批量汇总文件更新和常规文件读写。错误、反馈、排查编号及待回答问题始终保留；文件更新次数不是唯一文件数量。

```bash
pixelprint progress '<会话ID>' --watch --verbose
pixelprint progress '<会话ID>' --watch --json
```

`--verbose` 逐项展示可读事件；`--json` 不做展示合并，每条事件保留 seq、类型和可读正文，并补充安全的阶段、计数及诊断字段，不展开工具参数和源码正文。仅交互终端使用颜色，设置 `NO_COLOR` 可关闭。显示的“本次查看用时”是客户端等待时间，不是服务端任务总耗时。关闭终端只停止本机等待。

## 命令帮助

`pixelprint --help` 查看命令用途和通用参数；`pixelprint <命令> --help` 查看该命令的参数含义、默认值、限制和示例。帮助无需登录，也不会提交任务。

```bash
pixelprint team --help
pixelprint workspaces create --help
pixelprint generate --help
pixelprint sessions --help
pixelprint chat --help
pixelprint pull --help
pixelprint credentials model --help
```

## 参数

| 命令                                             | 参数及值                                                                                                                                                                                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `login`                                          | `--no-open` 不自动打开浏览器；授权默认等待5分钟                                                                                                                                                                                     |
| `credentials status`                             | 查询本人模型和Figma配置状态，不返回密钥                                                                                                                                                                                             |
| `credentials model`                              | 必填 `--base-url` HTTP(S)接口根地址、`--model` 模型名；可选 `--token-stdin`                                                                                                                                                         |
| `credentials figma`                              | 可选 `--token-stdin`，否则隐藏输入                                                                                                                                                                                                  |
| `sessions`                                       | `--active` 默认进行中；`--all` 全部状态，二者互斥；`--page` 1～1000000，默认1；`--page-size` 1～50，默认20                                                                                                                          |
| `team list`、`workspaces list`                   | `--page` 1～1000000，`--page-size` 1～100。工作区可用 `--personal` 或 `--team ID` 筛选                                                                                                                                              |
| `team create <名称>`、`workspaces create <名称>` | 工作区可选 `--team ID`，默认个人                                                                                                                                                                                                    |
| `generate <Figma地址>`                           | `--team ID` 指定团队，需同时选择或新建工作区。`--target h5\|rn`，默认h5；`--workspace ID` 与 `--new-workspace 名称` 互斥；`--name` 会话名；`--credential` 本人Figma凭据ID；`--prompt` 补充需求；`--out` 新目录；`--no-watch` 只提交 |
| `chat <会话ID> [内容]`                           | `--resume` 恢复中断轮次；`--no-watch` 只提交；`--request-id` 幂等请求ID                                                                                                                                                             |
| `progress <会话ID>`                              | `--watch` 持续查看；`--after` 非负事件序号，默认0                                                                                                                                                                                   |
| `pull <会话ID>`                                  | 必填 `--out` 新目录；`--version` 已有冻结版本ID                                                                                                                                                                                     |
| `logout`                                         | 删除所选平台本机授权，不停止任务或撤销其他客户端                                                                                                                                                                                    |
| `--version`                                      | 直接查看当前安装的CLI版本，无需登录                                                                                                                                                                                                 |
| 所有命令                                         | `--server` 平台根地址；`--json` 输出NDJSON；`--verbose` 逐项进度；`--timeout` 1～86400秒，业务等待默认10800秒；`--help`                                                                                                             |

`generate --no-watch` 与 `--out` 互斥。平台地址使用 HTTPS，本机开发允许回环 HTTP。接口和下载不会跨源转发授权，不自动重发写请求。

配置默认位于 `~/.config/pixelprint-community/config.json`，目录权限700、文件600。支持 `XDG_CONFIG_HOME` 和 `PIXELPRINT_CONFIG_DIR`。`PIXELPRINT_SERVER` 可指定服务；`PIXELPRINT_TOKEN` 仅用于已有的有效 CLI 授权或管理员分配的本地账号 API Token，不是模型 Key 或 Figma Token，不会自动写入本地文件。

退出码：0成功或提交成功；1失败；2需要回答平台问题；130退出本机等待。

## 维护与发布

日常提交由独立CI运行测试、打包与独立安装验证；版本标签触发GitHub Release并附带安装包和SHA256校验和。版本标签同时触发 npm 发布，普通提交不发布。

完整版本管理、流水线及npm配置见[发布管理](docs/发布管理.md)。CLI不依赖服务仓源码；服务端需发布配套授权API，使用既有Redis，无需新表或OAuth App。

登录提示授权地址无效时，确认`--server`与部署配置`server.publicUrl`的来源一致；服务端源码与部署说明见[PixelPrintService](https://github.com/double-coding-lab/PixelPrintService)。

维护知识见[社区 CLI 知识索引](.Knowledge/index.md)，记录活动会话接口、终端展示与个人凭据边界。

## CLI 工作区按目标区分

h5 → WEB CLI 工作区、rn → RN CLI 工作区。首次使用对应目标时创建，后续复用；改名不影响复用。已有旧 CLI 工作区和会话保留，旧客户端省略 target 仍复用旧工作区。显式 `--workspace`、`--new-workspace` 可覆盖默认选择。先升级全部配套服务实例，再更新 CLI；服务端回滚也需保留目标协议。CLI 创建会话前核对 cliTarget，旧服务端未返回或目标不符会中止并提示升级。无需数据库迁移。
