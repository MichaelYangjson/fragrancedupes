/**
 * Which ShipAny template this project was built from, and the template
 * release it is on. The admin "Changelog" page compares this version with
 * the releases published on the ShipAny site.
 *
 * Template maintainers: bump TEMPLATE_VERSION with every release entry on
 * shipany.ai/updates. Projects: update it when you pull a template release
 * (see UPGRADING.md).
 */
export const TEMPLATE_NAME = 'shipany-tanstack';
export const TEMPLATE_VERSION = '1.0.8';

/** Public release list: `GET ?template=<name>&locale=<locale>`. */
export const TEMPLATE_UPDATES_API = 'https://shipany.ai/api/updates';

/** True when `a` is a newer version than `b` (numeric, dot-separated). */
export function isNewerVersion(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { numeric: true }) > 0;
}
