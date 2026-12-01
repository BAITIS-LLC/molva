import { ArtStyleScope } from "../src/artStyle";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";
import { HeroFigure, HeroPortrait, GearIcon } from "../src/heroart";
import { BossFigure } from "../src/BossFigure";
import { ApprovedFigure, ApprovedItem, approvedItemFor } from "../src/ApprovedArt";
import { applyLook, memHeroStore } from "../../../server/classroom/src/hero";
const look = { body:'slim',hair:'short',color:'teal',outfit:'tunic' };
describe('approved character artwork', () => {
 it('draws the approved student art as vectors and crops portraits from the same drawing', () => {
  const fig = renderToStaticMarkup(<HeroFigure look={look} />);
  expect(fig).toContain('data-model="scout"'); expect(fig).not.toContain('.png'); expect(fig).toContain('<path');
  expect(renderToStaticMarkup(<HeroPortrait look={{...look,model:'mage'}} label="My hero" />)).toContain('data-model="mage"');
  expect(renderToStaticMarkup(<HeroPortrait look={look} label="My hero" />)).toContain('aria-label="My hero"');
 });
 it('draws each monster family in the approved style and keeps phase and defeat', () => {
  const html=renderToStaticMarkup(<BossFigure creatureId="dustmoth" phase={3} defeated label="Boss" />);
  expect(html).not.toContain('.png');expect(html).toContain('data-family="moth"');expect(html).toContain('data-phase="3"');expect(html).toContain('data-defeated="true"');
 });
 it('uses the approved item drawings only for their item types; keeps other gear distinct', () => {
  expect(renderToStaticMarkup(<GearIcon visual="shield:teal" />)).toContain('data-approved-item="shield"');
  expect(renderToStaticMarkup(<GearIcon visual="ring:gold" />)).not.toContain('data-approved-item');
  expect(renderToStaticMarkup(<ApprovedItem item="scroll" />)).toContain('viewBox="208 229 184 184"');
  expect(approvedItemFor('potion:gold')).toBe('potion');
 });
 it('varies with the learner and the team: skin, colour, weapon, robot colours, monster families', () => {
  const a = renderToStaticMarkup(<HeroFigure look={{...look, params:{skinTone:0}}} />), b = renderToStaticMarkup(<HeroFigure look={{...look, color:'crimson', params:{skinTone:1}}} gear={{ main:'staff:wood', off:'shield:teal' }} />);
  expect(a).not.toEqual(b);
  expect(b).toContain('#FF2E7E'); // the crimson jacket
  const r1 = renderToStaticMarkup(<ApprovedFigure model="robot" look={{...look,color:'amber'}} />), r2 = renderToStaticMarkup(<ApprovedFigure model="robot" look={{...look,color:'indigo'}} />);
  expect(r1).toContain('#FFB81A'); expect(r2).toContain('#6B4CFF');
  const fams = ['dustmoth','gate-guardian'].map((id) => renderToStaticMarkup(<BossFigure creatureId={id} />));
  expect(fams[0]).not.toEqual(fams[1]);
  // two figures on one page never share clip-path ids
  const two = renderToStaticMarkup(<><HeroFigure look={look} /><HeroFigure look={look} /></>);
  const ids = [...two.matchAll(/id="([^"]+)-face"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(2);
 });
 it('persists an explicit student model and rejects arbitrary model IDs', () => {
  const h=memHeroStore().get('test');
  const changed=applyLook(h,{look:{model:'mage'}});
  expect('look' in changed && changed.look.model).toBe('mage');
  expect(applyLook(h,{look:{model:'untrusted' as 'mage'}})).toEqual({error:'BAD_PRESET'});
 });
});

function renderToStaticMarkup(element: React.ReactNode) { return renderMarkup(<ArtStyleScope style="teen">{element}</ArtStyleScope>); }
