# Status

*Hier steht, wo das Projekt gerade ist. Aktualisieren im selben PR, der etwas ändert. Verlauf: [`archiv/HISTORIE.md`](archiv/HISTORIE.md). Stand: 01.01.2027*

## Aktueller Stand

- **Phase:** Stufe 1 – Fundament und Spaß-Test (Konzept §10).
- **Was es gibt:** die Web-App. Die README nennt die Adresse bewusst nicht, damit der Server nicht überlaufen wird (Jojo, 24.12.2026).
  - *Universum:* Das eigene Schiff gibt es genau einmal, sein Stand liegt auf dem Server. Es reist in echter Zeit zum Mond und zurück, auch wenn die App zu ist. Freunde kommen mit einem Code dazu. Jede Station bietet Aufträge, der Lohn kommt aufs Konto und bezahlt Treibstoff, Reparatur und Munition (E-077). Wer kämpfen will, schaltet im Menü den Gefechtsmodus ein (E-080).
  - *Startseite:* Zustand und Umgebung des Schiffs, Türen auf die Brücke und nach außen, Frachtfahrt, Simulator, Einladung.
  - *Frachtfahrt:* Aufträge und Reisen in Echtzeit im Revier Erde–Mond, mit Ereignissen, Dauerbefehlen, Morgenbericht, 3D-Karte und Cockpit.
  - *Freier Flug* (Simulator): Umlaufbahn, drei Schiffe zur Wahl, jedes mit eigener Brücke und Crew, Andocken an drei Stationen, dazu der Mond mit der großen Station *Tidewater*, ziviler Verkehr (auch zerstörbar) und Gefecht in einem Flug. Raketen aus echten Rohren, PDCs, Schäden nach Trefferort mit bleibenden Löchern in der Hülle (E-078), Anzüge und Helme.
  - *Gefecht gegen Wellen* (Simulator): erst Drohnen, dann immer mehr Schiffe, die zusammenarbeiten, in drei Stufen.
  - *Zu Fuß:* aufstehen, durch Schiff und Schleuse in die Station, mit der Kapsel weiter, in *Tidewater* bis in den drehenden Zylinder, dessen Land man ganz ablaufen kann, und in seine Wohnebenen, andere treffen und auf ihr Schiff gehen, allein und zusammen. Besatzungen und Stationsleute gehen ihrem Tag nach. Alle Körper bewegen sich nach berechneter Physik (E-076). An Bord gilt echte Schwere: Schub drückt auf die Decks, sonst schwebt man oder geht in Magnetschuhen.
  - *Entern* (Simulator, Räume): mit Kapsel oder Anzug durch die Hülle feindlicher Schiffe, Kampf zu Fuß, Schiffe kapern. Computergegner entern hin und wieder auch.
  - *Andocken:* Station anfragen, Freigabe, Leitlichter, Bugkamera, Klammern.
  - *Karte:* vom Rumpf bis zu den Planeten, aus dem Flug mit langem Druck auf das Hologramm, mit Kontakten, Pfeilen, Bezugsebene und einem Verzeichnis aller Stationen, Schiffe und Himmelskörper. Was man wählt, zeigt seine Umlaufbahn.
  - *Einstieg:* geführter erster Flug in drei Minuten.
  - *Zusammen fliegen:* bis zu acht Spieler in einem Raum, Beitritt per Link, gegeneinander oder zusammen gegen Wellen, auch mit Computergegnern.
  - *Aufgabe des Tages:* Andocken auf Zeit, für alle dieselbe Aufgabe, mit Bestenliste.
  - *Schleichfahrt:* das eigene Schiff ungesehen an Jägern vorbei in den Hafen fliegen.
  - *Zeitraffer-Labor* mit Bots und Linter für Ereignisse.
