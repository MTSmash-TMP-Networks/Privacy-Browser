// SPDX-License-Identifier: MIT
// Native, unprivileged Windows session cleanup. No PowerShell or shell commands.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <string>
#include <filesystem>
#include <vector>

namespace fs = std::filesystem;

static std::wstring env(const wchar_t* key) {
    const DWORD n = GetEnvironmentVariableW(key, nullptr, 0);
    if (!n || n > 32768) return {};
    std::vector<wchar_t> buf(n);
    const DWORD used = GetEnvironmentVariableW(key, buf.data(), n);
    if (!used || used >= n) return {};
    return std::wstring(buf.data(), used);
}
static bool normal_dir(const fs::path& p) {
    const DWORD a = GetFileAttributesW(p.c_str());
    return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY) &&
           !(a & FILE_ATTRIBUTE_REPARSE_POINT);
}
static bool marker_matches(const fs::path& p, const std::string& token) {
    const HANDLE f = CreateFileW(p.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
                                OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (f == INVALID_HANDLE_VALUE) return false;
    BY_HANDLE_FILE_INFORMATION info{};
    char buf[256]{};
    DWORD n = 0;
    const bool ok = GetFileInformationByHandle(f, &info) &&
                    !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) &&
                    !info.nFileSizeHigh && info.nFileSizeLow == static_cast<DWORD>(token.size()) &&
                    ReadFile(f, buf, static_cast<DWORD>(sizeof(buf)), &n, nullptr) &&
                    n == static_cast<DWORD>(token.size()) && std::string(buf, n) == token;
    CloseHandle(f);
    return ok;
}
static bool write_marker(const fs::path& p, const std::string& token) {
    const HANDLE f = CreateFileW(p.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr,
                                 CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return false;
    DWORD n = 0;
    const DWORD size = static_cast<DWORD>(token.size());
    const bool ok = WriteFile(f, token.data(), size, &n, nullptr) && n == size;
    CloseHandle(f);
    if (!ok) DeleteFileW(p.c_str());
    return ok;
}
static bool erase_leaf(const fs::path& p, DWORD attrs) {
    // Never recurse through junctions or symbolic links.
    if (!(attrs & FILE_ATTRIBUTE_REPARSE_POINT) && (attrs & FILE_ATTRIBUTE_READONLY)) {
        if (!SetFileAttributesW(p.c_str(), attrs & ~FILE_ATTRIBUTE_READONLY)) return false;
    }
    if (attrs & FILE_ATTRIBUTE_DIRECTORY) return RemoveDirectoryW(p.c_str()) != 0;
    return DeleteFileW(p.c_str()) != 0;
}
static bool erase_children(const fs::path& p, bool keep_owner, unsigned depth = 0) {
    if (depth > 128 || !normal_dir(p)) return false;
    WIN32_FIND_DATAW data{};
    const fs::path pattern = p / L"*";
    const HANDLE search = FindFirstFileW(pattern.c_str(), &data);
    if (search == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_FILE_NOT_FOUND;
    bool ok = true;
    do {
        const std::wstring name(data.cFileName);
        if (name == L"." || name == L".." || (keep_owner && name == L"owner")) continue;
        const fs::path entry = p / name;
        const DWORD attrs = GetFileAttributesW(entry.c_str());
        if (attrs == INVALID_FILE_ATTRIBUTES) { ok = false; continue; }
        if ((attrs & FILE_ATTRIBUTE_DIRECTORY) && !(attrs & FILE_ATTRIBUTE_REPARSE_POINT)) {
            if (!erase_children(entry, false, depth + 1)) { ok = false; continue; }
        }
        if (!erase_leaf(entry, attrs)) ok = false;
    } while (FindNextFileW(search, &data));
    if (GetLastError() != ERROR_NO_MORE_FILES) ok = false;
    FindClose(search);
    return ok;
}
static bool ascii_alnum(wchar_t c) {
    return (c >= L'0' && c <= L'9') || (c >= L'A' && c <= L'Z') ||
           (c >= L'a' && c <= L'z');
}
int wmain() {
    try {
        const std::wstring pid_text = env(L"PB_PID");
        const std::wstring raw_dir = env(L"PB_DIR");
        const std::wstring raw_token = env(L"PB_TOKEN");
        if (pid_text.empty() || pid_text.size() > 10 || raw_dir.empty()) return 2;
        for (wchar_t c : pid_text) if (c < L'0' || c > L'9') return 2;
        const unsigned long pid = std::stoul(pid_text);
        if (!pid || pid == GetCurrentProcessId() || std::to_wstring(pid) != pid_text) return 2;
        const std::wstring prefix = L"PB02 " + pid_text + L" win32 ";
        if (raw_token.size() != prefix.size() + 64 || raw_token.compare(0, prefix.size(), prefix)) return 2;
        for (wchar_t c : raw_token.substr(prefix.size()))
            if (!((c >= L'0' && c <= L'9') || (c >= L'a' && c <= L'f'))) return 2;
        // The owner marker is an ASCII protocol, not a general Unicode string.
        // Its prefix and hex suffix are already validated; reject any non-ASCII
        // code unit explicitly before narrowing to avoid MSVC C4244 under /WX.
        std::string token;
        token.reserve(raw_token.size());
        for (const wchar_t c : raw_token) {
            if (static_cast<unsigned int>(c) > 0x7fu) return 2;
            token.push_back(static_cast<char>(c));
        }
        const fs::path dir(raw_dir);
        if (!dir.is_absolute() || dir.lexically_normal() != dir || !normal_dir(dir)) return 3;
        const std::wstring leaf = dir.filename().wstring();
        const std::wstring leaf_prefix = L"privacy-shell-" + pid_text + L"-";
        if (leaf.size() != leaf_prefix.size() + 6 || leaf.compare(0, leaf_prefix.size(), leaf_prefix)) return 3;
        for (wchar_t c : leaf.substr(leaf_prefix.size())) if (!ascii_alnum(c)) return 3;
        const fs::path owner = dir / L"owner";
        if (!marker_matches(owner, token)) return 4;
        const HANDLE process = OpenProcess(SYNCHRONIZE, FALSE, static_cast<DWORD>(pid));
        if (!process) return 5;
        if (WaitForSingleObject(process, 0) != WAIT_TIMEOUT ||
            !write_marker(dir / L"cleaner-ready", token)) { CloseHandle(process); return 6; }
        // Hold the original process handle, not a reusable numeric PID.
        const DWORD ended = WaitForSingleObject(process, INFINITE);
        CloseHandle(process);
        if (ended != WAIT_OBJECT_0) return 7;
        // Keep the owner marker until all children have been deleted. Retry locked files.
        for (int i = 0; i < 45; ++i) {
            Sleep(300);
            if (!normal_dir(dir) || !marker_matches(owner, token)) return 8;
            if (!erase_children(dir, true)) continue;
            if (!DeleteFileW(owner.c_str())) continue;
            if (RemoveDirectoryW(dir.c_str())) return 0;
            // If removal fails, keep the next-start cleanup marker intact.
            if (!normal_dir(dir) || !write_marker(owner, token)) return 9;
        }
        return 10;
    } catch (...) { return 11; }
}
