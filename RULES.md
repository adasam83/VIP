# VIP — Game Rules

A 2-player grid strategy board game. Each player commands a squad of five
characters, one of whom is their **VIP**. Capture the enemy VIP to win.

> This document folds in a number of clarifying rulings (marked **Ruling**)
> made to resolve ambiguities in the original rules description. Anything
> not covered by a Ruling is taken from the original description as-is.

---

## 1. Board

- The board is a grid **8 squares wide** by **11 squares tall**.
- Columns are numbered 1–8 (left to right); rows are numbered 1–11
  (bottom to top). A square is written `(col, row)`.
- **Row 6** (the middle row) is the **river**: no piece may ever end a
  move there, but pieces may pass over/through it while moving.
  - **Ruling:** crossing the river costs **no movement points** — it does
    not count as one of the squares in a move's distance. E.g. a piece
    with 3 movement can go from row 5 to row 8 (3 squares of actual
    progress: row 5→7, 7→8, plus the free river hop) — see Ruling in
    §3.2 for the precise pathing model.
  - Row 6 does **not** block a path — the free river hop simply skips it.
- Rows 1–5 belong to the player who sets up on row 1 ("South"). Rows
  7–11 belong to the player who sets up on row 11 ("North"). Which side
  of the river a square is on is what "own side" / "opponent's side"
  means throughout these rules.

### 1.1 Jails

- Each side has a **jail**: a 1×2 pair of squares that holds pieces
  captured from the *opponent*.
  - Jail at `(7,1)` + `(8,1)` (bottom-right, on the South player's home
    side) holds pieces captured **from the North player**.
  - Jail at `(1,11)` + `(2,11)` (top-left, on the North player's home
    side) holds pieces captured **from the South player**.
- **Ruling:** jail squares are impassable terrain, like the river's
  landing restriction but stricter — no piece may move onto **or
  through** an occupied jail square. (An empty jail square, e.g. after a
  successful rescue, is likewise never a legal square to move through or
  land on — it's reserved for captures only.)
- A jail holds at most **2** captured pieces at a time. If a 3rd piece
  from the same side would be sent to that jail, it instead waits in an
  unlimited-capacity **reserve** (off-board, not tied to a specific
  square) and cannot be targeted for rescue until one of the 2 jail
  slots is freed by a successful rescue.

### 1.2 Sneaker areas

- Each side has a **sneaker area**: a 2×2 block of squares that only the
  *enemy's* sneaker may ever enter (not even the area-owner's own
  sneaker may enter it).
  - Area at `(1,3)`, `(1,4)`, `(2,3)`, `(2,4)` — on the South side; only
    the North player's sneaker may enter.
  - Area at `(7,8)`, `(7,9)`, `(8,8)`, `(8,9)` — on the North side; only
    the South player's sneaker may enter.
- While the enemy sneaker is standing in the sneaker area, it **cannot
  be attacked or forced into a fight**, even if an enemy piece is
  adjacent to it from outside the area.
- **Ruling:** for every piece other than the eligible enemy sneaker,
  sneaker-area squares are impassable terrain — they cannot be entered
  or passed through.
- The sneaker leaves the area using normal movement rules, whenever its
  owning player chooses to move it out.

<!-- BOARD_DIAGRAM -->

---

## 2. Setup

- Each side's squad has exactly 5 characters:
  - 1 **VIP**
  - 1 **Sneaker**
  - 1 **Doctor**
  - 2 **Normals**
