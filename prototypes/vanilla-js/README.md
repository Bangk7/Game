# Vanilla JS Combat Prototype

This is an isolated reference implementation of the approved MVP combat rules.

## Boundary
- Prototype only. It does not select Vanilla JS as the production game runtime or engine.
- Expects data.js to define window.GAME_CONFIG, window.HEROES, window.COMBOS and window.STRATAGEMS.
- The owner's full data.js has not been added to this repository. Place that file beside engine.js when running the browser prototype.

## Files
- engine.js: battle simulation and team persistence.
- tests/engine.test.js: Node.js built-in tests using a small fixture. No npm packages are required.

## Run tests
From repository root:
    node prototypes/vanilla-js/tests/engine.test.js

## v2.1 changes
- Read formation rows and columns from GAME_CONFIG.
- A landed hit grants target rage even when shield absorption prevents HP damage.
- Burn bypasses DEF, consumes shields, grants no rage, and uses the shared first-hit immunity check.
- Combo pairs are locked once per side per round, shared by either partner.
- Tu Kham is once per round; Tram Mac consumes its once-per-turn attempt even when its chance roll fails.
- Counter remains a separate step, cannot chain, and grants no rage.
- Preserve six-slot summaries and safe null-slot handling.

## Interpretation to review
Vô Địch Thuẫn is implemented against the first incoming damage instance of any kind, including Burn and Counter. The combat specification says "first incoming damage instance"; if the intended scope is direct attacks only, revise this before relying on the prototype as a final rules reference.
