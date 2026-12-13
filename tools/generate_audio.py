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
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
EXPERIENCES_JSON = ROOT / "mobile" / "public" / "edge-bundle" / "experiences.fr.json"
OUT_DIR = ROOT / "mobile" / "public" / "audio"

DEFAULT_VOICE = "fr-FR-VivienneMultilingualNeural"
DEFAULT_RATE = "-4%"

TIERS = ("age_5_7", "age_8_10", "age_11_13", "high_school", "undergrad")

# Hardcoded X-Ray hotspot strings from mobile/src/main.ts
EXTRA_XRAY_STRINGS = (
    # refrigerator
    "Prend la chaleur des aliments",
    "Rejette la chaleur dans la pièce",
    "La pompe pousse la chaleur vers dehors",
    "Évaporateur : le liquide devient gaz et prend la chaleur",
    "Condenseur : le gaz redevient liquide et libère la chaleur",
    "Compresseur : pompe qui serre le gaz pour le faire chauffer",
    # microwave
    "Envoie des micro-ondes invisibles",
    "Les molécules d’eau s’agitent très vite",
    "L’eau chauffe vite, l’assiette peut aussi chauffer !",
    "Le magnétron émet des ondes à 2,45 GHz",
    "Les dipôles d’eau oscillent et dissipent de l’énergie",
    "L’eau absorbe mieux l’énergie, puis chauffe le récipient",
    # pot_kettle
    "Le feu chauffe le fond de la casserole",
    "L’eau chaude monte, l’eau froide redescend",
    "Les bulles de vapeur montent et s’échappent",
    "La plaque chauffe le fond par conduction",
    "L’eau chaude moins dense monte : c’est la convection",
    "À 100 °C, l’eau bout et devient gaz (vapeur)",
    # toaster
    "Les fils rouges deviennent brûlants",
    "Des rayons de chaleur traversent l’air jusqu’au pain",
    "La surface du pain dore et devient croustillante",
    "Le courant chauffe les fils résistifs par effet Joule",
    "Le rayonnement infrarouge voyage dans l’air sans contact",
    "L’infrarouge chauffe la surface du pain et la fait dorer",
    # radiator
    "Le radiateur réchauffe l’air qui le touche",
    "L’air chaud, plus léger, monte vers le plafond",
    "L’air frais arrive par le bas pour être réchauffé",
    "Les ailettes chaudes chauffent l’air à leur contact",
    "L’air dilaté, moins dense, s’élève par convection",
    "L’air plus frais est aspiré en bas et boucle le courant",
    # water_refraction
    "À la surface de l’eau, la lumière change de vitesse",
    "Le rayon lumineux se plie en sortant de l’eau",
    "Nos yeux voient la paille déplacée comme si elle était cassée",
    "Surface eau-air : la lumière change de milieu et de vitesse",
    "Le rayon se réfracte en s’éloignant de la normale",
    "L’œil prolonge le rayon droit : image apparente décalée",
    # magnet_induction
    "La bobine crée un champ magnétique qui change vite",
    "Des boucles magnétiques invisibles traversent le verre",
    "Elles font tourner des courants qui chauffent le métal",
    "La bobine parcourue par un courant alternatif crée un champ variable",
    "Les lignes de champ magnétique forment des boucles fermées",
    "Des courants induits circulent dans le métal et le chauffent",
    # sky_rayleigh
    "La lumière blanche du Soleil contient toutes les couleurs",
    "L’air renvoie surtout le bleu dans tout le ciel",
    "Au coucher, le rouge traverse tout l’air jusqu’à nos yeux",
    "La lumière solaire mêle ondes bleues courtes et rouges longues",
    "Les molécules d’air diffusent bien plus le bleu (Rayleigh)",
    "En traversant plus d’air le soir, seul le rouge-orangé reste",
    # spoon_conduction
    "Côté chaud : les petits grains de métal vibrent très vite",
    "La chaleur passe de proche en proche le long du métal",
    "Le manche se réchauffe jusqu’au bout",
    "Extrémité chaude : forte agitation des atomes du métal",
    "Les électrons libres transportent vite l’énergie thermique",
    "Le flux de chaleur atteint le manche par conduction",
)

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
        for tier in TIERS:
            script = (sharing.get(tier) or {}).get("script")
            if script:
                add(script)
                add(f"{title} {script}")
        follow = flow.get("follow_up")
        if follow:
            steps = " ".join(follow.get("steps") or [])
            add(f"{follow.get('title', '')}. {follow.get('conditions', '')} {follow.get('safety', '')} {steps}")
        for callout in (exp.get("visual") or {}).get("callouts") or []:
            for lbl in (callout.get("labels") or {}).values():
                add(lbl)

    for extra in EXTRA_XRAY_STRINGS:
        add(extra)

    return ordered


def clip_filename(voice: str, rate: str, cleaned: str) -> str:
    key = f"{voice}|{rate}|{cleaned}".encode("utf-8")
    return f"{hashlib.sha256(key).hexdigest()[:12]}.mp3"


async def synthesize_one(
    sem: asyncio.Semaphore,
    text: str,
    voice: str,
    rate: str,
    target: Path,
) -> tuple[bool, int]:
    if target.exists() and target.stat().st_size > 256:
        return (False, target.stat().st_size)

    tmp = target.with_suffix(".tmp.mp3")
    async with sem:
        last_err: Exception | None = None
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(text, voice=voice, rate=rate)
                await comm.save(str(tmp))
                if tmp.exists() and tmp.stat().st_size > 256:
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
    parser.add_argument("--concurrency", type=int, default=8, help="Parallel synthesis requests")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    strings = collect_spoken_strings()
    sem = asyncio.Semaphore(max(1, args.concurrency))

    manifest_clips: dict[str, str] = {}
    tasks: list[asyncio.Task[tuple[bool, int]]] = []
    expected_files: set[str] = set()

    for cleaned in strings:
        fname = clip_filename(args.voice, args.rate, cleaned)
        manifest_clips[cleaned] = fname
        expected_files.add(fname)
        tasks.append(asyncio.create_task(synthesize_one(sem, cleaned, args.voice, args.rate, OUT_DIR / fname)))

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
