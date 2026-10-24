-- Max heart rate the Runs zones are measured against (null = use the highest seen in the user's runs)
ALTER TABLE "user_profiles" ADD COLUMN "max_hr" INTEGER;
