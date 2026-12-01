/** The visitor picks how the league's world looks (skin.ts). Shown in the header to everyone. */
import { getToken, put } from "./api";
import { SKIN_IDS, SKINS, setSkin, useSkin, type SkinId } from "./skin";

/** Pick a skin here and, when signed in, keep it on the account so it follows the person. */
export function pickSkin(id: SkinId): void {
  setSkin(id);
  if (getToken()) put("/me/skin", { skin: id }).catch(() => { /* kept in this browser anyway */ });
}

/** `inMenu`: the copy inside the header menu, for phones, where the bar has no room. */
export function SkinPicker({ inMenu = false }: { inMenu?: boolean }) {
  const skin = useSkin();
  return <label className={inMenu ? "skin-pick in-menu" : "skin-pick"} title={skin.note}>
    <span className="skin-pick-label">Мир</span>
    <span className="skin-pick-dot" aria-hidden />
    <select value={skin.id} aria-label="Мир сайта" data-testid={inMenu ? "skin-picker-menu" : "skin-picker"}
      onChange={(e) => pickSkin(e.target.value as SkinId)}>
      {SKIN_IDS.map((id) => <option key={id} value={id}>{SKINS[id].name}</option>)}
    </select>
  </label>;
}
