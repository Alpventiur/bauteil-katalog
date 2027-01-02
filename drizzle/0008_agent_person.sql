-- Von Hand geschrieben: Bei Agenten stellt die Datenbank selbst fest, für wen sie arbeiten.
-- Die Anwendung nennt nur den Hashwert des Zugangs. Person, Rolle und Arbeitsgruppe liest diese Funktion bei jeder Abfrage frisch nach.
-- Ist der Zugang widerrufen oder abgelaufen, kommt keine Zeile zurück, und damit trifft auch keine Zugriffsregel mehr zu.
-- Sie läuft mit den Rechten des Eigentümers, sieht wegen FORCE aber nur den einen Zugang mit diesem Hashwert (Regeln access_verify und member_of_agent).
CREATE FUNCTION app.agent_person()
  RETURNS TABLE (access_id integer, label text, user_id text, name text, role text, workgroup_id integer, expires_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
BEGIN ATOMIC
  SELECT a.id, a.label::text, m.user_id, m.name, m.role::text, m.workgroup_id, a.expires_at
  FROM agent.access a JOIN katalog.member m ON m.user_id = a.user_id
  WHERE a.key_hash = nullif(current_setting('app.agent_key', true), '') AND a.revoked_at IS NULL AND a.expires_at > now();
END;
--> statement-breakpoint
CREATE FUNCTION app.agent_id() RETURNS integer LANGUAGE sql STABLE
  RETURN (SELECT access_id FROM app.agent_person());
--> statement-breakpoint
-- Die drei Funktionen aus 0000 bekommen einen zweiten Weg. Entscheidend ist session_user, also der Zugang, mit dem die Verbindung aufgebaut wurde.
-- Den kann niemand nachträglich ändern. Wer als katalog_agent verbunden ist, kann app.role setzen, wie er will: Es zählt nur der Zugang.
CREATE OR REPLACE FUNCTION app.role() RETURNS text LANGUAGE sql STABLE
  RETURN CASE session_user WHEN 'katalog_agent' THEN (SELECT role FROM app.agent_person()) ELSE nullif(current_setting('app.role', true), '') END;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.user_id() RETURNS text LANGUAGE sql STABLE
  RETURN CASE session_user WHEN 'katalog_agent' THEN (SELECT user_id FROM app.agent_person()) ELSE nullif(current_setting('app.user_id', true), '') END;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.workgroup_id() RETURNS integer LANGUAGE sql STABLE
  RETURN CASE session_user WHEN 'katalog_agent' THEN (SELECT workgroup_id FROM app.agent_person()) ELSE nullif(current_setting('app.workgroup_id', true), '')::integer END;
