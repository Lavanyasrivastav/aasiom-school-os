import { mockApi } from "./mock";
import { httpApi } from "./http";

/** true when running on the built-in demo dataset.
 *  NEXT_PUBLIC_USE_MOCK=false with no base URL means "same origin" (API proxied via next.config rewrites). */
export const USE_MOCK =
  process.env.NEXT_PUBLIC_USE_MOCK === "true" ||
  (!process.env.NEXT_PUBLIC_API_BASE_URL && process.env.NEXT_PUBLIC_USE_MOCK !== "false");

export const api = USE_MOCK ? mockApi : httpApi;
export type { Api, StudentRow, StaffRow } from "./mock";
export { ApiError } from "./http";
