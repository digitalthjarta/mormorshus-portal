# Mormorshus-portal

En mobilanpassad sida där gäster på husets wifi kan välja värmeläge, slå på och av snabbt bredband och läsa instruktioner.

Portalen pratar med Home Assistant via Supervisor och kan bara göra det som står i `content/portal.yaml` i repot. Den är ingen generell HA-proxy.

## Inställningar

- **Säsong**: `auto` (efter månad), `heat` eller `cool`. Byt här om vädret inte följer kalendern.
- **Privat husinfo**: extra infosidor som inte ska ligga publikt på GitHub, till exempel kod till nyckelskåpet. Texten är Markdown.

## Nätverk

Portalen lyssnar på port 80 på Raspberry Pi:n. Är port 80 upptagen (till exempel av NGINX-tillägget) väljer du en annan port under *Nätverk*.

En utskriftsvänlig sida med QR-kod finns på `/qr`.
