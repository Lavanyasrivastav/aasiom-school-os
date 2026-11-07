import { mockApi } from "./mock";
import { httpApi } from "./http";

/** true when running on the built-in demo dataset */
export const USE_MOCK =
  process.env.NEXT_PUBLIC_USE_MOCK === "true" || !process.env.NEXT_PUBLIC_API_BASE_URL;

export const api = USE_MOCK ? mockApi : httpApi;
export type { Api, StudentRow, StaffRow } from "./mock";
export { ApiError } from "./http";
