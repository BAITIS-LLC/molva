Chunky pill button with a ledge underneath that drops on press — the main control of the game layer.

- Variants: `primary` (`mor` on `mor-deep` ledge) for doing — Start, Continue, Check; `reward` (`genda` on `genda-deep`, text `on-genda`) only to claim something earned; `hero` (`rani` on `rani-deep`) only for the boss challenge and hero actions; `quiet` (`surface` on `surface-ledge`, text `neel`) for secondary actions.
- Label: one or two words, verb first, `display` 700 at 18px. No emoji; an optional 20px icon left of the label.
- Pressed: moves down 4px and the ledge disappears; under `prefers-reduced-motion` only the ledge changes.
- Disabled: `surface-sunk` fill, `neel-muted` text, no ledge, plus a reason line under it ("Finish lesson 3 first").
- The consumer provides the label, variant and click handler. One `primary` per screen.
