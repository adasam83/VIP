# VIP — Game Rules

A grid strategy board game. Each player commands a squad of five characters,
one of whom is their **VIP**. Capture the enemy VIP to win.

The rules in §§1–5 are the **Classic** map: two players, one 8×11 board.
Before a game starts, the players vote for a map (§6). Classic is one of
eight maps. The other seven change the board, and some change how a fight
or a capture is resolved. Where a variant is silent, Classic rules apply.

> This document folds in a number of clarifying rulings (marked **Ruling**)
> made to resolve ambiguities in the original rules description. Anything
> not covered by a Ruling is taken from the original description as-is.

---

## 1. Board

Classic uses one board. Variant maps in §6 reuse this coordinate system
unless a map says otherwise.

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
   choosing not to move at all. Choosing not to move does not start a
   rescue, except when a piece that has failed a rescue roll stays in
   order to try again (§5.4).
5. **Resolve any triggered fight** (§4), if movement stopped next to an
   enemy piece. A rescue attempt can also require a jail-guard fight
   before the rescue roll; that fight is part of this same turn (§5.2).
6. Turn passes to the opponent — **unless** a fight was won by the
   mover and the mover's piece remains adjacent to another surviving
   enemy piece, in which case see §4.3 (forced immediate counter-fight).
   Finish any rescue attempt first (§5). Judge the §4.3 condition only
   afterward, on the position the attempt leaves behind. A successful
   rescue places both pieces on squares that are not adjacent to any
   enemy, so no forced counter-fight follows it.

**Ruling (CPU turns):** when the side to move is a CPU, the turn passes
on its own once that side's action is finished — a move, a fight, a
jail rescue (including any jail-guard fight and the rescue roll), a
ladder climb, or an extension action. The human player
is not asked to confirm or end the CPU's turn. A human side still
chooses when a quiet turn ends.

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
  rescue eligibility, jail guards, sneaker-area protection) means the
  four orthogonally neighboring squares (up/down/left/right). Diagonals
  do **not** count as adjacent.
  - **Ruling:** since adjacency is orthogonal-only, a piece can be
    adjacent to at most 4 enemy pieces at once.

---

## 4. Fighting

A fight is triggered whenever a piece's movement ends on a square
adjacent to one or more enemy pieces (whether because the player chose
to stop there, or because movement was auto-interrupted per §3.2).

A rescue attempt can also force a fight against a jail guard (§5.2)
before the rescue roll. Resolve that fight with this section even when
the rescuer did not move this turn, and even when the guard is adjacent
to the jail but not to the rescuer. §5.2 states which piece is the
attacker.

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
exactly and extends consistently to 4. §5.2 uses the same split to
choose one guard when more than one enemy is adjacent to a jail. Label
the guards themselves; they are not always the enemies adjacent to the
rescuer. A Classic jail has only three adjacent squares, so that roll is
never the 4-enemy case on Classic. A variant jail in §6 can have more
adjacent squares; when four or more guards are present, use the 4-enemy
row, and the formula above if there are more than four.

### 4.2 Resolving a fight

1. The **attacker** (the piece that moved into the fight, or that §4.3
   or §5.2 deems to have moved into battle) rolls a die and computes an
   **attack score** = die roll ± attack modifier (§4.4).
2. The **defender** rolls a die and computes their attack score the
   same way.
3. Higher attack score wins. **On a tie, the piece on its own side of
   the river wins.** This is always well-defined: because the river
   (row 6) is one square thick and can never be landed on, two
   orthogonally adjacent squares are always in the same territorial
   region (both in rows 1–5, or both in rows 7–11) — so in any fight,
   exactly one of the two combatants is on home territory and the
   other is on foreign territory. The home piece wins ties. A jail-guard
   fight whose two pieces are not on adjacent squares (§5.2) is covered
   by the same rule on Classic: both squares still lie on the jail-owner's
   side of the river, so the guard is the home piece and wins the tie.
   A variant map uses the tie-break in §6 when that map replaces this
   step.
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
turn, even though they're still adjacent to it. A jail-guard fight
that §5.2 still requires is not that second fight; the Ruling below
says when it happens.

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
- **Ruling:** "no second enemy on the same turn" does not delay a
  jail-guard fight that §5.2 still requires before a rescue roll. That
  fight happens on the rescuer's turn. The forced counter-fight in this
  section is judged only after the rescue attempt is over, and only on
  the same condition as above: the attacker won and is still adjacent
  to another surviving enemy on the board as it then stands.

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

