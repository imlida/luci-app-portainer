#!/bin/sh
# Build luci-app-portainer inside an openwrt/sdk container.
#
# Usage: sdk-build.sh <feed branch> <base ref>, e.g. openwrt-24.10 v24.10.8
# The package sources are expected in /src, the packages are written to /out.

set -e

BRANCH=$1
BASE_REF=$2

cd /builder

# shallow clones of the feeds are much faster than the SDK defaults
cat >feeds.conf <<FEEDS
src-git base https://github.com/openwrt/openwrt.git;$BASE_REF
src-git packages https://github.com/openwrt/packages.git;$BRANCH
src-git luci https://github.com/openwrt/luci.git;$BRANCH
FEEDS

i=0
until ./scripts/feeds update -a; do
	i=$((i + 1))
	[ "$i" -lt 3 ] || exit 1
	sleep 10
done
./scripts/feeds install luci-base docker dockerd

rm -rf package/luci-app-portainer
mkdir -p package/luci-app-portainer
tar -C /src --exclude=.git --exclude=.github -cf - . | tar -C package/luci-app-portainer -xf -

make defconfig >/dev/null
cat >>.config <<CONFIG
CONFIG_PACKAGE_luci-app-portainer=m
CONFIG_LUCI_LANG_zh_Hans=y
CONFIG
make defconfig >/dev/null

# The package contains no compiled code, so only the LuCI host tools (po2lmo,
# jsmin) are built. NO_DEPS keeps make from compiling the runtime dependencies
# (luci-base, docker, dockerd and the Go toolchain); they are still recorded
# in the package metadata.
if ! {
	make package/lua/host/compile package/luci-base/host/compile V=s -j"$(nproc)" &&
		make package/luci-app-portainer/compile NO_DEPS=1 V=s -j"$(nproc)"
} >build.log 2>&1; then
	tail -n 100 build.log
	exit 1
fi

find bin/packages -name '*portainer*' \( -name '*.ipk' -o -name '*.apk' \) -exec cp {} /out/ \;
ls -l /out
[ -n "$(ls /out)" ]
