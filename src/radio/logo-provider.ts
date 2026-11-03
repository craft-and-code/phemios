import { radioImage } from "../platform/desktop";
import { createRadioLogoLoader } from "./logo-loader";
/** Public image residency is independent of accounts and station audio. */
export const loadRadioLogo = createRadioLogoLoader(radioImage);