The rescue roll (§5.3) happens only when one of your pieces is in
position beside the jail that holds a captured teammate, and only after
any fight required below has been won. A piece gets into position by
moving onto a square adjacent to that jail (§5.1), or by staying there
to retry after a failed rescue roll (§5.4). A captive in the reserve
(§1.1) cannot be rescued until it occupies a jail slot.

### 5.1 Arrival

- To get into position by moving, move one of your own pieces onto a
  square **adjacent** to the jail holding your captured teammate (see
  §1.1 for Classic jail locations, and §6 for the jail on the chosen
  map; jail squares themselves cannot be entered). On Underground the
  jails are Overground, so the rescuer must be on the Overground square
  adjacent to that jail.
  Movement still stops the instant that piece becomes adjacent to any
  enemy (§3.2). If it is stopped on a square that is not adjacent to
  the jail, it is not yet in position to rescue.
- If that destination square is also adjacent to an enemy piece, the
  normal fight-interrupt rule applies (§3.2) — you fight that enemy
  first, exactly like any other move. If more than one enemy is
  adjacent to the destination, §4.1 chooses the defender.
  - **Ruling:** if you win that fight, your turn does **not** end there
    — you still get to attempt the rescue immediately afterward, in the
    same turn: the jail-guard check (§5.2), then the rescue roll (§5.3)
    if you are still able to make it. (This is an explicit exception to
    the general "turn ends when the battle finishes" rule in §3 step 6,
    since reaching the jail was the point of the move.)
  - If you lose that fight, your piece is captured as normal and the
    rescue attempt never happens.
- If the destination is not adjacent to any enemy, there is no arrival
  fight. Go on to the jail-guard check (§5.2).
- If the enemy fought on arrival is itself adjacent to the jail, that
  fight **is** the jail-guard fight and it satisfies §5.2. Do not fight
  a second guard, and do not roll §4.1 again, just because another
  enemy is also adjacent to the jail.
- If the enemy fought on arrival is **not** adjacent to the jail,
  winning it does not satisfy §5.2. When §5.2 still requires a guard
  fight, that second fight happens on this same turn, before the rescue
  roll — the same exception as the ruling above.

### 5.2 Guard at the jail

- **Ruling (jail guard):** when a player attempts a rescue, if an enemy
  piece is adjacent to that jail, the rescuer must fight one such enemy
  before the rescue roll can happen. Adjacent to the jail means adjacent
  to either of its two squares. Captives in the jail, and pieces in the
  reserve, are not guards. If no enemy is adjacent to the jail, there is
  no guard fight.
- A guard has to be adjacent to the jail, not necessarily to the
  rescuer. On Classic the jail on row 1 is touched by `(6,1)`, `(7,2)`,
  and `(8,2)`, and the jail on row 11 is touched by `(1,10)`, `(2,10)`,
  and `(3,11)`. Those three squares are not all adjacent to one another:
  `(6,1)` is not adjacent to `(7,2)` or to `(8,2)`, and `(3,11)` is not
  adjacent to `(1,10)` or to `(2,10)`. A guard on one of those squares
  still has to be fought when the rescuer is standing on another. Other
  maps list their jails in §6; the guards are the enemy pieces on
  squares that orthogonally touch either jail square on that map. If the
  arrival fight (§5.1) was already fought against a guard, that was this
  fight; do not fight again. An in-place retry (§5.4) has no arrival
  fight, so the fight in this section is fought on its own, including
  when the chosen guard is adjacent to the rescuer.
