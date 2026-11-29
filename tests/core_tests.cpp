// SPDX-License-Identifier: MIT
#include "../core/policy.hpp"
#include <array>
#include <iostream>
using namespace privacy;
int main() {
    unsigned checks = 0, failed = 0;
    auto check = [&](bool value, const char* test) {
        ++checks;
        if (!value) { ++failed; std::cerr << "FAIL " << test << '\n'; }
    };
    for (auto cap : {Capability::microphone, Capability::web_audio,
         Capability::capture, Capability::speech, Capability::camera, Capability::rtc, Capability::unknown})
        check(!permits(cap), "sealed capability");
    check(permits(Capability::audio_output), "ordinary media playback");
    check(permits(Capability::web_audio,true), "origin-approved playback");
    check(!permits(Capability::microphone,true), "playback cannot grant microphone");
    for (auto p : {Party::first,Party::third,Party::unknown})
        for (auto k : {Resource::navigation,Resource::document,Resource::script,Resource::image,
                       Resource::ping,Resource::media,Resource::other,Resource::unknown})
            for (auto m : {Mode::strict,Mode::isolated,Mode::balanced}) for (int flags = 0; flags < 8; ++flags) {
                const Request r{p,k,m,bool(flags&4),bool(flags&2),bool(flags&1)};
                const auto d = decide(r);
                if (r.known_tracker) check(d == Reason::tracker, "tracker priority");
                else if (r.denied_host) check(d == Reason::rule, "deny priority");
                else if (p == Party::unknown || k == Resource::unknown) check(d == Reason::context,"unknown denied");
                else if (m == Mode::balanced && k != Resource::ping) check(d == Reason::allow, "balanced application resource");
                else if (k == Resource::ping || k == Resource::media) check(d != Reason::allow, "media and ping sealed");
                else if (k == Resource::script && m == Mode::isolated) check(d == Reason::script, "no script in isolation");
                else if (k == Resource::script && p == Party::third) check((d == Reason::allow) == r.scoped_script_exception, "explicit pair");
                else if (k == Resource::image && p == Party::third) check(d == Reason::image, "external image");
                else check(d == Reason::allow, "ordinary first-party traffic");
            }
    for (auto p : {Party::first, Party::third, Party::unknown}) {
        for (bool read : {false,true}) {
            for (auto direction : {Direction::request,Direction::response}) {
                auto f = [=](auto n){return header(direction,p,read,n);};
                const auto cookie = direction == Direction::request ? "cookie" : "set-cookie";
                check(f(cookie) == (p == Party::first ? HeaderAction::keep : HeaderAction::remove), "cookie relation");
                for (auto n : {"content-security-policy", "strict-transport-security", "origin", "authorization"})
                    check(f(n) == HeaderAction::keep, "security/authorization fields preserved");
            }
            check(header(Direction::response,p,read,"etag") == HeaderAction::remove, "discard server etag");
            check(header(Direction::request,p,read,"if-none-match") == (read ? HeaderAction::remove : HeaderAction::reject), "write precondition");
            check(header(Direction::request,p,read,"if-match") == HeaderAction::reject,"never unconditional writes");
            check(header(Direction::request,p,read,"sec-ch-ua-model") == HeaderAction::remove, "UA hints");
        }
    }
    std::cout << (checks-failed) << '/' << checks << " C++ checks passed\n";
    return failed ? 1 : 0;
}
