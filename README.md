# PixelPrint Community CLI

从本机终端连接 [PixelPrint 在线平台](https://pp.lantao.work/) 或自行部署的开源服务，完成登录、个人凭据配置、设计稿生成、续聊、进度查看和源码下载。任务在服务器运行，本机仅需 Node.js 24+。

源码位于[独立仓库 PixelPrintCLI](https://github.com/double-coding-lab/PixelPrintCLI)，npm 包名为 `@double-coding/pixelprint-cli`，提供 `pixelprint` 命令。

## 从源码安装

```bash
git clone https://github.com/double-coding-lab/PixelPrintCLI.git
cd PixelPrintCLI
npm ci
npm run check
npm install --global .
pixelprint --version
pixelprint --help
```

维护者发布 npm 包后可使用 `npm install --global @double-coding/pixelprint-cli`。发布状态以 npm 和 GitHub Release 为准。

## 默认工作区

生成任务默认复用个人区的「CLI 工作区」（首次自动创建）。该工作区不可删除、不能转为团队工作区，其中的会话仍可删除。重命名后继续复用，`--workspace` 或 `--new-workspace` 可显式覆盖默认选择。

提交前会检查本人的模型与Figma凭据，未配置时提前提示；不会借用其他成员凭据。此能力需要服务端部署配套接口。

## 自动更新

npm 全局安装后，交互终端命令成功结束时每天最多检查一次稳定版，发现新版后自动更新，下次运行生效。更新失败不会改变本次任务结果；JSON、CI、源码、本地项目和链接安装默认跳过自动更新。

```bash
pixelprint update --check   # 只检查版本，无需登录
pixelprint update           # 立即更新npm全局安装
pixelprint progress '<会话ID>' --no-update  # 本次跳过
export PIXELPRINT_AUTO_UPDATE=0            # 持续禁用自动更新
```

使用本人 npm 仓库配置，只更新 `@double-coding/pixelprint-cli`，不会修改平台登录配置、模型或 Figma 凭据、已下载的代码。查询子进程各最多等待5秒，安装最多60秒；并发调用只允许一个更新进程。手动 `update` 可绕过每日缓存。新版须先发布到 npm，旧版首次需要手动升级；通过源码、npx或链接安装的版本使用原安装方式更新。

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

| 凭据 | 用途 | 保存位置 |
| --- | --- | --- |
| CLI 登录授权 | 以当前平台账号访问 API | 本机私有配置，按平台来源隔离 |
| 模型 API Key | 用户自己的模型调用 | 平台加密保存，CLI 不落盘、不回显 |
| Figma Token | 用户自己的设计稿读取和切图 | 平台加密保存，CLI 不落盘、不回显 |

GitHub 和访客用户必须配置自己的模型连接。CLI 不使用平台模型或其他成员的 Key。访客授权不会延长原临时身份期限；需要长期保留数据建议用 GitHub 或本地账号。授权到期后重新登录，同一账号可访问原有数据。

非交互环境使用显式标准输入，不提供命令行密钥参数：

```bash
pixelprint credentials model --base-url https://your-model.example/v1 --model your-model \
  --token-stdin < /private/path/model-token
pixelprint credentials figma --token-stdin < /private/path/figma-token
```

密钥文件请限制读取权限。不要把真实 Token 写在命令、脚本日志或仓库中。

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

默认创建**个人工作区**；指定工作区时沿平台权限校验。生成前检查本人模型及 Figma 凭据，首条需求和生成任务原子入队，避免重复生成。`--prompt` 是功能或交互的补充要求；`--out` 是成功后的本机源码目录，必须不存在。

`chat` 遇到平台正在提问时提交回答，否则发送新需求；`--resume` 继续原中断轮次，不接受新需求文字。更新模型配置不替换已绑定会话的原凭据修订，新会话使用新配置；共享会话按平台实际发起人规则处理。

关闭终端、Ctrl+C 或客户端超时只停止本机等待，后台任务继续。再次执行 `progress --watch` 可补读进度；源码下载会创建冻结版本，指定 `--version` 可复用已有版本。下载校验 ZIP 路径、文件类型和解压体积，拒绝覆盖已有目录。

## 参数

| 命令 | 参数及值 |
| --- | --- |
| `login` | `--no-open` 不自动打开浏览器；授权默认等待5分钟 |
| `credentials status` | 查询本人模型和Figma配置状态，不返回密钥 |
| `credentials model` | 必填 `--base-url` HTTP(S)接口根地址、`--model` 模型名；可选 `--token-stdin` |
| `credentials figma` | 可选 `--token-stdin`，否则隐藏输入 |
| `generate <Figma地址>` | `--target h5\|rn`，默认h5；`--workspace ID` 与 `--new-workspace 名称` 互斥；`--name` 会话名；`--credential` 本人Figma凭据ID；`--prompt` 补充需求；`--out` 新目录；`--no-watch` 只提交 |
| `chat <会话ID> [内容]` | `--resume` 恢复中断轮次；`--no-watch` 只提交；`--request-id` 幂等请求ID |
| `progress <会话ID>` | `--watch` 持续查看；`--after` 非负事件序号，默认0 |
| `pull <会话ID>` | 必填 `--out` 新目录；`--version` 已有冻结版本ID |
| `logout` | 删除所选平台本机授权，不停止任务或撤销其他客户端 |
| `--version` | 直接查看当前安装的CLI版本，无需登录 |
| 所有命令 | `--server` 平台根地址；`--json` 输出NDJSON；`--timeout` 1～86400秒，业务等待默认10800秒；`--help` |

`generate --no-watch` 与 `--out` 互斥。平台地址使用 HTTPS，本机开发允许回环 HTTP。接口和下载不会跨源转发授权，不自动重发写请求。

配置默认位于 `~/.config/pixelprint-community/config.json`，目录权限700、文件600。支持 `XDG_CONFIG_HOME` 和 `PIXELPRINT_CONFIG_DIR`。`PIXELPRINT_SERVER` 可指定服务；`PIXELPRINT_TOKEN` 仅用于已有的有效 CLI 授权或管理员分配的本地账号 API Token，不是模型 Key 或 Figma Token，不会自动写入本地文件。

退出码：0成功或提交成功；1失败；2需要回答平台问题；130退出本机等待。

## 维护与发布

日常提交由独立CI运行测试、打包与独立安装验证；版本标签触发GitHub Release并附带安装包和SHA256校验和。npm自动发布按仓库设置单独启用，普通提交不发布。

完整版本管理、流水线及npm配置见[发布管理](docs/发布管理.md)。CLI不依赖服务仓源码；服务端需发布配套授权API，使用既有Redis，无需新表或OAuth App。

登录提示授权地址无效时，确认`--server`与部署配置`server.publicUrl`的来源一致；服务端源码与部署说明见[PixelPrintService](https://github.com/double-coding-lab/PixelPrintService)。
