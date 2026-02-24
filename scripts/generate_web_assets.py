from pathlib import Path
import gzip
from typing import Callable, Optional

_PROJECT_DIR: Path
try:
    Import("env")
    _PROJECT_DIR = Path(env["PROJECT_DIR"])
except Exception:
    current = Path(__file__).resolve().parent
    for candidate in [current, *current.parents]:
        if (candidate / "Scd30Webpage.ino").exists() and (candidate / "src" / "wwwroot").is_dir():
            _PROJECT_DIR = candidate.resolve()
            break
    else:
        _PROJECT_DIR = Path(__file__).resolve().parents[1].resolve()


def _to_c_array(data: bytes) -> str:
    hex_bytes = [f"0x{byte:02x}" for byte in data]
    lines = []
    per_line = 16
    for index in range(0, len(hex_bytes), per_line):
        lines.append("  " + ", ".join(hex_bytes[index:index + per_line]))
    return ",\n".join(lines)


def _minify_js_simple(content: bytes) -> bytes:
    def compact_punctuation_whitespace(line: str) -> str:
        in_single = False
        in_double = False
        in_template = False
        escaped = False
        result = []
        compact_neighbors = set(",;:{}()[]<>!=&|?:")

        index = 0
        while index < len(line):
            char = line[index]

            if escaped:
                result.append(char)
                escaped = False
                index += 1
                continue

            if char == "\\":
                result.append(char)
                escaped = True
                index += 1
                continue

            if in_single:
                result.append(char)
                if char == "'":
                    in_single = False
                index += 1
                continue

            if in_double:
                result.append(char)
                if char == '"':
                    in_double = False
                index += 1
                continue

            if in_template:
                result.append(char)
                if char == "`":
                    in_template = False
                index += 1
                continue

            if char == "'":
                result.append(char)
                in_single = True
                index += 1
                continue

            if char == '"':
                result.append(char)
                in_double = True
                index += 1
                continue

            if char == "`":
                result.append(char)
                in_template = True
                index += 1
                continue

            if char in (" ", "\t"):
                next_index = index + 1
                while next_index < len(line) and line[next_index] in (" ", "\t"):
                    next_index += 1

                if next_index >= len(line):
                    index = next_index
                    continue

                previous_char = None
                for existing in reversed(result):
                    if existing not in (" ", "\t"):
                        previous_char = existing
                        break

                next_char = line[next_index]
                if previous_char in compact_neighbors or next_char in compact_neighbors:
                    index = next_index
                    continue

                if len(result) == 0 or result[-1] != " ":
                    result.append(" ")
                index = next_index
                continue

            result.append(char)
            index += 1

        return "".join(result)

    def strip_single_line_block_comments(line: str) -> str:
        in_single = False
        in_double = False
        in_template = False
        escaped = False
        result = []
        index = 0

        while index < len(line):
            char = line[index]

            if escaped:
                result.append(char)
                escaped = False
                index += 1
                continue

            if char == "\\":
                result.append(char)
                escaped = True
                index += 1
                continue

            if in_single:
                result.append(char)
                if char == "'":
                    in_single = False
                index += 1
                continue

            if in_double:
                result.append(char)
                if char == '"':
                    in_double = False
                index += 1
                continue

            if in_template:
                result.append(char)
                if char == "`":
                    in_template = False
                index += 1
                continue

            if char == "'":
                result.append(char)
                in_single = True
                index += 1
                continue

            if char == '"':
                result.append(char)
                in_double = True
                index += 1
                continue

            if char == "`":
                result.append(char)
                in_template = True
                index += 1
                continue

            if char == "/" and index + 1 < len(line) and line[index + 1] == "*":
                end = line.find("*/", index + 2)
                if end == -1:
                    result.append(char)
                    index += 1
                else:
                    index = end + 2
                continue

            result.append(char)
            index += 1

        return "".join(result)

    def strip_inline_comment(line: str) -> str:
        in_single = False
        in_double = False
        in_template = False
        escaped = False

        for index, char in enumerate(line):
            if escaped:
                escaped = False
                continue

            if char == "\\":
                escaped = True
                continue

            if in_single:
                if char == "'":
                    in_single = False
                continue

            if in_double:
                if char == '"':
                    in_double = False
                continue

            if in_template:
                if char == "`":
                    in_template = False
                continue

            if char == "'":
                in_single = True
                continue

            if char == '"':
                in_double = True
                continue

            if char == "`":
                in_template = True
                continue

            if char == "/" and index + 1 < len(line) and line[index + 1] == "/":
                return line[:index].rstrip()

        return line.rstrip()

    text = content.decode("utf-8")
    minified_lines = []
    for raw_line in text.splitlines():
        line = strip_single_line_block_comments(raw_line)
        line = strip_inline_comment(line).strip()
        line = compact_punctuation_whitespace(line)
        if not line:
            continue
        if line.startswith("//"):
            continue
        if line.startswith("console.") and line.endswith(");"):
            continue
        minified_lines.append(line)
    return " ".join(minified_lines).encode("utf-8")


