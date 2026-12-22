# Bewall — planner

Dit is enkel de **planner** van Bewall (een groepsapp voor wallsits op willekeurige momenten).
De app zelf staat in een aparte, privé repo; deze repo wordt daaruit gegenereerd
(`tools/export-planner.sh`). Pas hier dus niets rechtstreeks aan.

Elke 5 minuten draait `worker/tick.js` via GitHub Actions en doet één ronde:

1. groepen waarvan het willekeurige tijdstip voorbij is: bewall afvuren en een pushmelding sturen;
2. test-bewalls die de beheerder in de app startte: de melding nasturen;
3. nieuwe live lobby's: de andere leden verwittigen;
4. afgelopen bewalls afsluiten en de groepsbonus geven als iedereen meedeed (in elk klassement waar
   die leden in staan: punten tellen in al je groepen).

`public/shared/` bevat de gedeelde logica (planning, punten, oefeningen), dezelfde bestanden als in de app.

## Instellen

De workflow heeft één geheim nodig: `FIREBASE_SERVICE_ACCOUNT`, de volledige JSON-sleutel van een
Firebase-serviceaccount (Firebase Console → Projectinstellingen → Serviceaccounts → Nieuwe privésleutel).

```bash
gh secret set FIREBASE_SERVICE_ACCOUNT --repo RienGenie/bewall-planner < sleutel.json
```

In PowerShell:

```powershell
Get-Content sleutel.json -Raw | gh secret set FIREBASE_SERVICE_ACCOUNT --repo RienGenie/bewall-planner
```

(niet met `-f`: dat is voor `.env`-bestanden). Daarna kan je een ronde met de hand starten via
**Actions → tick → Run workflow**. Zonder geheim slaat de planner elke ronde over ("ronde overgeslagen").
