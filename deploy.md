# 部署指南 — 视频数据抓取助手（飞书多维表格插件）

## 前置要求

飞书插件**必须使用 HTTPS**。你需要一个**公网域名 + SSL 证书**。

推荐方案（由简到繁）：

| 方案 | 难度 | 适合场景 |
|------|------|---------|
| **Railway / Render** | ⭐ 最简单 | 快速部署、免费额度测试 |
| **VPS + Docker + Nginx** | ⭐⭐ | 长期运行、完全掌控 |
| **阿里云/腾讯云 ECS** | ⭐⭐⭐ | 国内部署、低延迟 |

---

## 方案一：Railway 部署（推荐入门）

1. 注册 [Railway](https://railway.app) 账号
2. 在 GitHub 上传项目代码
3. Railway 连接 GitHub 仓库，自动检测 package.json
4. 添加环境变量 PORT=3000
5. 部署后获得 https://xxx.up.railway.app 域名
6. 在 plugin.json 中将 domain 改为 Railway 提供的域名

---

## 方案二：Docker 部署（推荐生产）

### 1. 服务器准备

`ash
# 安装 Docker（以 Ubuntu 为例）
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker 
`

### 2. 构建 & 运行

`ash
# 在项目目录下
docker build -t feishu-video-crawler .

# 运行
docker run -d -p 3000:3000 --restart=always --name feishu-plugin feishu-video-crawler

# 查看日志
docker logs -f feishu-plugin
`

### 3. 配置 Nginx 反向代理（HTTPS）

`
ginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate     /etc/ssl/certs/your-cert.pem;
    ssl_certificate_key /etc/ssl/private/your-key.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host System.Management.Automation.Internal.Host.InternalHost;
        proxy_set_header X-Real-IP ;
        proxy_set_header X-Forwarded-For ;
        proxy_set_header X-Forwarded-Proto ;
    }
}
`

### 4. 获取免费 SSL 证书

`ash
# 使用 Certbot / acme.sh
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
`

---

## 方案三：PM2 进程管理（轻量部署）

`ash
# 服务器上安装 Node.js 18+
# 安装依赖
npm ci --omit=dev
npx playwright install chromium
npx playwright install-deps chromium

# 安装 PM2
npm install -g pm2

# 启动
pm2 start ecosystem.config.js
pm2 save
pm2 startup   # 设置开机自启

# 查看状态
pm2 status
pm2 logs feishu-video-crawler
`

同样需要配置 Nginx + SSL 做 HTTPS 代理。

---

## 飞书开发者后台配置

部署完成后，还需要在飞书开放平台配置：

1. 打开 [飞书开发者后台](https://open.feishu.cn/app)
2. 创建「多维表格插件」
3. 填写插件信息，上传 plugin.json
4. **将 domain 改为你的 HTTPS 域名**（如 https://api.your-domain.com）
5. 提交审核 → 审核通过 → 安装到飞书工作台
6. 在多维表格中打开插件即可使用

---

## 验证部署

`ash
# 健康检查
curl https://your-domain.com/api/health

# 测试抓取
curl "https://your-domain.com/api/fetch?url=https://v.douyin.com/mTw-x402Mmk/"
`

---

## 常见问题

**Q: 抓取失败 / 超时**
A: Playwright 需要较大内存（建议 ≥ 1GB），确保服务器配置充足。Docker 部署时已包含 Chromium 依赖。

**Q: 写入多维表格时提示权限不足**
A: 检查 plugin.json 中 permissions 是否包含 ase:table:read/write 等权限。

**Q: 飞书插件加载空白**
A: 检查浏览器控制台是否有 CORS 错误，确认 domain 配置正确且为 HTTPS。
