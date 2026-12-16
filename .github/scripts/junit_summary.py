#!/usr/bin/env python3
"""把 JUnit XML 报告汇总成 Markdown，写入 GitHub Actions 的 Step Summary。

用法：
    python .github/scripts/junit_summary.py <标题> <xml文件...>

也兼容本地查看（只打印到 stdout）。
统计口径：遍历所有 <testcase> 元素（pytest / vitest 的 junit 都有），按子节点判定
failure / error / skipped。这样不会因为 <testsuite> 嵌套而重复计数。
"""

from __future__ import annotations

import glob
import os
import sys
import xml.etree.ElementTree as ET

TITLE = sys.argv[1] if len(sys.argv) > 1 else "测试报告"
PATTERNS = sys.argv[2:] or ["reports/*.xml"]


def _files() -> list[str]:
    out: list[str] = []
    for pattern in PATTERNS:
        out.extend(sorted(glob.glob(pattern)))
    return out


def main() -> int:
    lines = [f"### {TITLE}", ""]
    total = passed = failed = errored = skipped = 0
    per_file: list[tuple[str, int, int, int, int]] = []
    failures: list[str] = []

    files = _files()
    if not files:
        lines.append("> ⚠️ 没有找到 JUnit XML 报告（测试可能未执行或路径不对）")
        print("\n".join(lines))
        _write_summary(lines)
        return 0

    for path in files:
        try:
            root = ET.parse(path).getroot()
        except ET.ParseError as exc:  # pragma: no cover
            lines.append(f"> ⚠️ 无法解析 `{path}`：{exc}")
            continue
        cases = list(root.iter("testcase"))
        f_file = sum(1 for c in cases if c.find("failure") is not None)
        e_file = sum(1 for c in cases if c.find("error") is not None)
        s_file = sum(1 for c in cases if c.find("skipped") is not None)
        p_file = len(cases) - f_file - e_file - s_file
        per_file.append((os.path.basename(path), len(cases), p_file, f_file + e_file, s_file))
        total += len(cases)
        passed += p_file
        failed += f_file
        errored += e_file
        skipped += s_file
        for c in cases:
            bad = c.find("failure") if c.find("failure") is not None else c.find("error")
            if bad is not None:
                name = f"{c.get('classname', '')} › {c.get('name', '')}".strip(" ›")
                msg = (bad.get("message") or "").splitlines()[0][:160]
                failures.append(f"- `{name}`：{msg}")

    lines.append(f"**合计 {total} 个用例：通过 {passed}，失败 {failed}，错误 {errored}，跳过 {skipped}**")
    lines.append("")
    lines.append("| 报告文件 | 用例 | 通过 | 失败/错误 | 跳过 |")
    lines.append("| --- | ---: | ---: | ---: | ---: |")
    for name, t, p, f, s in per_file:
        lines.append(f"| {name} | {t} | {p} | {f} | {s} |")

    if failures:
        lines.append("")
        lines.append("**失败用例**")
        lines.extend(failures[:30])
        if len(failures) > 30:
            lines.append(f"- ……另有 {len(failures) - 30} 条，见 artifact 里的 JUnit XML")

    print("\n".join(lines))
    _write_summary(lines)
    return 0


def _write_summary(lines: list[str]) -> None:
    out = os.environ.get("GITHUB_STEP_SUMMARY")
    if not out:
        return
    with open(out, "a", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n\n")


if __name__ == "__main__":
    raise SystemExit(main())
