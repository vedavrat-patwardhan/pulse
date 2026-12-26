CREATE TABLE "gym_document" (
  "user_id" uuid PRIMARY KEY REFERENCES "user_profile"("id") ON DELETE CASCADE,
  "revision" integer NOT NULL DEFAULT 0,
  "document" jsonb NOT NULL,
  "plan" jsonb NOT NULL,
  "updated_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "gym_document" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "gym_document" FROM anon, authenticated;
CREATE POLICY gym_owner ON "gym_document" FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
