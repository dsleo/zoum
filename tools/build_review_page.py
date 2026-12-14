#!/usr/bin/env python3
"""Generate a self-contained, interactive & printable Pedagogy Review Sheet (`docs/pedagogy-review.html`).

Displays the 10 Gold-Standard household lessons (plus all remaining 35 lessons) side-by-side
across all 5 French age tiers (5-7, 8-10, 11-13, Lycée, Fac), along with the 3-beat interactive
kid story, curriculum anchors, and interactive reviewer sign-off toggles with Markdown/JSON export.
"""
from __future__ import annotations

import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXPERIENCES_JSON = ROOT / "mobile" / "public" / "edge-bundle" / "experiences.fr.json"
FR_JSON = ROOT / "mobile" / "public" / "edge-bundle" / "fr.json"
STORIES_JSON = ROOT / "mobile" / "src" / "kidStories.json"
OUT_HTML = ROOT / "docs" / "pedagogy-review.html"

TIERS = [
    ("age_5_7", "5–7 ans", "Sens & analogie"),
    ("age_8_10", "8–10 ans", "Cause → effet"),
    ("age_11_13", "11–13 ans", "Collège (Cycle 4)"),
    ("high_school", "Lycée", "Éduscol 2de / Spé"),
    ("undergrad", "Fac", "Modèle universitaire"),
]


def esc(text: str | None) -> str:
    return html.escape(text or "", quote=True)


def render_card(exp: dict, story: dict | None, obj_label: str) -> str:
    eid = exp["id"]
    is_gold = story is not None
    badge = (
        '<span class="badge is-gold">Pilote Gold-10</span>'
        if is_gold
        else '<span class="badge is-draft">Corpus standard</span>'
    )

    tiers_html = []
    for tier_key, tier_label, tier_sub in TIERS:
        script = ((exp.get("flow") or {}).get("sharing") or {}).get(tier_key, {}).get("script", "")
        full_exp = (exp.get("tiers") or {}).get(tier_key, {}).get("explanation", "")
        same_as_script = script.strip() == full_exp.strip()
        tiers_html.append(
            f"""<div class="tier-col">
              <div class="tier-head"><strong>{esc(tier_label)}</strong><span>{esc(tier_sub)}</span></div>
              <p class="tier-script">{esc(script)}</p>
              {"" if same_as_script else f'<details class="tier-full"><summary>Texte complet / Approfondir</summary><p>{esc(full_exp)}</p></details>'}
            </div>"""
        )

    story_html = ""
    if story:
        choices_html = "".join(
            f"""<div class="choice-row {'is-closer' if c.get('isCloser') else ''}">
              <strong>{esc(c['label'])}</strong>
              <span>{esc(c['reply'])}</span>
            </div>"""
            for c in story.get("choices", [])
        )
        beats_html = "".join(
            f"""<li>
              <strong>{b['step']}. {esc(b['title'])}</strong>
              <div><em>5–7 ans :</em> {esc(b['text'])}</div>
              {f'<div><em>8–10 ans :</em> {esc(b["textOlder"])}</div>' if b.get('textOlder') else ''}
            </li>"""
            for b in story.get("beats", [])
        )
        story_html = f"""
        <section class="story-box">
          <div class="story-meta">
            <div><strong>Ancrage programme :</strong> {esc(story.get('curriculumAnchor', ''))}</div>
            <div><strong>Piège évité :</strong> {esc(story.get('pedagogyNotes', ''))}</div>
          </div>
          <div class="story-grid">
            <div>
              <h4>1 · Le mystère (Prédiction sans échec)</h4>
              <p class="mystery-q">{esc(story.get('mysteryQuestion', ''))}</p>
              {choices_html}
            </div>
            <div>
              <h4>2 · Histoire synchronisée (3 temps)</h4>
              <ol class="beats-list">{beats_html}</ol>
              <p class="play-prompt"><strong>3 · Teste toi-même :</strong> {esc(story.get('playPrompt', ''))}</p>
            </div>
          </div>
        </section>"""

    sources = exp.get("sources") or []
    sources_str = " · ".join(
        f'<a href="{esc(s["url"])}" target="_blank" rel="noopener noreferrer">{esc(s.get("title", s["url"]))}</a>'
        if s.get("url")
        else esc(f"{s.get('title', '')} ({s.get('locator', '')})".strip(" ()"))
        for s in sources
    )

    return f"""
    <article class="lesson-card {'is-gold' if is_gold else 'is-standard'}" data-id="{esc(eid)}" data-gold="{'1' if is_gold else '0'}" data-status="pending">
      <header class="card-head">
        <div>
          <div class="card-eyebrow">{badge}<span class="obj-pill">{esc(obj_label)}</span><code class="exp-id">{esc(eid)}</code></div>
          <h2>{esc(exp['title'])}</h2>
        </div>
        <div class="review-controls" role="group" aria-label="Statut de relecture pour {esc(exp['title'])}">
          <button type="button" class="rev-btn" data-set-status="ok">Validé ✓</button>
          <button type="button" class="rev-btn" data-set-status="clarify">À clarifier</button>
          <button type="button" class="rev-btn" data-set-status="error">Erreur</button>
        </div>
      </header>

      <div class="duo-strip">
        <div><strong>Idée clé (Duo) :</strong> {esc((exp.get('flow') or {}).get('key_idea', ''))}</div>
        <div><strong>Détail adulte :</strong> {esc((exp.get('flow') or {}).get('adult_detail', ''))}</div>
      </div>

      <div class="tiers-grid">
        {"".join(tiers_html)}
      </div>

      {story_html}

      <footer class="card-foot">
        <div class="sources-line"><strong>Sources :</strong> {sources_str or 'Aucune source renseignée'}</div>
        <label class="note-wrap">
          <span>Remarque relecteur :</span>
          <input type="text" class="rev-note" placeholder="Ex. : simplifier le mot « compresseur » en 8-10, ou OK prêt à publier…" />
        </label>
      </footer>
    </article>"""


