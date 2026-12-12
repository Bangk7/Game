# Interactive Battle Engine — Design Specification v7

> Status: **DESIGN APPROVED / IMPLEMENTATION NOT YET STARTED**
>
> Scope: This document records only the v7 corrections to v6. All v6 decisions not repeated here remain unchanged.

## 0. Baseline and scope

- Baseline `engine.js` SHA: `9400cc9e794149e4cf1608119bda0f4b01a57493`
- Baseline file length: 1,212 lines.
- Reference behavior: `processTurn()` around line 1023, stun branch around lines 1029–1033.
- `simulateBattle()` must not be modified.
- Existing 66 assertions must remain unchanged and continue to pass.
- This specification does not authorize changing existing files, committing code, or opening a code PR by itself.

## 1. Replace impossible bootstrap test

### 1.1 Remove v6 test

Remove `T_bootstrap_06`, which claimed bootstrap could cross a round boundary while at least one player unit remained alive and all enemies were faster.

That scenario is impossible under the specified bootstrap behavior:

1. `getTurnOrder()` includes living units and sorts them by SPD.
2. If at least one player unit is alive, that unit appears in round 1's order.
3. When the bootstrap reaches that player actor, B2.7 stops and sets `phase = 'awaiting_action'`.
4. If all player units are dead before that point, the KO check finishes the battle instead.

Do not change B2.7 to force bootstrap past a living player actor.

### 1.2 Replacement test: T_bootstrap_06r

With both teams populated and at least one living player, even when enemies have higher SPD:

- After `createBattleSession()`, assert `getBattleState(sessionId).turnNumber === 1`.
- Bootstrap must not advance to round 2 while a living player actor is available.

Round transition remains covered by `T_advance_09` during `executeAction()`, when the player action has completed and the engine advances through enemies into the next round.

## 2. Reset triggeredThisTurn for every non-null unit

### 2.1 Required behavior

At the beginning of round 1 (B1) and every subsequent round (B2.10), reset `triggeredThisTurn = false` for every non-null unit on both sides, including dead units.

Equivalent pseudocode:

```javascript
for each side in ['player', 'enemy']:
  for each slot 0..5:
    if (battle[side][slot] !== null):
      battle[side][slot].stratagemState.triggeredThisTurn = false
```

Do not add an `unit.alive` condition. This must match `simulateBattle()`, which checks only whether `list[i]` is non-null.

## 3. Exact stun event operation order

When B2.6 encounters an actor with `actor.statuses.stunTurns > 0`, perform these operations in exactly this order:

```javascript
var stunBefore = actor.statuses.stunTurns;
actor.statuses.stunTurns = actor.statuses.stunTurns - 1;
var stunAfter = actor.statuses.stunTurns;

battle.interactiveEvents.push({
  type: 'stun_skip',
  turn: battle.turnNumber,
  side: actor.side,
  slot: actor.slot,
  heroId: actor.heroId,
  stunTurnsBefore: stunBefore,
  stunTurnsAfter: stunAfter
});

decrementOtherStatuses(actor);
```

Requirements:

- Decrement `stunTurns` exactly once in B2.6.
- `stunTurnsAfter` must be the actual value read after decrement.
- Push the event to `battle.interactiveEvents`, never to `battle.steps`.
- Do not call `Math.random()` in this sequence.
- Call `decrementOtherStatuses(actor)` after pushing the event.
- No additional stun decrement is allowed in B2.6b or B2.10.

## 4. Enemy action execution, counter flushing, and KO checks

### 4.1 Counter flush ownership

The existing functions already flush pending counters internally:

- `executeBasicAttack()` calls `flushPendingCounters(battle)` at its end.
- `executeSkillAction()` calls `flushPendingCounters(battle)` at its end.
- `executeComboAction()` calls `flushPendingCounters(battle)` at its end.

Therefore B2.8 must not call `flushPendingCounters()` or `processCounter()` again.

### 4.2 B2.8 exact sequence

For a living enemy actor that has passed the burn and stun checks:

1. B2.8a: `action = determineAction(actor, battle)`.
2. B2.8b: Dispatch exactly one action:
   - Basic: `executeBasicAttack(actor, battle)`.
   - Skill: `executeSkillAction(actor, action.skill, battle)`.
   - Combo: mark `battle.comboUsedThisRound[actor.side][action.combo.id] = true`, then call `executeComboAction(actor, action.combo, battle)`.
3. B2.8c: Call `decrementOtherStatuses(actor)` exactly once, after the execute function.
4. B2.8d: Do not call `flushPendingCounters()` or `processCounter()` in B2.8. The execute function owns that work.

### 4.3 Add B2.6b: KO check after stun skip

After the five B2.6 stun operations, call `checkWinCondition(battle)`.

If a winner is returned:

- Set `battle.phase = 'finished'`.
- Set `battle.winner` and `battle.endReason = 'ko'`.
- Return from the advance loop.

The current stun branch does not itself deal damage, but this check mirrors the structure of `simulateBattle()`, which checks the win condition after `processTurn()` returns early for stun.

### 4.4 Complete B2 operation order