- Each player privately arranges their 5 characters anywhere on their
  own home row: row 1 for the South player, row 11 for the North player.
  (Column placement is entirely the player's choice.)
- Both players roll a standard 6-sided die. Whoever rolls higher goes
  first.
  - **Ruling:** on a tie, both players re-roll until one side is higher.

---

## 3. Turn structure

On a player's turn:

1. **Choose a piece.** Select any one of your remaining (on-board, not
   jailed) pieces to move.
2. **Roll.** Roll one 6-sided die.
3. **Compute movement allowance:** die roll, adjusted by the mover's
   movement modifier (§3.1), floored at 0.
4. **Move.** Move the chosen piece up to that many squares (§3.2). The
   player may choose to move fewer squares than the maximum, including
   choosing not to move at all.
5. **Resolve any triggered fight** (§4), if movement stopped next to an
   enemy piece.
6. Turn passes to the opponent — **unless** a fight was won by the
   mover and the mover's piece remains adjacent to another surviving
   enemy piece, in which case see §4.3 (forced immediate counter-fight).

### 3.1 Movement modifiers

| Character | Modifier |
|---|---|
| Doctor | +1 |
| VIP | −1 |
| Sneaker | −1 |
| Normal | none |

Examples: Doctor rolling a 4 may move up to 5 squares. VIP or Sneaker
rolling a 1 cannot move at all (allowance floors at 0, not negative).

### 3.2 Movement rules (pathing)

- Movement is **orthogonal only** — one square at a time, up/down/
  left/right. (No diagonal movement.)
- A piece's path may not pass through or land on a square already
  occupied by any other piece (friend or enemy), or through/onto an
  impassable square (jail, or a sneaker area the mover isn't eligible
  for). Movement must stop short of such a square.
- **Ruling (river hop):** the river (row 6) can never be a landing
  square, but a path may cross it. Crossing it is free — it does not
  consume one of the piece's movement-allowance squares. Concretely: if
  a piece has an allowance of *N*, it can advance up to *N* squares of
  actual row/column progress, and if that path happens to cross row 6,
  the crossing doesn't cost an extra point and the piece simply isn't
  allowed to stop with row=6.
- **Ruling (fight interrupts movement):** movement is resolved one
  square at a time. The instant the moving piece becomes **adjacent**
  to any enemy piece — including mid-path, before the player's full
  allowance is used — movement stops immediately at that square and a
  fight is triggered (§4). The player does not choose to continue past
  this; it happens automatically, even if it means the move is shorter
  than the rolled allowance.
- **Adjacency** (used everywhere in these rules — fight triggers,
  rescue eligibility, sneaker-area protection) means the four
  orthogonally neighboring squares (up/down/left/right). Diagonals do
  **not** count as adjacent.
  - **Ruling:** since adjacency is orthogonal-only, a piece can be
    adjacent to at most 4 enemy pieces at once.

---

## 4. Fighting

A fight is triggered whenever a piece's movement ends on a square
adjacent to one or more enemy pieces (whether because the player chose
to stop there, or because movement was auto-interrupted per §3.2).

### 4.1 Choosing the opponent (multiple adjacent enemies)

If the piece that just moved (the **attacker**) is now adjacent to 2 or
more enemy pieces, roll a die to determine which enemy piece (the
**defender**) the fight is against:

- 2 adjacent enemies: roll 1–3 → Enemy A, 4–6 → Enemy B.
- 3 adjacent enemies: roll 1–2 → A, 3–4 → B, 5–6 → C.
- 4 adjacent enemies (all four orthogonal neighbors occupied by
  enemies): roll 1–2 → A, 3 → B, 4–5 → C, 6 → D.

**Ruling:** the original rules only spell out the split for 2 and 3
opponents. The general formula used above (and needed since orthogonal
adjacency allows up to 4 enemies at once) is: label the adjacent
enemies A, B, C, … in a fixed order (e.g. clockwise starting north),
and for a roll `r` (1–6) against `N` enemies, the target index is
`floor((r-1) * N / 6)`. This reproduces the 2- and 3-enemy examples
exactly and extends consistently to 4.

### 4.2 Resolving a fight

1. The **attacker** (the piece that moved into/triggered the fight)
   rolls a die and computes an **attack score** = die roll ± attack
   modifier (§4.4).
2. The **defender** rolls a die and computes their attack score the
   same way.
3. Higher attack score wins. **On a tie, the piece on its own side of
   the river wins.** This is always well-defined: because the river
   (row 6) is one square thick and can never be landed on, two
   orthogonally adjacent squares are always in the same territorial
   region (both in rows 1–5, or both in rows 7–11) — so in any fight,
   exactly one of the two combatants is on home territory and the
   other is on foreign territory. The home piece wins ties.
4. **If the defender wins:** the attacker's piece is sent to the
   defender's side's jail (or reserve, if that jail is full).
5. **If the attacker wins:** the defender's owner rolls a die:
   - 1–3: the defender's piece is **killed** (removed from the board
     permanently).
   - 4–6: the defender's piece is sent to the attacker's side's jail
     (or reserve, if full).
