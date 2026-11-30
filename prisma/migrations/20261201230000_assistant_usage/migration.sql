-- AlterTable
ALTER TABLE "assistant_message" ADD COLUMN     "cache_read_tokens" INTEGER,
ADD COLUMN     "cache_write_tokens" INTEGER,
ADD COLUMN     "model" TEXT,
ADD COLUMN     "uncached_input_tokens" INTEGER;
