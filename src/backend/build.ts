import { isDesktop } from "./call";

/** A packaged desktop build: no developer bar, sample data or future screens. */
export const isProductionApp = () => import.meta.env.PROD && isDesktop();
