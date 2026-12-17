# GitHub Pages 文件上传 + 小游戏排行榜方案（Cloudflare Worker）

本项目部署在 GitHub Pages，没有后端。要让网页上传表情/音频并真正保存，需要借助 Cloudflare Worker 作为中间层，把文件写回 GitHub 仓库。

## 原理

1. 访客在网页输入管理密码，选择表情/音频上传。
2. 前端把文件转成 base64，POST 到 Cloudflare Worker。
3. Worker 校验密码，调用 GitHub Contents API 把文件写入仓库对应目录。
4. 仓库更新后，GitHub Pages 自动重新构建部署，新资源上线。

## 准备工作

### 1. 创建 GitHub Token

1. 打开 GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens**。
2. 点击 **Generate new token**。
3. Token name：例如 `shadowlee-upload`。
4. Expiration：按需选择（建议 90 天或更久）。
5. Repository access：选择 **Only select repositories**，勾选 `lu-91015/shadowlee.github.io`。
6. Permissions → **Repository permissions**：找到 **Contents**，选择 **Read and write**。
7. 点击 Generate token，复制 token（只显示一次）。

### 2. 创建 Cloudflare Worker

1. 打开 [dash.cloudflare.com](https://dash.cloudflare.com)，登录账号。
2. 左侧菜单点击 **Compute** → **Workers & Pages**。
3. 点击 **Create application** → **Create Worker**。
4. 输入 Worker name，例如 `lidousha-upload`。
5. 点击 **Deploy**，然后再点击 **Edit code**。
6. 把 `worker/upload.js` 的内容粘贴进去，替换默认代码。
7. 点击 **Deploy**。

### 3. 设置环境变量

1. 在 Worker 详情页，点击 **Settings** → **Variables and Secrets**。
2. 添加以下变量：
   - `UPLOAD_PASSWORD`：网页管理密码（例如自己设的强密码）。
   - `GITHUB_TOKEN`：刚才复制的 GitHub fine-grained token。
   - `GITHUB_REPO`：仓库名，例如 `lu-91015/shadowlee.github.io`。
3. 点击 **Save**。

### 4. 配置前端

在 `index.markdown` 末尾的内联脚本里，把 Worker 地址填进去：

```html
<script>
  window.SITE_BASE = "{{ '/' | relative_url }}";
  window.UPLOAD_WORKER_URL = "https://lidousha-upload.你的子域.workers.dev";
</script>
```

具体地址在 Worker 详情页可见（Triggers 标签下的 URL）。

## 限制

- GitHub Contents API 单个文件上限约 **1MB**。表情包通常没问题；较长的 MP3 语音可能超过，遇到这种情况会报错，需要改用 Git LFS 或 Git Blob API。
- 上传后 GitHub Pages 重新部署通常需要 **30 秒 ~ 2 分钟**，新资源不会立刻显示。

## 小游戏排行榜（全部小游戏）

所有小游戏的昵称提交与总榜 / 周榜复用同一个 Worker，不需要服务器，也不会触发 GitHub Pages 重新构建。目前支持的游戏 `game` 参数：

| game | 游戏 | 分数含义 |
| --- | --- | --- |
| `merge` | 合成天下 | 本局得分 |
| `slot` | 熊猫老虎机 | 通关 / 结束时的最终得分 |
| `breakout` | 熊猫打砖块 | 本局得分 |
| `flappy` | 李豆沙 Flappy | 穿过的竹子数 |
| `jump` | 熊猫跳一跳 | 本局得分 |
| `number` | 熊猫大胃王 | 最终数字（通关为 22966160） |

### 1. 创建 KV 命名空间

1. 进入 Cloudflare 控制台 → **Storage & Databases** → **KV**。
2. 点击 **Create a namespace**，名称例如 `lidousha-leaderboard`。
3. 回到 Workers & Pages → 你的 Worker → **Settings** → **Bindings**（或 Bindings → Add）。
4. 添加 **KV Namespace** 绑定：
   - Variable name：`LEADERBOARD`
   - KV namespace：选择刚创建的 `lidousha-leaderboard`
5. 保存并重新部署最新版 `worker/upload.js`。

### 2. 接口说明

排行榜接口是公开的（不需要管理密码），前端通过 `assets/js/leaderboard.js` 调用：

| action | 请求字段 | 说明 |
| --- | --- | --- |
| `leaderboard-list` | `game`（见上表）、`scope`（`all` / `week`） | 返回按分数降序的前 50 名 |
| `leaderboard-submit` | `game`、`name`（1～12 字）、`score`（1～100000000）、`extra`（可选，如 `{ label: '普通 · 通关' }`） | 同一昵称只保留最高分，返回当前名次 |

数据保存在 KV 的 `leaderboard:v1:<game>` 键下，每个游戏独立排名，按分数排序只保留前 500 条。`extra.label` 会显示在排行榜昵称下方。

### 3. 前端降级

如果 Worker 尚未升级（不识别排行榜 action）、没有绑定 `LEADERBOARD` KV，或者网络不可用，前端会自动把成绩保存到浏览器 `localStorage`（键 `lidousha_lb_v1:<game>`），排行榜弹窗也会显示本机榜并给出提示；此时不需要改任何前端配置。只要 `index.markdown` 里的 `window.UPLOAD_WORKER_URL` / `window.LEADERBOARD_WORKER_URL` 指向已升级的 Worker，就会自动切换到云端总榜。
