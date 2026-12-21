ALTER TABLE "games" ADD COLUMN "steam_app_id" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "current_players" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "steam_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_steam_app_id_unique" UNIQUE("steam_app_id");