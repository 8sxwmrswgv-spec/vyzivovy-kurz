# Výživový kurz – Revolut platby

Funkčná Node.js stránka pre predaj online kurzu za 49,99 € s doživotným prístupom cez e-mailový kód.

## Čo je v projekte

- Predajná stránka s úvodnými obrázkami.
- Platba cez Revolut Merchant API – Hosted Checkout Page.
- Po potvrdenej platbe sa kupujúcemu odošle e-mail s kódom.
- Kód odomkne kurz doživotne.
- SQLite databáza `kurz.db` sa vytvorí automaticky.
- Obchodné podmienky sú šablóna a treba doplniť tvoje údaje.

## Spustenie na počítači

1. Nainštaluj Node.js LTS.
2. Rozbaľ ZIP a otvor priečinok projektu v termináli.
3. Spusti:

```bash
npm install
cp .env.example .env
npm run dev
```

4. Otvor stránku:

```text
http://localhost:3000
```

## Nastavenie Revolut platieb

Potrebuješ Revolut Business účet s aktivovaným Merchant API.

V `.env` nastav:

```env
REVOLUT_ENV=sandbox
REVOLUT_SECRET_KEY=sem_vloz_revolut_merchant_secret_key
REVOLUT_API_VERSION=2025-12-04
BASE_URL=https://tvoja-domena.sk
```

Pre ostré platby nastav:

```env
REVOLUT_ENV=production
```

Webhook URL v Revolut Business nastav na:

```text
https://tvoja-domena.sk/api/revolut-webhook
```

Zapni udalosti najmä:

```text
ORDER_COMPLETED
ORDER_AUTHORISED
```

## Nastavenie e-mailu

Príklad pre Gmail:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=tvoj-email@gmail.com
SMTP_PASS=heslo-aplikacie
MAIL_FROM="Výživový kurz <tvoj-email@gmail.com>"
```

Pri Gmaile použi heslo aplikácie, nie bežné heslo.

## Kde stránku zverejniť a zdieľať

Toto nie je len statická stránka, má backend, databázu, webhook a posielanie e-mailov. Preto ju nedávaj iba na obyčajný statický hosting.

Najjednoduchšie možnosti:

### Render.com

1. Vytvor GitHub repozitár a nahraj tam celý projekt.
2. Na Render.com vytvor `Web Service`.
3. Build command:

```bash
npm install
```

4. Start command:

```bash
npm start
```

5. Do Environment Variables skopíruj hodnoty z `.env`.
6. Render ti dá verejný link, napríklad:

```text
https://tvoj-kurz.onrender.com
```

Ten link môžeš zdieľať na Instagrame, TikToku, Facebooku, v bio, e-mailoch alebo reklamách.

### Railway.app

Podobné ako Render. Výhoda je jednoduché nasadenie Node.js projektu a environment variables.

### Vlastná doména

Keď chceš profesionálny link, kúp doménu, napríklad:

```text
mojvyzivovykurz.sk
```

Potom ju pripoj na Render alebo Railway podľa ich DNS návodu.

## Dôležité právne poznámky

- Doplň skutočné údaje predávajúceho v obchodných podmienkach.
- Pri digitálnom obsahu musí zákazník jasne súhlasiť so začatím dodania pred uplynutím lehoty na odstúpenie.
- Ak predávaš ako podnikateľ spotrebiteľom v EÚ, daj podmienky skontrolovať právnikovi.

## Súbory

```text
public/index.html       hlavná stránka
public/kurz.html        odomknutie a obsah kurzu
public/podmienky.html   obchodné podmienky
server/server.js        backend, platby, webhook, e-maily
.env.example            vzor konfigurácie
```
