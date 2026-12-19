## 安装包

| 文件 | 适用系统 |
| --- | --- |
| `luci-app-portainer_*_all.ipk`<br>`luci-i18n-portainer-zh-cn_*_all.ipk` | OpenWrt 24.10 及更早版本（opkg） |
| `luci-app-portainer-*.apk`<br>`luci-i18n-portainer-zh-cn-*.apk` | OpenWrt 25.12 及更新版本（apk） |

安装包与架构无关，适用于 aarch64、arm（ARMv7）和 x86_64；依赖的 `docker`、`dockerd` 和 `luci-base` 会从软件源自动安装。各文件的 SHA-256 校验值见 `sha256sums.txt`。

```sh
# OpenWrt 24.10 及更早版本
opkg update
opkg install luci-app-portainer_*.ipk luci-i18n-portainer-zh-cn_*.ipk

# OpenWrt 25.12 及更新版本
apk update
apk add --allow-untrusted luci-app-portainer-*.apk luci-i18n-portainer-zh-cn-*.apk
```

安装后打开 LuCI：**服务 → Portainer**。使用说明见 [README](https://github.com/imlida/luci-app-portainer#readme)。
