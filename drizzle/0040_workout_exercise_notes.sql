CREATE TABLE "workout_exercise_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"client_mutation_id" uuid NOT NULL,
	"workout_id" uuid NOT NULL,
	"planned_exercise_lineage_id" uuid,
	"exercise_position" integer NOT NULL,
	"exercise_id" uuid NOT NULL,
	"note" text,
	"noted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "workout_exercise_notes_exercise_position_ck" CHECK ("workout_exercise_notes"."exercise_position" >= 1),
	CONSTRAINT "workout_exercise_notes_note_ck" CHECK (char_length("workout_exercise_notes"."note") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "workout_exercise_notes" ADD CONSTRAINT "workout_exercise_notes_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercise_notes" ADD CONSTRAINT "workout_exercise_notes_workout_id_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_exercise_notes" ADD CONSTRAINT "workout_exercise_notes_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workout_exercise_notes_client_mutation_id_uq" ON "workout_exercise_notes" USING btree ("client_mutation_id");--> statement-breakpoint
CREATE INDEX "workout_exercise_notes_workout_idx" ON "workout_exercise_notes" USING btree ("workout_id");