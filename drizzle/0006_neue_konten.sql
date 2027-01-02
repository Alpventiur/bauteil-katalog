-- Von Hand geschrieben: Drizzle kennt keine Auslöser.
-- Wer sich zum ersten Mal über die Einrichtung anmeldet, steht danach als Gast in der Mitgliederliste. Mehr Rechte vergibt nur ein Admin.
-- Die Anmeldung (katalog_auth) darf nicht selbst in die Liste schreiben. Das übernimmt diese Funktion mit den Rechten des Eigentümers,
-- und die Regel member_join lässt auch ihn nur Gäste eintragen.
CREATE FUNCTION katalog.join_as_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO katalog.member (user_id, name, email) VALUES (NEW.id, NEW.name, NEW.email);
  RETURN NULL;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION katalog.join_as_guest() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER user_join_as_guest AFTER INSERT ON auth."user" FOR EACH ROW EXECUTE FUNCTION katalog.join_as_guest();
