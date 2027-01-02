CREATE SCHEMA "agent";
--> statement-breakpoint
CREATE TYPE "agent"."outcome" AS ENUM('gelesen', 'vorgeschlagen', 'abgewiesen', 'gestoert');--> statement-breakpoint
CREATE TYPE "agent"."proposal_kind" AS ENUM('anlegen', 'aendern', 'einreichen');--> statement-breakpoint
CREATE TYPE "agent"."proposal_status" AS ENUM('offen', 'uebernommen', 'abgelehnt');--> statement-breakpoint
CREATE TABLE "agent"."access" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agent"."access_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"label" varchar(40) NOT NULL,
	"key_hash" char(64) NOT NULL,
	"key_hint" varchar(4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "access_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "access_hash_is_sha256" CHECK (key_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "access_expires_within_90_days" CHECK (expires_at > created_at and expires_at <= created_at + interval '91 days')
);
--> statement-breakpoint
CREATE TABLE "agent"."log" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agent"."log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"access_id" integer NOT NULL,
	"agent_label" varchar(40) NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"tool" varchar(60) NOT NULL,
	"outcome" "agent"."outcome" NOT NULL,
	"summary" varchar(400) NOT NULL,
	"proposal_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent"."proposal" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agent"."proposal_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"access_id" integer NOT NULL,
	"agent_label" varchar(40) NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"workgroup_id" integer NOT NULL,
	"kind" "agent"."proposal_kind" NOT NULL,
	"part_id" integer,
	"part_version" integer,
	"before" jsonb,
	"after" jsonb,
	"reason" varchar(500) NOT NULL,
	"status" "agent"."proposal_status" DEFAULT 'offen' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"decided_name" text,
	"decision_comment" varchar(300),
	CONSTRAINT "proposal_target" CHECK ((kind = 'anlegen') = (part_version is null) and (kind = 'anlegen' or part_id is not null)),
	CONSTRAINT "proposal_content" CHECK ((before is not null) = (kind = 'aendern') and (after is not null) = (kind <> 'einreichen')),
	CONSTRAINT "proposal_decision" CHECK ((status = 'offen') = (decided_at is null) and (status = 'offen') = (decided_by is null) and (status = 'offen') = (decided_name is null))
);
--> statement-breakpoint
ALTER TABLE "agent"."access" ADD CONSTRAINT "access_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent"."proposal" ADD CONSTRAINT "proposal_workgroup_id_workgroup_id_fk" FOREIGN KEY ("workgroup_id") REFERENCES "katalog"."workgroup"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent"."proposal" ADD CONSTRAINT "proposal_part_fk" FOREIGN KEY ("part_id","workgroup_id") REFERENCES "katalog"."part"("id","workgroup_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_user_idx" ON "agent"."access" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "log_access_time_idx" ON "agent"."log" USING btree ("access_id","created_at");--> statement-breakpoint
CREATE INDEX "log_user_idx" ON "agent"."log" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "proposal_status_idx" ON "agent"."proposal" USING btree ("status","workgroup_id");--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_open_once" ON "agent"."proposal" USING btree ("user_id","kind",coalesce(part_id, 0),coalesce(part_version, 0),md5(coalesce(after::text, ''))) WHERE status = 'offen';