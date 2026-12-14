#!/usr/bin/env python3
"""Pre-render natural French neural narration MP3 clips for every spoken text in the mobile app.

Uses Microsoft Neural French (`fr-FR-VivienneMultilingualNeural` by default via `edge-tts`),
caches clips by SHA-256 of `(voice, rate, cleaned_text)` so only changed texts are synthesized,
and writes `mobile/public/audio/manifest.json` mapping cleaned spoken text -> relative `.mp3` filename.

Usage:
    .venv/bin/python tools/generate_audio.py
    .venv/bin/python tools/generate_audio.py --voice fr-FR-DeniseNeural
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
EXPERIENCES_JSON = ROOT / "mobile" / "public" / "edge-bundle" / "experiences.fr.json"
HOTSPOTS_JSON = ROOT / "mobile" / "src" / "ar" / "xrayHotspots.json"
KID_STORIES_JSON = ROOT / "mobile" / "src" / "kidStories.json"
OUT_DIR = ROOT / "mobile" / "public" / "audio"

DEFAULT_VOICE = "fr-FR-VivienneMultilingualNeural"
DEFAULT_RATE = "-4%"
DEFAULT_BITRATE = "28k"

TIERS = ("age_5_7", "age_8_10", "age_11_13", "high_school", "undergrad")


def load_xray_hotspot_strings() -> tuple[str, ...]:
    """Read X-Ray hotspot strings directly from mobile/src/ar/xrayHotspots.json."""
    if not HOTSPOTS_JSON.exists():
        return ()
    data = json.loads(HOTSPOTS_JSON.read_text(encoding="utf-8"))
    strings: list[str] = []
    for section in ("hero", "mechanismFallbacks"):
        group = data.get(section, {})
        for spec in group.values():
            strings.extend(spec.get("young", ()))
            strings.extend(spec.get("older", ()))
    return tuple(strings)


EXTRA_XRAY_STRINGS = load_xray_hotspot_strings()

MATH_REPLACEMENTS = (
    ("\\text{", ""),
    ("\\mathbf{", ""),
    ("\\boldsymbol{", ""),
    ("\\frac{1}{2}", "un demi "),
    ("\\tfrac{1}{2}", "un demi "),
    ("\\frac{1}{3}", "un tiers "),
    ("\\Delta", "delta "),
    ("\\delta", "delta "),
    ("\\lambda", "longueur d'onde "),
    ("\\omega", "oméga "),
    ("\\theta", "thêta "),
    ("\\rho", "masse volumique "),
    ("\\alpha", "alpha "),
    ("\\beta", "bêta "),
    ("\\gamma", "gamma "),
    ("\\mu", "mu "),
    ("\\nu", "nu "),
    ("\\sigma", "sigma "),
    ("\\varepsilon", "epsilon "),
    ("\\epsilon", "epsilon "),
    ("\\tau", "couple "),
    ("\\pi", "pi "),
    ("\\Phi", "flux "),
    ("\\nabla", "nabla "),
    ("\\partial", "dérivée partielle "),
    ("\\times", " fois "),
    ("\\cdot", " scalaire "),
    ("\\approx", " est environ égal à "),
    ("\\propto", " est proportionnel à "),
    ("\\le", " est inférieur ou égal à "),
    ("\\ll", " est très inférieur à "),
    ("\\gg", " est très supérieur à "),
    ("\\sim", " environ "),
    ("\\rightarrow", " donne "),
    ("\\sqrt", " racine carrée de "),
    ("\\mathcal{E}", "force électromotrice "),
    ("\\,", " "),
    ("_", " "),
    ("^", " puissance "),
    ("{", ""),
    ("}", ""),
    ("\\", ""),
    ("=", " égale "),
    ("+", " plus "),
)


def clean_text_for_speech(raw: str) -> str:
    """Mirror mobile/src/speech.ts `cleanTextForSpeech` exactly."""

    def _replace_math(match: re.Match[str]) -> str:
        expr = match.group(1)
        for src, dst in MATH_REPLACEMENTS:
            expr = expr.replace(src, dst)
        return expr

    text = re.sub(r"\$([^$]+)\$", _replace_math, raw)
    text = re.sub(r"(\d+)\s*°?\s*C\b", r"\1 degrés Celsius", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def collect_spoken_strings() -> list[str]:
    payload = json.loads(EXPERIENCES_JSON.read_text(encoding="utf-8"))
    experiences = payload["experiences"]
    seen: set[str] = set()
    ordered: list[str] = []

    def add(raw: str | None) -> None:
        if not raw:
            return
        cleaned = clean_text_for_speech(raw)
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            ordered.append(cleaned)

    for exp in experiences:
        flow = exp.get("flow", {})
        add(flow.get("key_idea"))
        add(flow.get("adult_detail"))
        sharing = flow.get("sharing", {})
        title = exp.get("title", "")
        # Synthesize title ONCE per experience and play [title, script] sequentially via SpeechNarrator.speakSequence()
        # instead of duplicating full `title + script` MP3s across all 5 tiers (~16 MB saved!).
        add(title)
        for tier in TIERS:
            script = (sharing.get(tier) or {}).get("script")
            if script:
                add(script)
        follow = flow.get("follow_up")
        if follow:
            steps = " ".join(follow.get("steps") or [])
            add(f"{follow.get('title', '')}. {follow.get('conditions', '')} {follow.get('safety', '')} {steps}")
        for callout in (exp.get("visual") or {}).get("callouts") or []:
            for lbl in (callout.get("labels") or {}).values():
                add(lbl)

    for extra in EXTRA_XRAY_STRINGS:
        add(extra)

    if KID_STORIES_JSON.exists():
        stories_payload = json.loads(KID_STORIES_JSON.read_text(encoding="utf-8"))
        for story in (stories_payload.get("stories") or {}).values():
            add(story.get("mysteryQuestion"))
            for choice in story.get("choices") or []:
                add(choice.get("reply"))
            for beat in story.get("beats") or []:
                add(beat.get("text"))
                add(beat.get("textOlder"))

    return ordered


def legacy_clip_filename(voice: str, rate: str, cleaned: str) -> str:
    key = f"{voice}|{rate}|{cleaned}".encode("utf-8")
    return f"{hashlib.sha256(key).hexdigest()[:12]}.mp3"


def clip_filename(voice: str, rate: str, cleaned: str, bitrate: str = DEFAULT_BITRATE) -> str:
    if not bitrate or bitrate == "48k":
        return legacy_clip_filename(voice, rate, cleaned)
    key = f"{voice}|{rate}|{bitrate}|{cleaned}".encode("utf-8")
    return f"{hashlib.sha256(key).hexdigest()[:12]}.mp3"


def transcode_voice_mp3(src: Path, dst: Path, bitrate: str) -> bool:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg or not bitrate or bitrate == "48k":
        return False
    tmp = dst.with_suffix(".enc.mp3")
    res = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(src),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "24000",
            "-c:a",
            "libmp3lame",
            "-b:a",
            bitrate,
            "-map_metadata",
            "-1",
            str(tmp),
        ],
        check=False,
    )
    if res.returncode == 0 and tmp.exists() and tmp.stat().st_size > 256:
        tmp.replace(dst)
        return True
    tmp.unlink(missing_ok=True)
    return False


async def synthesize_one(
    sem: asyncio.Semaphore,
    text: str,
    voice: str,
    rate: str,
    bitrate: str,
    target: Path,
    legacy_source: Path | None = None,
) -> tuple[bool, int]:
    if target.exists() and target.stat().st_size > 256:
        return (False, target.stat().st_size)

    # Fast local migration: if an existing 48k clip for this exact text is already on disk,
    # transcode it offline to target voice bitrate without re-hitting Microsoft TTS!
    if legacy_source and legacy_source.exists() and legacy_source.stat().st_size > 256:
        if await asyncio.to_thread(transcode_voice_mp3, legacy_source, target, bitrate):
            return (True, target.stat().st_size)

    tmp = target.with_suffix(".tmp.mp3")
    async with sem:
        last_err: Exception | None = None
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(text, voice=voice, rate=rate)
                await comm.save(str(tmp))
                if tmp.exists() and tmp.stat().st_size > 256:
                    if bitrate and bitrate != "48k" and shutil.which("ffmpeg"):
                        ok = await asyncio.to_thread(transcode_voice_mp3, tmp, target, bitrate)
                        tmp.unlink(missing_ok=True)
                        if ok:
                            return (True, target.stat().st_size)
                    else:
                        tmp.replace(target)
                        return (True, target.stat().st_size)
                raise RuntimeError(f"Empty audio output for: {text[:40]}")
            except Exception as err:  # noqa: BLE001
                last_err = err
                if tmp.exists():
                    tmp.unlink(missing_ok=True)
                await asyncio.sleep(0.8 * (attempt + 1))
        raise RuntimeError(f"Failed after retries for '{text[:50]}': {last_err}") from last_err


async def main() -> None:
    parser = argparse.ArgumentParser(description="Generate neural French MP3 clips for mobile narration.")
    parser.add_argument("--voice", default=DEFAULT_VOICE, help="Edge neural voice ID")
    parser.add_argument("--rate", default=DEFAULT_RATE, help="Speaking rate offset (e.g. -4%%)")
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE, help="Target voice MP3 bitrate (e.g. 28k or 48k)")
    parser.add_argument("--concurrency", type=int, default=8, help="Parallel synthesis requests")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    strings = collect_spoken_strings()
    sem = asyncio.Semaphore(max(1, args.concurrency))
    # Keep requested bitrate even if ffmpeg is absent so pre-encoded 28k release clips match cache keys
    effective_bitrate = args.bitrate

    manifest_clips: dict[str, str] = {}
    tasks: list[asyncio.Task[tuple[bool, int]]] = []
    expected_files: set[str] = set()

    for cleaned in strings:
        fname = clip_filename(args.voice, args.rate, cleaned, effective_bitrate)
        legacy_fname = legacy_clip_filename(args.voice, args.rate, cleaned)
        legacy_path = OUT_DIR / legacy_fname if legacy_fname != fname else None
        manifest_clips[cleaned] = fname
        expected_files.add(fname)
        tasks.append(
            asyncio.create_task(
                synthesize_one(sem, cleaned, args.voice, args.rate, effective_bitrate, OUT_DIR / fname, legacy_path)
            )
        )

    created = 0
    reused = 0
    total_bytes = 0
    for done_count, fut in enumerate(asyncio.as_completed(tasks), start=1):
        was_created, size = await fut
        total_bytes += size
        if was_created:
            created += 1
        else:
            reused += 1
        if done_count % 50 == 0 or done_count == len(tasks):
            print(f"Progress: {done_count}/{len(tasks)} clips ({created} new, {reused} cached, {total_bytes / 1e6:.2f} MB)")

    # Prune stale orphaned .mp3 files no longer referenced by manifest
    pruned = 0
    for existing in OUT_DIR.glob("*.mp3"):
        if existing.name not in expected_files:
            existing.unlink()
            pruned += 1

    manifest_path = OUT_DIR / "manifest.json"
    manifest_payload = {
        "voice": args.voice,
        "rate": args.rate,
        "bitrate": effective_bitrate,
        "count": len(manifest_clips),
        "clips": manifest_clips,
    }
    manifest_path.write_text(json.dumps(manifest_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"Done: {len(manifest_clips)} clips in {OUT_DIR} "
        f"({total_bytes / 1e6:.2f} MB total, {pruned} pruned). Manifest: {manifest_path}"
    )


if __name__ == "__main__":
    asyncio.run(main())
