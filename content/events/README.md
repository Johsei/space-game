# Ereignisse

Eine Datei je Ereignis. Der Kern liest sie beim Bauen ein (`core/src/game/content.rs`), eine neue Datei muss dort in `FILES` stehen. Format: eine Teilmenge von TOML. Die Texte sind Entwürfe, bis Jojo sie durchgesehen hat (AP-09).

| Feld | Bedeutung |
|---|---|
| `title`, `text` | Überschrift und Lage. Leerzeile = Absatz. |
| `category` | `systems` (Schiff), `find` (Fund), `radio` (Funk), `people` (Menschen), `contact` (fremde Schiffe). Danach richten sich die Dauerbefehle. |
| `from` | Woher die Nachricht kommt: `ship`, `origin`, `destination` oder ein Ort (`hochwacht` …). Der Kern rechnet die Lichtlaufzeit dazu. |
| `needs` | `any`, `passengers` oder `cargo` |
| `window_h` | Bedenkzeit in Stunden |
| `default` | Nummer der sicheren Option (ab 0). Sie gilt ohne Antwort. |
| `bold` | Nummer der Option für den Dauerbefehl „Zugreifen“ |
| `[[option]]` | `label`, dazu sofortige Kosten: `credits`, `reaction_mass_t`, `strain_pilot`, `strain_engineer`, `strain_medic`, `strain_all` (g-Stunden, negativ = Erholung) |
| `delay_h` | Wann die Folge bekannt wird (Stunden nach der Entscheidung, spätestens bei Ankunft) |
| `[[option.outcome]]` | Folge mit `weight` (Gewicht), `text` und Wirkungen wie oben. `credits` darf eine Spanne sein: `[500, 3000]` |

Die Designregeln prüft `cargo run --release -p lab -- lint` (läuft in der CI): mindestens zwei echte Optionen, harmloser Standard, Bedenkzeit in Stunden, kein Zwang im Text.
