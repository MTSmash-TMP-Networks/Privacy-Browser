// SPDX-License-Identifier: MIT
#pragma once
#include <string_view>

namespace privacy {
enum class Party { first, third, unknown };
enum class Resource { navigation, document, script, image, ping, media, other, unknown };
enum class Mode { strict, isolated, balanced };
enum class Reason { allow, context, tracker, rule, script, image, ping, media };
enum class Capability { microphone, audio_output, web_audio, capture, speech, camera, rtc, unknown };
enum class Direction { request, response };
enum class HeaderAction { keep, remove, reject };
struct Request {
    Party party;
    Resource resource;
    Mode mode;
    bool known_tracker;
    bool denied_host;
    bool scoped_script_exception;
};
[[nodiscard]] bool permits(Capability capability, bool approved_playback = false) noexcept;
[[nodiscard]] Reason decide(Request request) noexcept;
[[nodiscard]] HeaderAction header(Direction direction, Party party, bool read_method,
                                  std::string_view normalized_name) noexcept;
} // namespace privacy
