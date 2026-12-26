/**
 * Web-only CSS for text controls that RN styles can't reach (see components/ui/control.ts):
 *  - Chrome/Safari autofill paints a blue/yellow background; keep the white field and dark text
 *    (the transition trick leaves our box-shadow focus ring alone).
 *  - Selection highlight in the ring colour, like the native selectionColor.
 *  - No browser focus outline on inputs; the control draws its own ring.
 *  - font-* always use Outfit Regular plus font-weight, so the browser synthesizes bold exactly like
 *    the dashboard (which ships only Outfit.woff2 Regular). Web only; fontWeight with a custom
 *    family breaks Android.
 */
import { BANGLA_FONT } from './fonts';
import { fontFamilies, lightColors, withAlpha } from './tokens';

const CSS = `
input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus,
textarea:-webkit-autofill, select:-webkit-autofill {
  -webkit-text-fill-color: #101828;
  caret-color: ${lightColors.ring};
  transition: background-color 100000s ease-in-out 0s;
}
input::selection, textarea::selection { background: ${withAlpha(lightColors.ring, 0.2)}; }
input:focus, input:focus-visible, textarea:focus, textarea:focus-visible { outline: none; }
input::placeholder, textarea::placeholder { color: #99a1af; opacity: 1; }
.font-normal { font-family: ${fontFamilies.regular}, ${BANGLA_FONT}, sans-serif !important; font-weight: 400; }
.font-medium { font-family: ${fontFamilies.regular}, ${BANGLA_FONT}, sans-serif !important; font-weight: 500; }
.font-semibold { font-family: ${fontFamilies.regular}, ${BANGLA_FONT}, sans-serif !important; font-weight: 600; }
.font-bold { font-family: ${fontFamilies.regular}, ${BANGLA_FONT}, sans-serif !important; font-weight: 700; }
/* Pulling a list inside a sheet past its top must not reload the page (Chrome on Android). */
[aria-modal="true"] * { overscroll-behavior: contain; }
`;

if (typeof document !== 'undefined' && !document.getElementById('sd-input-css')) {
  const el = document.createElement('style');
  el.id = 'sd-input-css';
  el.textContent = CSS;
  document.head.appendChild(el);
}

export {};
