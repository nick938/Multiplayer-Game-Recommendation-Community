ALTER TABLE "game_localizations" ADD COLUMN "supported_languages" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "aliases" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "release_date" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "coming_soon" boolean;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "developers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "publishers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "icon_url" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "background_url" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "screenshots" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "movies" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "is_free" boolean;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "price" jsonb;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "required_age" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "controller_support" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "supported_platforms" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "support_url" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "support_email" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "metacritic_score" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "metacritic_url" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "steam_recommendations" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "achievements_count" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "dlc_count" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "steam_categories" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "steam_genres" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "system_requirements" jsonb;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "content_descriptors" jsonb;