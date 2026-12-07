CREATE TABLE "coros_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"label_id" text NOT NULL,
	"sport_type" integer NOT NULL,
	"sport" text NOT NULL,
	"name" text,
	"started_at" timestamp with time zone NOT NULL,
	"distance_m" numeric,
	"duration_s" integer,
	"avg_pace_s_per_km" integer,
	"avg_hr" integer,
	"max_hr" integer,
	"calories" integer,
	"training_load" integer,
	"laps" jsonb,
	"notes" text,
	"raw" jsonb NOT NULL,
	"workout_id" uuid,
	"imported_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coros_activities_sport_ck" CHECK (sport in ('run', 'hike', 'ride', 'swim', 'strength', 'combat', 'cardio', 'other')),
	CONSTRAINT "coros_activities_distance_ck" CHECK ("coros_activities"."distance_m" >= 0),
	CONSTRAINT "coros_activities_duration_ck" CHECK ("coros_activities"."duration_s" >= 0)
);
--> statement-breakpoint
CREATE TABLE "coros_connections" (
	"owner_id" uuid PRIMARY KEY NOT NULL,
	"mcp_url" text NOT NULL,
	"client_id" text NOT NULL,
	"access_token_sealed" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_token_sealed" text NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"sync_started_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"last_sync_status" text,
	"last_sync_error" text,
	"activities_synced_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coros_connections_status_ck" CHECK ("coros_connections"."last_sync_status" is null or last_sync_status in ('ok', 'partial', 'failed', 'reauth_needed')),
	CONSTRAINT "coros_connections_error_ck" CHECK ("coros_connections"."last_sync_error" is null or "coros_connections"."last_sync_error" ~ '^[a-z_]{1,64}(:[A-Za-z]{1,64})?$')
);
--> statement-breakpoint
CREATE TABLE "coros_fitness_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"taken_on" date NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"vo2max" numeric,
	"running_level" numeric,
	"threshold_pace_s_per_km" integer,
	"threshold_hr" integer,
	"race_predictions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"recovery_pct" integer,
	"recovery_level" text,
	"hours_to_full_recovery" numeric,
	"training_load" jsonb,
	"resting_hr" integer,
	"hrv_ms" integer,
	"hrv_baseline_ms" integer,
	"sleep_score" integer,
	"sleep_s" integer,
	"sleep_on" date,
	"raw" jsonb NOT NULL,
	"parse_warnings" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coros_fitness_snapshots_recovery_ck" CHECK ("coros_fitness_snapshots"."recovery_pct" between 0 and 100),
	CONSTRAINT "coros_fitness_snapshots_resting_hr_ck" CHECK ("coros_fitness_snapshots"."resting_hr" between 20 and 250)
);
--> statement-breakpoint
CREATE TABLE "coros_oauth_pending" (
	"owner_id" uuid PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"code_verifier" text NOT NULL,
	"client_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"mcp_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coros_activities" ADD CONSTRAINT "coros_activities_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coros_activities" ADD CONSTRAINT "coros_activities_workout_id_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coros_connections" ADD CONSTRAINT "coros_connections_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coros_fitness_snapshots" ADD CONSTRAINT "coros_fitness_snapshots_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coros_oauth_pending" ADD CONSTRAINT "coros_oauth_pending_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "coros_activities_owner_label_uq" ON "coros_activities" USING btree ("owner_id","label_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coros_activities_workout_uq" ON "coros_activities" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "coros_activities_owner_started_idx" ON "coros_activities" USING btree ("owner_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "coros_fitness_snapshots_owner_day_uq" ON "coros_fitness_snapshots" USING btree ("owner_id","taken_on");