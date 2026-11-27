# Mormorshus-portal

En mobilanpassad sida för gäster i fritidshuset. Den visar tre flikar:

- **Värme:** fyra lägen (Av, Svalare, Normalt, Varmare) som ställer in värmepump, golvvärme och kök på en gång. Kyla på sommaren, värme resten av året. Varje enhet under "Just nu", även elementet i sovrummet, kan också slås på och av för sig.
- **Bredband:** slå på och av snabbt bredband (Bjäre Fibersurf Säsong) och se hur många dagar som är kvar.
- **Info:** instruktioner för diskmaskin, tvättmaskin, cyklar och annat.

Portalen körs som ett Home Assistant-tillägg på Raspberry Pi:n och nås bara från husets wifi. Den kan bara göra det som står i [content/portal.yaml](content/portal.yaml). Den släpper inte igenom några andra anrop till Home Assistant.

## Utveckla

```bash
npm install
```

```bash
npm run dev
```

Öppna http://localhost:5173. Utan `.env` körs portalen mot låtsas-HA. Om du vill köra mot riktiga HA kopierar du `.env.example` till `.env` och fyller i `HA_URL` och en långlivad token.

```bash
npm test && npm run typecheck
```

## Ändra innehåll

| Vad | Var |
|---|---|
| Entity-ID:n, värmelägen, sensorer, bredband | `content/portal.yaml` |
| Infosidor | `content/info/*.md` (bilder i `content/info/img/`, länka som `/info-img/bild.jpg`) |
| Koder, telefonnummer och annat som inte ska ligga i git | Platshållare i Markdown, värdet i HA (se nedan) |
| Tvinga värme/kyla | Tilläggets inställningar i HA, *Säsong* |

### Platshållare

Skriv ett entity-ID inom dubbla klamrar var som helst i en infosida:

```markdown
Koden till nyckelskåpet är **{{input_text.portal_kod_kallare}}**.
Ring [{{input_text.portal_telefon}}](tel:{{input_text.portal_telefon}}).
Havet är {{sensor.badtemperatur_hamnen}} i dag.
```

Portalen läser värdet från Home Assistant varje gång sidan visas. Saknas entityn, eller är den otillgänglig, visas "saknas" på sidan.

För hemliga värden skapar du en hjälpare av typen **Text** i HA (Inställningar → Enheter och tjänster → Hjälpare). Sätt läget till *Lösenord* så döljs värdet i HA:s gränssnitt. Ändrar du värdet syns det direkt i portalen, utan någon ny version.

Allt du skriver som platshållare visas för alla på husets wifi. Använd bara entities som är okej att visa för gäster. Repot avgör vilka entities som läses; gästerna kan inte välja några andra.

Används i dag:

| Entity | Sida |
|---|---|
| `input_text.portal_telefon` | Välkommen |
| `input_text.portal_kod_kallare` | Källaren |

## Släppa en ny version

```bash
npm run release -- "Ny infosida om bastun"
```

Committa och pusha till `main`. GitHub Actions bygger en arm64-image till `ghcr.io/digitalthjarta/aarch64-mormorshus-portal` och skapar en release. Home Assistant hämtar uppdateringen själv om *Automatisk uppdatering* är på. Annars väljer du Tilläggsbutik → ⋮ → *Sök efter uppdateringar*.

Ändringar som inte höjer versionen körs bara i CI och driftsätts inte.

## Första installationen

### GitHub
1. Skapa det publika repot `digitalthjarta/mormorshus-portal` och pusha.
2. Efter första bygget: gå till paketet `aarch64-mormorshus-portal` under GitHub → Packages och sätt synligheten till **Public**. Annars kan Home Assistant inte hämta imagen.

### Home Assistant
1. Inställningar → Tillägg → Tilläggsbutik → ⋮ → **Arkiv** → lägg till `https://github.com/digitalthjarta/mormorshus-portal`.
2. Installera **Mormorshus-portal**, slå på *Starta vid uppstart*, *Watchdog* och *Automatisk uppdatering*, och starta tillägget.
3. Byt entity-ID:n i `content/portal.yaml` till dina riktiga och släpp en ny version.

Tillägget lyssnar på port 80. Kolla att inget annat tillägg (till exempel NGINX) redan använder den.

### UniFi
1. **Fast IP** för Raspberry Pi:n (DHCP-reservation).
2. **Lokal DNS-post:** `portal.mormorshus` → Pi:ns IP (Settings → Policy Engine → DNS Records, eller motsvarande i din version).
3. **Gäst-wifi, brandväggsregel:** Policy Engine → Create Policy:
   - Source: zon *Hotspot*, nätet *mh-guest*, port *Any*.
   - Action: *Allow*, med *Auto Allow Return Traffic* ibockad.
   - Destination: zon *Internal*, IP `192.168.40.14`, port *80* (HTTP), protokoll *TCP*.
   - **Connection State: *All*.** Står den på *Return Traffic* släpps nya anslutningar aldrig igenom.

   Allt annat från gästnätet till det interna nätet blockeras som förut. Port 8123 (Home Assistant) ska fortsatt vara stängd för gäster. Gästklienterna måste använda gatewayen som DNS.
4. **Gäst-wifi, hotspot-spärren:** under Hotspot Manager → Settings → *Post-Authorization Restrictions*, ta bort `192.168.0.0/16`. Spärren stoppar trafiken redan i accesspunkterna, före brandväggen, så att inget syns i Insights. Den gäller även när landningssidan är avstängd. Det är säkert att ta bort den, eftersom zonbrandväggen ändå blockerar allt utom regeln ovan.
5. Skriv ut QR-koden från `http://portal.mormorshus/qr` och sätt upp den i huset. `.mormorshus` är ingen riktig toppdomän, så en mobil kan tolka adressen som en sökning om man skriver in den utan `http://`.

### Testa
- Privat wifi: `http://portal.mormorshus` fungerar.
- Gäst-wifi: portalen fungerar, men `http://<pi-ip>:8123` gör det inte.
- Mobildata: portalen nås inte.