- If more than one enemy is adjacent to the jail, and §5.1 has not
  already fought one of them, choose exactly one defender with the §4.1
  split, applied to **those guards** (2 guards: roll 1–3 / 4–6; 3
  guards: roll 1–2 / 3–4 / 5–6; 4 guards: roll 1–2 → A, 3 → B, 4–5 → C,
  6 → D). If more than four guards are present, use the §4.1 formula.
  Label them in the same fixed order §4.1 uses (clockwise starting
  north). Defeating that one guard is enough. Any other guard still
  adjacent to the jail is not fought on this turn.
- **Ruling (Maze walls):** a wall still forbids a fight across that wall
  (§6.3). A guard that shares a walled edge with the rescuer is not
  fought. Any other guard adjacent to the jail is still fought under
  this section, including a guard the rescuer is not adjacent to.
- **Ruling:** resolve the guard fight under §4.2–§4.4. The rescuer is
  the **attacker** and the chosen guard is the **defender**, including
  when the rescuer did not move this turn and when the two pieces are
  not adjacent to each other. Initiating the rescue deems the rescuer
  to have moved into battle, the same way §4.3 deems a forced piece to
  have moved. A VIP captured in this fight ends the game immediately,
  as in any other fight (§4.2); the VIP is not placed in the jail.
  Attack modifiers are the ordinary values for the squares the pieces
  occupy (§4.4, or the modifier §6 gives for that map). On Classic a VIP
  rescuer is on the opponent's side of the river, so it attacks at +2,
  not the +1 it would have on its own side.
- **Ruling:** the tie-break for that map applies, and it is still
  well-defined without a new tie rule. On Classic, Flag, Maze, Lava
  Bridge, Volcano, Portal, and Underground, every square adjacent to a
  jail is on the jail-owner's side. The guard belongs to that jail's
  owner, so the guard is on its own side. The rescuer is the other
  player's piece, so the rescuer is on foreign territory even though
  both pieces stand on that same side. The guard wins a tie. On
  Four-Player, §6.8 applies: the guard is on its own territory and the
  rescuer is not, so the guard wins a tie.
- If the rescuer wins the guard fight, attempt the rescue roll
  immediately (§5.3). If the rescuer loses, the rescuer is captured
  under §4.2 and the rescue roll never happens.
- This guard fight is not the forced counter-fight of §4.3, and §4.3
  does not postpone it. Whether a forced counter-fight is owed is
  decided only after the rescue attempt is finished, from the board as
  it then stands (§3 step 6, §4.3).

### 5.3 Rescue roll

- **Rescue roll**, once the piece is adjacent to the jail and every
  fight required by §5.1 and §5.2 has been won (or no such fight was
  required):
  - If the rescuer is the **Doctor**, the rescue succeeds automatically
    — no roll needed.
  - If the rescuer is the **VIP**, roll a die: 3–6 succeeds, 1–2 fails.
  - Any other rescuer, including a **Normal**, a **Sneaker**, or an
    extension piece: roll a die: 5–6 succeeds, 1–4 fails.
- If **2 pieces** are currently held in that jail, the rescuer's owner
  chooses which of the two is being rescued.
- **On success:** both the rescuer and the freed piece are immediately
  moved to *any* squares on their own side of the river, chosen by
  their owner, as long as neither destination square is adjacent to an
  enemy piece. (This is a placement, not a normal move — it isn't
  limited by movement allowance or a legal path.) Because that
  placement leaves neither piece adjacent to an enemy, no forced
  counter-fight (§4.3) follows a successful rescue.
- **On failure:** nothing moves. The rescuer stays on the square it
  occupies, the captured piece stays in jail, and the turn passes to
  the opponent. If the rescuer won a fight this turn and is still
  adjacent to a surviving enemy, §4.3 applies to that enemy on the
  opponent's next turn. The rescuer may retry from this square (§5.4).

### 5.4 Retrying a failed rescue

