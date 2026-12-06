# @fws-maschsee/klassen-webseite

Der geteilte Code der Klassen-Webseiten der Freien Waldorfschule
Hannover-Maschsee: Astro-Integration, Anmeldung gegen ZITADEL, Mailinglisten,
MCP-Server und das Datenbankschema.

Eine Klassen-App bindet dieses Repository als **git submodule** unter
`geteilt/` ein und besteht danach aus ihren Inhalten, ihrer Konfiguration und
fünf Dreizeilern.

Kein npm-Package, kein `dist/`, kein Publish, keine Registry-Auth — die
Begründung steht in
[Submodule statt Package](#submodule-statt-package) und ist keine
Geschmacksfrage: `node --experimental-strip-types` verweigert
Type-Stripping in `node_modules` grundsätzlich
(`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`).

## Warum es das gibt

`klasse-wiesen` und `klasse-christophers` waren zwei Kopien derselben Anwendung.
Gemessen: 53 gemeinsame `.ts`-Dateien, davon 43 zeichengleich bis auf die
Einrückung. Von den zehn abweichenden enthielten acht eine Abweichung von zwei
bis fünf Zeilen — und in jedem dieser Fälle war es derselbe Klassenname an einer
anderen Stelle.

Das ist kein Schönheitsproblem. Es hat gekostet:

- Das Plugin, das Admonition-Titel sichtbar macht, gab es nur in einer Klasse.
  In der anderen blieben `:::warning[Titel]`-Überschriften einfach weg.
- Der Klassenkalender lag in einer Klasse unter einem Pfad, der eine Anmeldung
  verlangte. Eine Kalender-App meldet einen 404 niemandem — sie zeigt nur keine
  neuen Termine mehr. Sieben Monate lang aktualisierte kein einziges Abo, und
  aufgefallen ist es von Hand.
- Auf einer Verteiler-Seite stand monatelang eine abgelöste Mailman-Adresse,
  während die Anwendung längst anders zustellte.

Jeder dieser Fehler war in einer Klasse behoben und in der anderen nicht. Ein
Feature, das ein Schema ändert, war zweimal Handarbeit. Mit drei Klassen wäre es
dreimal.

## Was drin ist und was bewusst nicht

| im geteilten Code (`geteilt/`) | im Klassen-Repo |
| --- | --- |
| `src/lib/**` — Datenbank, Mailversand, Mailinglisten | `src/content/**` — Protokolle, Berichte, Unterlagen |
| `src/server/**` — Anmeldung, MCP-Server, OAuth-Provider, Express-App | `src/site.config.ts` — die `KlassenConfig` |
| die geteilten Routen (`/`, `/verteiler`, `/verwaltung`, `/logout`, `/oauth/consent`, `/auth/*`, `/api/lists/*`) | `public/**` — Kalender, PDFs, Bilder |
| `db/migrations/**` — das Datenbankschema | `deploy/**`, `Dockerfile`, `.env`, Sealed Secrets |
| `astro/content.config.ts` — das Schema der Inhalte, nicht die Inhalte | (nichts mehr: der Worker je Klasse ist entfallen, es gibt einen Dispatcher für die ganze Zone) |
| die Astro-Integration mit dem ganzen Stack (Adapter, shipyard, Markdown-Plugins) | Playwright-/E2E-Tests, die eine laufende Instanz brauchen |
| `src/klasse/putzplan.ts`, `src/lib/db/putzplan.ts` — Daten und Darstellung des Putzplans | die Putz-Einteilung selbst — jetzt in der **Datenbank** der Klasse, bis zum Import noch als `src/content/putzplan.yaml` |
| die Unit-Tests des geteilten Codes | |

**Die Inhalte bleiben in den Klassen-Repos, und zwar aus einem Grund, der sich
nicht wegorganisieren lässt: Rechte gelten bei GitHub pro Repository.** Wer
Zugriff auf dieses Repository hat, hätte Zugriff auf alles, was darin liegt. In
`src/content/blog/` liegen Elternabend-Protokolle mit Namen von Kindern und
Eltern, in `src/content/docs/` stehen private Mailadressen von
Ansprechpartnerinnen. Ein Elternteil der einen Klasse hat in den Unterlagen der
anderen nichts zu suchen, und ein künftiger Mitwirkender am geteilten Code hat
in keiner von beiden etwas zu suchen. Deshalb: ein Repository für den Code, ein
privates Repository je Klasse für ihre Inhalte. Das Submodule ändert daran
nichts — es verweist auf einen Commit, es kopiert keine Inhalte.

Aus demselben Grund beginnt die Historie dieses Repositorys frisch — siehe
[Entscheidungen](#entscheidungen).

## ZITADEL und das Adressbuch sind getrennte Datenschichten

Die Anwendung führt **zwei** Bestände über dieselben Menschen, und sie sprechen
nicht miteinander:

| | Wo | Was sie beantwortet | Wer sie pflegt |
| --- | --- | --- | --- |
| **Anmeldung** | ZITADEL, ein Projekt je Klasse | Wer ist das, und was darf er? (`authRole`, `admin`/`mitglied`, `canEdit`, `may_see_personal_data`, die Rollen im MCP-Token) | die Grants in ZITADEL |
| **Adressbuch** | Tabelle `mitglieder` in der SQLite-Datei der Klasse | Wer bekommt Post? | ein **Mensch**, über `/verwaltung` oder MCP |

**Es gibt keinen Übertrag von ZITADEL in das Adressbuch.** Nicht auf Knopfdruck,
nicht nebenbei, nicht beim Anmelden. Wer im Adressbuch steht, steht da, weil
jemand ihn eingetragen hat.

Vorher war es anders: eine Spiegelung (`src/server/auth/mirror.ts`) holte alle
Personen mit dem Rollen-Grant der Klasse und schrieb sie ins Adressbuch —
angestoßen durch das MCP-Werkzeug `sync_mitglieder` **und automatisch vor jeder
eingehenden Listenmail**. Beides ist entfernt, ebenso `usersWithRole()` in
`src/server/auth/grants.ts` und die Spalte `mitglieder.zitadel_user_id`, über
die die Spiegelung ihre Zeilen wiedererkannte. Wer den Namen `sync_mitglieder`
noch irgendwo findet — in einer Notiz, in einem Chatverlauf, in einem alten
Klassen-Stand —: das Werkzeug gibt es nicht mehr.

Die Rollen für die Seite kommen aus dem **Token** (siehe
[Anmeldung](#anmeldung-kurzlebige-tokens-serverseitige-sitzungen)); ein
entzogener Grant wirkt spätestens beim nächsten Refresh (Access-Token: 5 min),
per Webhook sofort.

### Die Folge, und sie ist datenschutzrelevant

Ein entzogener Grant nahm **niemandem die Post**. Das war die Kehrseite der
Trennung, und sie ging in die unangenehme Richtung:

> **Wenn eine Familie die Klasse verließ, bekam sie weiter jede Elternmail —
> bis jemand ihren Adressbuch-Eintrag von Hand löschte.** Der Zugang zur Seite
> endete mit dem Grant, der Platz im Verteiler nicht. Es gab keinen
> Automatismus, keine Erinnerung und keine Meldung.

Genau dagegen steht seit dem 15.08. die
[Konten-Prüfung vor dem Versand](#ohne-konto-keine-e-mail-die-prüfung-vor-dem-versand).
Sie ist **kein** Übertrag und legt keinen Eintrag an: Sie vergleicht die
Empfänger vor jedem Versand mit den Grant-Inhabern und lässt weg, wer nicht mehr
dazugehört. In der Vorgabe-Betriebsart `report` **meldet** sie das nur; erst
`enforce` schneidet.

Eine zweite Ausnahme gibt es seit demselben Tag, und sie ist eng: Wird das KONTO
in ZITADEL gelöscht (nicht: der Grant entzogen), räumt die
[Lösch-Kaskade](#konten-zustelladresse-und-die-lösch-kaskade) den
Adressbuch-Eintrag mit ab, den dieses Konto verwaltet hat. Ein Eintrag ohne
Konto — Großeltern, Schulbüro, alles aus der Klassenliste Abgeschriebene — ist
davon nie betroffen.

Das heißt: **personenbezogene Daten stehen genau so lange im Verteiler, wie die
Klassenverwaltung sie stehen lässt.** Wer eine Klasse verwaltet, hat damit eine
Pflicht und nicht nur eine Möglichkeit — beim Schuljahreswechsel, bei einem
Schulwechsel, bei einem Todesfall. Die Werkzeuge dafür:

| Was | Wie |
| --- | --- |
| Person ganz aus dem Adressbuch entfernen | `delete_mitglied` über MCP, oder „löschen" in der Adressbuch-Tabelle unter `/verwaltung`. Gruppenzuordnungen, Opt-outs und offene Adressänderungen gehen mit (FK CASCADE). Das **Versandprotokoll bleibt** — es ist ein Nachweis, siehe unten |
| Person nur aus einem Verteiler nehmen, Eintrag behalten | `remove_from_group` (oder `bulk_remove_from_group` für mehrere) |
| Nachsehen, wen eine Liste erreicht | `list_list_recipients` — das ist die Liste, die wirklich Post bekommt |

Die zweite Hälfte der Folge ist die harmlose: Ein neues Elternteil bekommt
**keine** Post, bis es eingetragen ist — auch wenn es sich längst anmelden kann.
Das fällt auf, weil sich jemand beschwert, nichts bekommen zu haben.

Beides ist gewollt. Der Grund, es trotzdem so zu machen: Ein Automatismus, der
ungefragt Adressen anlegt und löscht, ist genau dann falsch, wenn er sich irrt —
und er irrt sich an den Rändern, an denen das Adressbuch mehr enthält als die
Elternschaft. Grosseltern, Lehrkräfte und externe Kontakte haben gar keinen
Zugang; für sie war jeder Abgleich blind. Die Trennung macht die Verantwortung
sichtbar, statt sie auf ein System zu schieben, das nur die halbe Wahrheit
kennt.

Bewacht wird die Trennung von
[`tests/auth/getrennte-datenschichten.test.ts`](tests/auth/getrennte-datenschichten.test.ts):
Er wird rot, sobald ein Modul wieder Grants bezieht **und** ins Adressbuch
schreibt, sobald im Versandweg eine ZWEITE Stelle ZITADEL befragt (die eine
erlaubte ist die Konten-Prüfung, siehe gleich), sobald im Adressbuch eine ZWEITE
Spalte mit Verweis auf ein Konto auftaucht (die eine erlaubte heißt `user_sub`,
siehe unten), sobald `groups` oder `group_memberships` eine bekommen, und sobald
der MCP-Server ein Werkzeug anbietet, das einen Abgleich verspricht.

## Das Kontaktbuch liegt woanders

Seit dem Kontodienst gibt es einen **dritten** Bestand über dieselben Menschen,
und er gehört nicht dieser Anwendung. Die Trennlinie ist dieselbe wie oben —
„wer schreibt die Zeile":

| | Wo | Beantwortet | Autor jeder Zeile |
| --- | --- | --- | --- |
| Anmeldung | ZITADEL | Wer ist das, was darf er? | die Grants, von einem Menschen vergeben |
| Adressbuch | `mitglieder`, hier | Wer bekommt Post? | ein Mensch in der Klassenverwaltung |
| **Kontaktbuch** | **`konto.fws-maschsee-test.de`** | **Was hat die Person selbst über sich veröffentlicht?** | **die betroffene Person, und sonst niemand** |

Der Kontodienst ([`fws-maschsee/konto`](https://github.com/fws-maschsee/konto))
ist eine eigene, schulweite Anwendung. Dort pflegt jeder Mensch **seine
eigenen** Angaben — Anschrift, Telefonnummer, Kontaktadresse, die Vornamen
seiner Kinder — und gibt sie **je Klasse** frei. Wer nichts einträgt, steht
nirgends; wer die Klasse verlässt, verschwindet sofort, weil die Sichtbarkeit
dort bei jedem Aufruf frisch gegen die ZITADEL-Grants geprüft wird.

**Diese Anwendung bekommt diese Daten nicht.** Kein Sync, keine Kopie in die
Klassen-Datenbank, kein OAuth zwischen den Apps, keine Tabelle, keine
Migration. Sie tut genau eine Sache: Sie setzt einen Navigationseintrag
**Kontaktbuch (konto)** auf `https://konto.fws-maschsee-test.de/klasse/<slug>`.
Weil hinter beiden Anwendungen dasselbe ZITADEL steht, ist der Sprung für
angemeldete Eltern nahtlos — sie melden sich nicht ein zweites Mal an.

Zusammengesetzt wird die Adresse von `kontaktbuchUrl()` in
[`src/klasse/config.ts`](src/klasse/config.ts). Die Basis ist dort eine
**Konstante** und bewusst kein Feld der `KlassenConfig` — dieselbe Begründung
wie beim Betreiber im Footer: Der Wert ist für alle Klassen derselbe, und eine
Klasse, die ihn vergisst oder überschreibt, hätte einen toten Link. Aus der
Konfiguration kommt nur der `slug`.

### Warum das so bleiben muss

Der naheliegende nächste Schritt ist eine Verbesserung: „Die Kontaktdaten sind
doch da — warum sie nicht gleich hier anzeigen, dann muss niemand die Seite
wechseln." Wer das baut, holt die Anschriften in die Klassen-Datenbank und legt
damit **genau die Gabelung an, die dieses Repository sonst überall auflöst.**

Der Grund ist gemessen und nicht theoretisch. Dieses Repository existiert, weil
dieselbe Angabe an zwei Orten dreimal auseinandergelaufen ist — die
Verteiler-Adresse, der Kalenderpfad, das Admonition-Plugin (siehe
[Warum es das gibt](#warum-es-das-gibt)). Und `sync_mitglieder` ist genau
deshalb abgeschafft: Ein Automatismus, der ungefragt fremde Daten anlegt, irrt
sich an den Rändern, an denen die Bestände auseinandergehen. Anschriften und
Telefonnummern sind der schlechteste denkbare Datensatz, um diese Wette zu
wiederholen — eine veraltete Kopie ist hier nicht ein Schönheitsfehler, sondern
eine falsche Adresse, die aussieht wie eine richtige.

Dazu kommt, was eine Kopie **kaputt macht**: Die Zusage des Kontodienstes ist,
dass die Sichtbarkeit ein Join zur Lesezeit ist. Wer die Klasse verlässt, ist
im selben Moment weg. Eine Kopie in der Klassen-Datenbank hätte diese
Eigenschaft nicht — sie stünde dort weiter, bis jemand daran denkt. Das ist
derselbe Zustand, aus dem „Ein entzogener Grant nimmt niemandem die Post"
entstanden ist, nur mit Wohnanschriften statt mit Mailadressen.

Sollte eine Klassen-App die Daten je **serverseitig** brauchen (Serienbrief),
dann über `client_credentials` mit einem Client, der fest an **einen** `slug`
gebunden ist, und **ohne zu speichern**. Heute gibt es das nicht, und der
Unterschied ist nicht Wortklauberei: Abrufen und wegwerfen ist etwas anderes
als abrufen und behalten.

Bewacht wird das von
[`tests/klasse/kontaktbuch.test.ts`](tests/klasse/kontaktbuch.test.ts). Er wird
rot, wenn der Link fehlt, relativ wird oder den Slug verliert, wenn eine Klasse
den Navigationseintrag überschreiben kann, wenn die Adresse des Kontodienstes
an einer zweiten Stelle im Code auftaucht, wenn ein Modul sie mit einem
HTTP-Client in die Hand nimmt, und wenn im Schema der Klasse eine Tabelle für
Kontaktdaten entsteht. Wer die Kopie trotzdem will, muss diesen Test löschen —
und hat sie damit entschieden statt sich eingeschlichen.

## „Ohne Konto, keine E-Mail": die Prüfung vor dem Versand

Vor **jedem** Versand — Verteiler, Rundmail, Putz-Erinnerung — vergleicht
[`src/lib/versand/kontopruefung.ts`](src/lib/versand/kontopruefung.ts) die
Empfänger mit den Konten, die im ZITADEL-Projekt dieser Klasse einen aktiven
Grant mit Leserolle haben.

**Warum es sie gibt:** Ein entzogener Grant löst kein Ereignis aus, auf das man
hören könnte — ZITADEL meldet höchstens das *gelöschte Konto*, nicht die
*entzogene Rolle*. Wer die Klasse verlässt, verliert in der Praxis aber den
Grant und behält das Konto. Ohne diese Prüfung bekäme diese Person unbegrenzt
weiter Post, denn im Adressbuch ändert ein Rollenentzug nichts.

**Sie ist kein Übertrag.** Sie liest aus ZITADEL und schreibt nichts. Das
Adressbuch bleibt die Antwort auf „wer soll Post bekommen"; die Prüfung legt nur
eine zweite Bedingung darüber: „und gehört noch dazu".

### Zwei Betriebsarten, `LIST_ACCOUNT_CHECK`

| Wert | Was passiert |
| --- | --- |
| `report` (**Vorgabe**) | Es wird **nichts** geschnitten. Die Prüfung läuft trotzdem und meldet, wen sie treffen würde und warum. |
| `enforce` | Es wird geschnitten — und dieselbe Meldung geht heraus. |

**Still schneiden ist verboten.** Eine Mail, die wegen der Prüfung niemanden
mehr erreicht, ist im Ergebnis ein eigener Fall (`skipped` mit Begründung) und
sieht nicht wie eine erfolgreiche Zustellung aus. Bei der Rundmail bekommt jeder
geschnittene Empfänger eine `skipped`-Zeile mit Grund im Versandprotokoll.

**Warum `report` die Vorgabe ist:** Damit die Umstellung jemand bewusst macht,
nachdem er den Bericht einmal gesehen hat. Nachgemessen am 15.08. deckten sich
Adressbuch und Grants in `klasse-wiesen` exakt (59 zu 59) und in
`klasse-christophers` bis auf drei Fälle. In einer dritten Klasse weiß das
niemand vorher.

### Verbunden wird über zwei Schlüssel

`mitglieder.user_sub` ist der stabilere — er überlebt eine Adressänderung. Er
entsteht aber erst beim **ersten Login** und ist deshalb heute bei fast allen
leer; eine Prüfung allein auf ihn würde jeden Verteiler auf eine Handvoll
Adressen zusammenstreichen. Die normalisierte **E-Mail-Adresse** trägt dagegen
heute. Also: erst der `sub`, wo er da ist, sonst die Adresse.

### Der Bericht zeigt beide Richtungen

| Feld | Was drinsteht |
| --- | --- |
| `cut` | Wer geschnitten wurde (bzw. würde), Grund immer `no_role`: kein aktiver Grant mit Leserolle in **diesem** Projekt. Ob es das Konto anderswo in ZITADEL gibt, sieht der Dienstzugang bewusst nicht |
| `accounts_without_entry` | Konten **mit** Rolle, zu denen es **keinen** Adressbuch-Eintrag gibt. Diese Personen gehören dazu und bekommen trotzdem nichts — das fällt in keiner Zustellung auf, weil dort niemand fehlt, den man vermissen könnte |
| `extra_recipients` | Anzahl der Einzeladressen ohne Adressbuch-Eintrag |
| `unavailable` | Gesetzt, wenn ZITADEL nicht erreichbar war. Dann ist der Bericht blind, und es wurde nichts geschnitten |

Adressen stehen darin **obfuskiert** (`p***@***eller.de`): Diese Berichte laufen
über Protokolle und über die Meldung an die Kontaktadresse.

**Der Bericht erreicht nur dann jemanden per Mail, wenn er etwas zu melden
hat** — also wenn `cut` oder `accounts_without_entry` etwas enthält
(`hatBefund()`). Bei sauberer Lage steht er im Protokoll und am Rückgabewert,
und sonst nirgends; eine blinde Prüfung (ZITADEL weg) ist ebenfalls kein
Anlass. Der Grund ist die Putz-Erinnerung: Sie läuft jeden Sonntag, und eine
wöchentliche Mail mit lauter Nullen lernt man wegzuklicken — danach klickt man
die weg, in der etwas steht.

### `extra_recipients` passieren immer

Die Einzeladressen einer Liste (`extra_recipients`) haben per Definition kein
Konto: Sammeladressen der Schule, Sekretariat, ein Fachlehrer. Jemand hat sie
von Hand eingetragen, und genau das ist ihre Berechtigung. **Sie werden nie
geschnitten**, in keiner Betriebsart — sonst verschwänden sie aus den
Verteilern, ohne dass es jemand merkt. Im Bericht stehen sie als eigene Zahl.

### Wenn ZITADEL nicht erreichbar ist

| Betriebsart | Was passiert |
| --- | --- |
| `report` | Es wird normal verschickt. Die Prüfung ist dann nur blind — sie schneidet ohnehin nichts. Die Störung steht im Protokoll |
| `enforce` | Es wird **nicht** verschickt. Listenmail → HTTP 503 (der Dispatcher stellt später erneut zu, der Absender bekommt keinen Bounce); Rundmail → Abbruch mit Fehler, nichts wird eingereiht; Putz-Erinnerung → Termin wird zurückgegeben und später erneut versucht |

Dieselbe Entscheidung wie in `grants.ts` und aus demselben Grund: Wer nicht
weiß, ob jemand noch dazugehört, verschickt lieber gar nichts. Eine Rundmail,
die eine Stunde später herausgeht, ist ein Ärgernis; eine Rundmail an eine
Familie, die die Schule verlassen hat, ist ein Datenschutzvorfall.

### Eine Abfrage je Versand

`grantedAccounts()` in `src/server/auth/grants.ts` holt **alle**
Autorisierungen des Projekts (Authorization Service v2, seitenweise, mit
5-Sekunden-Zwischenspeicher) — nicht eine Abfrage je Empfänger. Eine
org-weite Benutzerliste gibt es nicht mehr: Der Dienstzugang darf nur das
eigene Projekt lesen. Die Adresse ist der `preferredLoginName`, sofern er eine
Mailadresse ist; sonst verbindet nur `mitglieder.user_sub`.

Bewiesen wird das Ganze gegen ein echtes ZITADEL in
[`tests/integration/kontopruefung.test.ts`](tests/integration/kontopruefung.test.ts);
die Regel selbst steht in
[`tests/versand/kontopruefung.test.ts`](tests/versand/kontopruefung.test.ts).

## Konten, Zustelladresse und die Lösch-Kaskade

Seit dem 15.08. gibt es einen **Bezug** zwischen Anmeldekonto und
Adressbuch-Eintrag. Er ist nicht die zurückgekehrte Spiegelung, und der
Unterschied ist der ganze Punkt:

> Der Bezug sagt: **dieses Konto verwaltet diesen Eintrag.** Er sagt **nicht**,
> wer Post bekommt. Das entscheidet weiterhin allein die Gruppenzugehörigkeit,
> und die setzt ein Mensch.

| | Spiegelung (entfernt am 07.08.) | Bezug (seit 15.08.) |
| --- | --- | --- |
| Was sie holte | die **Menge** aller Grant-Inhaber aus ZITADEL | nichts — die Identität der Person, die gerade selbst mit gültiger Sitzung da ist, kommt als Argument |
| Was sie schrieb | Einträge anlegen, ändern, löschen | einen Eintrag verknüpfen oder anlegen, für genau diese eine Person |
| Gruppen | setzte sie (`LIST_MEMBER_GROUP`) | **keine.** Ein so entstandener Eintrag steht in keiner Gruppe |
| Beim Grant-Entzug | löschte den Eintrag | nichts |

### Das Schema

```
users                          mitglieder
  sub          (PK)  ◄───────── user_sub   (FK, ON DELETE CASCADE, UNIQUE)
  login_email                   id         (PK)
  name                          first_name, last_name
  first_seen_at                 email      ← die ZUSTELLADRESSE
  last_seen_at                  created_at, updated_at
```

* `users.sub` ist der ZITADEL-`sub` aus dem ID-Token. Namen und Adressen
  ändern sich, er nicht.
* `mitglieder.user_sub` ist `NULL` für alle Einträge **ohne** Konto — und das
  ist der Normalfall und bleibt es: Großeltern, Lehrkräfte, das Schulbüro,
  alles aus der Klassenliste Abgeschriebene. Die haben keinen Zugang und sollen
  trotzdem Post bekommen.
* `UNIQUE` auf `user_sub`: Ein Konto verwaltet **höchstens einen** Eintrag.
* `user_sub` steht **nicht** in der Spaltenliste von `src/lib/db/members.ts`.
  Der `sub` erscheint damit weder in `/verwaltung` noch in einer MCP-Antwort —
  dieselbe Vorsichtsmaßnahme, die einst `zitadel_user_id` drin gehalten hat.

### Was beim Anmelden passiert

Die Anmelde-Middleware ruft nach erfolgreicher Prüfung `merkeAnmeldung()`
(`src/lib/db/users.ts`) auf:

1. Konto festhalten. `first_seen_at` bleibt stehen, `last_seen_at` wandert mit.
2. Ist schon ein Eintrag verknüpft? Dann ist alles getan — an ihm wird
   **nichts** nachgezogen, weder Name noch Adresse. Was dort steht, hat ein
   Mensch stehen lassen wollen.
3. Sonst: Gibt es einen Eintrag mit **derselben Adresse und ohne Konto**? Den
   übernehmen. Das ist der häufige Fall — die Klassenliste war zuerst da.
4. Sonst: einen anlegen, mit Name und Anmeldeadresse, **in keiner Gruppe**.

Fall 4 ist der wichtige. Ein Zugang ist keine Verteilerzugehörigkeit, und
deshalb wartet niemand stillschweigend auf Post: `/einstellungen` sagt der
Person oben auf der Seite, dass sie in keiner Gruppe steht, was das bedeutet
und an wen sie sich wenden muss.

Scheitert das Festhalten (gesperrte Datei, kaputte Zeile), wird es protokolliert
und der Seitenaufruf läuft weiter. Der Bezug ist Buchhaltung und kein Zugang;
er darf niemanden aussperren, der sich gerade richtig angemeldet hat.

### Die Zustelladresse ist nicht die Anmeldeadresse

Sie wird beim Anlegen von dort übernommen und ist danach **frei änderbar** —
ausdrücklich so gewollt: Anmeldung und Information sind zwei Dinge. Wer sich mit
der Arbeitsadresse anmeldet, weil dort der Passwortspeicher liegt, darf die
Elternpost trotzdem privat lesen.

Geändert wird sie unter `/einstellungen` (hinter dem Login). Der Weg:

1. Neue Adresse eintragen. Es entsteht eine Zeile in `email_change_requests` —
   **eine eigene Tabelle**, kein zweites Feld am Mitglied. Was nicht gilt, steht
   nicht in der Tabelle, in der das Gültige steht; ein `email_neu` neben `email`
   wäre genau das Feld, das die nächste Auswertung versehentlich mitliest.
2. Eine Mail geht an die **neue** Adresse, mit einem Link auf
   `/public/adresse-bestaetigen/<token>`. **Ohne Anmeldung** erreichbar, weil der
   Klick im Mailprogramm passiert und das gern einen anderen Browser öffnet.
3. Erst der Klick auf den Knopf dort setzt `mitglieder.email`. Bis dahin ändert
   sich nichts.

Der Link **läuft nach sieben Tagen ab** und ist **einmal** benutzbar
(`UPDATE … WHERE confirmed_at IS NULL` — wer damit eine Zeile ändert, hat den
Zuschlag). Bestätigt wird auf Knopfdruck und nicht beim Aufrufen: Virenscanner
und Vorschaufunktionen rufen Links in Mails von sich aus ab und hätten den
Schlüssel sonst verbraucht — dieselbe Überlegung wie bei `/public/abmelden/`.

**Warum überhaupt bestätigen:** Ohne diesen Schritt könnte jemand die Post einer
anderen Familie auf die eigene Adresse umleiten, und die Betroffenen merkten es
erst daran, dass nichts mehr kommt — Wochen später und ohne Anhaltspunkt.

Mitgenommen werden dabei die **Verteiler-Einstellungen**
(`list_recipient_settings`): Sie hängen an der Adresse, nicht am Eintrag. Ohne
diesen Schritt stünde, wer die Elterndiskussion abbestellt hat, nach einem
Adresswechsel wieder darin.

### Die Lösch-Kaskade

**Der Normalfall ist austragen, nicht löschen.** Wer die Schule verlässt,
verliert seine Rollen; das Konto wird gegebenenfalls deaktiviert, und im
Adressbuch nimmt ein Mensch den Eintrag aus den Gruppen oder löscht ihn
(`remove_from_group`, `delete_mitglied`). Gelöscht wird ein **Konto** nur auf
Verlangen — das ist der Auskunfts- und Löschanspruch aus der DSGVO, und dafür
gibt es diese Kaskade.

Ausgelöst wird sie über das MCP-Werkzeug **`delete_account`** (Rolle `admin`,
ein `user_sub` als Argument). Ein Aufruf, den ein Mensch tut und der eine Person
benennt — kein Ereignis, das nebenbei eintrifft:
`loescheKonto()` in [`src/lib/db/users.ts`](src/lib/db/users.ts) löscht den
`users`-Eintrag, und daran hängt per Fremdschlüssel der Rest:

```
DELETE FROM users WHERE sub = ?
  └─ mitglieder            (user_sub, ON DELETE CASCADE)
       ├─ group_memberships     (ON DELETE CASCADE)
       ├─ list_suppressions     (ON DELETE CASCADE)
       └─ email_change_requests (ON DELETE CASCADE)
```

Ein einziges `DELETE`, der Rest sind Fremdschlüssel. Das ist Absicht und nicht
Faulheit: Eine Liste von Hand-Anweisungen wäre beim nächsten neuen Feld
unvollständig, und niemand merkte es — ein vergessenes Opt-out fällt erst auf,
wenn wieder Post kommt.

Zwei Dinge macht die Kaskade **nicht**:

* **`list_recipient_settings`** hängt an der ADRESSE (damit auch
  `extra_recipients` ohne Adressbuch-Eintrag sich abmelden können). Ein
  Fremdschlüssel ist dort unmöglich, also löscht `loescheKonto()` ausdrücklich —
  für die Zustell- **und** die Anmeldeadresse, die auseinanderlaufen dürfen.
* **`address_suppressions` bleibt stehen.** Dort steht, was das System an einer
  Adresse festgestellt hat: hart gebounct, Beschwerde. Das zu löschen hieße,
  beim nächsten Mal wieder an eine Adresse zu schicken, die schon einmal „nein"
  gesagt hat.

Und weiter gilt:

* **Einträge ohne Bezug zu diesem Konto bleiben unberührt.** Nur weil jemand
  gelöscht wird, verschwindet nicht ein gleichnamiger Eintrag aus der
  Klassenliste. Es gibt hier keine Suche über Namen oder Adressen — nur den
  `sub`, der in `users` steht oder eben nicht.
* **Das Versandprotokoll bleibt stehen.** `email_send_log.mitglied_id` hing
  bisher mit `ON DELETE CASCADE` an `mitglieder`; seit
  `20260815090200_send_log_ohne_kaskade.sql` ist der Fremdschlüssel weg und der
  Wert bleibt als bloßer Text stehen. Es ist ein **Nachweis** („ist die Rundmail
  rausgegangen, und an wen nicht"), und ein Nachweis, den das Löschen eines
  Beteiligten entfernt, ist keiner. **Offen bleibt dabei ausdrücklich:** Die id
  ist aus dem Namen abgeleitet, das Protokoll behält also einen Namen über das
  Löschen der Person hinaus — dasselbe gilt für die Adressen in `list_outbound`.
  Wie lange ein Nachweis aufbewahrt wird, ist eine Aufbewahrungsfrage und hier
  **nicht** entschieden; sie braucht eine Frist und ein Aufräumen, keine
  Kaskade.
* **Unbekannter `sub`: kein Fehler, sondern `found: false`.** Wer schon gelöscht
  ist, ist gelöscht; ein zweiter Aufruf ist harmlos.

Bewiesen wird die Kaskade zweimal, und beides ist Absicht: gegen ein
In-Memory-Schema in [`tests/konten/kaskade.test.ts`](tests/konten/kaskade.test.ts)
und gegen eine echte Datei mit dem echten Schema in
[`tests/integration/anmeldung.test.ts`](tests/integration/anmeldung.test.ts).
Sie wird vielleicht **einmal im Jahr** benutzt. Ein Weg, den niemand geht, ist
der Weg, der kaputt ist, wenn man ihn braucht — und hier heißt „kaputt" im
schlimmsten Fall: Wir haben zugesagt, Daten zu löschen, und haben es nicht
getan.

### Kein Webhook für die Lösch-Kaskade

Die Kaskade hängt nicht an einem ZITADEL-Ereignis: Der Normalfall ist der
entzogene Grant, nicht das gelöschte Konto, und gelöscht wird nur, was ein
Mensch verlangt. Den Webhook `POST /auth/zitadel-events` gibt es wieder — aber
nur, um **Sitzungen** zu beenden (siehe
[Anmeldung](#anmeldung-kurzlebige-tokens-serverseitige-sitzungen)); er löscht
keine Daten.

## Anmeldung: kurzlebige Tokens, serverseitige Sitzungen

- **Rollen aus dem Token.** Angefragt wird mit
  `urn:zitadel:iam:org:project:id:<ZITADEL_PROJECT_ID>:aud` und
  `urn:zitadel:iam:org:projects:roles`; gezählt wird nur der Claim
  `urn:zitadel:iam:org:project:<ZITADEL_PROJECT_ID>:roles`, bei gesetzter
  `ZITADEL_ORG_ID` nur Rollen aus dieser Organisation. Fehlt der Claim im
  ID-Token, gilt Userinfo. Für die Anmeldung braucht es **keinen** Dienstzugang.
- **Refresh**, sobald das Access-Token abläuft (`expires_in`, bei ZITADEL 5 min).
  Scheitert er, ist die Sitzung gelöscht und man ist abgemeldet.
- **Sitzungen** liegen in `auth_sessions` (Refresh-Token, Rollen, `sid`). Der
  Keks `__Host-fws_session` (unter https; lokal über http `fws_session`) trägt
  nur einen verschlüsselten Griff (`SESSION_SECRET`), in der Tabelle steht
  dessen SHA-256. Abmelden löscht die Zeile und widerruft das Refresh-Token bei
  ZITADEL. Das Präfix `__Host-` verhindert, dass eine Nachbar-Subdomain einen
  gleichnamigen Keks für die ganze Domain unterschiebt; kommt ein Keksname
  doppelt, gilt keiner. Ein alter Keks `fws_session` wird beim nächsten Aufruf
  umbenannt (`src/server/keksUmzug.ts`), niemand wird abgemeldet.
- **Schutz vor fremden Seiten (CSRF).** Vor Express und Astro prüft
  `src/server/herkunft.ts` jede Anfrage außer GET/HEAD/OPTIONS: `Sec-Fetch-Site`
  muss `same-origin` oder `none` sein, fehlt der Kopf, muss `Origin` gleich
  `PUBLIC_BASE_URL` sein; fehlen beide, ist es kein Browser (wie Go's
  `CrossOriginProtection`). Sonst 403 und eine Zeile `[herkunft]` im Log.
  Ausgenommen sind nur Endpunkte, die sich selbst ausweisen: `/token`,
  `/register`, `/revoke`, `/mcp`, `/auth/backchannel-logout`,
  `/auth/zitadel-events`, `/api/lists/incoming` — ihnen wird der `Cookie`-Kopf
  entzogen, sie können also keine Sitzung benutzen. Alle Antworten tragen
  `Content-Security-Policy: frame-ancestors 'none'` und `X-Frame-Options: DENY`.
- **MCP-Clients (OAuth, dynamische Registrierung).** Rücksprungziele müssen
  `https://claude.ai/…`, `https://claude.com/…` oder loopback sein, ohne
  Fragment (`src/server/oauth/redirectZiel.ts`); anderes lehnt `/register` mit
  `invalid_redirect_uri` ab. Die Liste ist bewusst eng: ein Code an einen
  fremden Server ist Zustimmungs-Phishing, und registriert haben sich bisher nur
  Claude und Claude Code. Ein weiterer Client braucht einen Eintrag dort. Die
  Zustimmungsseite zeigt das Ziel groß und den Client-Namen als „selbst
  angegeben“. Registrierungen ohne gültiges Token werden nach einem Tag
  gelöscht, abgelaufene Tokens, Codes und Anfragen täglich.
- **Client-Authentifizierung** `private_key_jwt` (`OIDC_CLIENT_KEY`).
- **`POST /auth/backchannel-logout`** (OIDC Back-Channel-Logout): `logout_token`
  wird gegen die JWKS des Issuers geprüft (`iss`, `aud`, `iat`, Ereignis, keine
  `nonce`), dann endet die Sitzung mit dieser `sid` (sonst alle des `sub`).
- **`POST /auth/zitadel-events`** (Actions v2, `ZITADEL-Signature`, HMAC-SHA256
  über `<t>.<Rumpf>`, 5 min Toleranz; ohne Schlüssel 404): gesperrte,
  deaktivierte, gelöschte Konten und geänderte/entzogene Grants beenden alle
  Sitzungen **und** MCP-Tokens der Person; beendete ZITADEL-Sitzungen und
  entfernte Tokens beenden die Sitzungen. Ereignisse ohne zuordenbare Person
  (`oidc_session.*.revoked`, Grant-Kaskaden) erzwingen den Refresh aller
  Sitzungen. Unbekanntes: 200, nichts passiert.
- **Dienstzugang** (nur Kontolisten: Abgleich, Kontoprüfung, MCP
  `reconcile_accounts`): JWT-Profile mit `ZITADEL_SERVICE_KEY`, Token im Speicher
  bis kurz vor Ablauf, bei 401 einmal neu. Fehlt er, melden diese Funktionen
  „nicht verfügbar"; Seiten und Anmeldung laufen. `/public/health` meldet ihn
  unter `serviceAccess` (Prüfung höchstens alle 5 min); schlägt sie fehl:
  `status: degraded` und HTTP 503.

| Env | Bedeutung |
| --- | --- |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID` | wie bisher |
| `OIDC_CLIENT_KEY` | JSON-Key der ZITADEL-App (`type: application`) für `private_key_jwt` |
| `OIDC_CLIENT_SECRET` | nur Übergang, wenn `OIDC_CLIENT_KEY` fehlt |
| `SESSION_SECRET` | verschlüsselt den Sitzungs-Griff im Keks |
| `ZITADEL_PROJECT_ID`, `ZITADEL_ORG_ID` | Projekt/Organisation der Klasse (Rollen, Kontoliste) |
| `ZITADEL_SERVICE_KEY` | JSON-Key eines Dienstkontos (`type: serviceaccount`, `PROJECT_OWNER_VIEWER` aufs eigene Projekt); optional |
| `ZITADEL_SERVICE_TOKEN` | PAT, nur Übergang, wenn `ZITADEL_SERVICE_KEY` fehlt |
| `ZITADEL_WEBHOOK_SIGNING_KEY` | Signierschlüssel des Actions-v2-Targets; ohne ihn antwortet `/auth/zitadel-events` 404 |

## Der Abgleich: `reconcile_accounts`

[`src/lib/konten/abgleich.ts`](src/lib/konten/abgleich.ts) stellt die
Adressbuch-Einträge dieser Klasse den Grants ihres ZITADEL-Projekts gegenüber und
meldet **beide Richtungen**:

| Richtung | Was sie bedeutet |
| --- | --- |
| `entries_without_account` | Adressbuch-Eintrag ohne Konto mit Leserolle. Diese Person bekommt nach dem Scharfschalten von `LIST_ACCOUNT_CHECK=enforce` keine Post mehr. Grund: `no_role` |
| `accounts_without_entry` | Konto **mit** Rolle, aber ohne Adressbuch-Eintrag. Diese Person gehört dazu und bekommt trotzdem nichts — das fällt in keiner Zustellung auf, weil dort niemand fehlt, den man vermissen könnte |

**Melden, nicht löschen.** Der Abgleich fasst nichts an, in keiner Betriebsart —
es gibt keine. Der Grund ist die Fehlerrichtung: Eine Störung bei ZITADEL sieht
aus wie „alle ausgetreten", und ein Aufräumen, das darauf hereinfällt, löscht den
ganzen Verteiler. Deshalb **wirft** der Abgleich bei einer Störung einen Fehler,
statt eine leere Grant-Menge als Ergebnis auszugeben. Wer nach dem Lesen des
Berichts wirklich löschen will, ruft `delete_account` (Konto samt Eintrag,
DSGVO) oder `delete_mitglied` (nur der Eintrag) — beides benennt eine Person und
wird von einem Menschen getan.

Erreichbar ist er als **MCP-Werkzeug `reconcile_accounts`** (Rolle `admin`), also
ohne Anmeldung an der Weboberfläche: Man kann ihn fragen.

### Gemeldet wird nur, wenn es etwas zu melden gibt

Entscheidung des Betreibers, im Wortlaut: *„das will ich nicht andauernd
bekommen. ich will nur fehler sehen."* Der Unterschied ist, wer anfängt:

* **Gefragt** — `reconcile_accounts` antwortet immer, auch mit „keine
  Abweichung". Wer fragt, will eine Antwort, auch die beruhigende.
* **Von selbst** — jeder regelmäßige Lauf, jeder Bericht an einer Mail, jede
  Benachrichtigung **schweigt bei sauberem Ergebnis**. Dafür gibt es
  `hatAbweichungen()`, und wer so einen Weg baut, fragt sie **vor** dem
  Verschicken.

Das gilt schon heute an der einen Stelle, an der ein Bericht von selbst jemanden
erreicht: Die Putz-Erinnerung (jeden Sonntag) hängt den Bericht der
Konten-Prüfung nur an, wenn er etwas enthält — sonst geht **gar keine** Meldung
an den Betrieb (`tests/klasse/putzplan-erinnerung.test.ts`). Eine wöchentliche
Mail mit lauter Nullen wird nach dem dritten Mal weggeklickt, und dann klickt man
die vierte mit weg, in der etwas steht. Ins **Protokoll** darf ein sauberes
Ergebnis: Das liest nur, wer hinsieht.

**Was er heute schon gefunden hat:** Genau dieser Abgleich, von Hand
durchgeführt, fand am 15.08. **drei Abweichungen** — zwei Konten einer
weggezogenen Familie, die noch Zugang hatten, und eine Person ohne Konto. Ein
Webhook hätte davon **nichts** gemeldet: Beim entzogenen Grant gibt es kein
Ereignis, und für „hat nie eines gehabt" schon gar nicht.

Die Abfrage teilt er sich mit der
[Konten-Prüfung vor dem Versand](#ohne-konto-keine-e-mail-die-prüfung-vor-dem-versand)
— `pruefeKonten()` beantwortet für jeden Eintrag dieselbe Frage („gibt es dazu
ein Konto mit Rolle, und wenn nein, warum nicht"), und der Abgleich stellt sie
für **alle** Einträge statt für die Empfänger eines Versands. Zwei Kopien
derselben Regel wären zwei Regeln, und eine davon wäre irgendwann die falsche.

## Einbinden

### Das Submodule anlegen

```bash
git submodule add https://github.com/fws-maschsee/klassen-webseite.git geteilt
git commit -m "Geteilten Code als Submodule geteilt/ einbinden"
```

Ein Submodule zeigt auf **einen Commit**, nicht auf einen Branch. Genau das ist
die Eigenschaft, die vorher eine Versionsnummer hatte: eine Klasse zieht den
geteilten Code nachweislich absichtlich nach, und `git log geteilt` sagt, worauf
sie steht.

Klonen und aktualisieren brauchen deshalb je ein Wort mehr — ohne das ist
`geteilt/` ein leeres Verzeichnis, und der Build scheitert an fehlenden Dateien
statt an einer verständlichen Meldung:

```bash
git clone --recurse-submodules <klassen-repo>   # frisch
git submodule update --init --recursive         # in einem bestehenden Klon
```

Nachziehen auf den neuesten `main` des geteilten Codes:

```bash
git submodule update --remote geteilt
git add geteilt && git commit -m "Geteilten Code nachgezogen"
```

### Die Importe: `imports` in `package.json`

Node liest die `paths` einer `tsconfig.json` **nicht** — die kennt nur TypeScript.
Was Node nativ kennt, sind Subpath-Imports, und die stehen in der
`package.json` der Klasse:

```json
{
  "imports": {
    "#geteilt/*": "./geteilt/src/*",
    "#geteilt-astro/*": "./geteilt/astro/*"
  }
}
```

Damit heißt `@fws-maschsee/klassen-webseite/server/auth/roles` künftig
`#geteilt/server/auth/roles.ts`. Zwei Eigenschaften sind wichtig:

- **Die Endung `.ts` gehört in den Specifier.** Node löscht Typen, es schreibt
  keine Specifier um: die Datei heißt `roles.ts`, also muss im Import `roles.ts`
  stehen. `roles.js` gäbe es nirgends. Damit `tsc` bzw. `astro check` das
  akzeptiert, braucht die Klasse `"allowImportingTsExtensions": true`.
- **`#geteilt/*` zeigt in den Baum der Klasse, nicht in `node_modules`.** Das ist
  der ganze Punkt des Umbaus (siehe
  [Submodule statt Package](#submodule-statt-package)).

### Der Start: `node --experimental-strip-types`

```json
{
  "scripts": {
    "start": "node --experimental-strip-types server.ts"
  }
}
```

`tsx` braucht es dafür nicht mehr. Node ab 22.6 löscht die Typen selbst; ab
22.18 ist das nicht mehr hinter einem Flag, das Flag bleibt aber harmlos.

Das `engines`-Feld verlangt trotzdem **22.12**, und nicht 22.6: so weit reicht
das Typenlöschen zwar schon, Astro 7 aber nicht — es setzt `node >=22.12.0`.

### Was dabei alles wegfällt

Es gibt **keine Registry mehr**, also auch nichts zu authentifizieren:

- keine `.npmrc` im Klassen-Repo,
- kein lokales PAT mit `read:packages`,
- kein `registry-url` / `scope` in `actions/setup-node`,
- kein `NODE_AUTH_TOKEN` und kein `permissions: packages: read` in den Workflows,
- kein BuildKit-Secret im `Dockerfile` und kein `secrets:` an
  `docker/build-push-action`.

`npm ci` läuft in einer Klasse jetzt **ohne jeden Token** durch — lokal, in der
CI und im Docker-Build. Beide Umzüge (`klasse-wiesen#91`,
`klasse-christophers#45`) waren an genau dieser Auth gescheitert, mit einem
`npm error code E401` aus einer Schicht, in der niemand ein Token vermutet.

Was die Workflows **stattdessen** brauchen, ist eine Zeile am Checkout — ohne sie
ist `geteilt/` leer:

```yaml
- uses: actions/checkout@v5
  with:
    submodules: recursive
```

Und im `Dockerfile` ist `geteilt/` ein gewöhnliches Verzeichnis im
Build-Kontext. Es muss in die Stages kopiert werden, die es brauchen, und
`.dockerignore` darf es nicht ausschließen. Die Runner-Stage braucht die
**Quellen** — es gibt kein `dist/` mehr:

```dockerfile
COPY --from=builder /app/geteilt ./geteilt
```

### Die fünf Dreizeiler

`astro.config.mjs`:

```js
import { fwsKlasse } from '#geteilt-astro/index.ts'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'
import appCss from './src/styles/app.css?url'
import { siteConfig } from './src/site.config'

export default defineConfig({
  // Das Vite-Plugin steht in der Klasse und nicht im geteilten Code:
  // `@tailwindcss/vite` muss in der Vite-Konfiguration DES PROJEKTS stehen,
  // damit es dessen CSS-Dateien sieht.
  vite: { plugins: [tailwindcss()] },
  integrations: [fwsKlasse({ config: siteConfig, css: appCss })],
})
```

`css` ist Pflicht, und `?url` ist keine Feinheit: shipyard braucht den **Pfad**
der Datei, nicht ihren Inhalt — es hängt sie über `virtual:shipyard/css` selbst
ein. Fehlt `css`, hat die Seite **kein einziges Stylesheet**, und weder
`astro build` noch `astro check` noch die Tests melden es. Deshalb führt der
geteilte Code das Feld als Pflichtfeld, obwohl shipyard es optional hat: so ist
es der einzige Fehler dieser Art, den `tsc` abfängt.

`src/middleware.ts`:

```ts
import { createKlassenMiddleware } from '#geteilt/klasse/middleware.ts'
import { siteConfig } from './site.config'

export const onRequest = createKlassenMiddleware(siteConfig)
```

`src/content.config.ts`:

```ts
export { collections } from '#geteilt-astro/content.config.ts'
```

`server.ts`:

```ts
import { startServer } from '#geteilt/server/app.ts'
import { siteConfig } from './src/site.config'

await startServer({ config: siteConfig })
```

Statischer Import, und `PUBLIC_BASE_URL` muss **nicht** gesetzt sein: kein Modul
des geteilten Codes liest die Konfiguration beim Import, und
`tests/server/importzeit.test.ts` hält das für **jedes** Modul unter `src/` fest.
Einmal war es anders — `mcp/handler.ts` baute seine Bearer-Middleware im
Modulkopf, und jeder Start ohne `PUBLIC_BASE_URL` starb mit „Keine KlassenConfig
hinterlegt". Das war nie eine Eigenschaft von npm, sondern die
Auswertungsreihenfolge von ESM-Importen: sie gilt per Submodule unverändert.

`src/styles/app.css` — der CSS-Einstieg, und die einzige Datei, deren Fehler kein
Build meldet: eine fehlende Zeile lässt `astro build` durchlaufen und die Seite
**völlig unformatiert** aussehen. Deshalb steht in der Klasse genau eine Zeile,
und der ganze Rest im geteilten Code:

```css
@import "../../geteilt/src/styles/klasse.css";
```

In `geteilt/src/styles/klasse.css` stecken `@import "tailwindcss"`, die drei
`@import "@levino/shipyard-*"` (die bringen shipyards Komponentenstile **und**
deren `@source`-Pfade mit), `@source "../../astro"` für die geteilten Seiten und
die beiden `@plugin`-Zeilen für `daisyui` und `@tailwindcss/typography`. Eine
Klasse, die etwas **ergänzen** muss, schreibt es unter den Import — die Vorgabe
kommt zuerst.

Eine `tailwind.config.mjs` gibt es nicht mehr: Tailwind 4 konfiguriert sich über
CSS, und daisyUI 5 lässt sich über eine JS-Config nicht mehr einstellen.

Bewacht wird der Vertrag von `tests/klasse/styling.test.ts`: der Test lässt
Tailwind über `klasse.css` laufen und prüft am erzeugten Stylesheet, dass es
plausibel groß ist, daisyUI-Komponenten enthält und Utilities, die **nur** in
`astro/pages/**` vorkommen. Ein grüner Build ist für diese Frage kein Beweis.

Und `src/env.d.ts`, damit `Astro.locals.user` und das virtuelle
Konfigurationsmodul typisiert sind. Über einen **Pfad**, nicht über `types=`:
`types=` sucht in `node_modules`, und dort liegt der geteilte Code nicht mehr.

```ts
/// <reference types="astro/client" />
/// <reference path="../geteilt/astro/env.d.ts" />
```

## Der Konfigurationsvertrag `KlassenConfig`

`defineKlassenConfig()` prüft und vervollständigt. Jede Prüfung ist gegen einen
Vorfall geschrieben, nicht gegen eine Möglichkeit.

### Pflicht

| Feld | Bedeutung |
| --- | --- |
| `slug` | Technischer Name, z. B. `klasse-wiesen`. Trägt **vier** Dinge, die zwingend zusammenpassen müssen: Name des ZITADEL-Projekts, Vorgabe für `MCP_INSTANCE_NAME`, Präfix der Listen-Domain und Dateiname der SQLite-Datei. Ein Wert statt vier, weil ein Auseinanderlaufen bedeutet, dass Post in der falschen Klasse landet. Nur `[a-z0-9-]` |
| `label` | Anzeigename, z. B. `Klasse Wiesen`. Seitentitel, Kopfzeile, Absendername |
| `domain` | Die Adresse, unter der die Instanz **jetzt** erreichbar ist, ohne Schema. Nicht vom `slug` abgeleitet, weil DNS und Zertifikat daran hängen und eine Klasse umziehen kann |
| `repoUrl` | GitHub-Repository der Klasse. Quelle für Edit- und Feedback-Links |
| `contactMail` | Adresse für Eltern, die angemeldet, aber noch nicht freigeschaltet sind |
| `calendarPath` | Pfad des Kalenders unter `public/`, z. B. `/public/poellmann.ics`; `null` für „keinen Kalender". Muss unter `/public/` oder `/api/lists/` liegen — sonst verlangt die Middleware eine Anmeldung, und die Abos brechen still ab. Genau dieser Fehler blieb sieben Monate unbemerkt, deshalb wird er hier abgelehnt statt dokumentiert |

#### `domain` ist die technische Adresse, nicht die historische

**In `domain` gehört der Host, den der Ingress heute ausliefert — nie der Name,
unter dem die Klasse einmal bekannt war.** Aus `domain` leitet der geteilte Code
`siteUrl` ab, aus `siteUrl` die `redirect_uri` der Anmeldung. Steht dort eine
abgelöste Adresse, die nur noch `301` liefert, dann schickt die App eine
`redirect_uri` an ZITADEL, die am OIDC-Client nicht hinterlegt ist: die Anmeldung
bricht mit einem Fehler von ZITADEL ab, und zwar für alle Eltern gleichzeitig.
Der Wert muss deshalb mit `OIDC_PUBLIC_ORIGIN` und `PUBLIC_BASE_URL` des
Deployments übereinstimmen.

Der alte Name lebt weiter, wo er ein **Schlüssel** ist und keine Adresse — in
`analyticsDomain`, weil Plausible Ereignisse für eine unbekannte Domain
kommentarlos verwirft, und in `calendarPath`, weil dieser Pfad in den
Kalender-Apps der Eltern steht. Für `klasse-wiesen` heißt das:

```ts
export const siteConfig = defineKlassenConfig({
  slug: 'klasse-wiesen',
  label: 'Klasse Wiesen',
  // Der Ingress-Host. NICHT klasse-poellmann.de — die alte Adresse liefert nur
  // noch 301, und die Anmeldung liefe gegen eine nicht hinterlegte redirect_uri.
  domain: 'klasse-wiesen.fws-maschsee-test.de',
  // Der alte Name, weil Plausible die Statistik daran hängt.
  analyticsDomain: 'klasse-poellmann.de',
  // Der alte Pfad, weil die Eltern genau ihn abonniert haben.
  calendarPath: '/public/poellmann.ics',
  repoUrl: 'https://github.com/fws-maschsee/klasse-wiesen',
  contactMail: '…',
})
```

### Optional, mit Vorgabe

| Feld | Vorgabe | Wann setzen |
| --- | --- | --- |
| `siteUrl` | `https://${domain}` | fast nie |
| `analyticsDomain` | `domain` | wenn die Seite umgezogen ist und ihre Plausible-Statistik behalten soll |
| `authRole` | `mitglied` | wenn das ZITADEL-Projekt die Leserolle anders nennt |
| `zitadelProject` | `slug` | wenn das Projekt anders heißt als die Klasse |
| `listBaseDomain` | `lists.fws-maschsee-test.de` | bei anderer Mail-Infrastruktur |
| `listDomain` | `${slug}.${listBaseDomain}` | bei einer Sonderroute im Email-Worker |
| `mailFrom` | `noreply@fws-maschsee-test.de` | nur mit einer anderen in SES verifizierten Adresse |
| `dbPath` | `./data/${slug}.db` | wenn das Volume anders eingehängt ist |
| `listPublicKeyPem` | der Ed25519-Schlüssel des Dispatchers (eingecheckt, **kein** Geheimnis) | nur mit einem eigenen Dispatcher — oder in Tests, die selbst ein Schlüsselpaar erzeugen |
| `listKeyIds` | `['bf2226d575ece8c8']` | zusammen mit `listPublicKeyPem`; die Id des Schlüssels muss enthalten sein, sonst lehnt `defineKlassenConfig` ab |
| `contactName` | keiner — die Texte nennen dann nur `contactMail` | wenn eine Person und nicht eine Funktionsadresse zuständig ist. Erscheint in der Ablehnungsmeldung („… kann sie vergeben") und auf der Verteiler-Seite |
| `calendarLegacyPath` | `null` | wenn der Kalender einmal unter einer anderen Adresse lag und dort noch Abos hängen. `startServer` leitet sie dauerhaft (301) auf `calendarPath` um, **vor** `express.static`. Nur die alte Adresse leitet um — der Pfad mit den echten Abos wird direkt ausgeliefert, weil Kalender-Clients Umleitungen nicht zuverlässig folgen (Apple: Fehler -1007) |
| `tagline` | `Unterlagen und Berichte` | nach Geschmack |
| `schuljahr` | keins — dann zählt der erste Termin des Putzplans, sonst der Kalender | nur wenn der Plan der Klasse nicht dem Schuljahr folgt. `JJJJ/JJJJ`, aufeinanderfolgende Jahre; steht im Kopf des [Putzplan-PDFs](#der-putzplan-als-pdf) |
| `feedbackUrl` | `${repoUrl}/issues` | `klasse-christophers` zeigt auf `/discussions` |
| `farben` | keine | eigene daisyUI-Farben (`primary`, `secondary`, `accent`, `neutral`) |

Umgebungsvariablen schlagen die Konfiguration, wo es eine gibt
(`MCP_INSTANCE_NAME`, `DB_PATH`, `LIST_DOMAIN`, `PUBLIC_BASE_URL`,
`OIDC_REQUIRED_ROLE`, …). Grund: das Deployment sitzt näher an der Wirklichkeit
als das Repository — bei einem Umzug ist zuerst die Env richtig. Die Vorlage
steht in `.env.example`; ohne Vorgabe sind nur die Zugangsdaten.

| Variable | Bedeutung |
| --- | --- |
| `MCP_INSTANCE_NAME`, `MCP_INSTANCE_LABEL` | Instanz-Identität (Vorgabe `slug`/`label`). Muss zu `app_meta.instance` passen, sonst startet der Server nicht |
| `DB_PATH`, `DATABASE_URL` | dieselbe SQLite-Datei, einmal für die App, einmal für dbmate. Im Container `/data/<klasse>.db` |
| `PUBLIC_BASE_URL`, `PORT` | exakt die öffentliche Adresse (OAuth-Issuer für `/mcp`), sonst lehnt der MCP-Client die Tokens ab |
| `SES_SMTP_HOST`, `SES_SMTP_PORT`, `SES_SMTP_USER`, `SES_SMTP_PASSWORD` | Versand über SES-SMTP. Port `2587` bleibt; Zugang sind die SMTP-Credentials, nicht die IAM-Keys |
| `MAIL_FROM`, `MAIL_FROM_NAME`, `MAIL_REPLY_TO` | Absender (in SES verifiziert), Name, Antwortadresse (Vorgabe `MAIL_FROM`) |
| `MAIL_HOURLY_CAP`, `MAIL_PARALLEL_BURST` | Drosselung über beide Warteschlangen zusammen |
| `LIST_DOMAIN` | volle Listen-Domain inklusive Klassen-Label (`<klasse>.lists.…`) |
| `LIST_ENVELOPE_FROM` | Return-Path weiterverteilter Mails (Vorgabe `MAIL_FROM`) |
| `LIST_RECIPIENT_ALLOWLIST` | Erprobung: nur diese Adressen (kommagetrennt, `@domain` für ganze Domains) bekommen Post. Leer = Echtbetrieb |
| `LIST_ACCOUNT_CHECK` | `report` (Vorgabe) oder `enforce`, siehe „Ohne Konto, keine E-Mail" |
| `LIST_WEBHOOK_SECRET` | HMAC-Geheimnis der alten Worker je Klasse (im Worker per `wrangler secret put`). Fehlt es, wird jede Listenmail ohne `X-List-Key-Id` mit 401 abgewiesen |
| `MAX_MESSAGE_BYTES` | Größenlimit eingehender Listenmail, Vorgabe 10 MiB |
| `REMINDER_RECEIPT_TO` | Quittung nach jeder verschickten Putz-Erinnerung; leer schaltet sie ab |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REQUIRED_ROLE` | Anmeldung am ZITADEL-Projekt dieser Klasse |
| `SESSION_SECRET` | Schlüssel des Sitzungs-Cookies, beliebige Länge |
| `ZITADEL_ORG_ID`, `ZITADEL_PROJECT_ID`, `ZITADEL_SERVICE_TOKEN` | Management-API; Token eines Maschinen-Benutzers mit Leserecht auf Grants und Benutzer. Ohne sie verweigert die App jede Rechteprüfung |
| `DISABLE_AUTH` | nur für Tests: schaltet die Anmeldung ab |
| `SEED_DEMO_DATA` | `true` sät erfundene Daten in eine frisch migrierte DB (Vorschau-Umgebungen) |

## Einstiegspunkte

Es gibt keine `exports`-Karte mehr, die Namen auf Dateien abbildet — der Pfad
**ist** der Name. Die Karte hier sagt, was früher welcher Subpfad war:

| Specifier | früher | Inhalt |
| --- | --- | --- |
| `#geteilt-astro/index.ts` | `.` | `fwsKlasse()` — die Integration. **Nur für `astro.config.mjs`** |
| `#geteilt/klasse/config.ts` | `./config` | `defineKlassenConfig`, `setKlassenConfig`, `klassenConfig`, `zustaendigkeit`, `PUBLIC_PATHS`, die Typen |
| `#geteilt/klasse/middleware.ts` | `./middleware` | `createKlassenMiddleware(config)` |
| `#geteilt-astro/content.config.ts` | `./content.config` | die Content-Collections |
| `#geteilt/server/app.ts` | `./server-app` | `startServer({ config })` |
| `#geteilt/migrations.ts` | `./migrations` | `packageMigrations()`, `packageMigrationsDir()`, `alleMigrations()`, `runMigrations()` |
| `#geteilt/klasse/kalender.ts` | `./kalender` | `pruefeKalender(projektWurzel, config)`, `webcalUrl(config)` |
| `#geteilt/klasse/putzplan.ts` | — | `naechsterPutztermin()`, `familienEmpfaenger()` — die Schnittstelle des Erinnerungsdienstes; dazu `planAlsEintraege()`, `putzplanZeilen()` für die Seite und `putzplanSchema`, `optionaleDatei()`, `PUTZPLAN_DATEI` für die (noch bestehende) Content-Collection |
| `#geteilt/klasse/putzplanPdf.ts` | — | der Plan als PDF: `putzplanAlsPdf()`, `putzplanPdfDaten()`, `PUTZPLAN_VORLAGE`. Siehe [Der Putzplan als PDF](#der-putzplan-als-pdf) |
| `#geteilt/lib/db/putzplan.ts` | — | der Plan selbst: `planLesen()`, `setzeTermin()`, `aendereTermin()`, `tauscheTermine()`, `loescheTermine()`, `ersetzePlanMitBericht()` |
| `geteilt/src/styles/klasse.css` | `./styles/global.css` | der Tailwind-Einstieg; per `@import` aus `src/styles/app.css` der Klasse, nicht per Subpath-Import |
| `#geteilt/lib/…`, `#geteilt/server/…`, `#geteilt/remark/…` | `./lib/*`, … | der geteilte Code, einzeln |
| `#geteilt/klasse/…` | `./klasse/*` | Interna der Integration (`config`, `routes`, `locals`) |

**Alles ist Quelle.** Der Nodeteil (`src/lib/`, `src/server/`, `src/migrations.ts`)
lag früher als `tsc`-Ausgabe in `dist/`; das ist entfallen, weil Node die Typen
selbst löscht. Der Astro-Teil (`astro/`) war schon vorher Quelle und musste es
sein — `@levino/shipyard-*` liefert selbst rohes TypeScript aus, und vite-node
inlined nur, was Node nicht laden könnte. Als kompiliertes JavaScript würde die
Integration externalisiert, und Node scheiterte am `import` von shipyards
`.ts`-Datei.

`tsc` bleibt, aber nur noch als **Typprüfung** (`npm run typecheck`, `noEmit`).
Dazu steht `erasableSyntaxOnly: true` in `tsconfig.base.json` — der Wächter für
strip-types: `enum`, `namespace` mit Laufzeitinhalt, Parameter-Properties und
Decorators bräuchten erzeugten Code und scheiterten sonst erst beim Start einer
Klasse.

## Die Peer-Bereiche von `@levino/shipyard-*`

Sie sehen ungleich aus, und das ist gemessen und nicht vergessen:

| Paket | Version | Warum genau die |
| --- | --- | --- |
| `@levino/shipyard-base` | `0.9.1` | Peers: `astro ^7.2.4`, `tailwindcss ^4`, `daisyui ^5`, `@tailwindcss/typography ^0.5.20`. Jede shipyard-Minor war bisher genau eine Astro-Hauptversion: 0.7.x Astro 5, 0.8.x Astro 6, 0.9.x Astro 7 — der Sprung ist deshalb immer beides zugleich oder gar nicht |
| `@levino/shipyard-blog` | `0.9.1` | hängt an `@levino/shipyard-base@^0.9.1` |
| `@levino/shipyard-docs` | `0.9.1` | hängt an `@levino/shipyard-base@^0.9.1` |

Alle drei auf **dieselbe** Version festgenagelt und nicht auf `^`: Ab wann welches
Paket welches `base` verlangt, war schon einmal die Ursache für zwei
`shipyard-base` in einem Baum.

Die Regel dahinter: ein Peer-Bereich darf nur so weit reichen, wie am Ende
**genau eine** `@levino/shipyard-base` im Baum steht. Nachzusehen mit
`npm ls @levino/shipyard-base` — mehr als eine Zeile ohne `deduped` ist der
Fehler, und er meldet sich nicht von selbst, sondern als Seite, die anders
aussieht.

Im Footer steht die **Anbieterkennzeichnung**, kein Copyright-Vermerk:
`Levin Keller, Hohenzollerndamm 152, 14199 Berlin`. Diese Seiten werden privat
betrieben und **nicht** von der Freien Waldorfschule Maschsee — auch wenn sie
nach Klassen benannt sind. Der Wert steht deshalb als Konstante `BETREIBER` in
`astro/integration.ts` und nicht in der `KlassenConfig`: Er ist für alle Klassen
derselbe, und eine Klasse, die ihn vergisst oder überschreibt, hätte eine Seite
ohne Anbieterangabe. Ohne den Wert schreibt shipyard nur `© <Jahr>` ohne Namen —
ein Fehler, der niemandem auffällt, weil die Seite normal aussieht. Deshalb
bewacht ihn `tests/klasse/betreiber.test.ts`. Die Zeile
„Built with Shipyard" daneben ist shipyards Vorgabe und bleibt stehen;
`hideBranding: true` würde sie entfernen.

## Ein neues Feature ausrollen

1. **PR gegen `main`.** Die CI prüft `typecheck`, `test`, `check`. Es gibt
   keinen `build`-Schritt mehr und keinen Tag, keine Version und kein Publish.
2. **In jeder Klasse ein Nachzieh-PR:**

   ```bash
   git submodule update --remote geteilt
   git add geteilt && git commit -m "Geteilten Code nachgezogen"
   ```

   Die CI der Klasse baut; danach mergen und deployen. Der Diff eines solchen
   PRs ist genau eine Zeile — der Commit-Hash im Submodule-Zeiger.

Eine neue geteilte Seite braucht dabei **keine Datei in einem Klassen-Repo**:
Datei unter `astro/pages/` anlegen, Eintrag in `src/klasse/routes.ts`,
nachziehen — und die Seite ist in allen Klassen da. Dasselbe für eine
Schema-Änderung: SQL-Datei unter `db/migrations/`, nachziehen; `startServer()`
wendet sie beim nächsten Start an.

Eine neue **Content-Collection** ist die Ausnahme davon — sie braucht eine Datei
im Klassen-Repo und damit zwei PRs in fester Reihenfolge, siehe
[Strukturierte Daten](#strukturierte-daten-eine-yaml-datei-eine-sammlung-eine-erzeugte-seite).

### Wenn der Nachzieh-PR mehr als eine Zeile ist

Tailwind 4 und daisyUI 5 sind so ein Fall: der Vertrag zwischen geteiltem Code
und Klasse hat sich geändert, also reicht der Submodule-Zeiger nicht. Was eine
Klasse dabei zu tun hat:

1. Submodule-Zeiger nachziehen.
2. `package.json`: `tailwindcss` → `^4.3.3`, `daisyui` → `^5.7.16`,
   `@tailwindcss/typography` → `^0.5.20`, `@tailwindcss/vite` `^4.3.3`
   **hinzu**, `@astrojs/tailwind` **entfernen**, alle drei
   `@levino/shipyard-*` → `0.7.5`. `astro` bleibt auf `^5`.
3. `package-lock.json` neu erzeugen (`rm package-lock.json && npm install`) —
   der alte Lock nagelt `shipyard-blog@0.6.1` fest und lässt `npm install` mit
   `ERESOLVE` stehen.
4. `tailwind.config.mjs` **löschen**. Tailwind 4 konfiguriert sich über CSS,
   daisyUI 5 lässt sich über eine JS-Config gar nicht mehr einstellen.
5. `src/styles/global.css` → `src/styles/app.css` mit der einen `@import`-Zeile
   auf `geteilt/src/styles/klasse.css`.
6. `astro.config.mjs`: `vite: { plugins: [tailwindcss()] }` und
   `css: appCss` (siehe [Die fünf Dreizeiler](#die-fünf-dreizeiler)).
7. In den **Inhalten** die umbenannten Klassen nachziehen: `shadow` →
   `shadow-sm`, `rounded` → `rounded-sm`, `blur` → `blur-sm` und die weiteren
   Skalenverschiebungen von Tailwind 4; `form-control`, `label-text`,
   `label-text-alt`, `*-bordered` sind in daisyUI 5 ohne Ersatz gestrichen.
8. `rm -rf dist .astro node_modules` vor dem ersten Build.
9. **Sichtprüfung, nicht nur grüner Build.** Ein fehlender CSS-Einstieg baut
   durch: `astro build`, dann im Client-Verzeichnis eine CSS-Datei > 100 KB
   suchen, die `admonition` und `btn` enthält.

### Strukturierte Daten: eine YAML-Datei, eine Sammlung, eine erzeugte Seite

**Regel: Was strukturierte Daten sind, kommt als Astro-Content-Collection aus
einer einzigen YAML-Datei im Klassen-Repo, und die Seite wird daraus erzeugt.
Keine zweite Quelle daneben — keine gepflegte Tabelle, keine Kopie im Markdown,
kein zweiter Ort mit denselben Angaben.**

Der Grund ist derselbe wie bei den Mailverteilern (siehe
`src/lib/lists/uebersicht.ts`): Dieselbe Angabe an zwei Orten heißt, dass eine
davon veraltet — und man erfährt nicht, welche. Auf der Verteiler-Seite stand so
monatelang eine abgelöste Mailman-Adresse, während die Anwendung längst anders
zustellte. Bei einer Putz-Einteilung wäre der Ausfall leiser und teurer: Ein
Tausch, der in einer der beiden Tabellen fehlt, bedeutet, dass eine Familie zu
ihrem Termin nicht erscheint. Die Seite sieht dabei vollständig aus.

> **Der Putzplan ist seit dem Umzug in die Datenbank kein Beispiel mehr für
> diese Regel** — er war der Anlass, sie zu formulieren, und der erste Fall, der
> aus ihr herausgewachsen ist. Warum, und in welcher Reihenfolge das abläuft,
> steht unten unter „Vom YAML-Putzplan in die Datenbank". Für alles, was keine
> Personen anschreiben muss und sich nicht zwischen zwei Deploys ändert, gilt
> diese Regel unverändert weiter.

Wo was liegt:

| | Datei | Repo |
| --- | --- | --- |
| die Daten | `src/content/<sammlung>.yaml` | **Klassen-Repo** |
| Schema, Loader, Darstellung | `src/klasse/<sammlung>.ts` | hier |
| die Sammlung | `astro/content.config.ts` | hier |
| die Seite | `astro/pages/…` | hier |
| die Route | `src/klasse/routes.ts` | hier |

Die Aufteilung ist dieselbe wie bei `docs` und `blog` und hat denselben Grund:
Die Einteilung nennt die Familien einer bestimmten Klasse und gehört in kein
geteiltes Repository. Der Pfad in `optionaleDatei(...)` ist deshalb **relativ
zur Projektwurzel der Klasse**, genau wie bei
`createDocsCollection('./src/content/docs')`.

Der Putzplan als Beispiel, mit den drei Entscheidungen, die sich wiederholen
lassen:

- **`z.coerce.date()` statt `z.date()`.** YAML liefert `datum` je nach Parser
  als `Date` oder als String.
- **`id` steht nicht im Schema.** Der `file()`-Loader zieht sie aus dem Feld
  `id` jedes Eintrags. In der YAML gehört sie **in Anführungszeichen**
  (`id: "2026-08-21"`), weil ein nacktes `2026-08-21` als Datum geparst würde
  und der Loader einen String braucht.
- **Mengen als `.min(1)`, nicht als feste Zahl.** Über die Anzahl der Familien
  je Termin sagt niemand etwas. `.min(1)` steht nur da, weil ein Termin ganz
  ohne `familien` ein Tippfehler ist und kein Eintrag.

**Eine Klasse ohne die Datei muss weiter bauen.** Astros `file()` schreibt für
eine fehlende Datei `File not found` als **Fehler** ins Build-Log — bei jedem
Build, ohne dass jemand etwas zu beheben hätte. Deshalb der Vorschalter
`optionaleDatei()` aus `src/klasse/putzplan.ts`: Fehlt die Datei, bleibt die
Sammlung leer und im Log steht eine Information. Die Seite antwortet dann so:

- **kein Docs-Eintrag `putzen/putzplan`** → `404`. Die Seite erscheint nicht.
- **Docs-Eintrag da, Sammlung leer** → nur die Prosa, keine Tabelle und kein
  Hinweis. `klasse-christophers` ist genau dieser Fall und trägt ihre Tabelle
  noch im Markdown; ein „hier fehlen Daten" stünde dort unter einer
  vollständigen Tabelle und wäre falsch. Der Hinweis richtet sich an die Person,
  die die Datei anlegt, und steht deshalb im Build-Log.

#### Eine neue Sammlung berührt immer zwei Repositories

Das ist der Unterschied zu einer neuen geteilten Seite, die ohne eine einzige
Datei im Klassen-Repo auskommt. Hier gibt es zwei PRs, und **die Reihenfolge ist
festgelegt:**

1. **Erst der geteilte Code** (dieses Repo): Schema, Sammlung, Seite, Route.
   Solange die Klasse die YAML-Datei nicht hat, ist die Sammlung leer und die
   Seite verhält sich wie vorher. Dieser PR ist allein mergefähig.
2. **Dann in der Klasse, in EINEM Commit:** die YAML-Datei anlegen, die alte
   Tabelle aus dem Markdown entfernen **und** den Submodule-Zeiger nachziehen.

Getrennt gemergt entsteht in genau einer Richtung ein Zwischenzustand, den keine
CI meldet: Wer die Tabelle aus dem Markdown nimmt, bevor der Submodule-Zeiger
steht, hat eine Elternseite mit Prosa und **ohne Einteilung** — `astro build`,
`npm test` und `npm run check` der Klasse laufen dabei grün durch, weil die
YAML-Datei unreferenziert unter `src/content/` liegt und Astro sie ignoriert.
Deshalb gehören Datei, Markdown-Änderung und Zeiger in einen Commit, und deshalb
darf der Klassen-PR nicht vor dem hiesigen gemergt werden.

## Vorschau-Umgebungen bekommen erfundene Daten

Zu jedem offenen Pull Request eines Klassen-Repos läuft eine eigene Umgebung
(`fws-maschsee/server-config`, `runbooks/pr-previews.md`). Sie bekommt **keine
Kopie der Produktionsdatenbank** — weder über einen geteilten PVC noch über
einen Kopierschritt noch aus einem Backup. Ihr Datenträger ist ein `emptyDir`:
bei jedem Podstart leer, nach dem Schließen des PRs weg.

Damit sie trotzdem etwas zeigt, befüllt `src/lib/db/saatdaten.ts` sie beim Start
mit erfundenen Daten, sobald `SEED_DEMO_DATA=true` gesetzt ist: zehn Familien
mit Baumnamen (`familie-ahorn` …) auf `example.org`-Adressen, ein Putzplan über
zwölf Termine und zwei Verteiler. Die Saat liegt hier im geteilten Code und
nicht in den Klassen-Repos, damit beide Klassen dieselbe Vorschau sehen — eine
Vorschau soll zeigen, wie der Code sich verhält, nicht welche Klasse man
erwischt hat.

**Der Schalter tut in der Produktion nichts.** Gesät wird nur in eine Datenbank,
die genau so aussieht wie eine frisch migrierte — verglichen wird gegen eine im
Speicher migrierte Vergleichsdatei, Tabelle für Tabelle. Eine einzige Zeile
mehr, und die Saat bricht mit einer Protokollzeile ab, ohne etwas zu schreiben.
Die Produktionsdatei fällt schon an `app_meta` durch (dort steht seit dem ersten
Start die Instanz-Identität). Das ist eine geprüfte Aussage:
`tests/db/saatdaten.test.ts`.

Warum zehn Familien und nicht acht: Bei acht Familien und zwei je Termin müsste
jede Familie in jedem Fenster von vier Terminen genau einmal vorkommen — der
Plan hätte zwangsläufig die Periode vier und verletzte ab dem fünften Termin die
Regel „jede Paarung nur einmal".

## Vom YAML-Putzplan in die Datenbank

Der Putzplan stand als `src/content/putzplan.yaml` im Klassen-Repo und ist in
die Datenbank umgezogen. **Er ist damit die Ausnahme von der Regel eine Zeile
weiter oben, und zwar aus drei Gründen, die alle in der Datei nicht zu beheben
waren:**

- **Sie konnte niemanden anschreiben.** Die YAML kannte nur Familiennamen
  (`morzynski`), die Menschen stehen im Adressbuch (`mitglieder`), und zwischen
  beidem gab es keine Verbindung. Ein Erinnerungsdienst hätte aus `morzynski`
  keine Mailadresse gewinnen können.
- **Jeder Tausch war ein Commit plus Deploy** — zehn Minuten für etwas, das
  Eltern in einer Minute untereinander ausmachen.
- **Namen in git bleiben in der Historie.** Ein gelöschter Familienname ist
  gelöscht; ein committeter ist es nicht.

Was sich dadurch ändert:

| | vorher | jetzt |
| --- | --- | --- |
| die Daten | `src/content/putzplan.yaml` (Klassen-Repo) | `cleaning_dates`, `cleaning_assignments` |
| eine Familie | ein Name plus `slug` in der YAML | eine **Gruppe** `familie-<slug>` in `groups` |
| ändern | Commit, PR, Deploy | ein Satz an den MCP-Client |
| die vier Planregeln | ein Test über der Datei | **abgeschafft** — siehe unten |

Eine Familie ist eine Gruppe im bestehenden Modell und **kein neues
Personenmodell**: Die Auflösung Gruppe → Personen → Adressen gibt es, sie löst
Untergruppen rekursiv mit auf, und sie ist getestet.

### Es gibt keine Planregeln mehr

Eine Zeit lang prüfte `src/lib/db/putzplan.ts` bei jedem Schreibvorgang vier
Regeln: wie viele Familien ein Termin haben muss, wie viel Abstand zwischen zwei
Einsätzen derselben Familie liegt, welche Paarung schon vergeben ist, und dass
keine Familie zweimal am selben Termin steht. Sie sind **abgeschafft**.

Der Grund ist nicht, dass sie falsch gerechnet hätten. Sie haben die falsche
Frage beantwortet. Der Putzplan ist ein Dokument, das ein Mensch einmal im Jahr
einträgt und danach hin und wieder anfasst. Was eine sinnvolle Einteilung ist,
weiß die Klasse — sie kennt die Familie mit dem Neugeborenen, den Vater im
Schichtdienst und die beiden, die ohnehin immer zusammen kommen. Code, der ihr
das ausredet, kennt nichts davon und lehnt trotzdem ab. Jede dieser Regeln war
irgendwann der Grund, warum ein völlig vernünftiger Tausch nicht ging.

**Was bleibt, ist Integrität und keine Regel.** Der Unterschied ist der Test:
Eine Regel sagt, wie der Plan aussehen *soll*; Integrität sagt, wann der
Datensatz *kaputt* wäre. Geblieben sind zwei Dinge, und beide stehen im
**Schema**, nicht in einer Prüfung:

- Ein `group_key` muss zu einer existierenden Gruppe gehören — Fremdschlüssel
  auf `groups`. `pruefeGruppen` macht daraus nur einen lesbaren Satz statt
  `FOREIGN KEY constraint failed`.
- Dieselbe Familie kann an einem Termin nicht zweimal stehen — Primärschlüssel
  `(date, group_key)`. Das fällt strukturell weg und braucht keine eigene
  Prüfung.

Wer hier wieder eine Plausibilität einbauen will, sollte vorher wissen, welchen
konkreten Schaden sie verhindert — und ob die Klasse ihn nicht lieber selbst
verhindert.

### Der Plan über MCP: volles CRUD auf dem Datensatz Termin

Ein Termin ist ein Datensatz wie jeder andere, und alles, was man mit einem
Datensatz tut, geht über MCP (Rolle `admin`, auch das Lesen — der Plan nennt
Familiennamen):

| | Werkzeug |
| --- | --- |
| lesen | `get_putzplan` |
| anlegen / umbesetzen | `set_putztermin` |
| ändern, auch das **Datum** | `update_putztermin` (`new_date` verschiebt) |
| löschen — einzeln, als Liste, als **Zeitraum** | `delete_putztermine` |
| den **ganzen Plan** setzen | `replace_putzplan` |
| Besetzung zweier Termine vertauschen | `swap_putztermine` (Bequemlichkeit) |
| Familie als Gruppe anlegen | `upsert_putzfamilie` |

Drei Dinge daran sind Absicht:

**Ein verschobener Termin ist eine Änderung.** `update_putztermin` mit
`new_date` nimmt Einteilung und Anmerkung mit. Dass die Zeile intern neu
geschrieben wird — das Datum ist ihr Schlüssel — geht den Aufrufer nichts an.

**Löschen kann einen Zeitraum.** Ein Schuljahr hat über vierzig Termine; ohne
`from`/`to` wäre das Abräumen eines alten Plans vierzig Aufrufe. Die
Einteilungen gehen per `ON DELETE CASCADE` mit. Ein Datum, das es nicht gibt,
ist **kein Fehler**, sondern steht als „nicht vorhanden" in der Antwort.

**Das Massenschreiben ersetzt und berichtet.** `replace_putzplan` nimmt den
Plan als **Dokument** entgegen — keine Datei, kein Pfad, kein Bezug auf das
Arbeitsverzeichnis des Servers. Was in `dates` fehlt, ist danach weg; genau so
spielt man einen neuen Jahresplan ein, ohne vorher abzuräumen. Es ist
idempotent, und es sagt, **was sich geändert hat**: wie viele Termine neu,
entfallen, geändert und unverändert sind, mit den entfallenen einzeln
aufgezählt. Ein Werkzeug, das einen Jahrgang austauscht und „ok" sagt, ist
gefährlich — ein Dokument, dem versehentlich die Hälfte fehlt, sähe im
Erfolgsfall genauso aus wie das richtige. Steht schon ein Plan da, verlangt es
zusätzlich `replace: true`.

> **`import_putzplan` gibt es nicht mehr.** Es las `src/content/putzplan.yaml`
> aus dem Arbeitsverzeichnis des Servers — eine einmalige Umzugshilfe, die als
> dauerhaftes Werkzeug stehen geblieben war und nach dem Löschen der Datei ins
> Leere griff. Eine MCP-Schnittstelle darf nicht davon abhängen, was zufällig
> im Dateisystem liegt. `replace_putzplan` leistet dasselbe, nur mit dem Plan
> als Parameter.

**Familiengruppen werden nicht geraten.** Aus dem Group-Key
`familie-probst-vogel` lässt sich der Anzeigename „Probst/Vogel" nicht
zurückrechnen, und ein geratenes Label stünde auf der Seite, die die Eltern
lesen. Die Gruppen müssen deshalb existieren; wer sie im selben Zug anlegen
will, gibt sie `replace_putzplan` unter `families` mit (`slug` + `label`) oder
ruft vorher `upsert_putzfamilie`.

## Schichtpläne: „Wer übernimmt welche Schicht?"

Dieselbe Mechanik wie die Mitbringliste, aber die andere Frage — und deshalb
eigene Tabellen (`shift_lists`, `shift_entries`), eigene Seite
(`/public/schichten/<id>`) und eigene Werkzeuge. Ein Eintrag ist hier eine
**Schicht mit einem Namen daran**, kein Gegenstand mit Menge. Wer beides in
eine Liste presst, bekommt genau das, was die Grillschichten der Klasse Wiesen
zeigten: „Wer bringt was mit — Familie Muster, 17:30 bis 18:30 Uhr, 17:30 bis
18:30 Uhr".

- `shifts` sind die Schichten; ohne sie kein Plan.
- `capacity` sind die Plätze **je Schicht**. Ist eine Schicht voll, ist sie im
  Auswahlfeld gesperrt und der Server weist sie ab — ein `admin` darf trotzdem.
  Ohne `capacity` passen beliebig viele hinein.
- Eintragen, ändern und abgeben dürfen dieselben wie bei der Mitbringliste:
  die Person selbst (Konto oder Bearbeitungsschlüssel im Browser) und ein
  `admin` (`darfEintragAendern` in `src/lib/db/schichten.ts`).
- Löschen nach `retention_days` wie dort, aus denselben Gründen.

| | Werkzeug |
| --- | --- |
| anlegen (gibt den Link zurück) | `create_schichtplan` |
| Übersicht aller Pläne | `list_schichtplaene` |
| ein Plan mit Einteilung | `get_schichtplan` |
| ändern, schließen, Plätze je Schicht | `update_schichtplan` |
| Plan löschen | `delete_schichtplan` |
| einzelnen Eintrag löschen | `delete_schichteintrag` |

## Mitbringlisten: „Wer bringt was zum Grillfest mit?"

Ein Anlass, eine Liste, und die Familien tragen selbst ein — mit Konto oder
ohne. Der Ablauf:

1. Ein `admin` sagt dem MCP-Client: „Leg eine Mitbringliste fürs Grillfest am
   12.9. an, Kategorien Salat, Grillgut, Getränke, Nachtisch." →
   `create_mitbringliste` legt sie an und gibt den **Link** zurück.
2. Der Link (`/public/mitbringen/<id>`) geht an die Eltern — über den
   Verteiler, WhatsApp, wie auch immer. Wer ihn hat, sieht die Liste und trägt
   ein; wer angemeldet ist, hat seinen Namen vorausgefüllt. Angemeldete sehen
   die offenen Listen zusätzlich auf der Startseite.
3. Die Seite fragt alle vier Sekunden den Stand ab und zeichnet die Einträge
   neu, sobald sich der Änderungszähler der Liste bewegt hat. Man sieht also,
   was die anderen gerade eintragen, ohne neu zu laden — und je Kategorie, wie
   viel schon da ist (auch die Null).

Was daran Absicht ist:

- **Der Schutz ist der Link, nicht die Anmeldung.** Die `id` ist ein
  Zufallsschlüssel (96 Bit), die Seite ist `noindex`, und sie liegt unter
  `/public/`, weil viele Eltern die Seite nicht mit Konto nutzen. Wer den Link
  weitergibt, gibt die Liste weiter — genau wie bei jedem geteilten Dokument.
- **Eigene Einträge ändern, fremde nicht.** Mit Konto ist der Eintrag an die
  Person gebunden; ohne bekommt der Browser einen Bearbeitungsschlüssel
  (localStorage). Ein `admin` darf alles korrigieren — über die Seite oder
  `delete_mitbringeintrag`. Die Regel steht an genau einer Stelle:
  `darfEintragAendern` in `src/lib/db/mitbringen.ts`.
- **Die Liste verschwindet von selbst.** `retention_days` (Vorgabe **180**,
  je Liste einstellbar) nach dem Datum des Anlasses wird sie samt Einträgen
  gelöscht — beim Start und einmal am Tag. Eine fällige Liste ist schon vorher
  für alle unsichtbar. Eine Mitbringliste nennt Familiennamen und ist nach dem
  Fest wertlos; sie liegen zu lassen wäre der Fehler.
- **Lesen über MCP ist `admin`**, wie beim Putzplan: wer was mitbringt, ist
  eine Auskunft an die Klasse, kein Datensatz für jeden Client.

| | Werkzeug |
| --- | --- |
| anlegen (gibt den Link zurück) | `create_mitbringliste` |
| Übersicht aller Listen | `list_mitbringlisten` |
| eine Liste mit Einträgen | `get_mitbringliste` |
| ändern, schließen (`status: closed`), Aufbewahrung | `update_mitbringliste` |
| Liste löschen | `delete_mitbringliste` |
| einzelnen Eintrag löschen | `delete_mitbringeintrag` |

Die Seite funktioniert **ohne JavaScript** vollständig (Formular, Umleitung
zurück) — nur das Nachladen und das Ändern eigener Einträge brauchen es.

### Die Schnittstelle für den Erinnerungsdienst

Aus `src/klasse/putzplan.ts`, und **nur** von dort:

```ts
naechsterPutztermin(ab: Date, db): { datum: Date; gruppen: string[] } | null
familienEmpfaenger(groupKey: string, db): { email: string; name: string | null }[]
```

`gruppen` sind Group-**Keys** und gehen unverändert in `familienEmpfaenger`
weiter; ein Anzeigename wäre dort eine Sackgasse, weil sich aus ihm keine
Adresse auflösen lässt. `ab` zählt den Tag selbst mit — ein Dienst, der am Morgen
des Putztermins läuft, meint diesen Termin und nicht den in einer Woche.

`familienEmpfaenger` gibt eine **leere Liste** zurück, wenn es die Gruppe nicht
gibt oder niemand darin eine Adresse hat. Das ist die wichtigste Zusage: Der
Aufrufer bekommt in beiden Fällen nichts und kann den Fall erkennen, statt eine
erfundene Adresse zu bekommen und eine Erinnerung an jemanden zu schicken, den
sie nichts angeht.

### Zwei Nachrichten an den Betrieb, und sie meinen Verschiedenes

| | Wann | Wohin |
| --- | --- | --- |
| **Meldung** | Nur wenn etwas schiefging: eine Familie ohne erreichbare Adresse, ein gescheiterter Versand, oder ein Befund der Konten-Prüfung | `contactMail` der Klasse |
| **Quittung** | Nach **jedem** tatsächlichen Versand: welche Klasse, welcher Termin, welche Familien, an wie viele Adressen — und, falls vorhanden, was schiefging | `REMINDER_RECEIPT_TO`, sonst gar nicht |

Die Quittung ist das Gegenteil der Meldung: Die kommt, wenn etwas schiefging;
die Quittung kommt, **weil** nichts schiefging. Sie ist ausdrücklich vorläufig —
sie soll zeigen, dass der Dienst überhaupt läuft, solange ihm noch niemand
traut. Genau deshalb hängt sie an einer Umgebungsvariablen: **Leeren schaltet
sie ab**, ohne dass jemand Code anfasst.

Sie geht **nur** auf dem Weg raus, der wirklich verschickt hat (`kind: 'sent'`)
— nicht bei „noch nicht fällig", „hat schon ein anderer Tick gemacht" oder „kein
Termin". Sonst käme sie alle paar Minuten. Und sie geht **nach** dem Versand
raus, in ihrem eigenen `try`: Scheitert sie, steht das im Protokoll und sonst
passiert nichts — die Familien haben ihre Mail dann längst.

## Der Putzplan als PDF

`/docs/putzen/putzplan.pdf` liefert denselben Plan wie die Seite daneben, gesetzt
mit [Typst](https://typst.app). Der Link steht unter der Tabelle auf
`/docs/putzen/putzplan`.

**Hinter dem Login.** Im Plan stehen Familiennamen; unter `/public/` wäre er für
jeden abrufbar, der die Adresse kennt, und Adressen werden weitergegeben. Der
Pfad liegt deshalb neben der Seite und ist genauso geschützt wie sie.

**Bei jedem Aufruf neu.** Der Plan ändert sich über MCP, also ohne Deploy. Ein
zur Bauzeit erzeugtes PDF zeigte den Stand des letzten Deploys — und einem
ausgedruckten Zettel sieht man nicht an, dass ein Tausch darauf fehlt.

**Wer was liefert:**

| Teil | Ort |
| --- | --- |
| Route | `src/routes/putzplanPdf.ts` (`GETEILTE_ROUTEN`) |
| Daten und Vorlage | `src/klasse/putzplanPdf.ts` — `putzplanPdfDaten()` und `PUTZPLAN_VORLAGE` |
| Aufruf des Programms | `src/lib/pdf/typst.ts` — `typstPdf()` |
| Programm im Image | `docker/typst-holen.sh`, aufgerufen aus dem Dockerfile der Klasse |

Die Vorlage steht in **diesem** Repository, damit beide Klassen dasselbe PDF
bekommen. Klassenname, Schuljahr und Kontaktadresse kommen aus der
`KlassenConfig`; das Schuljahr ist optional und wird sonst aus dem **ersten
Termin** abgeleitet (und ohne Termine aus dem Kalender) — ein Wert, den jede
Klasse einmal im Jahr von Hand nachträgt, steht spätestens im zweiten Jahr in
einer von ihnen falsch.

### Was den Aufruf von außen ungefährlich macht

Familiennamen und Anmerkungen kommen aus der Datenbank. Dort steht, was jemand
über MCP hineinschreibt, und `#` ist in Typst das Zeichen, mit dem Code anfängt.
Drei Maßnahmen, jede mit einem eigenen Test:

1. **Daten bleiben Daten.** Sie werden als JSON in eine Datei geschrieben, die
   die Vorlage mit `json("daten.json")` **liest** — nichts wird in den Quelltext
   eingesetzt. Typst setzt eine Zeichenkette als Text und liest sie nicht noch
   einmal als Auszeichnung; `Familie #strong[X]` ist damit ein merkwürdiger
   Name und kein Befehl. Textersetzung in der Vorlage wäre die naheliegende
   Lösung und zugleich eine Codeeinschleusung.
2. **Kein Zugriff nach draußen.** Jeder Lauf bekommt ein eigenes, leeres
   Verzeichnis als `--root`; Typst lässt aus einem Dokument nur Pfade darunter
   zu, `#read("/etc/passwd")` scheitert also. Ins Netz geht Typst nur für Pakete
   aus dem Register (`#import "@preview/…"`) — die Vorlage importiert keines,
   und Paket- wie Cache-Pfad zeigen ebenfalls in das leere Verzeichnis, damit
   auch ein versehentlicher Import scheitert statt bei jedem Seitenaufruf einen
   fremden Server zu fragen. Dazu `--ignore-system-fonts`: nur die in Typst
   eingebauten Schriften, sonst sähe das PDF je nach Basis-Image anders aus.
3. **Frist.** 10 Sekunden, dann `SIGKILL` und ein Fehler an den Aufrufer (504).
   Ohne Frist belegte ein hängender Lauf einen Node-Worker, bis jemand den Pod
   neu startet.

### Das Programm im Image

Ein **vorgebautes, statisch gegen musl gelinktes** Typst, geholt in einer
eigenen Bau-Stufe und in die Laufzeit-Stufe kopiert. Die Laufzeit ist
`node:22-alpine`, also musl; ein glibc-Programm startet dort mit „not found" —
einer Meldung, die nach einem falschen Pfad aussieht und keiner ist.

Die Fassung ist in `docker/typst-holen.sh` festgenagelt (samt SHA-256 je
Architektur), und das Skript liegt hier und nicht in den Klassen: Wer in der
Vorlage etwas benutzt, das die eine Klasse im Image hat und die andere nicht,
bekommt in einer Klasse ein PDF und in der anderen einen Satzfehler — bei
grünen Bauten in beiden. Im Dockerfile einer Klasse stehen deshalb nur vier
Zeilen:

```dockerfile
FROM node:22-alpine AS typst
RUN apk add --no-cache xz
COPY geteilt/docker/typst-holen.sh /tmp/typst-holen.sh
RUN sh /tmp/typst-holen.sh /out
# … und in der Laufzeit-Stufe:
COPY --from=typst /out/typst /usr/local/bin/typst
```

Eine neue Typst-Fassung ist damit eine Änderung an **diesem** Repository, mit CI
davor, und keine Nebenwirkung des nächsten Deploys. `npm test` überspringt die
Satztests, wenn kein Typst da ist (`TYPST_BIN` oder `typst` im PATH), und sagt
es; die CI installiert dieselbe Fassung mit demselben Skript.

## Was in einer weiterverteilten Listenmail steht

Eine Mail an `eltern@…` wird **nicht durchgereicht**, sondern je Empfänger neu
gebaut (`src/lib/lists/redistribute.ts`). So sieht das Ergebnis aus, wenn Vera
Beispiel an die Liste `Eltern` mit `reply_mode: list` schreibt:

```
From:             "Vera Beispiel (vera@example.org) via Eltern" <eltern@klasse-beispiel.lists.fws-maschsee.de>
To:               anna@example.org
Reply-To:         eltern@klasse-beispiel.lists.fws-maschsee.de
Sender:           noreply@fws-maschsee.de
Subject:          [Eltern] Elternabend am 3. September
List-Id:          Eltern <eltern.klasse-beispiel.lists.fws-maschsee.de>
List-Post:        <mailto:eltern@klasse-beispiel.lists.fws-maschsee.de>
List-Unsubscribe: <mailto:noreply@fws-maschsee.de?subject=Austragen%20eltern>
Precedence:       list
X-Original-From:  Vera Beispiel <vera@example.org>
```

Am Ende des Rumpfs steht ein Fuß, im Textteil so:

```
--------------------------------------------
Nur an Vera Beispiel (vera@example.org) antworten: mailto:vera@example.org?subject=Re%3A%20Elternabend%20am%203.%20September
„Antworten“ geht an alle Empfänger der Liste Eltern (eltern@klasse-beispiel.lists.fws-maschsee.de).
```

…und im HTML-Teil derselbe Inhalt als Absatz mit Trennlinie, eingefügt
unmittelbar vor `</body>` (fehlt das, wird angehängt):

```html
<div style="margin-top:24px;padding-top:12px;border-top:1px solid #d4d4d4;…">
  <a href="mailto:vera@example.org?subject=Re%3A%20Elternabend%20am%203.%20September">Nur an Vera Beispiel (vera@example.org) antworten</a><br />
  „Antworten“ geht an alle Empfänger der Liste Eltern (eltern@…).
</div>
```

Warum jede Zeile so ist:

- **`From` zeigt auf die Liste, nicht auf die Privatadresse.** SES signiert nur
  für die eigene verifizierte Domain; eine fremde From-Domain scheitert an
  DMARC. Der Absender steht deshalb im Anzeigenamen.
- **Zwei Antwortwege, beide sichtbar.** „Antworten" folgt `Reply-To` und damit
  `reply_mode` (`list` → an alle, `sender` → an den Absender). Der Link im Fuß
  ist der zweite Weg: nur an die Person, die geschrieben hat. Der Fuß nennt
  beide, weil die Verwechslung nur in einer Richtung teuer ist — eine private
  Antwort an fünfzig Elternhäuser ist nicht zurückzuholen.
- **`List-Post` sagt, wer schreiben darf, nicht wohin Antworten gehen.** Die
  Listenadresse steht dort, wenn jeder Empfänger posten darf
  (`poster_policy: offen` oder `broadcast: true`), sonst `NO`. Mit `reply_mode`
  hat der Header nichts zu tun; die frühere Kopplung setzte `NO` auf offenen
  Listen, in die jeder schreiben durfte.
- **Signierte Nachrichten bekommen keinen Fuß.** Erkannt werden PGP/MIME und
  S/MIME an ihrem Signaturteil (`application/pgp-signature`,
  `application/pkcs7-signature`, `application/pkcs7-mime`) sowie inline
  signiertes PGP am Rumpf selbst. Jedes angehängte Zeichen würde die Signatur
  ungültig machen, und „Signatur fehlerhaft" beim Empfänger ist schlimmer als
  ein fehlender Hinweis.

### Hinweis: Die Absenderadresse ist für ALLE Empfänger sichtbar

Vorher war sie es nicht — sie stand allein in `X-Original-From`, und den zeigt
kein Mailprogramm an. Jetzt steht sie im Anzeigenamen **und** im `mailto:`-Link
des Fußes, also in jedem Programm und in jedem Weiterleitungs-Zitat.

Das ist eine bewusste Entscheidung und **nicht zurücknehmbar, sobald eine Mail
draußen ist**: In einer Klasse kennen sich die Eltern, und ohne sichtbare
Adresse gibt es keinen Weg zurück zum Absender — `From` und `Reply-To` zeigen
beide auf die Liste. Wer eine Liste braucht, auf der Absenderadressen verborgen
bleiben (eine Vertrauensadresse etwa), kann sie so nicht betreiben; das wäre
eine eigene Betriebsart und keine Einstellung an dieser Stelle.

### Hinweis: Der Rumpf wird nicht mehr unverändert durchgereicht

Bis hierher galt „Inhalt und Anhänge bleiben unverändert". Das ist **nicht mehr
richtig**: Der Fuß wird in Text- und HTML-Teil eingefügt. Unverändert bleiben
die **Anhänge** und der Rumpf **signierter** Nachrichten.

Der Fuß wird beim Versand gerechnet und nie gespeichert. Ein erneuter
Zustellversuch aus `list_outbound` baut damit zeichengleich dieselbe Mail. Und
zweimal steht der Fuß nie drin: trägt der Rumpf den `mailto:`-Link samt Betreff
schon, wird nichts angefügt.

## Wer darf auf eine Liste schreiben: Envelope oder DKIM-bestätigter `From:`

Berechtigt und als Absender verteilt wird zuerst die Adresse aus dem
`From:`-Header — die, die der Mensch im Mailprogramm sieht —, aber **nur** mit
einer gültigen DKIM-Signatur genau ihrer Domain. Sonst gilt wie früher der
Envelope-Absender (`MAIL FROM`). Sind `From:` und Envelope gleich (web.de, GMX
u. a.), entfällt die DKIM-Prüfung.

Warum der `From:` zuerst: Wer über einen Dienst mit eigener Bounce-Domain sendet
(Amazon SES, VERP), hat als Envelope eine Adresse wie
`0107…@eu-central-1.amazonses.com`. Auf geschlossenen Listen steht die in keiner
Gruppe (`5.7.1 … nicht berechtigt`), auf offenen Listen wurde die Mail als
„`0107…@eu-central-1.amazonses.com` via Liste" verteilt. Der bestätigte
`From:` ist der, in dessen Namen verteilt wird („… via Liste", Fuß-Link,
Opt-out der eigenen Kopie). Scheitert DKIM, der Envelope ist aber berechtigt,
wird wie früher im Namen des Envelopes verteilt.

Die App prüft DKIM selbst (`src/lib/lists/dkim.ts`, Schlüssel per DNS) und
verlässt sich **nicht** auf `Authentication-Results` von Cloudflare. Laut
Cloudflare-Doku stellt Email Routing diesen Header vor den Worker-Aufruf, aber
[workerd#6740](https://github.com/cloudflare/workerd/issues/6740) meldet, dass
er bei Catch-all-Routen fehlt — und der Dispatcher ist eine. Fehlt er, wäre
ein vom Absender mitgeschickter Header nicht von einem echten zu unterscheiden.

Die Regeln:

- `d=` muss **genau** die Domain der `From:`-Adresse sein (strikte
  DMARC-Ausrichtung). Eine Signatur der Elterndomain einer Subdomain zählt
  nicht; dafür bräuchte es die Public-Suffix-Liste.
- Erlaubt sind `rsa-sha256` und `ed25519-sha256`, `h=` muss `from` enthalten,
  `l=` wird abgelehnt (sonst ließe sich an eine echte Mail Text anhängen).
- Genau ein `From:`-Header: DKIM signiert den untersten, Mailprogramme zeigen
  den obersten.
- DNS-Störung → `503`, der Dispatcher stellt später erneut zu, statt den
  Absender abzuweisen (außer der Envelope ist selbst berechtigt).

Was das nicht verhindert: Wer eine echte, signierte Mail eines Mitglieds hat,
kann sie unverändert erneut an eine Liste schicken (DKIM-Replay). Innerhalb
derselben Liste fängt das die Idempotenz über die Message-ID ab.

Jede Ablehnung steht als `[lists/incoming] abgelehnt {…}` im Log (Liste,
Grund, `From:`, Envelope, Ergebnis der DKIM-Prüfung) und in der Tabelle
`list_rejections` (90 Tage). Listen-Admins sehen sie über das MCP-Werkzeug
`list_rejected_list_mails`.

Die Testmails in `tests/fixtures/dkim/` sind mit dkimpy signiert, also einer
unabhängigen Implementierung; der private Schlüssel ist nicht gespeichert.

## Nach dem 202 gibt es keinen Bounce mehr

Der Eingang quittiert dem Cloudflare-Worker mit **202**, sobald die Mail in
`list_messages`/`list_outbound` liegt — der Versand über SES kommt danach, aus
dem Queue-Worker. Das ist richtig so (eine SMTP-Sitzung darf nicht auf fünfzig
Zustellungen warten), hat aber eine Folge, die man kennen muss:

**Ab dem 202 kann keine Störung mehr beim Absender ankommen.** Vorher wird
abgelehnt, und der Worker macht daraus eine SMTP-Antwort; nachher ist die
SMTP-Sitzung beendet und niemand erzeugt eine Unzustellbarkeitsnachricht mehr.
Scheitert eine Zustellung, steht sie als `error` in `list_outbound` und sonst
nirgends. Aus Sicht der Eltern sieht das aus wie „die Mail ist einfach
verschwunden" — nicht angekommen, kein Bounce.

Damit dieser Zustand ablesbar und behebbar ist, gibt es dieselben zwei
Werkzeuge, die der Rundmail-Weg mit `get_send_log`/`retry_failed_sends` schon
hatte:

| Frage | Werkzeug |
| --- | --- |
| Ist meine Mail an den Verteiler überhaupt angekommen? | `list_list_messages` — steht sie nicht drin, hat die App sie nie angenommen; `list_rejected_list_mails` zeigt, ob und warum sie abgewiesen wurde, sonst in die Logs des Cloudflare-Workers schauen |
| Was ist aus ihr geworden, Empfänger für Empfänger? | `get_list_message` — Status und Fehlermeldung je Zustellung |
| Gescheiterte Zustellungen nachreichen | `retry_failed_list_sends` — setzt genau die `error`-Zeilen auf `queued` zurück, erfolgreich Belieferte bleiben unangetastet |

`error` heißt „**unser** Sendeversuch ist gescheitert", nicht sicher „SES hat
nichts angenommen". Bricht die Verbindung nach der Annahme ab, erzeugt die
Wiederholung eine zweite Mail beim Empfänger. Eine doppelte Mail ist der
erträglichere Fehler gegenüber einer verlorenen — deshalb gibt es die
Wiederholung, und deshalb löst sie ein Mensch aus und kein Automatismus.

### Das Stunden-Cap ist ein gleitendes Fenster — und war es einmal nicht

Der Versand deckelt sich selbst: höchstens `MAIL_HOURLY_CAP` Zustellungen je
**gleitender** Stunde, geteilt zwischen Rundmails und Listenmails. Das ist eine
Reißleine gegen eine Schleife, die das SES-Kontingent der verifizierten Domain
verbrennt — keine Spam-Bremse für Eltern.

Gezählt wurde bis hierher `sent_at >= datetime('now','-1 hour')`, und das
vergleicht in SQLite zwei verschiedene Schreibweisen als **Text**:

```
gespeichert  2026-08-11T21:00:00.000Z   (strftime, mit T und Z)
verglichen   2026-08-11 20:30:00        (datetime, mit Leerzeichen)
```

An Stelle 10 steht `T` (0x54) gegen ` ` (0x20). `T` ist größer, also galt
**jede Zustellung des laufenden UTC-Tages** als „in der letzten Stunde". Aus dem
Stundenfenster wurde damit ein Tagesfenster, und es fiel erst, wenn die Grenze
über Mitternacht UTC rollte — um **01:00 UTC, in der Sommerzeit 03:00
Ortszeit**. Dort flossen die gestauten Mails ab, alle auf einmal.

Deshalb gibt es `dbTimestamp`/`dbTimestampBefore` in
[`src/lib/db/index.ts`](src/lib/db/index.ts): **ein** Format für alle
Zeitstempel dieser Datenbank, und jede Zeitgrenze wird in JS gerechnet und als
Parameter übergeben. Ein `datetime('now', …)` gegen eine mit `strftime`
geschriebene Spalte ist ab jetzt der Fehler, den man am Diff erkennt.
Festgehalten in [`tests/lists/stundencap.test.ts`](tests/lists/stundencap.test.ts),
inklusive des Falls „kurz nach Mitternacht".

Die Vorgabe steht bei **1000** je Stunde. 250 war zu eng gedacht: Eine Liste mit
59 Eltern ist EINE Mail = 59 Zustellungen, das Cap ließ also vier Elternmails
pro Stunde durch. Die echte Grenze ist das Sendekontingent des SES-Kontos — wer
es kennt, setzt `MAIL_HOURLY_CAP` und nimmt den Vorgabewert aus dem Spiel.

Anhänge haben an dieser Stelle keinen eigenen Weg: Sie liegen als BLOB in
`list_attachments`, werden je Empfänger unverändert an die Mail gehängt und sind
mit [`tests/lists/anhaenge.test.ts`](tests/lists/anhaenge.test.ts) vom Eingang
bis zum SMTP-Aufruf abgedeckt — byteweise. Was Anhänge ändern, ist die
Größenordnung: Eine Mail mit einem 218-kB-PDF an fünfzig Eltern sind rund 15 MB
ausgehend, und Störungen beim Provider trifft sie deshalb eher als eine
Textmail.

## Entwickeln

```bash
npm ci
npm run typecheck        # zwei Projekte: Nodeteil (NodeNext) und Astro-Teil, beide noEmit
npm test                 # vitest
npm run test:integration # die Anmeldung gegen ein echtes ZITADEL, braucht Docker
npm run check            # Biome
npm run lint:fix
```

`npm test` und `npm run test:integration` sind getrennt, weil der zweite Lauf
ZITADEL und Postgres in Containern startet (`tests/integration/README.md`). In
einem Lauf zusammengelegt bräche `npm test` auf jedem Rechner ohne Docker — und
ein Testlauf, der aus einem Grund rot ist, den er nicht meint, wird bald gar
nicht mehr gelesen.

Kein `npm run build`: es gibt nichts zu bauen. Damit ist `typecheck` die einzige
Stelle, an der ein Typfehler auffällt — vorher deckte der Build ihn mit ab.

Die Tests laufen gegen eine **erfundene** Klasse (`tests/setup.ts`). Das ist
Absicht: ein Test, der gegen `klasse-wiesen` grün ist, sagt nichts darüber, ob
derselbe Code in `klasse-christophers` läuft — und genau das ist die Frage, die
dieses Repository beantworten muss.

Ohne hinterlegte Konfiguration wirft `klassenConfig()`. Auch das ist Absicht:
eine erfundene Vorgabe wäre ein Klassenname, und ein falscher Klassenname
bedeutet Versand an die falsche Elternschaft.

## Entscheidungen

### Submodule statt Package

Der geteilte Code lag als `@fws-maschsee/klassen-webseite` in GitHub Packages.
Ausgelöst hat den Umbau ein Ziel, das damit unerreichbar war: `server.ts` einer
Klasse soll mit `node --experimental-strip-types` laufen statt mit `tsx`.

Der Grund ist eine harte Regel und keine Feineinstellung. Node **löscht** Typen,
es transformiert nicht — und in `node_modules` verweigert es das Löschen
grundsätzlich:

```
ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING
```

Rohes TypeScript als Abhängigkeit ist damit ausgeschlossen. Rohes TypeScript im
**eigenen** Baum ist genau der vorgesehene Fall. Ein Package hätte also nur mit
`dist/` funktioniert — und `dist/` ist der Grund, warum es diese Regel überhaupt
zu umgehen gälte.

Was der Umbau nebenbei erledigt hat, ist der eigentliche Ertrag:

- **kein `dist/`, kein `exports`, kein `prepack`.** Der Pfad ist der Name.
- **kein Publish und kein Tag.** Zwei Versionen (0.2.2 und 0.2.3) waren wegen
  einer Störung der GitHub Actions nie veröffentlicht — getaggt, aber nicht
  installierbar. Ein Submodule-Zeiger kann diesen Zustand nicht haben.
- **keine Registry-Auth.** Kein lokales PAT, kein `NODE_AUTH_TOKEN` in der CI,
  kein BuildKit-Secret im Docker-Build. Das war nicht eine Konfiguration,
  sondern drei — an drei Orten, mit drei Fehlerbildern, und beide Umzugs-PRs
  sind daran gescheitert.
- **`npm ci` in einer Klasse läuft ohne jeden Token.**

Der Preis: ein Submodule ist unbequemer als eine Zeile in `package.json`. Wer
`--recurse-submodules` vergisst, bekommt ein leeres `geteilt/` und einen Build,
der über fehlende Dateien klagt statt über eine fehlende Abhängigkeit. Dafür
stehen die beiden Befehle im Abschnitt [Einbinden](#einbinden) und `submodules:
recursive` an jedem Checkout in den Workflows.

Und ein Vorteil, der vorher fehlte: eine Änderung am geteilten Code lässt sich in
einer Klasse **ausprobieren**, ohne sie zu veröffentlichen — `geteilt/` ist ein
normaler Checkout, in dem man einen Branch auschecken kann.

### Ein Repository für den Code statt eines Monorepos

Ein Monorepo wäre bequemer — ein Checkout, ein Lockfile, atomare Änderungen über
Code und Inhalte hinweg. Ein Submodule sieht wie der halbe Weg dorthin aus, ist
aber gerade nicht derselbe: es holt einen **fremden** Commit in den Baum, ohne
die Repository-Grenze aufzulösen. Und die muss bleiben, weil GitHub Rechte **pro
Repository** vergibt. Die Inhalte sind pro Klasse privat: Protokolle mit Namen
von Kindern, Mailadressen von Eltern. In einem Monorepo hätte jeder Zugriff auf
den Code auch Zugriff auf beide Klassen. Die Grenze zwischen „Code, den alle
teilen" und „Inhalte, die niemand teilen darf" ist genau die Grenze, die GitHub
durchsetzen kann — also verläuft sie zwischen Repositories. Ein Submodule
respektiert sie: der Zeiger geht in eine Richtung, und wer nur das geteilte Repo
lesen darf, sieht keine Klasse.

### `injectRoute` statt einer Seite pro Klasse

Die Alternative wäre gewesen, den geteilten Code nur als Bibliothek zu halten
und die
Seiten in jeder Klasse als dünne Wrapper anzulegen. Dann kostet eine neue Seite
n Pull Requests in n Klassen, und die n+1-te Klasse hat sie nicht. Genau so sind
die Unterschiede entstanden, die dieser geteilte Code auflöst — das
Admonition-Plugin in nur einer Klasse, die veraltete Verteiler-Adresse in nur
einer Klasse. Mit `injectRoute` gibt es die Datei einmal, und der einzige Weg, in
einer Klasse eine andere Fassung zu haben, ist ein anderer Submodule-Stand.

### Die Migrationen kommen mit

Sie sind kein Anhängsel. Der geteilte Code liest Spalten; existiert eine Spalte
in einer Klasse nicht, läuft er dort gegen ein Schema, das es nicht gibt. Blieben
die Migrationen in den Klassen, wäre jedes Feature mit Schema-Änderung wieder
Handarbeit pro Klasse — und ein vergessener Handgriff wäre ein Ausfall statt
eines Schönheitsfehlers. Die Reihenfolge ist deshalb festgelegt: erst alle
Migrationen des geteilten Codes, dann die klassen-eigenen. Klassen-Migrationen
dürfen auf dem geteilten Schema aufbauen, umgekehrt nie.

Gebucht wird in `schema_migrations` mit den Versionen, die auch dbmate schreibt.
Damit sind `dbmate up` im Container und `runMigrations()` beim Start
austauschbar, und eine bestehende Produktionsdatenbank wird nicht doppelt
migriert.

### Die Historie beginnt frisch

Kein `git subtree`, kein `git filter-repo` aus den Klassen-Repos. Deren Historie
enthält Elternabend-Protokolle, und Geschichte ist nicht löschbar, sondern nur
umschreibbar — jeder alte Commit-Hash bleibt bei GitHub abrufbar, und jeder Klon,
der schon existiert, hat alles. Der Preis ist, dass `git log` hier nicht
erzählt, warum eine Zeile so aussieht. Bezahlt wird er in den Kommentaren: die
Begründungen sind aus den Klassen-Repos mitgewandert und stehen bei dem Code,
den sie erklären.

### Zwei Signaturverfahren am Listeneingang

`POST /api/lists/incoming` nimmt **beides** an, und `X-List-Key-Id` entscheidet:
Header vorhanden → **Ed25519** (`fwslist.v2`, der neue zonenweite Dispatcher),
Header fehlt → **HMAC-SHA256** mit `LIST_WEBHOOK_SECRET` (die alten Worker je
Klasse). Die Fallunterscheidung steht in `src/lib/lists/incomingAuth.ts`.

Das ist kein Schalter, sondern ein Nebeneinander: Solange eine Listenadresse
eine literale Email-Routing-Regel hat, gewinnt sie gegen den Catch-all des
Dispatchers — umgestellt wird klassen- und listenweise, und beide Wege liefern
in derselben Woche ein.

Beide Pfade sind scharf, und keiner wird durch eine fehlende Konfiguration
übersprungen: ohne Secret scheitert der HMAC-Pfad, ohne Schlüssel der
Ed25519-Pfad, in beiden Fällen mit `401`. Ein `if (secret)`, das die Prüfung
auslässt, wenn nichts konfiguriert ist, wäre ein offenes Relais in die
Elternschaft.

Der öffentliche Schlüssel ist **eingecheckt** (`listPublicKeyPem`) und für alle
Klassen derselbe. Er ist kein Geheimnis: Damit lassen sich Aufrufe prüfen, aber
keine erzeugen — genau das ist der Grund für Ed25519. Vorher hielt jede App ein
HMAC-Secret, mit dem sich Post an die eigene Elternschaft fälschen ließ. Weil
jetzt alle Klassen mit demselben Schlüssel prüfen, sind die Metadaten (Klasse,
Liste, Empfänger, Envelope-Absender, Message-ID, Zeitstempel, Body-Hash)
mitsigniert: Ohne die Klasse in der signierten Zeichenkette ließe sich ein
gültiger Aufruf für Klasse A bei Klasse B einliefern.

Die kanonische Zeichenkette gibt es dadurch **zweimal** — hier und im
Dispatcher-Repo `lists-dispatcher`. Abgesichert ist das durch einen
Golden-String-Test auf jeder Seite; wer das Format ändert, ändert beide.

### Kein Abgleich zwischen ZITADEL und dem Adressbuch

Die Entscheidung und ihre betriebliche Folge stehen weiter oben, weil sie
niemand überlesen darf:
[ZITADEL und das Adressbuch sind getrennte Datenschichten](#zitadel-und-das-adressbuch-sind-getrennte-datenschichten).
Kurzfassung: Es gibt keinen Übertrag. Wer im Adressbuch steht, steht da, weil
ein Mensch ihn eingetragen hat.

Seit dem 15.08. wird **gelesen und verglichen**, aber weiterhin nicht
geschrieben: Die
[Konten-Prüfung vor dem Versand](#ohne-konto-keine-e-mail-die-prüfung-vor-dem-versand)
lässt weg, wer keinen Grant mehr hat, statt seinen Eintrag anzufassen. Der
Unterschied ist nicht Wortklauberei — er entscheidet, was passiert, wenn die
Prüfung sich irrt: Eine Mail kommt später oder gar nicht; ein Eintrag, der
gelöscht wurde, ist weg.

### Das Kontaktbuch wird verlinkt und nicht geholt

Die Entscheidung und ihre Begründung stehen weiter oben, weil sie zu der
darüber gehört:
[Das Kontaktbuch liegt woanders](#das-kontaktbuch-liegt-woanders).
Kurzfassung: Ein Navigationseintrag, eine Konstante, ein `slug` — und keine
Zeile Kontaktdaten in dieser Datenbank. Wer das ändert, baut die dritte Kopie
derselben Angabe, gegen die es dieses Repository gibt.

### Der Adapter steht in der Integration

`fwsKlasse()` liefert eine Liste von Integrationen und setzt den Node-Adapter
gleich mit. Das ist mehr, als eine Integration üblicherweise tut, spart aber der
Klasse eine `astro.config.mjs` mit einem Dutzend Zeilen, die in beiden Klassen
zeichengleich waren. Wer eine Klasse mit abweichendem Stack braucht, ruft die
Teile einzeln auf; der Weg dorthin ist ein Export mehr, keine Gabelung.