- **Plattform:** Das Spiel bleibt vorerst im Browser und bei three.js (Jojo, 25. und 26.12.2026, `docs/KONZEPT-NATIV.md`).
- **Als Nächstes** (auf Zuruf von Jojo, ganze Reihenfolge in `STUFE-1.md`): Rückmeldung (AP-46), Spaß-Test (AP-10).
- **Apple Developer Program:** bewusst noch nicht (Jojo, 22.12.2026). Die App bleibt Web-Version, Spieltests laufen im Browser des iPhones.
- **Cloudflare:** Konto im Gratis-Plan, Adresse `lichtminuten-gamy.workers.dev`, Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` in GitHub. Der Server rechnet die Räume mit dem Spielkern.
- **Expo:** Slug und Project ID stehen in `app/app.json`, `EXPO_TOKEN` liegt als GitHub-Secret vor.
- **Zielmarken:** Mars-Opposition am 20.02.2027, Spaß-Test März–April 2027, Apophis-Vorbeiflug am 13.04.2029.

## Wartet auf Jojo 🧑

| Frage | Paket |
|---|---|
| Waffen gehen jetzt immer, auch an Stationen: Fühlt es sich richtig an? Gefällt der Gefechtsmodus im Universum, und reicht es, dass beide ihn einschalten müssen? Ist ein ziviles Schiff zu leicht oder zu schwer zu zerstören? | AP-93, E-080 |
| Löcher von innen: Findet man sie beim Gang durchs Schiff? Sehen sie gut aus, auch frisch? | AP-91, E-078 |
| Schüsse auf Stationen und zivile Schiffe: Sehen die Spuren gut aus? Hilft Deckung im Gefecht? Halten die Türme zu oft das Feuer? Was soll dem drohen, der Unbeteiligte trifft? | AP-79, E-079 |
| Löcher nach Treffern: Sehen sie echt aus? Läuft ein Gefecht mit beschädigten Schiffen auf dem iPhone noch flüssig? Passt es, dass unter halber Hülle der Schub nachlässt? | AP-78, E-078 |
| Aufträge und Konto: Versteht man ohne Erklärung, was zu tun ist? Lohnt es sich zu fliegen, oder ist Geld zu knapp oder egal? Gefallen die Aufträge je Station, halber Lohn bei Verspätung und der Name Perigäum-Bank? | AP-36b, AP-90, E-077 |
| Karte: Sieht man jetzt gut, worum und wo eine Station kreist? Hilft „Ganze Bahn“? Liegt „Versetzen“ richtig? | AP-89 |
| Körper: Gehen, Rennen, Landen und Umfallen natürlich? Wippt der eigene Blick angenehm oder zu stark? Passt der Gang in Schwerelosigkeit mit Magnetschuhen? | AP-88, E-076 |
| Verzeichnis der Karte: Findet man sich darin zurecht? Stimmen Reihenfolge und Menge der Angaben? Gefallen die kurzen Texte zu Stationen und Himmelskörpern (vorläufig)? | AP-87 |
| Aufzug in *Heron* oder *Albatross*: Fühlt sich die Fahrt echt an? Ist sie zu langsam (3,5 m/s)? | AP-84, E-069 |
| Karte zu Fuß oben rechts: groß genug, und stört sie nichts? | AP-85 |
| Kapsel in *Carillon* und *Tidewater*: Sieht das Einsteigen, Sinken und Auftauchen jetzt richtig aus? | AP-86, E-070 |
| Zum Mond: abends im Universum „Reise“ wählen, morgens bei *Tidewater* andocken. Passen die drei Arten und ihre Dauer (gut 4, 7 und 11 h)? Ist unterwegs genug zu sehen? Soll man auch nach der Zündung noch abbrechen können? | AP-36a, E-075 |
| Ton (bitte mit Kopfhörern und einmal mit Handylautsprecher): Ist es draußen still und an Bord lebendig? Was ist zu laut, zu leise oder klingt falsch: Triebwerk, Düsen, Lüftung, Klammern, Schritte, Türen, Atem im Helm? | AP-75, E-072 |
| Reihenfolge der offenen Pakete: Passt sie so? | E-074 |
| Antrieb je Klasse (Tabelle in Konzept §4.2): Passen Knall und Radiatoren zu den drei Schiffen? | AP-76, E-074 |
| Sonne: Blendet sie genug, oder zu sehr? Gefallen Strahlen und Farbe beim Untergang? | AP-74 |
| Mit Vollgas drehen und loslassen: Bleibt die Nase jetzt stehen? Dass auch „Ausrichten“ auf ein Ziel endet, sobald man lenkt: gut so? | AP-73 |
| Lenken direkt nach dem Ablegen: Dreht das Schiff jetzt sofort? | AP-70 |
| Auswahl und Funk: Findet man den Funkknopf? Passt der Platz neben dem Hologramm, hoch und quer? Lässt sich alles abwählen? | AP-70, E-071 |
| Kamera frei oder am Schiff: Ist das Symbol verständlich? Welche Einstellung soll Standard sein? | AP-70, E-071 |
| Milchstraße und Sterne: Trifft es das Foto der NASA? Heller, dunkler, blauer? | AP-71 |
| Brücke: Läuft sie jetzt mit 60 Bildern? Bitte ein Messflug auf beiden iPhones | AP-72 |
| Kapseln, neu: Steigt man bequem ein, wirkt die Fahrt echt? Wird einem schlecht, wenn sich der Sitz unterwegs umdreht? Sind bis zu 77 s kurz genug? | AP-68, E-070 |
| Leiter und Aufzug: Sieht das Klettern echt aus, bei anderen und in der eigenen Sicht? Passt das Tempo (1,3 m/s bei 1 g)? Reicht der *Kestrel* die Leiter? | AP-67, E-069 |
| Tidewater, das Land im Zylinder: Stürzt es am Rand noch ab? Wirkt die Krümmung echt, läuft es flüssig, auch auf dem iPhone 14? Gefällt die Landschaft, und was fehlt (Häuser von innen, Fahrräder, Boote)? | AP-69, E-068 |
| Aufstehen im Flug: Fühlt es sich jetzt richtig an? Ist 1,5 g die passende Grenze? | AP-66, E-067 |
| Drohnen treffen wieder (seit PR #73 taten ihre Geschosse nichts). Ist das Gefecht auf „Leicht“ noch fair? | AP-65 |
| Läuft es vor den Stationen und zu Fuß flüssiger, auf dem iPhone 14 (das iPhone 15 Pro ist gemessen)? Fällt an Schiffen oder Stationen auf, dass sie unterwegs gröber werden? Sehen die weichen Schatten in den Räumen gut aus? | AP-65, E-066 |
| Tidewater von innen: Gefallen die Docks? Findet man sich zurecht? Was soll als Nächstes dazu (Werft zum Betreten, laufende Griffe)? | AP-64, E-066 |
| Tidewater von außen: Entspricht sie deiner Skizze? Gefallen Werft, Docks, Zylinder und Solarfelder? Schnellreise: Karte → Verzeichnis → „Versetzen“ | AP-63, E-066 |
| Der Mond von nahem: Wirkt er echt, hell genug? Schärfere Krater wären mit der Höhenkarte der NASA möglich, dafür müsste der Host `assets.science.nasa.gov` freigegeben werden | AP-62, E-066 |
| Schweben: Magnetschuhe aus, abstoßen, durch den Schacht. Kommt man ohne Erklärung zurecht, oder wird einem schlecht? Sind Tempo und Kraft richtig? | AP-60, E-066 |
| Schiffe als Turm: Findest du dich auf den Decks und auf der Brücke zurecht, auf der der Sitz über dir liegt? | AP-61, E-066 |
| Entern ist durch die Schwere schwerer geworden. Noch schaffbar? | AP-59, E-066 |
| Entern: Kommst du ohne Erklärung hinüber und bis zur Brücke? Fühlen sich Laufen, Zielen und Schießen auf dem Handy gut an? Sind die Besatzungen zu leicht oder zu schwer? | AP-55, E-064 |
| iPhone 14: Läuft es auf der Brücke und in der Halle jetzt flüssig? | AP-57 |
| Durchbrennen und Einbruch, neu: Wirkt es jetzt echt und flüssig, von der Kapsel, im Anzug und wenn du selbst geentert wirst? | AP-56, E-065 |
| Raketenvorrat: Reichen 18, 32 und 60 Raketen, lädt es schnell genug nach? | AP-56, E-065 |
| Gegner entern dich: Kommt es oft genug oder zu oft vor? Erkennst du die Kapsel (rosa) rechtzeitig, um die PDCs auf sie zu richten? | AP-56, E-065 |
| Menschen an Bord und auf den Stationen: Wirken sie lebendig, gehen sie dir gut aus dem Weg? | AP-55, E-064 |
| Licht an Bord: Gefallen Räume, Halle und Brücken? Zu hell, zu dunkel, zu kühl? | AP-51, E-062 |
| Schleichfahrt, neu: Versteht man ohne Erklärung, was zu tun ist und warum man entdeckt wird? Ist sie zu leicht oder zu schwer, zu kurz oder zu lang? | AP-50, E-061 |
| PDCs auf den gewählten Feind, Ausrichten auf Feinde und andere Schiffe: Geht die Auswahl gut von der Hand, auch über die Pfeile am Bildrand? Trifft man aus der Ferne zu oft oder zu selten? | AP-54, E-060 |
| Wellen mit echten Schiffen: Welche Stufe passt, wie weit kommst du? Merkt man, dass die Gegner zusammenarbeiten? Ist die Pause von 15 s lang genug? | AP-53, E-063 |
| Gefecht mit neuer Physik: Sieht man, woher Raketen kommen und wohin die PDCs schießen? Sind Raketen zu leicht oder zu schwer abzuwehren? Lohnt es sich, mit den PDCs selbst auf Schiffe zu schießen? | AP-48, E-060 |
| Gefechtsstand (Helm-Symbol): Versteht man Anzüge, Helme, Stim und Schadensbild? Gefallen die Anzüge? | AP-48 |
| Gieren weit weg von Stationen: Bleibt das Schiff jetzt gerade, auch mit der Nase schräg nach oben oder unten? | AP-52 |
| Wirft die große Station jetzt Schatten auf sich selbst, und wirken sie echt? | AP-47 |
| „Volle Auflösung“ (Einstellungen → Grafik): Sieht man einen Unterschied zu „aus“? Bleibt es flüssig, wird das Handy warm? | AP-47 |
| Explosion des eigenen Schiffs: Erscheint sie sofort und flüssig? Bleibt der Gashebel immer da, und passt es, dass man mit ihm den Assistenten beendet? | AP-45 |
| Rand der Erde bei Nacht und in der Dämmerung: Wirkt die Luft jetzt echt, hell genug, nicht zu grün? | AP-42 |
| Läuft es in der Halle ohne Ruckler, wenn Menschen ins Bild kommen? | AP-44, AP-45 |
| Andocken: Station antippen, Funk, „Andocken anfragen“, auf die Freigabe warten, hinein. Klappt es jetzt zuverlässig, auch an Carillon? Hilft die Bugkamera? Hilft der Leitstrahl zu viel, auch in der Aufgabe des Tages? | AP-43 |
| Kommen die Warnungen beim Anflug jetzt zur rechten Zeit? | AP-43 |
| Ultra auf dem Handy: Läuft es ohne Absturz? | AP-42 |
| Gefällt die Erde wieder? | AP-42 |
| Trefft ihr euch zu zweit in der Station? | AP-41 |
| Ist dir der App Store wichtig, und welche Handys sollen flüssig laufen (`docs/KONZEPT-NATIV.md`)? | – |
| Bleibt die Grafik auf „Automatisch“ jetzt auf Hoch? War das Handy vorher im Stromsparmodus? Lohnt sich Ultra? | AP-40 |
| Neue Tasten im Flug: Findet man ohne Text jeden Knopf? Gefallen Form und Farben, fühlt sich der mitfahrende Hebel richtig an? | AP-39 |
| Balken unter den Entfernungen: Sieht man ohne Zahlen, ob man näher kommt und wie schnell? Kommt „Jetzt bremsen“ zur rechten Zeit? | AP-38 |
| Karte im Flug: Hologramm gedrückt halten. Liest man ab, wer wohin fliegt? Hilft die Ebene, und welche soll Standard sein? | AP-37 |
| Erde auf Startseite und Karte: Gefällt sie? Ist die Fahrt zwischen „Umgebung“ und „Umlaufbahn“ jetzt nachvollziehbar, stimmt ihr Tempo? | AP-49 |
| Startseite: Findet man sich zurecht, stimmt die Reihenfolge? Läuft das Bild flüssig? | AP-35 |
| Mit zwei Handys ins selbe Universum, eines geht und kommt wieder: Klasse, Tank, Schäden und Ort noch da? | AP-35 |
| Raum mit einem zweiten Handy, bei dem es hing: Läuft es jetzt? Welches Gerät und welcher Browser ist es? | AP-34 |
| Gefallen die drei Brücken und die Leute darauf? Läuft es dort flüssig? Lässt es sich von innen fliegen und kämpfen? | AP-33, AP-34 |
| Neue Station, drei Schiffe, Verkehr: Fliegen sich die Schiffe verschieden genug? Ist genug los? Läuft es an Carillon flüssig? | AP-32 |
| Hängt der rechte Stick noch? Fühlt sich „Stopp“ richtig an? | AP-31 |
| Zu zweit in einem Raum fliegen und kämpfen: Läuft es flüssig, ist es verständlich, macht es Spaß? | AP-27 |
| Aufgabe des Tages: Macht sie Lust auf einen zweiten Versuch? Sollen Namen in der Bestenliste für alle sichtbar bleiben? | AP-30 |
| Einstieg: Kommt jemand Neues ohne Hilfe durch? | AP-29 |
| Gefecht: Wirken Treffer und Abschuss, läuft es dabei flüssig, stimmt der Ton? | AP-28 |
| Ruhig ablegen und andocken? Gefällt das Gas, läuft das Bild flüssig? | AP-24 |
| Welche der vier Arten, Gas zu geben, wird Standard? Bis dahin „Frei“ | AP-23 |
| Gefällt die neue Station? | AP-22 |
| Bahn heben und senken, Gegner abwehren und an Longshore andocken in einem Flug | AP-20, AP-21 |
| Cockpit: Aussehen, Aufteilung, Bedienung | AP-16 |
| Reise über Nacht: Auftrag abends annehmen, morgens nachsehen, Bericht lesen | AP-12, AP-14 |
| Zehn Ereignisse in `content/events/` durchsehen | AP-09 |
| Landekonzept lesen und fünf Fragen beantworten (`docs/KONZEPT-LANDUNG.md`) | – |
| Namen der Crew | Konzept §13 |
