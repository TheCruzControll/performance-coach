CREATE TABLE "coach_memory_forgotten" (
	"owner_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"forgotten_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coach_memory_forgotten_owner_id_source_type_source_id_pk" PRIMARY KEY("owner_id","source_type","source_id"),
	CONSTRAINT "coach_memory_forgotten_type_ck" CHECK (source_type in ('pain_report', 'decision', 'note', 'proposal')),
	CONSTRAINT "coach_memory_forgotten_id_ck" CHECK (char_length("coach_memory_forgotten"."source_id") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "coach_memory_forgotten" ADD CONSTRAINT "coach_memory_forgotten_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;