def build_review_page() -> Path:
    exps_data = json.loads(EXPERIENCES_JSON.read_text(encoding="utf-8"))
    fr_data = json.loads(FR_JSON.read_text(encoding="utf-8"))
    stories_data = json.loads(STORIES_JSON.read_text(encoding="utf-8"))

    objects_map: dict[str, str] = fr_data.get("objects") or {}
    stories_map: dict[str, dict] = stories_data.get("stories") or {}
    experiences: list[dict] = exps_data["experiences"]

    # Put Gold-10 first in deterministic order, then remaining 35 alphabetically
    gold_order = list(stories_map.keys())
    experiences_sorted = sorted(
        experiences,
        key=lambda e: (
            0 if e["id"] in stories_map else 1,
            gold_order.index(e["id"]) if e["id"] in stories_map else 999,
            e["id"],
        ),
    )

    cards_html = "\n".join(
        render_card(e, stories_map.get(e["id"]), objects_map.get(e["object"], e["object"]))
        for e in experiences_sorted
    )

    page = f"""<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Zoum — Feuille de relecture pédagogique (Gold-10 & Corpus)</title>
  <style>
    :root {{
      --bg: #F6F0E4;
      --paper: #FFFBF2;
      --card: #F3EAD9;
      --ink: #25221D;
      --muted: #5A5246;
      --border: #D9CCB8;
      --cobalt: #294F9F;
      --cobalt-soft: #E4ECF8;
      --copper: #B84A32;
      --copper-soft: #FBE9E3;
      --sage: #2F7A52;
      --sage-soft: #E2F2E8;
      --gold: #8A6208;
      --gold-soft: #FCF0CE;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
      padding: 24px 18px 64px;
    }}
    .wrap {{ max-width: 1260px; margin: 0 auto; }}
    .hero {{
      background: var(--paper);
      border: 1.5px solid var(--border);
      border-radius: 22px;
      padding: 22px 24px;
      margin-bottom: 18px;
      box-shadow: 0 8px 24px rgba(37, 34, 29, 0.06);
    }}
    .hero h1 {{ margin: 0 0 6px; font-size: 1.65rem; letter-spacing: -0.02em; }}
    .hero p {{ margin: 0 0 14px; color: var(--muted); max-width: 78ch; }}
    .toolbar {{
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
    }}
    .btn-group {{ display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }}
    button {{
      font: inherit;
      font-weight: 700;
      font-size: 0.88rem;
      border-radius: 999px;
      border: 1.5px solid var(--border);
      background: var(--paper);
      color: var(--ink);
      padding: 8px 14px;
      cursor: pointer;
    }}
    button.is-active {{
      background: var(--cobalt);
      border-color: var(--cobalt);
      color: #fff;
    }}
    button.is-export {{
      background: var(--ink);
      border-color: var(--ink);
      color: var(--paper);
    }}
    .stats {{
      font-size: 0.86rem;
      font-weight: 700;
      color: var(--muted);
    }}
    .lesson-card {{
      background: var(--paper);
      border: 1.5px solid var(--border);
      border-radius: 20px;
      padding: 18px 20px;
      margin-bottom: 18px;
      box-shadow: 0 6px 18px rgba(37, 34, 29, 0.05);
      page-break-inside: avoid;
    }}
    .lesson-card[data-status="ok"] {{ border-color: var(--sage); }}
    .lesson-card[data-status="clarify"] {{ border-color: var(--gold); }}
    .lesson-card[data-status="error"] {{ border-color: var(--copper); }}
    .card-head {{
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
      margin-bottom: 12px;
    }}
    .card-eyebrow {{ display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 4px; }}
    .badge {{
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 800;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }}
    .badge.is-gold {{ background: var(--gold-soft); color: var(--gold); }}
    .badge.is-draft {{ background: var(--card); color: var(--muted); }}
    .obj-pill {{ font-weight: 700; font-size: 0.84rem; color: var(--cobalt); }}
    .exp-id {{ font-size: 0.78rem; color: var(--muted); background: var(--card); padding: 2px 7px; border-radius: 6px; }}
    .card-head h2 {{ margin: 0; font-size: 1.24rem; }}
    .review-controls {{ display: flex; gap: 6px; flex-wrap: wrap; }}
    .rev-btn {{ padding: 6px 12px; font-size: 0.82rem; }}
    .lesson-card[data-status="ok"] .rev-btn[data-set-status="ok"] {{ background: var(--sage); border-color: var(--sage); color: #fff; }}
    .lesson-card[data-status="clarify"] .rev-btn[data-set-status="clarify"] {{ background: var(--gold); border-color: var(--gold); color: #fff; }}
    .lesson-card[data-status="error"] .rev-btn[data-set-status="error"] {{ background: var(--copper); border-color: var(--copper); color: #fff; }}
    .duo-strip {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 10px;
      background: var(--card);
      border-radius: 14px;
      padding: 12px 14px;
      font-size: 0.9rem;
      margin-bottom: 12px;
    }}
    .tiers-grid {{
      display: grid;
      grid-template-columns: repeat(5, minmax(175px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }}
    @media (max-width: 1060px) {{
      .tiers-grid {{ grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }}
    }}
    .tier-col {{
      background: #fff;
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }}
    .tier-head {{ display: flex; justify-content: space-between; align-items: baseline; gap: 6px; border-bottom: 1px solid var(--card); padding-bottom: 5px; }}
    .tier-head strong {{ font-size: 0.9rem; color: var(--cobalt); }}
    .tier-head span {{ font-size: 0.74rem; color: var(--muted); }}
    .tier-script {{ margin: 0; font-size: 0.88rem; }}
    .tier-full summary {{ cursor: pointer; font-size: 0.78rem; font-weight: 700; color: var(--cobalt); }}
    .tier-full p {{ margin: 6px 0 0; font-size: 0.82rem; color: var(--muted); }}
    .story-box {{
      background: var(--cobalt-soft);
      border: 1px solid #C5D6F2;
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }}
    .story-meta {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 8px;
      font-size: 0.83rem;
      margin-bottom: 12px;
      padding-bottom: 10px;
      border-bottom: 1px solid #C5D6F2;
    }}
    .story-grid {{
      display: grid;
      grid-template-columns: 1fr 1.35fr;
      gap: 14px;
    }}
    @media (max-width: 820px) {{
      .story-grid {{ grid-template-columns: 1fr; }}
    }}
    .story-grid h4 {{ margin: 0 0 6px; font-size: 0.9rem; color: var(--cobalt); }}
    .mystery-q {{ margin: 0 0 8px; font-weight: 700; font-size: 0.94rem; }}
    .choice-row {{
      background: #fff;
      border-radius: 10px;
      padding: 8px 10px;
      margin-bottom: 6px;
      font-size: 0.84rem;
      border: 1px solid var(--border);
    }}
    .choice-row.is-closer {{ border-color: var(--sage); background: var(--sage-soft); }}
    .choice-row strong {{ display: block; margin-bottom: 2px; }}
    .beats-list {{ margin: 0 0 8px; padding-left: 18px; font-size: 0.85rem; }}
    .beats-list li {{ margin-bottom: 6px; }}
    .play-prompt {{ margin: 0; font-size: 0.86rem; background: var(--paper); padding: 8px 10px; border-radius: 10px; }}
    .card-foot {{
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px;
      align-items: center;
      font-size: 0.82rem;
      color: var(--muted);
    }}
    .sources-line a {{ color: var(--cobalt); }}
    .note-wrap {{ display: flex; align-items: center; gap: 8px; flex: 1 1 320px; }}
    .note-wrap input {{
      flex: 1;
      font: inherit;
      padding: 7px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: #fff;
      color: var(--ink);
    }}
    .is-hidden {{ display: none !important; }}
    @media print {{
      body {{ background: #fff; padding: 0; }}
      .toolbar, .review-controls, .note-wrap {{ display: none !important; }}
      .lesson-card {{ box-shadow: none; break-inside: avoid; }}
    }}
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <h1>Zoum — Relecture pédagogique (Pilote Gold-10 &amp; Corpus complet)</h1>
      <p>
        Compare côte à côte les 5 tranches d’âge (5–7 ans, 8–10 ans, 11–13 ans, Lycée, Fac) ainsi que les histoires interactives
        en 3 temps pour les 10 objets phares du quotidien. Coche chaque fiche (sauvegardé localement dans ton navigateur) puis exporte le bilan.
      </p>
      <div class="toolbar">
        <div class="btn-group">
          <button type="button" id="filter-gold" class="is-active">Pilote Gold-10 (10)</button>
          <button type="button" id="filter-all">Tout le corpus ({len(experiences_sorted)})</button>
          <button type="button" id="filter-issues">À clarifier / Erreurs</button>
          <span class="stats" id="review-stats"></span>
        </div>
        <div class="btn-group">
          <button type="button" class="is-export" id="btn-export-md">Exporter Markdown</button>
          <button type="button" id="btn-print">Imprimer / PDF</button>
        </div>
      </div>
    </header>
    <main id="cards-root">
      {cards_html}
    </main>
  </div>
  <script>
    const STORAGE_KEY = 'zoum_pedagogy_review_v1';
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{{}}');
    let activeFilter = 'gold';

    const cards = [...document.querySelectorAll('.lesson-card')];
    const statsEl = document.getElementById('review-stats');

    function save() {{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      updateStats();
    }}

    function applyFilter() {{
      for (const card of cards) {{
        const isGold = card.dataset.gold === '1';
        const status = card.dataset.status || 'pending';
        let show = true;
        if (activeFilter === 'gold') show = isGold;
        else if (activeFilter === 'issues') show = status === 'clarify' || status === 'error';
        card.classList.toggle('is-hidden', !show);
      }}
      document.getElementById('filter-gold').classList.toggle('is-active', activeFilter === 'gold');
      document.getElementById('filter-all').classList.toggle('is-active', activeFilter === 'all');
      document.getElementById('filter-issues').classList.toggle('is-active', activeFilter === 'issues');
      updateStats();
    }}

    function updateStats() {{
      const visible = cards.filter(c => !c.classList.contains('is-hidden'));
      const ok = visible.filter(c => c.dataset.status === 'ok').length;
      const clarify = visible.filter(c => c.dataset.status === 'clarify').length;
      const err = visible.filter(c => c.dataset.status === 'error').length;
      statsEl.textContent = `${{ok}}/${{visible.length}} validées · ${{clarify}} à clarifier · ${{err}} erreurs`;
    }}

    for (const card of cards) {{
      const id = card.dataset.id;
      const saved = state[id] || {{ status: 'pending', note: '' }};
      card.dataset.status = saved.status || 'pending';
      const noteInput = card.querySelector('.rev-note');
      noteInput.value = saved.note || '';

      card.querySelectorAll('.rev-btn').forEach(btn => {{
        btn.addEventListener('click', () => {{
          const next = btn.dataset.setStatus;
          const cur = card.dataset.status;
          card.dataset.status = cur === next ? 'pending' : next;
          state[id] = {{ status: card.dataset.status, note: noteInput.value }};
          save();
          if (activeFilter === 'issues') applyFilter();
        }});
      }});

      noteInput.addEventListener('input', () => {{
        state[id] = {{ status: card.dataset.status, note: noteInput.value }};
        save();
      }});
    }}

    document.getElementById('filter-gold').addEventListener('click', () => {{ activeFilter = 'gold'; applyFilter(); }});
    document.getElementById('filter-all').addEventListener('click', () => {{ activeFilter = 'all'; applyFilter(); }});
    document.getElementById('filter-issues').addEventListener('click', () => {{ activeFilter = 'issues'; applyFilter(); }});
    document.getElementById('btn-print').addEventListener('click', () => window.print());

    document.getElementById('btn-export-md').addEventListener('click', () => {{
      const lines = ['# Relecture pédagogique Zoum', ''];
      for (const card of cards) {{
        const id = card.dataset.id;
        const st = card.dataset.status;
        const note = card.querySelector('.rev-note').value.trim();
        if (card.dataset.gold === '1' || st !== 'pending' || note) {{
          const title = card.querySelector('h2').textContent;
          const icon = st === 'ok' ? '✅' : st === 'clarify' ? '⚠️' : st === 'error' ? '❌' : '⬜';
          lines.push(`- ${{icon}} **${{title}}** (\\`${{id}}\\`)${{note ? ' — ' + note : ''}}`);
        }}
      }}
      const blob = new Blob([lines.join('\\n') + '\\n'], {{ type: 'text/markdown;charset=utf-8' }});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'zoum-relecture-pedagogique.md';
      a.click();
    }});

    applyFilter();
  </script>
</body>
</html>
"""
    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(page, encoding="utf-8")
    return OUT_HTML


if __name__ == "__main__":
    out = build_review_page()
    print(f"Generated {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)")