- **Ruling (retry without moving away):** a **Normal**, a **Sneaker**,
  an extension piece, or the **VIP** that fails the rescue roll while
  adjacent to the jail may attempt that roll again on its owner's next
  turn without moving away first. Staying on that same adjacent square is enough — either
  by choosing to move zero squares, or because the movement allowance
  is 0. The piece does not have to leave the square and re-enter it.
  - This includes the **VIP**, whose rescue fails on 1–2, and any other
    rescuer whose rescue fails on 1–4: a **Normal**, a **Sneaker**, or
    an extension piece. The **Doctor** succeeds automatically and never
    fails a rescue roll, so a Doctor does not retry under this rule.
  - The retry is the same §5.3 roll, not a new table. The VIP still
    needs 3–6. Any other rescuer still needs 5–6.
  - The turn is otherwise a normal §3 turn: choose this piece and roll
    for movement, then leave it where it stands. Staying put does not
    trigger a §3.2 movement fight. The jail-guard check (§5.2) still
    applies before the retry roll; if a guard is adjacent to the jail,
    the rescuer is the attacker in that fight.
  - **Ruling:** another failure renews the same permission. The piece
    may keep retrying in place on later turns of its owner for as long
    as it remains on that square and the jail still holds a teammate
    who can be rescued. Spending an intervening turn on a different
    piece does not cancel the permission, and does not force this piece
    to move away before it can try again.
  - Moving the piece off that square ends the in-place retry. A later
    move onto a square adjacent to the jail — including a different
    square beside the same jail — is a new arrival (§5.1), so pathing
    and any fight-interrupt apply again.
  - A forced counter-fight the opponent is owed (§4.3) is still
    resolved on the opponent's turn. The retry happens only if this
    piece is still on that square afterward.

---

## 6. Map voting and variant maps

### 6.1 Choosing a map

A game is always one of these eight maps: **Classic**, **Flag**, **Maze**,
**Lava Bridge**, **Volcano**, **Portal**, **Underground**, and
**Four-Player**.

Before setup, each side votes for one map.

- In a local two-player game, Player 1 (South) votes first. The device is
  then passed, and Player 2 (North) votes without being shown Player 1's
  choice.
- Against a CPU, the human votes and the CPU votes as well. The CPU's
  vote is a uniform random map. It is revealed together with the human's
  vote.
- If both votes name the same map, that map is played.
- If the votes differ, one of the two voted maps is chosen with equal
  probability (a coin flip). Both votes, and which map won, are shown
  before setup begins.

**Ruling:** Four-Player is the only map with more than two sides. When it
wins the vote, two CPU players are added so the match has four sides.
South (bottom) and, in a local two-player game, North (top) stay human.
West and East are CPUs. Against a CPU from the start, North is a CPU too,
so the human plays South against three CPUs. Turn order around the board
is South → East → North → West.

Sections 6.2–6.7 use the same coordinates as the rest of these rules:
column 1–8 from left to right, **row 1 at the bottom** (South / Player 1),
**row 11 at the top** (North / Player 2), river on row 6. On screen, row
11 is the top edge. Four-Player (§6.8) is larger and numbers rows from
the top; that exception is called out there.

Anything a variant does not change still follows §§1–5. In particular,
movement is still orthogonal, occupied squares still block, and a fight
still stops movement.

### 6.2 Flag

Two win conditions: capture the enemy VIP (§4.2), **or** have any of your
pieces stand orthogonally **or diagonally** next to the enemy flag.
Standing on the enemy flag counts as well. Diagonals count only for this
flag check, not for fights or rescues.

Layout, in addition to the ordinary river on row 6:

- North flag at `(8, 11)`. South flag at `(1, 1)`.
- North jail, `(7, 10)` and `(8, 10)`, holds pieces captured by North.
- South jail, `(1, 2)` and `(2, 2)`, holds pieces captured by South.
- North sneaker area, the 2×2 at columns 2–3 and rows 10–11. Only the
  South sneaker may enter.
- South sneaker area, the 2×2 at columns 6–7 and rows 1–2. Only the
  North sneaker may enter.

**Ruling:**

