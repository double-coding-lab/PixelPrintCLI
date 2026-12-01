# 更新记录

## 1.0.2

- 新增 `sessions --all` 查询所有有权工作区中的全部状态会话，默认仍为 `--active`。
- 新增分命令帮助，说明参数、默认值和示例；补充聊天过程查看方式。

- 新增 `sessions --active`，分页显示有权限的进行中会话及在线地址。
- 生成会话后突出显示网页链接、会话 ID 和重新连接命令。
- 优化中文进度，汇总重复阶段和文件更新，保留错误、待答问题及逐项详细与 JSON 模式。
- 补充社区版 CLI 知识库和命令使用说明。

## 1.0.1

- 精简安装说明，直接使用 npm 安装，移除源码安装与自动更新介绍。
- 通过 GitHub Actions 验证 npm 可信发布。

## 1.0.0

- npm包使用现有组织 `@double-coding/pixelprint-cli`，GitHub仓库保持 `double-coding-lab/PixelPrintCLI`。

- 默认生成复用个人CLI工作区，支持显式指定其他工作区；默认工作区不可删除，其中会话可按权限删除。
- 保留本人模型和Figma凭据预检，适配服务端个人设计稿会话自动补选本人Figma凭据。

- 新增 `pixelprint update` 与 `pixelprint update --check`，无需平台登录即可更新或查询版本。
- npm全局安装在交互命令成功后每天检查并自动更新，支持 `--no-update` 和 `PIXELPRINT_AUTO_UPDATE=0` 禁用。
- 更新使用公开包名、独立私有缓存和并发锁，失败不影响任务结果；JSON、CI、源码和本地安装自动跳过。
- 保留社区登录、个人模型与Figma凭据、生成、续聊、进度和源码下载能力。

## 0.1.0

- 从 PixelPrintService 的 `packages/cli` 迁出，保留社区登录、个人模型与 Figma 凭据配置、生成、续聊、进度和源码下载。
- CLI 使用独立仓库、测试、安装验证及版本发布流水线。
