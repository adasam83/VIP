# CLAUDE.md

Guidance for Claude Code (or any future agent) working in this repository.

## What this repo is

**VIP** is a 2-player grid-based strategy board game (think Stratego-esque
capture-the-flag with dice combat), invented by the repo owner. This repo
is for building a **Python implementation** of it — likely a local
two-player game to start (CLI and/or simple GUI), engine first.

As of this writing, **no game code exists yet** — the repo currently
contains only the rules and this file. The first substantive work in any
fresh session on this repo is almost certainly: design the engine
(board/piece/game-state model) and start implementing it.

## Where the rules are

**[RULES.md](RULES.md) is the single source of truth for the complete,
unambiguous rules.** Read it in full before writing any game logic —
do not re-derive rules from the game's general premise or guess at edge
cases; the ambiguities in the original verbal rules description have
already been found and resolved there.

Every place RULES.md makes a judgment call beyond the original verbal
description is explicitly marked **"Ruling:"** inline, so you can see at a
glance which parts are load-bearing designer decisions vs. restatements
of the original rules. Notable ones worth knowing up front, because they
significantly shape the engine's data model:

- **Coordinates:** `(col, row)`, col 1–8 left→right, row 1–11 bottom→top.
- **Adjacency is orthogonal only** (4-directional) everywhere — fights,
  rescues, sneaker-area protection. A piece can be adjacent to at most 4
  enemies at once.
- **Movement stops the instant it becomes adjacent to an enemy**, even
  mid-path and even if the full dice roll wasn't used — this is checked
  square-by-square, not just at the final destination.
- **Occupied squares block movement paths** (no passing through friend or
  foe); the river (row 6) crossing is free (no movement-point cost) but
  jail squares and off-limits sneaker-area squares are fully impassable.
- **Any VIP capture (jail-bound or kill-bound outcome) ends the game
  instantly** — a VIP is never actually placed in a jail cell.
- The forced counter-fight (§4.3 in RULES.md) has non-obvious role
  assignment (the piece that didn't move is treated as the attacker) —
  this is easy to get backwards, re-read that section carefully when
  implementing combat resolution.
- Tie-break in combat ("own side wins") is always well-defined by
  construction (see §4.2) — don't add extra tie-handling logic.
- The 4-simultaneous-adjacent-enemies dice split (§4.1) is a formula
  generalized from the original 2-/3-enemy examples, not stated outright
  in the original description.

A rendered board diagram + a PDF write-up of the rules (rules text +
diagram) live in [`docs/`](docs/) — see `docs/board.svg` and
`docs/VIP-rules.pdf`. Regenerate them with `docs/generate_rules_pdf.py`
if RULES.md changes in a way that affects the diagram or the PDF should
be refreshed.

## Repo / environment notes

- GitHub repo: https://github.com/adasam83/VIP (private, owned by
  `adasam83`), created via `gh repo create`.
- Default branch is `main`.
- No package manifest (`pyproject.toml`/`requirements.txt`), no license,
  and no Python version has been chosen yet — treat these as open and use
  reasonable modern defaults (e.g. Python 3.11+, `pyproject.toml`) unless
  told otherwise.
- No test framework is set up yet; `pytest` is a reasonable default.

## Git workflow — commit and push on every change

**The repo owner wants every code change committed and pushed to
`origin/main` as it happens** — not batched up and pushed only at the
end of a session. Treat this as standing authorization to run `git add`
/ `git commit` / `git push` for this repo without pausing to ask each
time, for regular incremental development work. This does not extend to
destructive or history-rewriting operations (force-push, reset --hard,
amending already-pushed commits, etc.) — those still require checking in
first, per normal safety practice.
