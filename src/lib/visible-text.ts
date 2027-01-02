/**
 * Entfernt Zeichen, die man nicht sieht: Steuerzeichen, Umkehrungen der Schreibrichtung, Leerzeichen ohne Breite, Variationszeichen und Ähnliches.
 * Die zweite Klasse ist die Liste von Unicode für alles, was ohne eigenes Aussehen bleiben soll. Viele davon zählen dort nicht als Steuerzeichen.
 * Darin lassen sich Anweisungen verstecken, die ein Modell liest und ein Mensch nicht. Zeilenumbruch und Tabulator bleiben.
 * Bei Texten an Agenten und in ihren Vorschlägen gilt damit: Was der Mensch sieht, ist alles, was da ist.
 */
export const visibleText = (text: string): string => text.replace(/(?![\n\t])[\p{C}\p{Default_Ignorable_Code_Point}]/gu, '').trim()
