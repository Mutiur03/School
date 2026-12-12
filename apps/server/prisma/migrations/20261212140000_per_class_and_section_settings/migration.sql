-- Per-class admission settings and per-section registration settings move from fixed
-- class6..9 / A-B columns into JSON keyed by class number / section name.
-- Existing values are copied over before the old columns are dropped.

-- Admission: { "6": { user_id, attachment_instruction, list_type, serial_no }, ... }
ALTER TABLE "admission" ADD COLUMN "class_settings" JSONB NOT NULL DEFAULT '{}';

SELECT set_config('app.is_super_admin', 'on', false);

UPDATE "admission" SET "class_settings" = (
  SELECT COALESCE(jsonb_object_agg(c::text, v), '{}'::jsonb)
  FROM (
    SELECT 6 AS c, jsonb_strip_nulls(jsonb_build_object('user_id', "user_id_class6", 'attachment_instruction', "attachment_instruction_class6", 'list_type', "list_type_class6", 'serial_no', "serial_no_class6")) AS v
    UNION ALL SELECT 7, jsonb_strip_nulls(jsonb_build_object('user_id', "user_id_class7", 'attachment_instruction', "attachment_instruction_class7", 'list_type', "list_type_class7", 'serial_no', "serial_no_class7"))
    UNION ALL SELECT 8, jsonb_strip_nulls(jsonb_build_object('user_id', "user_id_class8", 'attachment_instruction', "attachment_instruction_class8", 'list_type', "list_type_class8", 'serial_no', "serial_no_class8"))
    UNION ALL SELECT 9, jsonb_strip_nulls(jsonb_build_object('user_id', "user_id_class9", 'attachment_instruction', "attachment_instruction_class9", 'list_type', "list_type_class9", 'serial_no', "serial_no_class9"))
  ) per_class
  WHERE v <> '{}'::jsonb
);

ALTER TABLE "admission"
  DROP COLUMN "user_id_class6",
  DROP COLUMN "user_id_class7",
  DROP COLUMN "user_id_class8",
  DROP COLUMN "user_id_class9",
  DROP COLUMN "attachment_instruction_class6",
  DROP COLUMN "attachment_instruction_class7",
  DROP COLUMN "attachment_instruction_class8",
  DROP COLUMN "attachment_instruction_class9",
  DROP COLUMN "list_type_class6",
  DROP COLUMN "list_type_class7",
  DROP COLUMN "list_type_class8",
  DROP COLUMN "list_type_class9",
  DROP COLUMN "serial_no_class6",
  DROP COLUMN "serial_no_class7",
  DROP COLUMN "serial_no_class8",
  DROP COLUMN "serial_no_class9";

-- ssc_reg: { "A": { rolls, instruction }, "B": { ... } }
ALTER TABLE "ssc_reg" ADD COLUMN "sections" JSONB NOT NULL DEFAULT '{}';
UPDATE "ssc_reg" SET "sections" = jsonb_strip_nulls(jsonb_build_object(
  'A', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "a_sec_roll", 'instruction', "instruction_for_a")), '{}'::jsonb),
  'B', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "b_sec_roll", 'instruction', "instruction_for_b")), '{}'::jsonb)
));
ALTER TABLE "ssc_reg"
  DROP COLUMN "a_sec_roll",
  DROP COLUMN "b_sec_roll",
  DROP COLUMN "instruction_for_a",
  DROP COLUMN "instruction_for_b";

-- class6_reg: { "A": { rolls, instruction }, "B": { ... } }
ALTER TABLE "class6_reg" ADD COLUMN "sections" JSONB NOT NULL DEFAULT '{}';
UPDATE "class6_reg" SET "sections" = jsonb_strip_nulls(jsonb_build_object(
  'A', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "a_sec_roll", 'instruction', "instruction_for_a")), '{}'::jsonb),
  'B', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "b_sec_roll", 'instruction', "instruction_for_b")), '{}'::jsonb)
));
ALTER TABLE "class6_reg"
  DROP COLUMN "a_sec_roll",
  DROP COLUMN "b_sec_roll",
  DROP COLUMN "instruction_for_a",
  DROP COLUMN "instruction_for_b";

-- class8_reg: { "A": { rolls, instruction }, "B": { ... } }
ALTER TABLE "class8_reg" ADD COLUMN "sections" JSONB NOT NULL DEFAULT '{}';
UPDATE "class8_reg" SET "sections" = jsonb_strip_nulls(jsonb_build_object(
  'A', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "a_sec_roll", 'instruction', "instruction_for_a")), '{}'::jsonb),
  'B', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "b_sec_roll", 'instruction', "instruction_for_b")), '{}'::jsonb)
));
ALTER TABLE "class8_reg"
  DROP COLUMN "a_sec_roll",
  DROP COLUMN "b_sec_roll",
  DROP COLUMN "instruction_for_a",
  DROP COLUMN "instruction_for_b";

-- junior_scholarship_reg: { "A": { rolls, instruction }, "B": { ... } }
ALTER TABLE "junior_scholarship_reg" ADD COLUMN "sections" JSONB NOT NULL DEFAULT '{}';
UPDATE "junior_scholarship_reg" SET "sections" = jsonb_strip_nulls(jsonb_build_object(
  'A', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "a_sec_roll", 'instruction', "instruction_for_a")), '{}'::jsonb),
  'B', NULLIF(jsonb_strip_nulls(jsonb_build_object('rolls', "b_sec_roll", 'instruction', "instruction_for_b")), '{}'::jsonb)
));
ALTER TABLE "junior_scholarship_reg"
  DROP COLUMN "a_sec_roll",
  DROP COLUMN "b_sec_roll",
  DROP COLUMN "instruction_for_a",
  DROP COLUMN "instruction_for_b";

SELECT set_config('app.is_super_admin', '', false);
