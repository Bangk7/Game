# Game Design Document

> **Status: Planning.** This document is the source of truth for approved game decisions. Unknown or undecided details must remain **TBD**. Do not fill them in by assumption.

## 1. Project Overview
- **Working title:** TBD
- **Genre:** 2D chibi hero-battler / hero-collection game
- **Reference / inspiration:** The broad hero-battler direction of *Danh Tướng 3Q*. This is an inspiration reference, not a request to copy its assets, characters, UI, or proprietary content.
- **Target audience:** TBD
- **Core player fantasy / experience:** Build a roster of appealing chibi heroes and use them in battles. Further details TBD.
- **One-sentence game description:** A portrait-oriented 2D chibi hero-battler focused on heroes and turn-based team battles.

## 2. Platforms and Release Scope
- **Initial platform(s):** TBD
- **Additional platform(s):** TBD
- **Screen orientation:** Portrait / vertical (confirmed)
- **Input methods:** TBD
- **Target performance / device requirements:** TBD
- **Release scope:** TBD

## 3. Core Gameplay
- **Main gameplay loop:** TBD
- **Hero roster / collection:** Central game pillar; acquisition and roster rules TBD.
- **Team formation:** TBD
- **Battle format:** Turn-based (confirmed by Owner, 2026-12-12)
- **Turn structure:** Speed-based round order; approved MVP rules are documented in COMBAT_SPEC.md
- **Player actions:** TBD
- **Main challenge:** TBD
- **Progression:** TBD
- **Win / loss / completion conditions:** TBD
- **Difficulty approach:** TBD

## 4. World and Content
- **Setting:** TBD
- **World structure / level structure:** TBD
- **Heroes / factions:** TBD
- **Enemies / opponents:** TBD
- **Items / resources:** TBD
- **Narrative approach:** TBD

## 5. Game Systems
| System | Decision | Status | Notes |
|---|---|---|---|
| Hero roster / collection | Core pillar | Direction confirmed | Detailed rules TBD |
| Team formation | TBD | Not decided | |
| Combat / battle format | Turn-based MVP | Rules documented | See COMBAT_SPEC.md; engine/runtime and UI remain TBD |
| Hero progression | TBD | Not decided | |
| Equipment / inventory | TBD | Not decided | |
| Economy / rewards | TBD | Not decided | |
| Save / load | TBD | Not decided | |
| UI / accessibility | Portrait-oriented presentation | Direction confirmed | Detailed layout TBD |
| Audio | TBD | Not decided | |

## 6. Art and Audio Direction
- **Visual style:** 2D chibi characters (confirmed)
- **Camera / presentation:** Portrait / vertical screen (confirmed); in-battle camera and layout TBD
- **Animation direction:** TBD
- **Color / mood references:** TBD
- **Sound direction:** TBD
- **Music direction:** TBD

## 7. User Experience
- **First-time player experience:** TBD
- **Tutorial approach:** TBD
- **Menus and HUD:** Designed for portrait orientation; exact screens TBD
- **Accessibility options:** TBD
- **Localization / supported languages:** TBD

## 8. Constraints
- **Budget / asset constraints:** TBD
- **Team and production constraints:** TBD
- **Technical constraints:** See `ARCHITECTURE.md`
- **Content and rating constraints:** TBD
- **Originality:** Use the reference game only to communicate broad genre direction. Create original heroes, art, names, UI, effects, and content.

## 9. Milestones
Milestone names and completion criteria are tracked in `README.md`. Detailed scope for each milestone: TBD.

## 10. Decision Log
Record decisions only after the owner approves them.

| Date | Decision | Rationale | Approved by |
|---|---|---|---|
| 2026-12-12 | 2D chibi hero-battler; portrait / vertical presentation; broad inspiration from *Danh Tướng 3Q* | Owner's initial game direction | Owner |
| 2026-12-12 | Turn-based combat | Owner selected turn-based battles | Owner |
| 2026-12-12 | MVP combat rules v2.1 covering rage, burn, counter, combo lockout, shields, and battle tie-breaks | Owner confirmed implementation decisions | Owner |

## 11. Open Questions
- How many heroes can a player deploy in one team?
- How are heroes obtained and upgraded?
- What setting, factions, and visual theme should the original game use?
- Which platform should be targeted first?
- Which engine/runtime will host the proposed Vanilla JS combat prototype?
- What are the final UI flow and player-facing battle controls?

---
**Change control:** Proposed design changes must be reviewed by the Game Architect and approved by the Owner before becoming requirements.
