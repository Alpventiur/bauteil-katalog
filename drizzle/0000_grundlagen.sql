-- Von Hand geschrieben: drei kleine Funktionen, die alle Zugriffsregeln benutzen.
-- Sie lesen, was die Anwendung zu Beginn der Transaktion gesetzt hat. Fehlt ein Wert, kommt NULL heraus und keine Regel trifft zu.
CREATE SCHEMA app;
--> statement-breakpoint
CREATE FUNCTION app.role() RETURNS text LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.role', true), '');
--> statement-breakpoint
CREATE FUNCTION app.user_id() RETURNS text LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.user_id', true), '');
--> statement-breakpoint
CREATE FUNCTION app.workgroup_id() RETURNS integer LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.workgroup_id', true), '')::integer;
