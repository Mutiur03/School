-- Days each school is closed every week, as JS weekdays (0 = Sunday ... 6 = Saturday).
-- Friday and Saturday by default, so every existing school gets them without a backfill.
ALTER TABLE "School" ADD COLUMN "weekly_off_days" INTEGER[] NOT NULL DEFAULT ARRAY[5, 6]::INTEGER[];
