# Mormorshus-portal

En mobilanpassad sida där gäster på husets wifi kan välja värmeläge, slå på och av snabbt bredband och läsa instruktioner.

Portalen pratar med Home Assistant via Supervisor och kan bara göra det som står i `content/portal.yaml` i repot. Den är ingen generell HA-proxy.

## Inställningar

- **Säsong**: `auto` (efter månad), `heat` eller `cool`. Byt här om vädret inte följer kalendern.
- **Privat husinfo**: hela infosidor som inte ska ligga publikt på GitHub. Texten är Markdown.

## Hemliga värden i infosidorna

Infosidorna kan innehålla platshållare som `{{input_text.portal_kod_kallare}}`. Portalen hämtar värdet från Home Assistant varje gång sidan visas. Skapa en hjälpare av typen Text i lösenordsläge för koder och telefonnummer, så hamnar de aldrig i git.

## Nätverk

Portalen lyssnar på port 80 på Raspberry Pi:n. Är port 80 upptagen (till exempel av NGINX-tillägget) väljer du en annan port under *Nätverk*.

En utskriftsvänlig sida med QR-kod finns på `/qr`.
