-- Von Hand geschrieben: FORCE, Rechte und ein Auslöser, die Drizzle nicht kennt.
ALTER TABLE agent.access FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE agent.proposal FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE agent.log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Der MCP-Anschluss: Bauteile lesen, Vorschläge und Protokoll ergänzen. Mehr nicht.
-- Kein INSERT, UPDATE oder DELETE auf Bauteilen, kein UPDATE auf Vorschlägen. Freigeben scheitert also schon hier, ganz gleich, wem der Zugang gehört.
GRANT USAGE ON SCHEMA app, katalog, agent TO katalog_agent;
--> statement-breakpoint
GRANT SELECT ON katalog.part, katalog.manufacturer, katalog.workgroup TO katalog_agent;
--> statement-breakpoint
GRANT SELECT, INSERT ON agent.proposal, agent.log TO katalog_agent;
--> statement-breakpoint
-- Die Oberfläche: Zugänge anlegen und widerrufen, ohne den Hashwert je wieder lesen zu können. Vorschläge entscheiden, ohne ihren Inhalt ändern zu können. Protokoll nur lesen.
GRANT USAGE ON SCHEMA agent TO katalog_app;
--> statement-breakpoint
GRANT SELECT (id, user_id, label, key_hint, created_at, expires_at, revoked_at), INSERT, UPDATE (revoked_at) ON agent.access TO katalog_app;
--> statement-breakpoint
GRANT SELECT, UPDATE (status, part_id, decided_at, decided_by, decided_name, decision_comment) ON agent.proposal TO katalog_app;
--> statement-breakpoint
GRANT SELECT ON agent.log TO katalog_app;
--> statement-breakpoint
-- Ein alter Vorschlag geht nie blind durch: „Übernommen“ gibt es nur, solange das Bauteil noch die Version hat, auf der er beruht.
-- Der Auslöser sperrt das Bauteil bis zum Ende der Transaktion. Dazwischen kann es niemand mehr ändern.
CREATE FUNCTION agent.require_fresh_part() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.kind = 'anlegen' THEN
    RETURN NEW;
  END IF;
  IF NEW.part_id IS DISTINCT FROM OLD.part_id THEN
    RAISE EXCEPTION 'Ein Vorschlag bleibt bei seinem Bauteil' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status = 'uebernommen' THEN
    PERFORM FROM katalog.part WHERE id = OLD.part_id AND version = OLD.part_version FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Das Bauteil hat sich seit dem Vorschlag geändert' USING ERRCODE = 'KA001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER proposal_require_fresh_part BEFORE UPDATE ON agent.proposal FOR EACH ROW EXECUTE FUNCTION agent.require_fresh_part();
