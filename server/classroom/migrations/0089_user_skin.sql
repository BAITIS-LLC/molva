-- Skins (docs/ADR-SKINS.md): the skin a person picked, kept with the account so it follows
-- them across devices. A neutral id only (neutral | signal | slavic); never a word of a skin.
alter table users add column if not exists skin text;