6. **Win condition:** if the losing piece in any fight is the VIP, the
   game ends immediately and the VIP's owner loses — **regardless of
   whether the outcome would have been jail or death.** A VIP is never
   actually placed in a jail cell; capturing it (by any fight outcome)
   ends the game on the spot.

### 4.3 Forced immediate counter-fight

If the attacker won their fight (§4.2) and is still adjacent to another
surviving enemy piece, the attacker's turn ends there anyway (per §3
step 6) — they do **not** get to fight the second enemy on the same
turn, even though they're still adjacent to it.

On the opponent's very next turn, that surviving adjacent piece **must**
immediately fight the piece that's adjacent to it — no movement phase,
no choice of a different piece.

- **Ruling:** for the purposes of resolving this forced fight (§4.2),
  the forced piece is treated as the **attacker** (the initiator) and
  the piece that fought and won last turn is treated as the
  **defender** — even though the forced piece never physically moved.
  This matches the original phrasing that the forced piece is "deemed
  to have moved into battle."
  - If the forced piece wins, the other player rolls the kill-vs-jail
    die (§4.2 step 5).
  - If the forced piece loses, it's simply sent to jail (§4.2 step 4;
    no death roll).

### 4.4 Attack modifiers

| Character | Modifier |
|---|---|
| Doctor | −1 attack |
| VIP, on own side of the river | +1 attack |
| VIP, on opponent's side of the river | +2 attack |
| Sneaker | none |
| Normal | none |

Attack scores are not capped or floored — they can be computed as 0 or
negative, or above 6, and are compared as-is.

---

## 5. Jail & rescue

- To attempt a rescue, move one of your own pieces onto a square
  **adjacent** to the jail holding your captured teammate (see §1.1 for
  jail locations; jail squares themselves cannot be entered).
- If that destination square is also adjacent to an enemy piece, the
  normal fight-interrupt rule applies (§3.2) — you fight that enemy
  first, exactly like any other move.
  - **Ruling:** if you win that fight, your turn does **not** end there
    — you still get to attempt the rescue roll immediately afterward,
    in the same turn. (This is an explicit exception to the general
    "turn ends when the battle finishes" rule in §3 step 6, since
    reaching the jail was the point of the move.)
  - If you lose that fight, your piece is captured as normal and the
    rescue attempt never happens.
- **Rescue roll**, once your piece is adjacent to the jail (and any
  required fight has been won):
  - If the rescuer is the **Doctor**, the rescue succeeds automatically
    — no roll needed.
  - If the rescuer is the **VIP**, roll a die: 3–6 succeeds, 1–2 fails.
  - Any other rescuer: roll a die: 5–6 succeeds, 1–4 fails.
- If **2 pieces** are currently held in that jail, the rescuer's owner
  chooses which of the two is being rescued.
- **On success:** both the rescuer and the freed piece are immediately
  moved to *any* squares on their own side of the river, chosen by
  their owner, as long as neither destination square is adjacent to an
  enemy piece. (This is a placement, not a normal move — it isn't
  limited by movement allowance or a legal path.)
- **On failure:** nothing moves. The rescuer's piece simply remains on
  the square it moved to this turn, the captured piece stays in jail,
  and the turn passes to the opponent.

