// SPDX-License-Identifier: MIT
// The signed upstream Electron.app remains intact inside the product bundle.
#include <CommonCrypto/CommonDigest.h>
#include <mach-o/dyld.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

#ifndef APP_SHA256
#error Supply the SHA-256 digest of the application archive at build time.
#endif
static bool checked(const char *archive) {
    int fd = open(archive, O_RDONLY | O_NOFOLLOW);
    struct stat st{};
    if (fd < 0) return false;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_size <= 0 || st.st_size > 16*1024*1024) {
        close(fd);
        return false;
    }
    void *data = mmap(nullptr, (size_t)st.st_size, PROT_READ, MAP_PRIVATE, fd, 0);
    close(fd);
    if (data == MAP_FAILED) return false;
    unsigned char digest[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(data, (CC_LONG)st.st_size, digest);
    munmap(data, (size_t)st.st_size);
    char hex[CC_SHA256_DIGEST_LENGTH * 2 + 1];
    for (size_t i=0; i<sizeof digest; ++i) snprintf(hex+2*i, 3, "%02x", digest[i]);
    return strcmp(hex, APP_SHA256) == 0;
}
int main() {
    char raw[PATH_MAX], self[PATH_MAX], archive[PATH_MAX], runtime[PATH_MAX];
    uint32_t n = sizeof raw;
    if (_NSGetExecutablePath(raw, &n) || !realpath(raw,self)) return 1;
    char *slash = strrchr(self,'/');
    if (!slash) return 1;
    *slash = '\0';
    if (snprintf(archive,sizeof archive,"%s/../Resources/app.asar",self) >= (int)sizeof archive ||
        snprintf(runtime,sizeof runtime,"%s/../Frameworks/Electron.app/Contents/MacOS/Electron",self) >= (int)sizeof runtime ||
        !checked(archive)) { fputs("Privacy Browser: application integrity check failed.\n",stderr); return 1; }
    const char *vars[]={"ELECTRON_RUN_AS_NODE","ELECTRON_ENABLE_LOGGING","ELECTRON_ENABLE_STACK_DUMPING",
                       "NODE_OPTIONS","NODE_PATH","NODE_EXTRA_CA_CERTS","SSLKEYLOGFILE","DYLD_INSERT_LIBRARIES","DYLD_LIBRARY_PATH","DYLD_FRAMEWORK_PATH"};
    for (auto name:vars) unsetenv(name);
    execl(runtime,runtime,archive,(char*)nullptr);
    return 1;
}
