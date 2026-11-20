import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import { DB, type Db } from "../../database/db";
import { enrollments, guardians, hpcObservations, hpcTemplates, schoolMemberships, schoolProfile, schools, studentGuardians, students, teachingAssignments } from "../../database/schema";

/** Small look-ups the AI features share. Nothing here talks to the model. */
@Injectable()
export class AiDataService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** staff id → sign-in user id (alerts go to people who can sign in). */
  async userIdOfStaff(schoolId: string, staffId: string): Promise<string | undefined> {
    const [m] = await this.db.select({ u: schoolMemberships.userId }).from(schoolMemberships)
      .where(and(eq(schoolMemberships.schoolId, schoolId), eq(schoolMemberships.staffId, staffId), eq(schoolMemberships.status, "ACTIVE")));
    return m?.u;
  }

  /** Active class teachers: section id → staff id. */
  async classTeachers(schoolId: string): Promise<Map<string, string>> {
    const rows = await this.db.select({ s: teachingAssignments.sectionId, t: teachingAssignments.staffId }).from(teachingAssignments)
      .where(and(eq(teachingAssignments.schoolId, schoolId), eq(teachingAssignments.responsibility, "CLASS_TEACHER"), eq(teachingAssignments.status, "ACTIVE")));
    return new Map(rows.map((r) => [r.s, r.t]));
  }

  /** Active roster of a section (names stay inside the school's own screens). */
  async roster(schoolId: string, sectionId: string) {
    return this.db.select({ id: students.id, name: students.fullName }).from(enrollments).innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(eq(enrollments.schoolId, schoolId), eq(enrollments.sectionId, sectionId), eq(enrollments.status, "ACTIVE")));
  }

  async primaryGuardian(schoolId: string, studentId: string): Promise<{ name: string; relationship: string } | undefined> {
    const rows = await this.db.select({ name: guardians.fullName, rel: studentGuardians.relationship, primary: studentGuardians.isPrimary }).from(studentGuardians)
      .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
      .where(and(eq(studentGuardians.schoolId, schoolId), eq(studentGuardians.studentId, studentId), eq(studentGuardians.status, "ACTIVE")));
    const g = rows.find((r) => r.primary) ?? rows[0];
    return g ? { name: g.name, relationship: g.rel } : undefined;
  }

  /** The term the school is currently recording evidence for: the latest one with an observation, else the first period of any template. */
  async currentTerm(schoolId: string): Promise<string> {
    const [o] = await this.db.select({ t: hpcObservations.term }).from(hpcObservations).where(eq(hpcObservations.schoolId, schoolId)).orderBy(desc(hpcObservations.observedOn)).limit(1);
    if (o) return o.t;
    const [t] = await this.db.select({ p: hpcTemplates.periods }).from(hpcTemplates).where(eq(hpcTemplates.schoolId, schoolId)).limit(1);
    return t?.p?.[0] ?? "Term 1";
  }

  async schoolInfo(schoolId: string) {
    const [s] = await this.db.select({ name: schools.name }).from(schools).where(eq(schools.id, schoolId));
    const [p] = await this.db.select({ address: schoolProfile.address }).from(schoolProfile).where(eq(schoolProfile.schoolId, schoolId));
    return { name: s?.name ?? "the school", address: p?.address ?? "" };
  }

  async firstSchoolId(): Promise<string | undefined> {
    const [s] = await this.db.select({ id: schools.id }).from(schools).where(eq(schools.status, "ACTIVE")).limit(1);
    return s?.id;
  }

  async studentNames(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const rows = await this.db.select({ id: students.id, n: students.fullName }).from(students).where(inArray(students.id, ids));
    return new Map(rows.map((r) => [r.id, r.n]));
  }
}