def generate_asset_header(
    input_path: Path,
    output_path: Path,
    symbol_prefix: str,
    content_type: str,
    preprocessor: Optional[Callable[[bytes], bytes]] = None,
) -> None:

    if not input_path.exists():
        raise FileNotFoundError(f"Missing source file: {input_path}")

    content = input_path.read_bytes()
    if preprocessor is not None:
        content = preprocessor(content)
    gzipped = gzip.compress(content, compresslevel=9)
    http_header = "\n".join([
        "HTTP/1.1 200 OK",
        f"Content-Type: {content_type}",
        "Content-Encoding: gzip",
        f"Content-Length: {len(gzipped)}",
        "Connection: close",
        ""
    ])

    output_path.parent.mkdir(parents=True, exist_ok=True)

    header_content = "\n".join([
        "// This file is auto-generated by scripts/generate_web_assets.py",
        "// Gzipped content of " + str(input_path.name),
        "#pragma once",
        "#include <Arduino.h>",
        "#include \"WebAsset.h\"",
        "",
        f"const uint8_t {symbol_prefix}_gz[] PROGMEM = {{",
        _to_c_array(gzipped),
        "};",
        "",
        f"const WebAsset {symbol_prefix} = {{",
        f"  F(R\"(" + http_header + ")\"),",
        f"  {symbol_prefix}_gz,",
        f"  sizeof({symbol_prefix}_gz)",
        "};",
        "",
    ])

    output_path.write_text(header_content, encoding="utf-8")
    
    print(f"Generated gzipped web asset: {output_path}")

def main() -> None:
    project_dir = _PROJECT_DIR
    webroot_dir = _PROJECT_DIR / "wwwroot"
    output_dir = project_dir / "include"
    source_html = webroot_dir / "index.html"
    output_html = output_dir / "index.html.generated.h"
    source_js = webroot_dir / "index.js"
    output_js = output_dir / "index.js.generated.h"
    source_scd30_reading_js = webroot_dir / "Scd30Data.js"
    output_scd30_reading_js = output_dir / "Scd30Data.js.generated.h"
    source_debug_info_js = webroot_dir / "DebugData.js"
    output_debug_info_js = output_dir / "DebugData.js.generated.h"
    source_css = webroot_dir / "index.css"
    output_css = output_dir / "index.css.generated.h"
    source_favicon = webroot_dir / "favicon.ico"
    output_favicon = output_dir / "favicon.ico.generated.h"

    generate_asset_header(source_html, output_html, "index_html", "text/html; charset=utf-8")
    generate_asset_header(source_js, output_js, "index_js", "application/javascript; charset=utf-8", preprocessor=_minify_js_simple)
    generate_asset_header(source_scd30_reading_js, output_scd30_reading_js, "scd30data_js", "application/javascript; charset=utf-8", preprocessor=_minify_js_simple)
    generate_asset_header(source_debug_info_js, output_debug_info_js, "debugdata_js", "application/javascript; charset=utf-8", preprocessor=_minify_js_simple)
    generate_asset_header(source_css, output_css, "index_css", "text/css; charset=utf-8")
    generate_asset_header(source_favicon, output_favicon, "favicon_ico", "image/x-icon")


if __name__ == "__main__":
    main()
