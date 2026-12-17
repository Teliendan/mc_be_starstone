# Localization

Workflow and checks: workspace `docs/localization.md`. The catalog is mod-scoped (`localization/catalog.json`); the eight target
locales are AI-authored contextual drafts, not natively reviewed. en_GB = en_US and fr_CA = fr_FR are compatibility aliases.

## Mod-specific rules

- Keep "Starstone" as the material and mod brand, but only where the naming rule asks for it ([DESIGN.md](DESIGN.md)): Spike
  Trap, Flame Jet, Force Field and Hologram Pedestal carry no Starstone word in any locale.
- Bridge means an isolated electrical crossing. Conduit is an electrical component, not the vanilla underwater block.
- Diagnostic commands, IDs and direction enums stay technical. An invalid inner-corner placement sends a translated notice.
- "Force Field" uses each locale's ordinary sci-fi term (cs "silové pole", de "Kraftfeld", es/pt "campo de fuerza/força", fr
  "champ de force", pl "pole siłowe"); the IDs keep `hardlight_panel`. Its diagnostics lines are catalog entries like every
  other player-facing text.
