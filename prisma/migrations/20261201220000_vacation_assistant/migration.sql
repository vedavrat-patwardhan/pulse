-- CreateEnum
CREATE TYPE "assistant_role" AS ENUM ('user', 'assistant');

-- CreateTable
CREATE TABLE "vacation" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vacation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_conversation" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT,
    "last_message_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assistant_conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_message" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" "assistant_role" NOT NULL,
    "content" JSONB NOT NULL,
    "display_text" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_action" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "tool" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "undo" JSONB,
    "undone_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_file" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "anthropic_file_id" TEXT NOT NULL,
    "media_type" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_file_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vacation_user_id_start_date_end_date_idx" ON "vacation"("user_id", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "assistant_conversation_user_id_last_message_at_idx" ON "assistant_conversation"("user_id", "last_message_at");

-- CreateIndex
CREATE INDEX "assistant_conversation_expires_at_idx" ON "assistant_conversation"("expires_at");

-- CreateIndex
CREATE INDEX "assistant_message_user_id_created_at_idx" ON "assistant_message"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "assistant_message_conversation_id_seq_key" ON "assistant_message"("conversation_id", "seq");

-- CreateIndex
CREATE INDEX "assistant_action_user_id_created_at_idx" ON "assistant_action"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "assistant_file_anthropic_file_id_key" ON "assistant_file"("anthropic_file_id");

-- CreateIndex
CREATE INDEX "assistant_file_user_id_idx" ON "assistant_file"("user_id");

-- AddForeignKey
ALTER TABLE "vacation" ADD CONSTRAINT "vacation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_conversation" ADD CONSTRAINT "assistant_conversation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_message" ADD CONSTRAINT "assistant_message_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_message" ADD CONSTRAINT "assistant_message_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_action" ADD CONSTRAINT "assistant_action_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_action" ADD CONSTRAINT "assistant_action_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_file" ADD CONSTRAINT "assistant_file_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_file" ADD CONSTRAINT "assistant_file_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Security: CHECKs + RLS (Data API privileges are revoked globally; this is defence in depth).
ALTER TABLE "vacation" ADD CONSTRAINT "vacation_range_check" CHECK ("end_date" >= "start_date" AND "end_date" - "start_date" <= 366),
  ADD CONSTRAINT "vacation_version_check" CHECK ("version" >= 1);
ALTER TABLE "assistant_message" ADD CONSTRAINT "assistant_message_seq_check" CHECK ("seq" >= 0);
ALTER TABLE "assistant_file" ADD CONSTRAINT "assistant_file_bytes_check" CHECK ("bytes" > 0 AND "bytes" <= 10485760);

ALTER TABLE "vacation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_conversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_action" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_file" ENABLE ROW LEVEL SECURITY;
-- No policies: server-only tables (anon/authenticated have no privileges in public).
REVOKE ALL ON "vacation", "assistant_conversation", "assistant_message", "assistant_action", "assistant_file" FROM anon, authenticated;
