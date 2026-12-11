# Technical Architecture

> **Status: Planning.** This document records approved technical decisions. Items marked **TBD** are not requirements and must not be guessed.

## 1. Architecture Goals
- Keep the project understandable and maintainable.
- Separate gameplay systems so they can be developed and tested independently.
- Avoid premature complexity.
- Document decisions and their trade-offs.
- Preserve the approved game design in `GAME_DESIGN.md`.

## 2. Technology Stack
| Area | Choice | Status | Notes |
|---|---|---|---|
| Game engine | TBD | Not decided | |
| Engine version | TBD | Not decided | |
| Primary language | TBD | Not decided | |
| Target platforms | TBD | Not decided | |
| Version control | Git / GitHub | Confirmed | Repository: Bangk7/Game |
| Build / export pipeline | TBD | Not decided | |
| Automated testing | TBD | Not decided | |

## 3. High-Level Structure
The final folder structure depends on the selected engine and game design.

Proposed areas, subject to approval:
- **Core:** application startup and shared services.
- **Gameplay:** player-facing game systems.
- **World:** levels, maps, and world data.
- **UI:** menus, HUD, and interaction screens.
- **Assets:** art, audio, fonts, and other resources.
- **Data:** configuration and content definitions.
- **Tests:** automated and manual test support.

Exact folders and naming conventions: TBD.

## 4. System Boundaries
| System | Responsibility | Dependencies | Status |
|---|---|---|---|
| Application bootstrap | TBD | TBD | Not designed |
| Input | TBD | TBD | Not designed |
| Player / actors | TBD | TBD | Not designed |
| World / levels | TBD | TBD | Not designed |
| Gameplay rules | TBD | TBD | Not designed |
| UI | TBD | TBD | Not designed |
| Audio | TBD | TBD | Not designed |
| Save / persistence | TBD | TBD | Not designed |
| Configuration / data | TBD | TBD | Not designed |

## 5. Data and State
- **Game state ownership:** TBD
- **Save format and location:** TBD
- **Content data format:** TBD
- **Resource loading strategy:** TBD
- **Migration / compatibility strategy:** TBD

## 6. Engineering Standards
- Use clear, consistent naming.
- Keep functions and systems focused.
- Avoid duplicating shared logic.
- Handle invalid or missing resources safely.
- Do not introduce dependencies without documenting why.
- Add tests or reproducible verification steps for meaningful changes.
- Do not commit secrets, credentials, or private user data.

## 7. Performance and Quality
- **Target frame rate:** TBD
- **Memory budget:** TBD
- **Loading-time target:** TBD
- **Supported device range:** TBD
- **Profiling approach:** TBD
- **Quality gates:** TBD

## 8. Git and Collaboration Workflow
- `main` is the stable branch.
- Use `feature/*` for features and `fix/*` for bug fixes.
- Do not commit directly to `main`.
- Each task should have a clear scope and acceptance criteria in `TASK_TEMPLATE.md`.
- Submit changes through Pull Requests.
- Review changes before merging.
- Update relevant documentation with approved decisions.

## 9. Architecture Decision Records
For each significant decision, record:
- **ID and title**
- **Date and status:** Proposed / Accepted / Rejected / Superseded
- **Context and problem**
- **Options considered**
- **Decision**
- **Consequences and trade-offs**
- **Approver**

No architecture decisions have been approved yet.

## 10. Open Technical Questions
- Which engine and version will be used?
- Which programming language and coding conventions will apply?
- Which platforms and devices must be supported?
- What project structure best fits the approved game design?
- What testing and build pipeline is practical for the team?

---
**Change control:** The Game Architect proposes technical decisions. The Owner approves decisions that materially affect scope, tools, platforms, or long-term project structure.
