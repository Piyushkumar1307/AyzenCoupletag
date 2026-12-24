# Ayzen Letters • Couple edition
Prototype for two partners. This replaces both the older website and firmware together.
The browser is the bridge. Each partner can post from the website without a tag.
Each receiving tag needs its own nearby Bluetooth-capable browser, a foreground tab,
Internet for remote mail and an active connection. No automatic delivery to a sleeping
phone, no direct Wi-Fi and no push notifications. Only the newest received letter, hug or kiss
syncs to the OLED. The web view lists up to 100 entries. Older entries stay in storage
until the pair is erased. Letters are printable ASCII, including Roman Hindi.

## Mac demo
Install Node.js 24. In Terminal type cd followed by a space, drag the extracted
AyzenLetters project folder into Terminal and press Return. Run:

    npm run demo

Open http://127.0.0.1:3000 in two fresh Chrome tabs on this Mac. The demo only
listens on this computer. For separate phones, use the hosted setup below.

1. Each person enters their own name (up to 10 printable ASCII characters) and
   selects **Get my code**. Exchange names and the eight-character codes privately.
2. Each enters the other person's name and code, then selects **Pair up**.
   Both must confirm. Codes expire in 24 hours and are retired on pairing.
   While waiting, **Change partner** cancels your pending request.
3. Each person should save their own **private access key** before closing their
   tab or selecting **Lock**. Refreshing keeps the session in that tab. To return,
   use **Already paired? Open mailbox** with the private key. Old mailbox keys
   still work. Never share your private key with your partner.
4. Tap **Send hug** or **Send kiss** for immediate delivery to the mailbox.
   This leaves any draft and its schedule intact. The visible tab checks for
   updates every three seconds. Switch tabs to see the other person's view.

Set names, dates and time zones in the mailbox settings.
Scheduled mail uses the sender browser's local time. Dates use each recipient's zone.
This demo uses local demo.sqlite only. Keep it private and never deploy demo mode.
Run node smoke.mjs in a second terminal for a disposable two-partner test.

## Tag
Open AyzenLetters/AyzenLetters.ino inside the project in Arduino IDE. Select ESP32C3
Dev Module, USB CDC On Boot enabled. Install NimBLE-Arduino 2.x, ArduinoJson 7,
U8g2 and the Espressif ESP32 boards package. With USB unplugged, connect the
SSD1306 128x64 I2C 3.3V module's GND to GND and VDD to 3V3.

| Wiring | SDA | SCL / SCK |
| --- | --- | --- |
| First setup | GPIO 6 | GPIO 7 |
| Second setup | GPIO 4 | GPIO 5 |

Upload the same sketch to both boards. At startup it checks addresses 0x3C and
0x3D on GPIO 6/7 first, then on 4/5. It uses the first response. Open Serial
Monitor at 115200 baud and reset the board to see the detected pins and address.
BLE Advertising: SUCCESS indicates advertising started. OLED must work to pair.
If OLED missing appears, check the supply and wiring before pairing.
Open the receiver mailbox in Chrome on Mac or Android. Allow Bluetooth. Connect
InfoTag, select Ayzen-InfoTag and enter the six digits displayed on the tag.
This Bluetooth PIN is separate from the partner code. Upload the updated sketch
to see the hug and kiss animations. Older firmware shows the text of each gesture.
If two units are nearby, connect one at a time. Sync now retries. Unplug and
restart to verify the last letter. Dates are snapshots until next sync. Quiet skips
the intro and typing. Set both time zones in the shared settings. Use ordinary
ASCII for names. New app replaces old battery/weather screens with couples pages.

## Long distance with Neon Postgres
1. Create a dedicated database in Neon. Get its pooled connection string from
   Connect. Keep TLS settings and credentials in the Node host's secret manager.
2. Deploy the project folder as a Node 24 web service with HTTPS. Build with
   npm install and run npm start. Set DATABASE_URL to that Neon connection string.
   Generate a random CREATE_KEY with openssl rand -hex 32 and set it as another
   server environment variable. Never include either secret in the tag or public files.
   The server creates tables on startup. Use a dedicated database role. PORT defaults
   to 3000. A static-only host cannot run the API.
3. The seller opens **Seller setup** on the hosted URL, enters CREATE_KEY privately
   and creates two setup keys. Give each person their own key by a private channel.
   Each enters their name and setup key, then exchanges pairing codes as above.
   Only the two keys issued together can pair. The setup key remains that person's
   private access key. Never share CREATE_KEY. Lost access keys cannot be recovered.
   Local demo data does not migrate. No Neon account or live hosting is bundled.

## Before selling
This is a prototype. Test physical pairing, power cycles, dropped connections,
multi-tag isolation, OLED burn-in, flash wear, long messages and real Neon delivery.
Keys are bearer credentials. Database contains plaintext letters; no end-to-end
encryption. Both partners can edit settings and delete the entire mailbox. Device
codes discourage accidental sync only; BLE transport is not authenticated or
encrypted by this sketch. Flash stores the last letter in plaintext. Never use
sensitive data in tests. Clear tag separately before deleting mailbox or transferring
a device. Cloud erase does not wipe disconnected hardware or provider backups.
Before a consumer pilot add authenticated BLE bonding, key recovery/revocation,
server-side abuse protection and quotas, protected storage and a retention policy.
Review consent, access controls and secure deletion. Refresh in the foreground
polls Neon even when idle, so measure costs and latency. Test on actual customer
browsers. Do not promise iPhone Safari BLE support or always-on delivery.
