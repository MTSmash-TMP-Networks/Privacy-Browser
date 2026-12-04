// SPDX-License-Identifier: MIT
// The hash-pinned upstream Electron runtime is signed during native packaging.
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
#import <Cocoa/Cocoa.h>
#include <string>
#include <vector>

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
// LaunchServices delivers web URLs as Apple Events to the outer signed
// application, not as argv to the nested vendor Electron executable.
// Collect initial events in the actual app bundle before exec handover.
static bool webLink(const char *s) {
    if (!s) return false;
    size_t n = strlen(s);
    if (n == 0 || n > 8192) return false;
    if (strncmp(s,"https://",8) && strncmp(s,"http://",7)) return false;
    for (size_t i=0;i<n;++i) if ((unsigned char)s[i] <= 0x20 || s[i]=='\\') return false;
    return true;
}
@interface PBLaunchDelegate : NSObject <NSApplicationDelegate> {
@public
    std::vector<std::string> urls;
}
- (void)finishHandover:(NSTimer *)timer;
@end
@implementation PBLaunchDelegate
- (void)application:(NSApplication *)app openURLs:(NSArray<NSURL *> *)values {
    (void)app;
    for (NSURL *url in values) {
        const char *value = [[url absoluteString] UTF8String];
        if (urls.size()<16 && webLink(value)) urls.emplace_back(value);
    }
}
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    (void)notification;
    [NSTimer scheduledTimerWithTimeInterval:0.6 target:self selector:@selector(finishHandover:) userInfo:nil repeats:NO];
}
- (void)finishHandover:(NSTimer *)timer {
    (void)timer;
    [NSApp stop:nil];
    NSEvent *wake=[NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil subtype:0 data1:0 data2:0];
    [NSApp postEvent:wake atStart:YES];
}
@end
int main(int argc, char **argv) {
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
    std::vector<std::string> links;
    for(int i=1;i<argc&&links.size()<16;++i)if(webLink(argv[i]))links.emplace_back(argv[i]);
    @autoreleasepool {
        if(links.empty()) {
            NSApplication *application=[NSApplication sharedApplication];
            PBLaunchDelegate *delegate=[[PBLaunchDelegate alloc] init];
            [application setDelegate:delegate];
            [application run];
            links=delegate->urls;
            [application setDelegate:nil];
            [delegate release];
        }
    }
    std::vector<char *> args{runtime,archive};
    for(auto &url:links)args.push_back(url.data());
    args.push_back(nullptr);
    execv(runtime,args.data());
    return 1;
}
