# Render 迁移检查记录

检查日期：2026-12-09（北京时间）。此记录说明部署准备情况，不表示已在Render发布。

## 已通过

- 49项自动测试通过，包括水文模型、联合率定隔离、时序及空间导入、独立服务、加密会话、来源校验和报告接口。
- `render.yaml`通过Render当前公开JSON Schema校验。Schema地址：<https://render.com/schema/render.yaml.json>。
- Web Service / Docker / `free` / `singapore`，健康检查为`/healthz`。
- `NODE_ENV=production`，会话密钥由Render的`generateValue`生成；不配置访客共享的DeepSeek API密钥。
- 生产服务器读取`PORT`并监听`0.0.0.0`，网址优先取显式`PUBLIC_ORIGIN`，否则使用Render提供的`RENDER_EXTERNAL_URL`。
- 新增生产模式测试：Render在HTTP内部转发下仍使用正式HTTPS网址校验来源；设置Secure、HttpOnly、SameSite会话Cookie。自定义域名覆盖默认Render网址的场景也通过测试。
- Docker使用多阶段构建及非root运行用户；`.dockerignore`排除本机密钥、依赖缓存及Git目录。
- 现有独立运行版已使用真实NPZ及27场洪水进行桌面和手机视口测试；主流程及结果切换通过。

## 待完成

1. **验证Render操作连接及工作区。** 用户已报告插件已启用并连接，但当前聊天未加载可调用的Render管理工具，因而尚未读取任何真实工作区、服务或账单信息。不能据此认定用户账号连接失败。
2. **提供Render能读取的源码仓库。** 本地项目尚未配置Git远程地址；GitHub连接本次未返回可访问仓库。准备使用GitHub、GitLab或Bitbucket私有仓库，随后授权Render访问即可。不得将个人数据或`.env.local`上传。
3. **实际镜像构建与平台校验。** 本机无Docker引擎、无Render CLI；已完成官方Schema校验，但未执行Docker构建或Render CLI/API的平台校验。
4. **云端部署。** 尚未创建Render服务，也没有新的`onrender.com`网址。部署后还需检验健康状态、手机微信与电脑真实网络可达性。
5. **实际DeepSeek返回。** 报告接口和错误处理已测试；可用API额度仍是获得真实大模型文字的前提，不能把协议测试当作真实报告。

## 后续部署时的具体配置

- 账号工作区：待读取并确认。
- 代码仓库：待提供。
- 服务：一个公开Web Service，不额外创建数据库、磁盘或后台任务。
- Dockerfile：仓库根目录`Dockerfile`。
- 命令：使用Dockerfile内的`CMD`，无需填另一个启动脚本。
- 健康检查：`/healthz`。
- 密钥：`LLM_SESSION_SECRET`由平台生成；各访客在网页设置中填入自己的DeepSeek密钥。
- 免费实例用于试运行，闲置休眠和额度限制以创建服务时Render当前显示为准；未授权升级付费实例。

官方资料：<https://render.com/docs/docker>、<https://render.com/docs/blueprint-spec>、<https://render.com/docs/environment-variables>。
