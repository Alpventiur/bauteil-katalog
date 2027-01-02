-- Von Hand geschrieben: Drizzle kennt keine Auslöser.
-- Rollen vergibt nur, wer in diesem Augenblick selbst Admin ist. Die Zugriffsregel allein kann das nicht prüfen:
-- Sie vergleicht mit app.role, und diesen Wert hat die Anwendung schon vor der Transaktion gelesen.
-- Ohne den Auslöser könnten sich zwei Admins gleichzeitig gegenseitig herabstufen, und es bliebe keiner übrig.
CREATE FUNCTION katalog.require_current_admin() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Eine Rollenänderung nach der anderen. Die Sperre hält bis zum Ende der Transaktion und kommt vor jeder Zeilensperre, so kann sich nichts gegenseitig blockieren.
  PERFORM pg_advisory_xact_lock(hashtext('katalog.member'));
  -- Nach dem Warten sieht diese Abfrage, was inzwischen festgeschrieben wurde (READ COMMITTED, die Voreinstellung).
  IF NOT EXISTS (SELECT FROM katalog.member WHERE user_id = app.user_id() AND role = 'admin') THEN
    RAISE EXCEPTION 'Rollen vergibt nur, wer selbst Admin ist' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER member_require_current_admin BEFORE UPDATE ON katalog.member FOR EACH STATEMENT EXECUTE FUNCTION katalog.require_current_admin();
