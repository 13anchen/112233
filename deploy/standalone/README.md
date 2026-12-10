# HydroLab：DeepSeek独立部署版

这是完整水文模拟网页的独立服务版本，网页运行和DeepSeek请求均不经过ChatGPT或`chatgpt.site`。独立网址为 https://hydrolab-deepseek-13anchen.onrender.com 。本次三维地图与连续工作区修改已在本机完成，是否同步公网请以本次交付记录为准。

五个栏目连续显示：数据管理、模型率定和验证、模型结果、分析报告、试验记录。指定时段模拟由右侧DeepSeek调用工具完成，结果与报告统一展示。原有新安江、HBV、HYMOD和GR4H，以及空间NPZ/Shapefile、场次导入、联合率定、指标与报告均保留。

## 先在电脑检查运行版

1. 安装Node.js 24。
2. 在“运行版”文件夹双击`启动独立预览.cmd`，或运行`node server/start-local.mjs`。
3. 打开`http://127.0.0.1:8080`。这一步是本机预览，不是能分享给别人的公网链接。
4. 在“DeepSeek设置”中填写自己的API密钥。密钥通过本服务转发给DeepSeek，不写进网页代码。

“运行版”已包含前端构建文件；运行服务器不需要安装npm依赖。每次重启本机预览都会更换会话加密密钥，需要重新配置浏览器中的DeepSeek连接。

## 使用源码构建

```text
pnpm install --frozen-lockfile
pnpm run build:standalone
node server/start-local.mjs
```

## Render托管配置

源码根目录的`Dockerfile`和`render.yaml`可用于Render或其他Docker托管服务。Render需要从可访问的代码仓库或镜像部署，须在自己的账号中连接相应代码来源。本地ZIP不会自动成为公开网址。

- 服务类型：Web Service / Docker。
- 健康检查：`/healthz`。
- 端口：读取托管平台提供的`PORT`，绑定`0.0.0.0`。
- `LLM_SESSION_SECRET`：至少32字符的随机值，配置示例由Render自动生成。它是会话加密密钥，不是DeepSeek密钥。
- `PUBLIC_ORIGIN`：实际公开的HTTPS网址，不带路径。Render默认网址可自动从`RENDER_EXTERNAL_URL`读取；绑定自己的域名后，按正式域名设置`PUBLIC_ORIGIN`。
- `DEEPSEEK_MODEL`：默认`deepseek-flash`，可在网页设置中改为账户实际可用模型。
- 不要把站点所有者的`DEEPSEEK_API_KEY`配置成访客共享密钥。本独立服务只使用当前浏览器的加密会话密钥，不读取`.env.local`。

`render.yaml`使用免费计划作为初次试运行配置。Render免费服务闲置后会休眠，重新启动需要等待，不等同于持续在线的生产托管。是否改用付费实例或其他平台，应在实际部署时确认。

官方说明：

- https://render.com/docs/web-services
- https://render.com/docs/free
- https://render.com/docs/blueprint-spec

## 在其他Node.js服务器部署

构建完成后，设置以下环境变量再运行`node server/standalone.mjs`：

```text
NODE_ENV=production
PUBLIC_ORIGIN=https://你的正式域名
LLM_SESSION_SECRET=你生成的至少32字符随机值
HOST=0.0.0.0
PORT=8080
```

通过HTTPS反向代理或托管平台接入。移动端和电脑客户端只需要浏览器；服务器端负责运行Node.js。

## 数据与密钥

空间与时序数据在浏览器内解析，水文模型与优化器在浏览器中运行。向DeepSeek生成报告时，仅发送报告所需摘要证据。每位访客的DeepSeek设置保存为HttpOnly加密会话，最长8小时；不修改其他访客的设置。试验摘要保存在各自浏览器。

页面内未导出的数据和结果仍不会自动保存到服务器，刷新前请导出所需结果。配置和API密钥没有包含在交付包中。DeepSeek的额度与网页托管是两项独立条件。

## 迁移前副本

豆包适配前副本已单独保存在桌面的`水文智能体_豆包适配前备份_20261208_234748`及同名ZIP中。此独立版以该版本为基础新增独立服务器和部署文件，保留原有计算流程。
