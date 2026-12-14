ALTER TABLE "crawl_runs" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "crawl_runs" ADD COLUMN "ceiling_reached" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crawl_runs" ADD CONSTRAINT "crawl_runs_kind_check" CHECK ("crawl_runs"."kind" in ('crawl', 'embed'));