- No piece may move onto or be placed on **its own** flag, during setup
  or later. The enemy flag is not blocked that way; reaching it wins.
- A VIP may not enter the three on-board squares that touch its own flag
  (orthogonal and diagonal). For the North flag those are `(7, 11)`,
  `(7, 10)`, and `(8, 10)`. For the South flag those are `(1, 2)`,
  `(2, 2)`, and `(2, 1)`. Other pieces of that side may stand there, which
  blocks the enemy from using that square to touch the flag.

### 6.3 Maze

The river is the ordinary Classic river. Walls are impassable edges
between orthogonally adjacent squares. Nobody may move across a wall, and
nobody may fight across one. Movement stays orthogonal, so a piece cannot
slip diagonally through a corner where walls meet.

Jails (barred 2×1, impassable like any jail):

- North jail: `(1, 9)` and `(2, 9)`.
- South jail: `(7, 3)` and `(8, 3)`.

Sneaker areas (1×2, touching the river). Their borders are ordinary
sneaker-area edges, not walls, so the eligible sneaker walks in and out
normally:

- On the North side, column 8, rows 7–8. Only the South sneaker may enter.
- On the South side, column 1, rows 4–5. Only the North sneaker may enter.

Walls in the North half (rows 7–11). A horizontal wall is the edge between
the two named rows, in the named columns. A vertical wall is the edge
between the two named columns, on the named row.

- Between rows 11 and 10: columns 1, 2, 3, and 5.
- Between rows 10 and 9: columns 3 and 7.
- Between rows 9 and 8: columns 3 and 4. (Columns 1–2 on this line are the
  jail boundary, not an extra wall.)
- Between rows 8 and 7: columns 2, 5, and 6.
- Between columns 1 and 2: row 7.
- Between columns 3 and 4: row 8.
- Between columns 4 and 5: rows 9 and 7.
- Between columns 5 and 6: rows 10, 9, and 8.
- Between columns 6 and 7: row 9.
- Between columns 7 and 8: row 10. (Rows 7–8 between columns 7 and 8 are
  the sneaker-area border, not walls.)

The South half (rows 1–5) is the 180° rotation of that half: every wall
endpoint `(c, r)` is copied to `(9-c, 12-r)`. Row 6 has no walls.

### 6.4 Lava Bridge

Row 6 is not a Classic river. It can be entered.

- **Lava** (orange): row 6, columns 1–3 and 6–8. Stepping onto lava
  immediately sends that piece to the opponent's jail (or the reserve, if
  that jail is full). A VIP that steps onto lava loses at once, the same
  as a VIP capture. There is no fight and no death roll. Lava is not a
  square you can pass through; the piece is removed on entry.
- **Bridge** (brown): row 6, columns 4–5. These two squares are the only
  safe crossing. They are ordinary landable squares.

Jails, each a vertical 2×1 on a side edge:

- North jail: `(1, 8)` and `(1, 9)`.
- South jail: `(8, 3)` and `(8, 4)`.

Sneaker areas, each a horizontal 2×1 beside the crossing:

- North side, `(6, 7)` and `(7, 7)`. Only the South sneaker may enter.
- South side, `(2, 5)` and `(3, 5)`. Only the North sneaker may enter.

**Bridge combat** (also used by Volcano, §6.5, for row 6):

- If both pieces are on row 6 and the attack scores are equal, **roll the
  fight again**. There is no home-side tie-break on a double row-6 fight.
- If one piece is on row 6 and the other is not, the fight is treated as
  happening on the **off-row piece's side** (the territory that piece is
  actually standing in). The tie-break is that side's home piece.
- A VIP standing on row 6 gets **+1 attack**, not +2, even when the fight
  is counted as the opponent's side. A VIP off row 6 uses the ordinary
  +1 / +2 modifier.

### 6.5 Volcano

There is no Classic river. Orange squares are walkable and hazardous.
Stepping onto orange during a move rolls a die. **Ruling:** that die is
rolled **once per move**, not once per orange square. Crossing two or
three orange squares in the same move still rolls once; the result covers
every orange square in that move. If the piece ends the turn on orange
and a later turn steps onto orange again, that later turn rolls once
more (one roll per turn that newly steps on orange).