| Step | Operation | KO check |
|---|---|---|
| B2.2 | Get actor; if `!actor.alive`, advance to B2.10 | No |
| B2.3 | `processBurn(actor)` | No |
| B2.4 | `checkWinCondition(battle)` after burn processing | Yes |
| B2.5 | If actor is dead, advance to B2.10 | No |
| B2.6 | Stun event sequence and status decrement | No |
| B2.6b | `checkWinCondition(battle)` after stun skip | Yes |
| B2.7 | If actor is player, set `phase = 'awaiting_action'` and return | No |
| B2.8 | Execute enemy action, then decrement other statuses once | No |
| B2.9 | `checkWinCondition(battle)` after action processing | Yes |
| B2.10 | Advance pointer, handle round transition and MAX_TURNS | No |

## 5. Parity: compare steps directly and keep events separate

### 5.1 Battle-step parity

Interactive and automatic modes reuse the same action and combat primitives. `stun_skip` is not a battle step in either mode.

Therefore compare `resultAuto.steps` and the interactive internal `steps` directly, with no filtering, normalization, or skipped elements. Compare:

- Array length and each corresponding step.
- `actionType`, `actorSide`, `actorSlot`, `actorId`, `comboId`.
- Every target's `dmg`, `heal`, `negated`, `isCrit`, `statusApplied`, `hpAfter`, `rageAfter`, `maxHp`, and `shield`.
- `actorRageAfter`.

### 5.2 Interactive-event separation

- `interactiveEvents` exists only on sessions created by `createBattleSession()`.
- `simulateBattle()` output schema remains unchanged and has no `interactiveEvents` field.
- Do not compare events between the two modes.
- Verify event shape and behavior separately with the stun tests.

### 5.3 No premature parity claim

Do not claim parity is achieved until `T_parity_01..06` and the new tests pass in an actual runtime.

### 5.4 Preserve existing simulation and regression suite

- Do not modify `simulateBattle()`.
- Do not modify the existing 66 assertions in `tests.js`.
- Re-run the existing suite and require 100% pass.

## 6. Test changes introduced by v7

### 6.1 Removed and replacement test

| Test | Change |
|---|---|
| `T_bootstrap_06` | Remove: scenario is impossible under the bootstrap invariant. |
| `T_bootstrap_06r` | Add: after bootstrap with both teams populated and at least one living player, `turnNumber === 1`. |

### 6.2 New stun tests

| Test | Purpose |
|---|---|
| `T_stun_11` | Verify event `stunTurnsBefore` and `stunTurnsAfter` reflect actual values and differ by exactly 1. |
| `T_stun_12` | Verify stun decrements exactly once during B2.6 and is not decremented again in B2.6b/B2.10. |
| `T_stun_13` | Verify no `stun_skip` event appears in `battle.steps`. |
| `T_stun_14` | Wrap `Math.random`; advancing through stun must make zero RNG calls. |

### 6.3 New enemy-advance tests

| Test | Purpose |
|---|---|
| `T_advance_11` | Spy on `flushPendingCounters`; verify one internal flush per executed action and no extra B2.8 flush. |
| `T_advance_12` | Spy on `decrementOtherStatuses`; verify exactly one call per enemy action, after execution. |
| `T_advance_13` | Spy on `checkWinCondition`; verify checks at B2.4, B2.6b, and B2.9 as applicable. |

### 6.4 New parity tests

| Test | Purpose |
|---|---|
| `T_parity_steps_no_filter` | Assert equal step-array lengths and deep equality for every corresponding step, with no filtering. |
| `T_parity_events_separate` | Verify automatic result has no `interactiveEvents` field and interactive session has an events array, possibly empty. |

### 6.5 New triggeredThisTurn tests

| Test | Purpose |
|---|---|
| `T_bootstrap_reset_triggered_01` | After a round transition during `executeAction()`, verify even dead units have `triggeredThisTurn = false`. |
| `T_bootstrap_reset_triggered_02` | Verify reset applies to every non-null unit without checking `alive`; compare against automatic simulation after the same number of rounds. |

The v7 report estimates approximately 160 new test cases and 410–490 new assertions. These are estimates, not verified runtime totals; report actual counts after implementation and execution.

## 7. Baseline confirmations

| Item | Required state |
|---|---|
| Baseline `engine.js` | SHA `9400cc9e794149e4cf1608119bda0f4b01a57493`, 1,212 lines |
| `simulateBattle()` | Unchanged |
| Existing 66 assertions | Unchanged; must pass 100% when rerun |
| Trace comparison | Direct step-by-step comparison; no filtering |
| `interactiveEvents` vs `battle.steps` | Separate collections; auto simulation has no events field |
| Parity claim | Not established until runtime tests pass |
| Code changes in this design phase | None |
| Commits / code PRs in this design phase | None |

## 8. Approval and implementation boundary

**Version 7 design is approved.** The design review is closed; no Version 8 design report is required for the five corrections documented here.

DeepSeek may begin implementation using this specification and the unchanged v6 decisions for all topics not repeated in this document (including `targetSlots`, enemy advance in `executeAction`, `resolveCurrentActor`, `statusApplied`, schemas, and error codes).

Implementation must preserve the existing simulation path and regression tests. Parity remains unproven until the runtime test results are available.
