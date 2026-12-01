import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MolvaLanding } from "./MolvaLanding";

test("renders the main landing sections without the intro video block", () => {
  const html = renderToStaticMarkup(<MolvaLanding signedIn={false} onLogin={() => {}} />);

  expect(html).toContain('data-testid="molva-landing"');
  expect(html).toContain("mv-hero");
  expect(html).toContain("mv-three");
  expect(html).not.toContain("mv-video-section");
  expect(html).not.toContain("<video");
});
