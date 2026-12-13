# AMC Frontend (`janine65/amcfrontend`)

Angular-Frontend der internen Vereinsverwaltung des Auto-Moto-Club Swissair. Ausgeliefert über unprivilegiertes NGINX (läuft als Non-Root, UID 101).

## Stack

- Angular 22.3.2 (PrimeNG, Tailwind), production build with Node 26.14.0 LTS and pnpm 12.26.0
- `nginxinc/nginx-unprivileged` (Alpine), Port **4200**
- Integrierter Reverse-Proxy: `/amcbackend/` → Backend-Service `amcbackend:3001`

## Tags

| Tag | Bedeutung |
|---|---|
| `latest` | aktueller Build von `main` |
| `x.y.z` | Release-Version (entspricht `package.json`) |

## Verwendung

Das Frontend erwartet das Backend im selben Docker-Netzwerk unter dem Hostnamen `amcbackend`:

```yaml
services:
  amcbackend:
    image: janine65/amcbackend:latest
    env_file: .env-prod
    ports:
      - "3001:3001"

  amcfrontend:
    image: janine65/amcfrontend:latest
    depends_on:
      - amcbackend
    ports:
      - "4200:4200"
```

Danach: `http://localhost:4200`

Standalone (ohne Backend-Proxy-Funktion nur eingeschränkt nutzbar):

```bash
docker run -d -p 4200:4200 janine65/amcfrontend:latest
```

## Details

- **Healthcheck** integriert (`wget` auf `http://127.0.0.1:4200/`, alle 30 s).
- NGINX cached Backend-Antworten nicht (`Cache-Control: no-store`) – wichtig hinter Synology-Reverse-Proxy.
- SPA-Routing: unbekannte Pfade werden auf `index.html` umgeschrieben.
- Der Produktions-Build lädt das Stylesheet direkt; Critical-CSS-Inlining ist deaktiviert, damit die Content-Security-Policy kein benötigtes Inline-Skript blockiert.
- „Anzeigen“ öffnet PDF-Anhänge direkt in einem neuen Browser-Tab, ohne zusätzlichen Vorschau-Dialog. Der Tab wird beim Klick geöffnet und nach dem authentifizierten Abruf auf das Blob-PDF umgeleitet. Popups müssen für die Seite erlaubt sein; Ladefehler werden gemeldet und der leere Tab geschlossen. Die CSP erlaubt `connect-src 'self' blob:`; `object-src 'none'` bleibt bestehen.
- Backend-Auflösung erfolgt pro Request über Docker-DNS; das Frontend startet auch, wenn das Backend noch nicht läuft.

## Zusammenspiel

Backend-Image: [`janine65/amcbackend`](https://hub.docker.com/r/janine65/amcbackend)

## Getrennte Datenbankmigration im Mac-Testbetrieb

Die lokale, nicht versionierte `docker-compose-test.yml` startet das Backend
ohne automatische Migration. Der Dienst `amc-migration` verwendet dasselbe
Image, aber ausschliesslich eine eigene Env-Datei mit den Zugangsdaten des
Datenbank-Owners. Er ist nur über das Compose-Profil `migration` aktiv.
Die Synology-Produktionskonfiguration und der Standardstart des Images sind
dadurch unverändert.

1. Backup der Testdatenbank erstellen und sicherstellen, dass keine andere
   Anwendung während der Migration darauf schreibt.
2. Die separate Migrationskonfiguration vorbereiten:

   ```bash
   cp ../amc-backend-py/.env.migration.test.example ../amc-backend-py/.env.migration.test
   chmod 600 ../amc-backend-py/.env.migration.test
   ```

   Die Platzhalter in der neuen Datei durch die Verbindung zur
   **Testdatenbank** und zum berechtigten Owner ersetzen. Zugangsdaten nicht in
   Befehle, Git oder die Backend-Env-Datei schreiben.
3. Das Backend-Image bauen und die Migration einmalig ausführen:

   ```bash
   docker compose -f docker-compose-test.yml build amcbackend
   docker compose -f docker-compose-test.yml --profile migration run --rm --no-deps amc-migration
   ```

4. Nach erfolgreicher Migration das aktuelle
   `../amc-backend-py/scripts/grant_database_roles.sql` als berechtigter Owner
   auf derselben Testdatenbank ausführen. Erst nach Erfolg Backend und
   Frontends mit `docker compose -f docker-compose-test.yml up -d` starten.
   Bei einem Fehler nicht fortfahren.

`../amc-backend-py/.env.test` bleibt die getrennte Laufzeitkonfiguration. Für
den Dual-Modus muss dort die Admin-Verbindung `amc_admin` verwenden und
`HOMEPAGE_DATABASE_URL` die Rolle `amc_homepage` und `DATABASE_ROLE_MODE=dual`
gesetzt sein. `pnpm docker:dev:run` startet
die Dienste ebenfalls **ohne** Migration oder Rechtevergabe: Diese Schritte
müssen vorher abgeschlossen sein. Ein direkter `docker compose up` erzwingt
die Reihenfolge nicht; sie liegt bei diesem manuellen Ablauf beim Ausführenden.

## Privater Statistik-Schlüssel

Die Compose-Dateien enthalten keinen `ANALYTICS_SECRET`-Wert mehr.
Die Homepage lädt ausschließlich diesen Schlüssel aus einer separaten Datei:

| Compose-Datei | Private Datei neben der Compose-Datei | Backend-Konfiguration |
|---|---|---|
| `docker-compose.yml` | `.env.analytics.prod` | `../amc-backend-py/.env.prod` |
| `docker-compose-test.yml` | `.env.analytics.test` | `../amc-backend-py/.env.test` |

Die private Datei enthält genau eine Variable:

```dotenv
ANALYTICS_SECRET=HIER_DEN_PRIVATEN_SCHLUESSEL_EINTRAGEN
```

Der Wert muss mit `ANALYTICS_SECRET` in der jeweiligen Backend-Konfiguration
übereinstimmen. Die Backend-Env-Datei nicht komplett an die Homepage weitergeben:
Sie enthält weitere Zugangsdaten, die die Homepage nicht benötigt.

Beide privaten Dateien werden durch die bestehenden `.env*`-Regeln von Git
und vom Docker-Build ausgeschlossen. Die Dateien auf der Synology separat
bereitstellen, im Ordner der dort verwendeten Compose-Datei, und nur für den
ausführenden Benutzer lesbar machen. Die vorhandenen Build-/Compose-Befehle
bleiben unverändert.

Bereits in Git veröffentlichte Schlüssel gelten als offengelegt: einen neuen
Schlüssel erzeugen, in beiden zugehörigen Env-Dateien ersetzen und Backend
sowie Homepage neu erstellen. Das Entfernen aus der aktuellen Compose-Datei
entfernt den alten Wert nicht aus der Git-Historie.
