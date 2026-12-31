# Supremacy 2020 — Rules of Play v2.8

> Source: Command Post Games, Copyright © 2013
> Structured for digital engine implementation

## 1. Object

Finish the game as the Supreme Superpower with the highest Net Worth.

## 2. Setup

### Superpowers (8 max)

| Superpower    | Color       | Status   |
|---------------|-------------|----------|
| USA           | Green       | Core     |
| Commonwealth  | Purple      | Core     |
| EU            | Blue        | Core     |
| Russia        | Orange/Red  | Core     |
| China         | Red         | Core     |
| Japan         | Light Green | Core     |
| Brazil        | Orange      | Optional |
| Middle East   | —           | Optional |

If fewer players than superpowers, unplayed superpowers are treated as individual minor power areas.

### Starting Resources (per player)

- 1 Strategic Reserve card
- 3 Random Company cards (6 in Fast Game)
- $7,000 BL cash
- 9 Armies/Navies (any combination, player's choice)
  - Armies placed in any home country area
  - Navies placed in adjacent sea areas

### Commodities Market

Place 3 markers at the higher $500 BL price (position 5): Oil, Minerals, Grain.

### Misdeal

A player may declare a misdeal **once**: discard hand and draw new cards.

### Game Variants

- **Fast Game**: 6 starting cards. All players start with ICBM technology.
- **Slow Game**: Cannot research ICBM/ABM until turn 3.

## 3. Sequence of Play

Each turn consists of phases in order. Each player conducts their phase one at a time in **random order** (draw from cup).

1. **Salaries** (simultaneous, mandatory)
2. **Trade**
3. **Combat**
4. **Redeploy**
5. **Build**

## 4. Salaries Phase

**Mandatory. Simultaneous.**

| Step | Action |
|------|--------|
| 1    | Pay $50 BL per open Company Card |
| 2    | Pay $10 BL per Army and Navy on the board |
| 3    | Pay interest on Loans to the bank |
| 4    | Receive interest on Bonds from the bank |
| 5    | Record new production from open companies |

### Company Cards

- **Open**: Pay salary → card face up → produces resources
- **Closed**: Don't pay salary → card face down → no production
- Closed companies can still be viewed by other players. Never hidden.

### Seizure

Players that control an area MAY seize any and all company cards in that area **at any time**.

**Control** = you have an army in the area, OR it is your unoccupied home area.

### Disbanding

You may disband forces by not paying their salary. Remove them from the board.

### Loans & Bonds

Players may borrow from the World Bank at any time in $1,000 BL (trillion) amounts.

**Interest Table** (applies to both loans and bonds):

| Position | 1    | 2    | 3    | 4    | 5    | 6    | 7    | 8    | 9    | 10   | 11   | 12   |
|----------|------|------|------|------|------|------|------|------|------|------|------|------|
| Interest | $100 | $100 | $200 | $300 | $400 | $700 | $800 | $1,200 | $1,400 | $1,800 | $2,400 | $3,200 |

- Loans: player pays bank during salaries.
- Bonds: bank pays player during salaries.
- Players may pay a loan early (before Salaries) but still must pay interest.
- Players may sell bonds back to bank at any time for face value.

### Default

If a player cannot pay their loan interest → **Bankruptcy** (see Ending the Game).

### Personal Loans

Players may borrow from other players at any mutually agreed terms. Not enforceable under rules. Cannot trigger bankruptcy.

### Record New Production

Add resources from open companies to Strategic Reserves. Resources beyond maximum capacity are **lost**.

### Naval Blockade

If you control **all** adjacent sea areas to a company, you may declare a Naval Blockade and take those resources.

- Control = at least 1 Navy, while enemy has none in that sea area.
- Multiple players may collectively blockade.
- Players may blockade some resources and let others through.
- Areas with no adjacent sea areas cannot be blockaded.
- Announce after recording production. Blockaded player loses production but does not get salaries back.

## 5. Trade Phase

### Commodities Market

- Price tracked on map in $100 BL increments (positions 1–10).
- **Buying** → price rises (move marker right by quantity traded).
- **Selling** → price falls (move marker left by quantity traded).
- Each player: buy OR sell each resource, total of 3 trades per phase.
- **Cannot** buy and sell the SAME resource in 1 turn.
- Can only trade quantities that fit on Strategic Reserve.
- Price cannot exceed track min/max but trading continues at boundary prices.

### Private Trade

After all market trades, players may privately trade with each other for any terms, including gifts. Private trades are **only** allowed at this time.

## 6. Combat Phase

### Turn Order

Active player makes 1 Attack (Conventional or Strategic). Then each defender may make 1 counter-attack (against any target). Then active player can continue attacking or pass. Draw next active player.

### Conventional Attack

| Step | Procedure |
|------|-----------|
| 1    | **Logistics**: Attacker spends 1 set of resources (1 mineral + 1 oil + 1 grain) |
| 2    | **Identify**: Up to 3 Operations |
| 3    | **Fire**: Each participating Army/Navy rolls 1 die simultaneously. Remove 1 enemy piece per 4-6 result. |
| 4    | **Occupy**: If all defending armies destroyed, attacker may immediately occupy (no resource cost) |
| 5    | **Defender Reinforce**: 1 Redeployment at regular costs |
| 6    | **Attacker Reinforce**: 1 Redeployment at regular costs |

- If no defending armies → attacker wins automatically, no combat.
- **Operation** = pieces in 1 area attacking defenders in an adjacent area.
- Operations can be separate/independent or combined.

### Blitz Attack

Multiple Operations in the same areas → successive rounds of combat (roll, remove, roll again, etc.).

### Minor Power Armies

- When attacking a minor neutral area, roll 1 die → place that many white armies.
- These are in addition to any armies from arms sales.
- Unplayed Superpower home areas work the same way.
- Minor armies fire **last**: Superpower fires first, remove losses, then minors fire back.

### High Tech Edge

Player with the most ABMs may **re-roll any 3 dice** in a Conventional Attack.

### Naval Operations

- Navies from different players may **coexist peacefully** in the same sea area.
- Any Navy may **contest control** during Combat if there is an active Navy. Triggers immediate Naval Fire.
- Attacker's Navies in an Operation can make 1 move before Fire (pick up/drop off armies, pay oil costs).

### Naval Combat

- Navies fire at enemy navies in their own sea area (not adjacent).
- Navies and Armies in adjacent sea/land areas can fire at each other.
- In Naval Combat, players select their **own** pieces to remove for losses.
- Naval Transports cannot fire.
- If Naval Transport destroyed → transported armies destroyed.
- Transported Armies cannot fire.

### Naval Invasions

Load Armies onto Navies, move, unload into adjacent land areas.

- Must first destroy any Navies contesting the sea area.
- Non-transporting attacking Navies may fire at defending coastal Armies.
- Invading armies must win and occupy or they are destroyed.

### Strategic Attack (ICBM)

| Step | Procedure |
|------|-----------|
| 1    | **Identify**: Attacker designates ICBMs and target areas |
| 2    | **ABMs**: All players with ABMs may fire at ICBMs. Multiple ABMs may target same ICBM. |
| 3    | **Resolve**: Each ABM rolls 1 die. Destroys ICBM on 2-6. Misses on 1. Subtract 1 from roll if defending area you don't control. |

- **ICBMs are consumable** — reduce quantity when fired.
- **ABMs are reusable** — not consumed when fired. Fire every Strategic Attack.
- Attacker may call off launch before step 3 if terms are reached.

### Resolving ICBM Hit

- Destroy ALL Armies and Navies in target area.
- Destroy ALL Company Cards in target area → return to deck. If pulled later in research, money wasted, attempt fails.
- **Contamination**: Place mushroom cloud on LAND area. Permanently destroyed and out of play. Armies may not move through or occupy.
- Sea areas are unharmed and do not count toward Nuclear Winter.

### Multiple City Areas

Some areas (Japan, Brazil) have multiple cities. Must designate specific city as target. Area remains in play until ALL cities destroyed.

## 7. Redeploy Phase

Move forces strategically. **No combat allowed.**

- Armies may only move into **controlled** areas.
- Navies may only move into **unoccupied** sea areas.
- You control: unoccupied home areas + any area with your Army.

### Movement Costs

| Unit | Cost | Range |
|------|------|-------|
| Army | 1 Grain | 1 area |
| Navy | 1 Oil | 3 sea areas |

**Group movement**: 1 resource moves a whole group:
- Each piece in 1 designated area → any destination in range; OR
- Any units → same designated destination area.

### Rail Transport

Spend 1 Oil (instead of Grain) → armies travel unlimited distance through continuous controlled land areas.

### Air Lift

Spend 1 Oil → airlift 3 Armies to any controlled area.

### Naval Transport

Navies pick up Armies (3 max) from adjacent land area → transport → drop in another controlled adjacent land area.

### Impassable Terrain

Armies cannot attack or move across thick area borders on map.

### Choke Points

Grey line + ball on map. The control area (grey ball) determines who controls passage.

- Navies cannot cross choke point line without permission of controller.
- If control area is neutral, all players may freely move through.

## 8. Build Phase

### Build Costs

| Cost | Resources | Result |
|------|-----------|--------|
| $300 BL | 1 mineral + 1 oil + 1 grain | 3 Armies and/or Navies |
| $500 BL | 1 mineral | 1 ICBM |
| $1,000 BL | 2 minerals | 1 ABM |

### Placement

- Armies: controlled home area city.
- Navies: any sea area adjacent to controlled home area (even if enemy navies present).
- Must build in **sets of 3** (armies/navies). Cannot build 1 or 2.

### Constraints

- Must research technology before building ICBMs/ABMs.
- Can borrow cash but **cannot** borrow resources during Build. (Can during Trade.)
- May purchase arms — see Arms Sales.

### Simultaneous Phase

If all players agree, conduct simultaneously. Otherwise random order.

## 9. Research

Occurs during Build Phase. Players may make up to **3 research attempts** per turn.

### Procedure

1. Announce type: mineral, oil, grain, ICBM, or ABM.
2. Flip cards one at a time from global deck, paying **$200 BL each**.
3. When first card of announced type is reached → **success**. Remove card from deck.
4. Player may **halt** before finding a match → **fail**. No card, money spent is lost.
5. Non-matching flipped cards return to deck and reshuffle.

### Company Card Success

Player keeps the card. Subject to seizure if in another superpower's territory.

### Tech Card Success

- Player gains technology unlock (ICBM or ABM).
- Return tech card to deck and reshuffle.
- May build exactly 1 unit this turn (cash cost included in research). Must pay mineral cost.
- Next turn onward: build as many as resources allow.

## 10. Arms Sales

After building, players may sell newly built forces to other players or Minor Powers.

- Minors pay **2× build cost** in cash.
- Minors sell weapons for **2× what they paid**.
- If Minors have ICBMs, they **always** fire at any player that attacks them.

## 11. Ending the Game

Game ends at predetermined time/turn OR when only 1 player remains.

Winner = highest **Net Worth**.

### Net Worth Calculation

| Asset | Value |
|-------|-------|
| Cash | Face value |
| Company Cards | $1,200 BL each |
| Blockaded Companies | $600 BL each |
| Armies & Navies | $200 BL each |
| ICBMs | $1,000 BL each |
| ABMs | $2,000 BL each |
| Bonds | + face value |
| Loans | − face value |

### Nuclear Winter

- 12th nuclear **land** detonation → roll die → nuclear winter on 6.
- Each subsequent detonation adds +1 to result.
- Player that triggered nuclear winter finishes **last**.
- All other players ranked by Net Worth.

### Conquest

A player is conquered if all undestroyed home cities are controlled by another player at end of Attack phase.

**Result:**
- Remove all conquered player's Armies and Navies.
- Remove from turn order.
- Erase any loans.
- Conquering player takes: cash + bonds, Strategic Reserve (allows doubles including loans/bonds).
- Company cards remain in play, must be seized.
- If ICBM destroys all cities: player can still win (calculate Net Worth at end of Attack phase, save for comparison). Then apply conquest except: cash returns to bank, Strategic Reserve out of play.

### Bankruptcy

When a player cannot make loan payment during Salaries:
- Remove pieces from board.
- Cash returns to bank.
- Strategic Reserve out of play.
- Company cards remain in play, face up, open to seizure.
