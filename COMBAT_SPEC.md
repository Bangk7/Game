# Combat Specification v2.1 (MVP)

> Status: Owner-approved gameplay rules, 2026-12-12. This records the rules supplied and confirmed by the Owner. It does not approve a game engine, runtime, UI, or production architecture.

## 1. Battle setup
- Portrait 9:16 presentation; two sides with six formation slots each.
- Front row: slots 0, 1, 2. Back row: slots 3, 4, 5.
- Null/empty slots are valid and must be ignored safely.
- MVP sandbox makes all 12 listed heroes freely selectable; rarity metadata is retained for later expansion.
- Maximum battle length: 20 rounds.

## 2. Round and action order
- Each round orders living units by speed descending.
- Equal speed: player side first, then lower slot index.
- Defeated units skip their action.
- Burn ticks at the start of the affected unit's turn.
- Stun prevents the unit's action for that turn.
- Silence prevents skill/combo use; basic attack remains available.

## 3. Rage
- Maximum rage: 4.
- Basic attack: actor gains +2 rage; each target hit gains +1 rage.
- Skill/combo: actor consumes 4 rage; each target hit gains +1 rage.
- A target gains +1 rage when hit even if its shield absorbs all HP damage.
- Burn and counter grant no rage. Rage is capped at 4.

## 4. Skills and combos
- At 4 rage, a unit uses its available combo if its partner is alive and that combo has not already been used by its side this round; otherwise it uses its own skill.
- A combo consumes 4 rage from the acting hero only. The partner is not charged.
- The same combo pair cannot activate more than once per side per round, regardless of which partner acts first. The lock resets each new round.
- tu_kham triggers on skill or combo cast and grants +1 rage to an ally carrying du_du, at most once per round.
- du_du grants +15% skill/combo damage and +1 starting rage when paired with an allied tu_kham.

## 5. Damage, shields, and mitigation
- Damage uses effective ATK and effective DEF. Critical multiplier: 1.5x.
- truy_kich checks target HP before damage; below 35% HP grants +30% damage. It has no once-per-turn limit.
- Shields form a cumulative pool; new shields add to the pool. Remaining duration is the maximum duration among applied shields.
- Burn bypasses DEF but can be absorbed by shields.
- AoE applies damage to all valid targets first, then processes counters.
- Counter damage is 0.60 x countering unit's effective ATK, respects target mitigation/shields, grants no rage, cannot chain, and is logged as a separate counter step.
- vo_dich_thuan negates the first incoming damage instance in the battle. Its negateUsed flag is never reset between rounds.
- hut_mau heals 20% of HP damage dealt.
- tram_mac has a 35% silence chance on skill/combo hit and may attempt its trigger at most once per turn, whether the chance succeeds or fails.

## 6. Status rules
- Buffs do not stack: a newly applied ATK/DEF buff replaces previous buff values and duration.
- Shields stack as described above.
- Lữ Bố's before_damage crit bonus applies only to the current attack, not as a lasting status.
- Burn ticks at the start of the affected unit's turn, bypasses DEF, does not grant rage, and is reduced by shields.
- Status duration boundaries must be implemented consistently and covered by tests.

## 7. Target selection
- Supported targets: enemy_front_single, enemy_front_all, enemy_back_all, enemy_all, enemy_column, enemy_top2_hp, enemy_highest_atk, ally_all, ally_front_all, ally_lowest_hp, self.
- Front/back targeting falls back to the opposite row if the preferred row has no living units.
- enemy_column starts from actor.slot % 3, then falls back to the first column containing living enemies.
- enemy_top2_hp ranks by absolute current HP, not HP percentage.
- enemy_highest_atk ranks by effective ATK, including buffs.
- Null slots are filtered safely.

## 8. Battle end
- A side wins immediately when the opposing side has no living units.
- At the end of 20 rounds, compare total remaining HP percentage across each side's deployed units.
- If percentages tie, compare total remaining absolute HP. If both tie, the result is a draw.

## 9. Required implementation tests
1. Basic attack rage: actor +2, target +1.
2. Skill/combo rage: actor -4, hit targets +1.
3. Fully absorbed hit still grants target +1 rage.
4. Burn ticks before action, bypasses DEF, is absorbed by shield, and grants no rage.
5. Counter uses 0.60 effective ATK, grants no rage, does not chain, and emits a separate step.
6. Combo fires only once per side per round; lock resets next round.
7. tu_kham once-per-round behavior and du_du starting rage/damage bonus.
8. truy_kich checks pre-hit HP and is not once-per-turn limited.
9. vo_dich_thuan negates only the first incoming damage instance for the entire battle.
10. AoE applies all damage before any counter.
11. Buff replacement, shield stacking, and maximum shield duration.
12. Absolute-HP top-two targeting and effective-ATK highest targeting.
13. Null slots preserve six-entry damage summary arrays.
14. 20-round percentage, absolute-HP, and draw tie-breaks.

## 10. Implementation boundary
- The supplied data.js v2.0 and engine.js v2.0 are review inputs, not yet committed production files.
- The engine/runtime choice remains TBD in ARCHITECTURE.md. This specification does not select one.