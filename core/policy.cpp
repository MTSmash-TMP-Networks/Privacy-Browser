// SPDX-License-Identifier: MIT
#include "policy.hpp"

namespace privacy {
bool permits(Capability capability, bool approved_playback) noexcept {
    return capability == Capability::audio_output ||
           (capability == Capability::web_audio && approved_playback);
}

Reason decide(Request r) noexcept {
    if (r.known_tracker) return Reason::tracker;
    if (r.denied_host) return Reason::rule;
    if (r.party == Party::unknown || r.resource == Resource::unknown) return Reason::context;
    if (r.resource == Resource::ping) return Reason::ping;
    if (r.mode == Mode::balanced) return Reason::allow;
    if (r.resource == Resource::media) return Reason::media;
    if (r.resource == Resource::script) {
        if (r.mode == Mode::isolated) return Reason::script;
        if (r.party == Party::third && !r.scoped_script_exception) return Reason::script;
    }
    if (r.resource == Resource::image && r.party == Party::third) return Reason::image;
    return Reason::allow;
}

HeaderAction header(Direction direction, Party party, bool read_method, std::string_view name) noexcept {
    // The adapter supplies an ASCII-lowercase HTTP field name parsed by the engine.
    if (direction == Direction::response) {
        if (name == "etag" || name == "last-modified" || name == "accept-ch" ||
            name == "critical-ch" || name == "report-to" || name == "reporting-endpoints" ||
            name == "nel") return HeaderAction::remove;
        if (party != Party::first && (name == "set-cookie" || name == "set-cookie2"))
            return HeaderAction::remove;
        return HeaderAction::keep;
    }
    if (name == "if-match" || name == "if-unmodified-since") return HeaderAction::reject;
    if (name == "if-none-match" || name == "if-modified-since" || name == "if-range")
        return read_method ? HeaderAction::remove : HeaderAction::reject;
    if (name.substr(0, 7) == "sec-ch-" || name == "referer") return HeaderAction::remove;
    if (party != Party::first && (name == "cookie" || name == "cookie2"))
        return HeaderAction::remove;
    return HeaderAction::keep;
}
} // namespace privacy