**Ruling:** when more than one path reaches the chosen square within the
movement allowance, the piece takes a path that steps on the fewest
orange squares. If any path inside the allowance steps on none, that
orange-free path is used and the hazard die is not rolled.

- **5 or 6:** the volcano erupts. The piece is **killed** (removed
  permanently, not jailed). If it is a VIP, that player loses.
- **1–4:** the piece survives and the rest of the move continues. Further
  orange squares in that same move are not rolled again.

Orange squares:

- Singles: `(3, 11)`, `(5, 9)`, `(4, 3)`, `(6, 1)`.
- Row 7: columns 1, 4, 5, 6, and 8. Columns 2, 3, and 7 are safe.
- Row 6: every column.
- Row 5: columns 1, 2, 3, 5, 6, and 7. Columns 4 and 8 are safe.

A phoenix mark is drawn in the middle of the orange band. It does not
occupy a square and does not change movement.

Jails, barred 2×1 in the back corners (those squares are not part of the
home row's free placements):

- North jail: `(1, 11)` and `(1, 10)`.
- South jail: `(8, 1)` and `(8, 2)`.

Sneaker areas, 2×2:

- North side, columns 7–8, rows 9–10. Only the South sneaker may enter.
- South side, columns 1–2, rows 2–3. Only the North sneaker may enter.

Fights that involve **row 6** use Lava Bridge combat (§6.4): both pieces
on row 6 re-roll a draw; one piece on row 6 counts the fight as the other
piece's side; a VIP on row 6 gets +1 attack instead of +2.

### 6.6 Portal

The grey river is impassable as a place to stand. Row 6 is still crossed
with the ordinary free hop, **except** the edge blocks, which seal the
side columns: `(1, 5)`, `(1, 7)`, `(8, 5)`, and `(8, 7)` cannot be entered
or hopped through. Columns 2–7 still hop row 6 normally.

- **Portals** at `(1, 8)` and `(8, 4)`. Only a **VIP** or a **Doctor** uses
  them. Stepping onto one portal moves that piece to the other portal.
  - If the far portal is empty, the piece arrives there. Enemies adjacent
    to the arrival square trigger an ordinary fight.
  - If a friendly piece is on the far portal, the step is illegal.
  - If an enemy is on the far portal, stepping onto the near portal starts
    a fight with that enemy. The mover does not share the far square. If
    the mover wins and the enemy leaves the square, the mover then
    finishes the crossing. If the mover loses, the mover is captured from
    the near portal and does not cross.
  - Any other piece may stand on a portal square; it does not teleport.
- **VIP areas**, 2×2. **Ruling:** only that side's VIP may enter its own
  area. Every other piece treats it as impassable. North's area is columns
  4–5, rows 8–9. South's area is columns 4–5, rows 3–4. Outside those
  squares, normal pieces follow the ordinary board rules.
- **Public sneaker areas**, 2×1. Any sneaker, of either side, may enter
  either area. North's box is `(4, 7)` and `(5, 7)`. South's box is
  `(4, 5)` and `(5, 5)`.
  - Two sneakers inside the **same** public box can fight each other.
  - A sneaker inside a public box and a piece outside it cannot fight,
    even when they are orthogonally adjacent. Movement does not stop for
    that outside piece. This replaces ordinary one-way sneaker-area
    protection for these boxes only.

Jails, 1×2 in the back corners:

- North jail: `(8, 11)` and `(8, 10)`.
- South jail: `(1, 1)` and `(1, 2)`.

### 6.7 Underground

Two full 8×11 boards are in play at once: **Overground** and
**Underground**. Each has an ordinary river on row 6. All pieces start
Overground, and setup happens only Overground.

**Ladders** sit on both levels at `(3, 9)` and `(6, 3)`. `(3, 9)` is the
left-hand ladder and `(6, 3)` is the right-hand ladder. Overground and
Underground use those same two squares. Stepping onto a ladder moves the
piece to the same square on the other level. The crossing costs one movement point, like any
other step, and **ends that piece's movement for the turn immediately**.
Leftover movement points are not used after the crossing. A friend on the
far ladder blocks the step. An enemy on the far ladder is fought the same
way as an occupied portal (§6.6): win, and you finish the crossing; lose,
and you are captured without switching level. Finishing that crossing also
ends the move.

- While **Underground**, the Sneaker has no −1 movement modifier. It moves
  as a normal piece. Back Overground, the −1 returns. The modifier is the
  one in force when the movement die is rolled.
- Underground has no jails and no sneaker areas, so a sneaker there is not
  protected.
- A capture that sends a piece to jail, including a capture that happens
  Underground, places that piece in the captor's jail on **Overground**.

Overground zones:

- North jail, centered on the back row: `(4, 11)` and `(5, 11)`.
- South jail: `(4, 1)` and `(5, 1)`.
- Two sneaker areas on the North side, both open to the South sneaker:
  column 1 rows 7–8, and column 8 rows 7–8.
- Two sneaker areas on the South side, both open to the North sneaker:
  column 1 rows 4–5, and column 8 rows 4–5.

### 6.8 Four-Player

**This map numbers rows from the top.** Row 1 is the top edge (North's
back rank). Row 16 is the bottom edge (South's back rank). Columns still
run 1–16 from left to right. The other maps in this document do not use
this orientation.

The board is a cross. The four 4×4 corners are not part of the board:

- rows 1–4, columns 1–4 and 13–16
- rows 13–16, columns 1–4 and 13–16

What remains is a central 8×8 (rows 5–12, columns 5–12) plus four wings:

- North (Player 2): rows 1–4, columns 5–12. Sets up on row 1.
- South (Player 1): rows 13–16, columns 5–12. Sets up on row 16.
- West (Player 3): rows 5–12, columns 1–4. Sets up on column 1.
- East (Player 4): rows 5–12, columns 13–16. Sets up on column 16.

Each wing has the usual five-piece squad. Jail squares on a home edge
cannot be used for setup.

**Rivers** in the central 8×8 are grey and cannot be landed on. Crossing
one is a free hop in the direction of movement, as on Classic, except the
center:

- The 2×2 at rows 8–9, columns 8–9 is **one** river. A piece that steps
  into it hops straight across the whole block and comes out the far side.
- Four diagonal lines of single river squares run from that block toward
  the corners of the central 8×8: `(5,5) (6,6) (7,7)`;
  `(12,5) (11,6) (10,7)`; `(5,12) (6,11) (7,10)`;
  `(12,12) (11,11) (10,10)`. Each is hopped like a one-square river.

**Zones**, placed with 90° rotational symmetry. A sneaker area works like
Classic: any enemy sneaker may enter it, and the owner's own sneaker may
not. While inside, that sneaker cannot be attacked from outside.

- Sneaker areas, 2×2: North columns 11–12 rows 3–4; South columns 5–6
  rows 13–14; West columns 3–4 rows 5–6; East columns 13–14 rows 11–12.
- Jails, 2×1: North columns 5–6 row 1; South columns 11–12 row 16; West
  column 1 rows 11–12; East column 16 rows 5–6.

**Territory** (for the VIP's +1/+2 modifier and for tie-breaks) is that
player's wing, plus the quadrant of the center on their side of the
diagonal rivers. A VIP on their own territory has +1 attack; elsewhere,
+2.

**Ruling (tie-break):** if exactly one fighter is on their own territory,
that fighter wins a tied score. If neither is (both are invading a third
player's ground), the defender wins the tie.

**Jails:** a fight that jails an enemy sends that enemy to the **winner's
own** jail, never to another player's. Each jail still holds two; further
captures by that player wait in that captive's reserve until a slot in
that jail opens.

**Eliminating a player:** capturing or killing their VIP removes that VIP
and removes every jailed, reserved, or already-dead piece of that player.
Every piece of theirs that is still alive on the board **joins the
conqueror's side** immediately (same type, new team). The match continues.
Turns skip eliminated players. The last player with a VIP wins.

Rescue, forced counter-fights, and movement otherwise follow §§3–5, with
"your side of the river" meaning your own territory on this board.

### 6.9 Extension pieces

After the map is chosen, the players may add **extensions** — but only on
a map whose back row has room for six pieces. Flag does not, so that vote
is skipped there. Otherwise each of the two voters says Yes or No.
Extensions are on only when both vote Yes. Each player then brings exactly
one extra piece and sets up six.

The four extension pieces are **Archer**, **Warrior**, **Item Finder**,
and **Magic Woman**. No two players may bring the same one.

**Ruling (unique extensions):** choices in a round are simultaneous.
Each choice stays hidden until every player in that round has chosen,
including a CPU, so a human can land on the same piece the CPU chose.
If two or more players choose the same piece, one of them is drawn at
random and keeps it. Everyone who lost that draw must choose again, and
only from the pieces nobody has claimed. A claimed piece is closed.
If a later round collides again, the same tie-break is repeated until
every player holds a different piece. Four players sharing four pieces
can take more than one round.

A CPU that loses a tie-break immediately takes a piece at random from
the ones still open. A human who loses is told who won that piece, and
must pick from the pieces still open.

## 7. The Archer

On a map with at least six legal setup squares for every side, the players
may vote to add one extension piece each. One of those pieces is the
**Archer**.

The Archer carries **two arrows** for the whole game and may fire **at most
one arrow per turn**, and only before moving. Firing is optional. The
Archer may skip the shot and move, or fire and then move when the shot does
not end the turn. With no arrows left, the Archer moves and fights as a
normal piece (no movement modifier, no attack modifier).

**Aim and armor.** The Archer rolls to aim: **1–3 misses**, and the turn
ends with the arrow spent; **4–6 hits**. On a hit the target rolls: **1–2
killed**, **3–5 sent to jail** (or that captive's reserve, if the jail is
full), **6 armor** (the target stays). Killing a VIP with an arrow ends the
game at once, the same as any other VIP capture. The VIP is not placed in
a jail. An arrow loosed at an empty square in range is spent, and the
Archer may still move.

**Range.** An arrow reaches any square within **3 steps**, or **2 steps**
while the Archer itself is standing in a trench. A step is an orthogonal
move, the same as §3.2: up, down, left, or right. The path may turn
corners. It never takes a diagonal step.

- **Ruling:** only the square the Archer is standing on shortens the shot.
  A trench beside the Archer, under the path, or under the target does not
  change the range. A target standing in a trench cannot be shot at all
  (see below). Movement bonuses (War Horn, the Magic Woman) do not add
  steps to an arrow.
- **Ruling (same path as movement):** count one square per orthogonal
  step. The arrow may turn. It does not stop just because a square is
  adjacent to an enemy — that interrupt applies to a walking piece (§3.2),
  not to an arrow. A river is not a square the arrow can stop on. Crossing
  it is free, in the same direction, as in §3.2, and that hop is part of
  the step that entered the river. Walls, jails, sneaker areas the Archer
  cannot enter, and every other impassable square block the arrow exactly
  as they block the Archer's movement. Lava can be entered and ends the
  path, the same as a move onto lava. A volcano square does not block an
  arrow and does not roll a hazard die. A ladder spends the step and ends
  the path, the same as a climb.
- The path cannot enter a square the Archer could not move through, and
  it does not continue past a square that stops it:
  - off the board, or off the part of the board that exists on that map;
  - a maze wall on the edge being crossed;
  - a jail, a forbidden sneaker area, or any other impassable square;
  - lava, once entered;
  - a piece. An attackable enemy on a square the path can reach is a
    target, and the arrow stops on that enemy. A friendly piece blocks
    the square. The Magic Woman, and any piece standing in a trench,
    cannot be shot and block the square. Another orthogonal route may
    go around a blocked square when it still fits in the step budget.

