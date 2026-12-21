CREATE INDEX "crossplay_rules_game_status_idx" ON "crossplay_rules" USING btree ("game_id","status");--> statement-breakpoint
CREATE INDEX "game_genres_genre_game_idx" ON "game_genres" USING btree ("genre_id","game_id");--> statement-breakpoint
CREATE INDEX "game_localizations_locale_game_idx" ON "game_localizations" USING btree ("locale","game_id");--> statement-breakpoint
CREATE INDEX "game_platforms_platform_game_idx" ON "game_platforms" USING btree ("platform_id","game_id");--> statement-breakpoint
CREATE INDEX "games_published_pop_name_idx" ON "games" USING btree ("popularity" desc,"name" asc) WHERE "games"."published" = true;--> statement-breakpoint
CREATE INDEX "games_published_featured_pop_idx" ON "games" USING btree ("popularity" desc,"name" asc) WHERE "games"."published" = true and "games"."featured" = true;