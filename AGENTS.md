# PixelPrint CLI

这是独立的社区版 Node.js CLI，不包含服务端、浏览器页面或部署凭据。

- 本地验证：`npm ci`、`npm run check`、`npm run pack:check`。
- `bin/` 是命令入口，`lib/` 是客户端实现，`test/` 使用回环HTTP与临时目录。
- 不引入公司私有包、域名或身份SDK。平台登录与个人凭据通过已有服务API验证，不能在客户端声明用户身份。
- 密钥只通过隐藏输入或显式标准输入，禁止写进argv、日志或仓库。登录配置按站点隔离并检查目录/文件权限。
- 发布需同步package.json、package-lock.json、CHANGELOG.md，版本标签与包版本一致；见docs/发布管理.md。
- 不在开发验证中调用真实付费模型、Figma或npm发布。保持CI与Release互相独立，普通提交不能发布包。
