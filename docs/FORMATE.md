# Datenformate

## SGEPH – Tschebyschow-Ephemeriden (Version 1)

Binärformat, **Little Endian**, alle Gleitkommazahlen IEEE-754 `float64`, alle Ganzzahlen `uint32`.

```
Header
  char[8]   magic       = "SGEPH\0\0\0"
  uint32    version     = 1
  uint32    body_count

Pro Körper (body_count Mal)
  uint32    body_id       (NAIF-ID, z. B. 4 = Mars-Baryzentrum, 399 = Erde)
  uint32    center_id     (NAIF-ID des Bezugszentrums, z. B. 10 = Sonne)
  uint32    degree        (Polynomgrad n, n+1 Koeffizienten je Achse)
  uint32    segment_count
  Pro Segment (segment_count Mal)
    float64 t0, t1        (TDB-Sekunden seit J2000, t0 < t1)
    float64 cx[n+1], cy[n+1], cz[n+1]   (Position in Metern)
```

- Segmente eines Körpers sind lückenlos und aufsteigend sortiert (`t1` eines Segments = `t0` des nächsten).
- Normierte Zeit im Segment: `τ = 2·(t − t0)/(t1 − t0) − 1`, Position `x(t) = Σ cx[k]·T_k(τ)`.
- Geschwindigkeit wird analytisch aus der Ableitung der Reihe berechnet.
- Bezugsrahmen: ICRF/J2000 äquatorial. Das Zentrum steht pro Körper im Header, damit Monde relativ zu ihrem Planeten gespeichert werden können.

Leser und Schreiber: `core/src/chebyshev.rs` (`sim::chebyshev::ChebyshevFile`). Erzeugung aus SPICE: `tools/build_ephemeris.py`.

## Golden-CSV (Horizons)

`tests/golden/horizons_planets.csv`, erzeugt mit `tools/fetch_horizons.py`:

```
naif_id,jd_tdb,x_km,y_km,z_km,vx_kms,vy_kms,vz_kms
```

Heliozentrisch (Sonnenmittelpunkt, `500@10`), ICRF-äquatorial, Einheiten km und km/s.

`tests/golden/horizons_moon.csv` (seit AP-12a), gleiches Format und gleiches Werkzeug (`--only moon`): Mond (`301`) relativ zum Erdmittelpunkt (`500@399`), ICRF-äquatorial, geometrisch, 2024–2034 im Schritt 61 h (1.438 Zeilen). Der Schritt ist kein Vielfaches des Monats, so decken die Zeilen alle Phasen der Mondbahn ab.
