-- Von Hand geschrieben: Drizzle kennt weder FORCE noch GRANT.
-- FORCE lässt die Regeln auch für den Eigentümer der Tabellen gelten. Ohne FORCE wäre er ausgenommen.
ALTER TABLE katalog.workgroup FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE katalog.manufacturer FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE katalog.member FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE katalog.part FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE katalog.part_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Rolle der Anwendung: nur, was sie wirklich braucht. Nichts im Schema „auth“, kein Löschen im Verlauf, bei Mitgliedern nur zwei Spalten.
GRANT USAGE ON SCHEMA app, katalog TO katalog_app;
--> statement-breakpoint
GRANT SELECT ON katalog.workgroup, katalog.manufacturer, katalog.member TO katalog_app;
--> statement-breakpoint
GRANT UPDATE (role, workgroup_id) ON katalog.member TO katalog_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON katalog.part TO katalog_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON katalog.part_event TO katalog_app;
--> statement-breakpoint
-- Rolle der Anmeldung (Better Auth): nur ihre eigenen Tabellen, nichts vom Katalog.
GRANT USAGE ON SCHEMA auth TO katalog_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO katalog_auth;
