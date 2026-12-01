/** Staff-only screens. Students and signed-out visitors must not render them. */
export const AUTHORING_ROUTES = [
  "/course-import",
  "/world-forge",
  "/campaign-architect",
] as const;

export function isAuthoringRoute(route: string): boolean {
  return AUTHORING_ROUTES.some((p) => route === p || route.startsWith(`${p}/`));
}
