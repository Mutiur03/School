-- Which minutes of the hour the person made a request in: bit 0 = minute 0 ... bit 59 = minute 59.
-- Active time is the number of set bits.
ALTER TABLE "app_active_hours" ADD COLUMN "minutes" BIGINT NOT NULL DEFAULT 0;
