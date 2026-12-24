# 0 元多端云同步配置指南（3 分钟上手 · 仅面向项目维护者）

本项目的云同步引擎（`web/js/core/cloud-sync.js`）采用 **Local-First + 纯原生 `fetch` 零外部 CDN 依赖**架构，默认处于静默未启用状态（前端不展示任何配置提示）。当你想为自己和兄弟盟友开启「邮箱 + 密码」多端云漫游（收藏、私藏链接、黑名单、高光手账、村庄成长快照）时，按以下 4 步即可 0 元上线。

## 第 1 步：创建免费 Supabase 项目（建议选新加坡 / 东京节点）

1. 访问 [Supabase](https://supabase.com/) 并使用 GitHub 登录，点击 **New project**。
2. **Region（节点）**优先选择 **Southeast Asia (Singapore)** 或 **Northeast Asia (Tokyo)**，国内及亚太访问延迟最低。
3. 等待约 1 分钟项目初始化完成（免费版提供 500MB PostgreSQL + 50,000 月活认证用户，完全够用）。

## 第 2 步：关闭邮箱验证，开启「邮箱 + 密码」即注即登

为了免去收件延迟和免费发信配额限制，推荐关闭注册确认邮件：

1. 在 Supabase 左侧菜单进入 **Authentication → Providers → Email**。
2. 确保 **Enable Email provider** 为开启状态。
3. **关闭（OFF）`Confirm email`** 开关，点击 **Save**。
4. 完成后，用户在前端输入任意邮箱 + ≥6 位密码即可直接注册并立即登录同步。

## 第 3 步：一键建表并开启严格行级安全（RLS）

1. 在 Supabase 左侧菜单进入 **SQL Editor → New query**。
2. 打开本仓库的 `docs/supabase-setup.sql`，整段复制粘贴进去，点击 **Run** 执行。
3. 脚本会自动创建 `public.user_profiles` 与 `public.village_snapshots` 两张表，并强制开启 **Row Level Security（RLS）**，仅允许登录用户通过 `auth.uid() = user_id` 读写本人数据，彼此完全隔离。

## 第 4 步：填入项目 URL 与公开 `anon` Key

1. 在 Supabase 左侧进入 **Project Settings → API**（或 **Data API / API Keys**）：
   - 复制 **Project URL**（形如 `https://xxxxxxxxxxxx.supabase.co`）
   - 复制 **anon / public** 公钥（注意：**切勿**使用 `service_role` 密钥！）
2. 打开 `web/js/core/cloud-sync.js`，将上述两项填入顶部 `CLOUD_SYNC_CONFIG`：

```js
export const CLOUD_SYNC_CONFIG = {
  url: 'https://你的项目ID.supabase.co',
  anonKey: '你的_anon_public_key'
};
```

3. 提交并推送至 `main` 分支，GitHub Pages 自动部署完成后，站点「我的 → 私藏备份」顶部会自动亮起「邮箱云同步（0 元多端漫游）」卡片；未登录游客首次登录时会自动执行 Local-First 无损合并，绝不覆盖本地已有数据。

## 第 5 步（可选）：开启 GitHub Actions 每日免费保活，防止 7 天休眠

Supabase 免费版若连续 7 天无请求会自动暂停。本项目 `.github/workflows/sync-and-deploy.yml` 已内置可选每日保活步骤：

1. 打开你的 GitHub 仓库 → **Settings → Secrets and variables → Actions → Variables**（注意是 **Variables** 标签页）。
2. 新建以下两个仓库变量：
   - `SUPABASE_URL`：填写你的 `https://xxxx.supabase.co`
   - `SUPABASE_ANON_KEY`：填写你的 `anon public` key
3. 每日定时同步任务运行末尾会自动发送一次极轻量只读保活请求；若未配置这两个变量，该步骤会自动跳过且不影响正常构建部署。

## 安全提醒

- `anon public` key 是前端公开访问凭证，真正的数据隔离由 PostgreSQL 的 **RLS（`auth.uid() = user_id`）** 保障，请确保已完整执行 `docs/supabase-setup.sql`。
- **绝对不要**将 `service_role` 密钥写入前端代码或公开变量中。
