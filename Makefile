# SPDX-License-Identifier: Apache-2.0
#
# luci-app-portainer: run and manage Portainer CE on OpenWrt from LuCI

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-portainer
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_LICENSE:=Apache-2.0
PKG_MAINTAINER:=李达

# luci.mk takes the package maintainer and URL from these
LUCI_MAINTAINER:=$(PKG_MAINTAINER)
LUCI_URL:=https://github.com/imlida/luci-app-portainer

LUCI_TITLE:=LuCI support for Portainer
LUCI_DESCRIPTION:=Run Portainer CE, the web interface for managing Docker, \
	as a container on this device and manage it from LuCI.
LUCI_DEPENDS:=@(aarch64||arm||x86_64) +luci-base +docker +dockerd
LUCI_PKGARCH:=all

define Package/luci-app-portainer/conffiles
/etc/config/portainer
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
