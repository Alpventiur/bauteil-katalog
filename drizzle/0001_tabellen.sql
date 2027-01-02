CREATE SCHEMA "katalog";
--> statement-breakpoint
CREATE SCHEMA "auth";
--> statement-breakpoint
CREATE TYPE "katalog"."category" AS ENUM('linse', 'filter', 'spiegel', 'fotodiode', 'laserdiode', 'verstaerker');--> statement-breakpoint
CREATE TYPE "katalog"."event" AS ENUM('angelegt', 'geaendert', 'eingereicht', 'freigegeben', 'zurueckgegeben');--> statement-breakpoint
CREATE TYPE "katalog"."role" AS ENUM('gast', 'bearbeiter', 'admin');--> statement-breakpoint
CREATE TYPE "katalog"."status" AS ENUM('entwurf', 'eingereicht', 'freigegeben');--> statement-breakpoint
CREATE TABLE "katalog"."manufacturer" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "katalog"."manufacturer_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" varchar(40) NOT NULL,
	"name" varchar(80) NOT NULL,
	CONSTRAINT "manufacturer_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "katalog"."manufacturer" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "katalog"."member" (
	"user_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" "katalog"."role" DEFAULT 'gast' NOT NULL,
	"workgroup_id" integer,
	CONSTRAINT "member_group_only_for_editors" CHECK ((role = 'bearbeiter') = (workgroup_id is not null))
);
--> statement-breakpoint
ALTER TABLE "katalog"."member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "katalog"."part" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "katalog"."part_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"workgroup_id" integer NOT NULL,
	"manufacturer_id" integer NOT NULL,
	"category" "katalog"."category" NOT NULL,
	"article_number" varchar(40) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "katalog"."status" DEFAULT 'entwurf' NOT NULL,
	"wavelength_min" integer,
	"wavelength_max" integer,
	"price_cents" integer NOT NULL,
	"temperature_min" integer NOT NULL,
	"temperature_max" integer NOT NULL,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	CONSTRAINT "part_article_number_per_group" UNIQUE("workgroup_id","article_number"),
	CONSTRAINT "part_id_and_group" UNIQUE("id","workgroup_id"),
	CONSTRAINT "part_wavelength_range" CHECK ((wavelength_min is null) = (wavelength_max is null) and (wavelength_min is null or wavelength_min <= wavelength_max)),
	CONSTRAINT "part_temperature_range" CHECK (temperature_min <= temperature_max),
	CONSTRAINT "part_price_not_negative" CHECK (price_cents >= 0)
);
--> statement-breakpoint
ALTER TABLE "katalog"."part" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "katalog"."part_event" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "katalog"."part_event_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"part_id" integer NOT NULL,
	"workgroup_id" integer NOT NULL,
	"kind" "katalog"."event" NOT NULL,
	"comment" text,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "katalog"."part_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "katalog"."workgroup" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "katalog"."workgroup_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(60) NOT NULL,
	CONSTRAINT "workgroup_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "katalog"."workgroup" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth"."account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth"."session" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "auth"."user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "auth"."verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "katalog"."member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "katalog"."member" ADD CONSTRAINT "member_workgroup_id_workgroup_id_fk" FOREIGN KEY ("workgroup_id") REFERENCES "katalog"."workgroup"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "katalog"."part" ADD CONSTRAINT "part_workgroup_id_workgroup_id_fk" FOREIGN KEY ("workgroup_id") REFERENCES "katalog"."workgroup"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "katalog"."part" ADD CONSTRAINT "part_manufacturer_id_manufacturer_id_fk" FOREIGN KEY ("manufacturer_id") REFERENCES "katalog"."manufacturer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "katalog"."part" ADD CONSTRAINT "part_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "katalog"."part_event" ADD CONSTRAINT "part_event_part_fk" FOREIGN KEY ("part_id","workgroup_id") REFERENCES "katalog"."part"("id","workgroup_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "part_status_category_idx" ON "katalog"."part" USING btree ("status","category");--> statement-breakpoint
CREATE INDEX "part_wavelength_idx" ON "katalog"."part" USING btree ("wavelength_min","wavelength_max");--> statement-breakpoint
CREATE INDEX "part_event_part_idx" ON "katalog"."part_event" USING btree ("part_id");--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "auth"."account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "auth"."session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "auth"."verification" USING btree ("identifier");--> statement-breakpoint
CREATE POLICY "manufacturer_read" ON "katalog"."manufacturer" AS PERMISSIVE FOR SELECT TO "katalog_app" USING ((select app.role()) in ('gast', 'bearbeiter', 'admin'));--> statement-breakpoint
CREATE POLICY "member_read" ON "katalog"."member" AS PERMISSIVE FOR SELECT TO "katalog_app" USING (user_id = (select app.user_id()) or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "member_update" ON "katalog"."member" AS PERMISSIVE FOR UPDATE TO "katalog_app" USING ((select app.role()) = 'admin' and user_id <> (select app.user_id())) WITH CHECK ((select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_read" ON "katalog"."part" AS PERMISSIVE FOR SELECT TO "katalog_app" USING ((status = 'freigegeben' and (select app.role()) in ('gast', 'bearbeiter', 'admin')) or ((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id())) or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_insert" ON "katalog"."part" AS PERMISSIVE FOR INSERT TO "katalog_app" WITH CHECK (((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id()) and status <> 'freigegeben') or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_update" ON "katalog"."part" AS PERMISSIVE FOR UPDATE TO "katalog_app" USING (((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id())) or (select app.role()) = 'admin') WITH CHECK (((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id()) and status <> 'freigegeben') or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_delete" ON "katalog"."part" AS PERMISSIVE FOR DELETE TO "katalog_app" USING (((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id()) and status = 'entwurf') or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_event_read" ON "katalog"."part_event" AS PERMISSIVE FOR SELECT TO "katalog_app" USING (((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id())) or (select app.role()) = 'admin');--> statement-breakpoint
CREATE POLICY "part_event_insert" ON "katalog"."part_event" AS PERMISSIVE FOR INSERT TO "katalog_app" WITH CHECK ((((select app.role()) = 'bearbeiter' and workgroup_id = (select app.workgroup_id())) or (select app.role()) = 'admin') and actor_id = (select app.user_id()));--> statement-breakpoint
CREATE POLICY "workgroup_read" ON "katalog"."workgroup" AS PERMISSIVE FOR SELECT TO "katalog_app" USING ((select app.role()) in ('gast', 'bearbeiter', 'admin'));