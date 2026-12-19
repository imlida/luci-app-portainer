# luci-app-portainer

在 OpenWrt 上一键部署并管理 [Portainer CE](https://www.portainer.io/) 的 LuCI 插件。

Portainer 是一个管理 Docker 容器、镜像、卷和网络的 Web 界面。本插件会把 Portainer 作为 Docker 容器运行在路由器上，并在 LuCI 中提供状态显示、启停控制、镜像更新和日志查看。

*English: a LuCI app that runs Portainer CE as a Docker container on OpenWrt and keeps it in line with the settings in LuCI (status, start/stop/restart, image updates, logs). The UI ships with English and Simplified Chinese.*

## 功能

- **一键部署**：勾选“启用”并保存，自动拉取镜像、创建并启动容器；开机后自动运行（由 dockerd 的 `unless-stopped` 重启策略保证）
- **设置变更自动生效**：端口、镜像、数据目录等改动保存后自动重建容器；没有变化时不会重建
- **状态面板**：Docker 与 Portainer 的运行状态、Portainer 版本、运行时长、访问地址，拉取镜像时显示分层进度
- **初始化提醒**：检测 Portainer 是否已创建管理员账户。Portainer 启动 5 分钟内未初始化会自我锁定，页面会提示剩余时间，锁定后提示重启
- **初始管理员密码（可选）**：首次启动时直接创建 `admin` 账户，免去网页初始化步骤
- **一键更新**：拉取最新镜像，有新版本时重建容器并清理旧镜像，数据保留
- **安全**：只操作带有本插件标签的容器，绝不改动同名的其他容器；新设置无法应用时（名称冲突、配置错误、镜像拉取失败）保留正在运行的实例
- **日志页**：操作日志（部署、更新、启停过程）和 Portainer 容器日志
- **中文界面**：内置简体中文翻译

## 系统要求

- OpenWrt 21.02 或更新版本（使用 JavaScript 版 LuCI），已在 24.10（opkg）和 25.12（apk）上测试
- 架构：`aarch64`、`arm`（ARMv7）、`x86_64`（Portainer 官方镜像支持的架构）
- `docker` 和 `dockerd` 软件包（作为依赖自动安装）
- Docker 数据目录（默认 `/opt/docker`）建议放在外置存储上，Portainer 镜像约占用 200 MB

## 编译

将本仓库放到 OpenWrt 源码或 SDK 的 `package/` 目录下（需要已安装 `luci` feed）：

```sh
cd openwrt   # OpenWrt 源码或 SDK 目录
git clone https://github.com/imlida/luci-app-portainer.git package/luci-app-portainer
./scripts/feeds update -a && ./scripts/feeds install -a
make menuconfig    # LuCI -> 3. Applications -> luci-app-portainer
make package/luci-app-portainer/compile V=s
```

上面的命令会先编译全部依赖（包括 Docker 和 Go 工具链），在 SDK 里耗时较长。本插件不含需要编译的代码，可以只编译 LuCI 的翻译/压缩工具，再跳过依赖编译：

```sh
make package/lua/host/compile package/luci-base/host/compile
make package/luci-app-portainer/compile NO_DEPS=1 V=s
```

生成的软件包位于 `bin/packages/<架构>/base/`：

- `luci-app-portainer`：插件本体（与架构无关）
- `luci-i18n-portainer-zh-cn`：简体中文翻译

仓库自带 GitHub Actions 工作流（`.github/workflows/build.yml`），推送后会用 OpenWrt 24.10（`.ipk`）和 25.12（`.apk`）的 SDK 自动编译，产物在 Actions 页面的 Artifacts 中下载（保留 90 天）。

### 发布新版本

1. 修改 `Makefile` 中的 `PKG_VERSION`（例如 `1.0.1`），提交并推送
2. 打上对应的版本 tag 并推送：

   ```sh
   git tag v1.0.1
   git push origin v1.0.1
   ```

两个版本都编译成功后，工作流会自动创建 GitHub Release，附上安装包和 `sha256sums.txt`。tag 必须与 `PKG_VERSION` 一致（也可以带上 `PKG_RELEASE`，如 `v1.0.1-r2`），否则编译会报错终止。

## 安装

从 [Releases](https://github.com/imlida/luci-app-portainer/releases) 下载与系统对应的安装包（或按上文自行编译），复制到路由器后安装：

```sh
# OpenWrt 24.10 及更早版本（opkg）
opkg update
opkg install luci-app-portainer_*.ipk luci-i18n-portainer-zh-cn_*.ipk

# OpenWrt 25.12 及更新版本（apk）
apk update
apk add --allow-untrusted luci-app-portainer-*.apk luci-i18n-portainer-zh-cn-*.apk
```

安装后打开 LuCI：**服务 → Portainer**。

## 使用

1. 在“设置”页勾选 **启用**，按需修改端口等选项，点击 **保存并应用**
2. 状态面板会显示镜像拉取进度，完成后显示“运行中”
3. 点击 **打开 Web 界面** 进入 Portainer：
   - 如果设置了“初始管理员密码”，直接用 `admin` 和该密码登录
   - 否则请在 **5 分钟内** 在网页中创建管理员账户；超时后 Portainer 会自我锁定，在状态面板点击 **重启** 即可重新计时
4. 首次进入后选择 “Get Started” 即可管理本机 Docker（Docker 套接字已挂载到容器中）

## 配置项

配置文件为 `/etc/config/portainer`：

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `0` | 是否运行 Portainer |
| `image` | `portainer/portainer-ce:lts` | 使用的镜像 |
| `http_port` | `9000` | HTTP 访问端口（容器端口 9000），留空禁用 |
| `https_port` | `9443` | HTTPS 访问端口（容器端口 9443，自签名证书），留空禁用 |
| `edge_port` | 空 | Edge 代理隧道端口（容器端口 8000），仅管理远程 Edge 环境时需要 |
| `data` | `portainer_data` | 数据存储：Docker 卷名称，或以 `/` 开头的本机目录 |
| `admin_password` | 空 | 初始管理员密码（至少 12 位），仅在首次初始化时生效 |
| `container_name` | `portainer` | 容器名称 |
| `docker_sock` | `/var/run/docker.sock` | Docker 套接字路径 |
| `extra_arg` | 空 | 列表，传给 Portainer 的额外参数，每项一个 |

命令行修改后执行 `uci commit portainer && /etc/init.d/portainer reload` 生效。

## 命令行工具

插件附带 `portainerctl`，LuCI 中的所有操作都通过它完成，也可以在 SSH 中直接使用：

```sh
portainerctl apply      # 按配置创建/更新容器
portainerctl start      # 启动
portainerctl stop       # 停止
portainerctl restart    # 重启
portainerctl upgrade    # 更新镜像，有新版本时重建容器
portainerctl recreate   # 重建容器（保留数据）
portainerctl status     # 以 JSON 输出状态
portainerctl log        # 以 JSON 输出操作日志和容器日志
```

操作日志位于 `/var/log/portainer.log`，同时写入系统日志（`logread -e portainer`）。

## 常见问题

**拉取镜像失败 / 无法访问 Docker Hub**

为 dockerd 配置镜像加速器后重新保存设置：

```sh
uci add_list dockerd.globals.registry_mirrors='https://<镜像加速器地址>'
uci commit dockerd && /etc/init.d/dockerd restart
```

也可以在“镜像”中直接填写镜像仓库中的完整地址，例如 `<镜像仓库地址>/portainer/portainer-ce:lts`。

**Portainer 提示 “timed out for security purposes”**

Portainer 启动后 5 分钟内未创建管理员账户会自我锁定。在状态面板点击“重启”后及时创建账户，或设置“初始管理员密码”。

**忘记管理员密码**

使用 Portainer 官方的密码重置工具（需先停止 Portainer）：

```sh
portainerctl stop
docker run --rm -v portainer_data:/data portainer/helper-reset-password
portainerctl start
```

如果 `data` 设置为本机目录，请把 `portainer_data` 换成该目录路径。

**能否从外网访问？**

OpenWrt 的 dockerd 默认配置了 `blocked_interfaces 'wan'`（见 `/etc/config/dockerd`），会拒绝从 WAN 访问容器端口。Portainer 拥有本机 Docker 的完全控制权（等同于 root 权限），不建议暴露到外网。

**界面能否显示中文？**

Portainer 官方界面只有英文。网上有第三方汉化镜像，可以填写到“镜像”中使用；但 Portainer 容器可以完全控制本机 Docker，请只使用来源可信的镜像。

**卸载后如何清理？**

卸载插件时会停止 Portainer，但会保留容器、镜像和数据。如需彻底清理：

```sh
docker rm -f portainer
docker volume rm portainer_data
docker rmi portainer/portainer-ce:lts
```

## 实现说明

- 容器由 dockerd 运行（重启策略 `unless-stopped`）。`/etc/init.d/portainer` 只在开机和配置变更时于后台执行 `portainerctl apply`，不会阻塞开机或 LuCI 的“保存并应用”
- 创建的容器带有 `luci.portainer.managed=true` 标签和配置哈希标签 `luci.portainer.config`，用于识别本插件管理的容器并判断是否需要重建
- 初始管理员密码在容器创建后通过 `docker cp` 复制进容器，宿主机上除 UCI 配置外不另存密码文件（也因此不受 dockerd 运行位置的影响）
- 容器日志使用 `json-file` 驱动并限制为 2 × 1 MB，避免占满存储

## 目录结构

```
├── Makefile                                   OpenWrt 软件包定义
├── htdocs/luci-static/resources/view/portainer/
│   ├── config.js                              状态与设置页
│   └── log.js                                 日志页
├── po/                                        翻译（templates、zh_Hans）
└── root/
    ├── etc/config/portainer                   默认配置
    ├── etc/init.d/portainer                   procd 服务
    ├── usr/sbin/portainerctl                  容器管理脚本
    ├── usr/libexec/rpcd/luci.portainer        rpcd 接口
    ├── usr/share/luci/menu.d/                 LuCI 菜单
    └── usr/share/rpcd/acl.d/                  访问权限
```

## 许可证

[Apache-2.0](LICENSE)
