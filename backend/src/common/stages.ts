/**
 * NEP 2020 / CBSE stage policy (SRS v2.1 REG-01, REG-02, REG-03, GRD-01, ADM-01).
 *
 * Stage is derived from the grade name (reversible, no migration). The two
 * constants below are the compliance owner's switches.
 */
export type Stage = "FOUNDATIONAL" | "PREPARATORY" | "MIDDLE" | "SECONDARY";

/** Stages where marks, grades and ranks are refused outright (observational assessment only). */
export const MARKS_BARRED_STAGES: readonly Stage[] = ["FOUNDATIONAL"];
/** Stages where a scored admission interaction may be recorded. Empty = RTE s.13 screening bar applies everywhere. */
export const SCREENING_ALLOWED_STAGES: readonly Stage[] = [];

export function stageOfGrade(name: string): Stage {
  const n = name.trim().toLowerCase();
  if (/nursery|kg|kindergarten|pre-?primary/.test(n)) return "FOUNDATIONAL";
  const m = n.match(/(\d+)/);
  const c = m ? Number(m[1]) : 6;
  if (c <= 2) return "FOUNDATIONAL";
  if (c <= 5) return "PREPARATORY";
  if (c <= 8) return "MIDDLE";
  return "SECONDARY";
}
export const marksBarred = (gradeName: string) => MARKS_BARRED_STAGES.includes(stageOfGrade(gradeName));
export const screeningAllowed = (gradeName: string) => SCREENING_ALLOWED_STAGES.includes(stageOfGrade(gradeName));
