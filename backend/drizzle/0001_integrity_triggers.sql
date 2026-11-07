-- Integrity rules enforced in the database, so they hold for every writer
-- (SRS Ch. 17.1: updated_at maintenance, enrollment integrity, student
-- inactivation guard, teaching-assignment integrity, audit immutability).

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','academic_years','grades','sections','subjects','students','guardians',
                           'enrollments','staff','teaching_assignments','fee_invoices','exam_marks'] LOOP
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END $$;
--> statement-breakpoint

-- Audit trail is append-only.
CREATE OR REPLACE FUNCTION audit_events_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only' USING ERRCODE = 'P0001';
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER audit_events_no_update BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_immutable();
--> statement-breakpoint

-- Grades/sections/subjects must belong to the same school and academic year.
CREATE OR REPLACE FUNCTION section_integrity() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM grades g WHERE g.id = NEW.grade_id AND g.school_id = NEW.school_id AND g.academic_year_id = NEW.academic_year_id) THEN
    RAISE EXCEPTION 'Section grade must belong to the same school and academic year' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER sections_integrity BEFORE INSERT OR UPDATE ON sections FOR EACH ROW EXECUTE FUNCTION section_integrity();
--> statement-breakpoint

-- Enrollment: section/grade/year consistent, dates inside the academic year,
-- student must be ACTIVE to open an enrollment.
CREATE OR REPLACE FUNCTION enrollment_integrity() RETURNS trigger AS $$
DECLARE y academic_years%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sections s WHERE s.id = NEW.section_id AND s.school_id = NEW.school_id
                 AND s.grade_id = NEW.grade_id AND s.academic_year_id = NEW.academic_year_id) THEN
    RAISE EXCEPTION 'Enrollment section, grade and academic year do not match' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO y FROM academic_years WHERE id = NEW.academic_year_id AND school_id = NEW.school_id;
  IF NEW.start_date < y.start_date OR NEW.start_date > y.end_date OR (NEW.end_date IS NOT NULL AND NEW.end_date > y.end_date) THEN
    RAISE EXCEPTION 'Enrollment dates must fall inside the academic year' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM students st WHERE st.id = NEW.student_id AND st.status <> 'ACTIVE') THEN
    RAISE EXCEPTION 'An inactive student cannot have an active enrollment' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.student_id <> OLD.student_id OR NEW.enrollment_number <> OLD.enrollment_number) THEN
    RAISE EXCEPTION 'Enrollment student and number cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'ACTIVE' AND NEW.status = 'ACTIVE' THEN
    RAISE EXCEPTION 'A closed enrollment cannot be reopened; create a new enrollment' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER enrollments_integrity BEFORE INSERT OR UPDATE ON enrollments FOR EACH ROW EXECUTE FUNCTION enrollment_integrity();
--> statement-breakpoint

-- A student with an ACTIVE enrollment cannot be made INACTIVE.
CREATE OR REPLACE FUNCTION student_inactivation_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'INACTIVE' AND OLD.status = 'ACTIVE'
     AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = NEW.id AND e.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Close the active enrollment before inactivating the student' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER students_inactivation_guard BEFORE UPDATE ON students FOR EACH ROW EXECUTE FUNCTION student_inactivation_guard();
--> statement-breakpoint

-- Academic year dates are locked once enrollments exist.
CREATE OR REPLACE FUNCTION academic_year_date_lock() RETURNS trigger AS $$
BEGIN
  IF (NEW.start_date <> OLD.start_date OR NEW.end_date <> OLD.end_date)
     AND EXISTS (SELECT 1 FROM enrollments e WHERE e.academic_year_id = NEW.id) THEN
    RAISE EXCEPTION 'Academic year dates are locked because enrollments exist' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER academic_years_date_lock BEFORE UPDATE ON academic_years FOR EACH ROW EXECUTE FUNCTION academic_year_date_lock();
--> statement-breakpoint

-- Teaching assignment: staff can teach, section and subject in the assignment's year.
CREATE OR REPLACE FUNCTION teaching_assignment_integrity() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.id = NEW.staff_id AND s.school_id = NEW.school_id AND s.can_teach AND s.status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Only active staff who can teach may hold a teaching assignment' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sections x WHERE x.id = NEW.section_id AND x.academic_year_id = NEW.academic_year_id AND x.school_id = NEW.school_id) THEN
    RAISE EXCEPTION 'Assignment section must belong to the assignment academic year' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.subject_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM subjects x WHERE x.id = NEW.subject_id AND x.academic_year_id = NEW.academic_year_id AND x.school_id = NEW.school_id) THEN
    RAISE EXCEPTION 'Assignment subject must belong to the assignment academic year' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER teaching_assignments_integrity BEFORE INSERT OR UPDATE ON teaching_assignments FOR EACH ROW EXECUTE FUNCTION teaching_assignment_integrity();
