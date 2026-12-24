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

Open http://127.0.0.1:3000 in Chrome. To try both sides on this Mac, use
a normal window for the first person and an incognito window for the second.
The local demo link only works on this Mac. For separate phones, use HTTPS
and the hosted setup below.

1. Enter a name or nickname (up to 10 printable ASCII characters). Select
   **Create invite** and share the link privately. Anyone who has it can join
   until it is used or 24 hours pass. **Start over** cancels the link.
2. Your partner opens the link, enters their name and taps **Join mailbox**.
   Alternatively, they can use **I have an invite code** with the ten-character
   code. Both browsers automatically show the shared mailbox.
3. Tap **Send a hug**, **Send a kiss** or **Write a letter**. Scheduling appears
   under **Send later** in the letter editor. Close the editor to keep the draft
   until you refresh the page. Open **InfoTag** to connect the optional display.
4. Each browser remembers one person with an HTTP-only cookie for up to a year.
   Use a private device. Save your own backup under **Settings → Backup & sign out**
   before signing out, switching devices or clearing cookies. Use **Restore my
   mailbox** with that backup or an existing paired account's private access key.
   Old unused setup keys and pending two-way requests need a new invitation.

The active tab checks for messages every three seconds. Each partner's clock uses
their browser's time zone at setup. Edit names, dates and time zones in Settings.
Scheduled mail uses the sender browser's local time. Dates use each recipient's zone.
The demo uses local demo.sqlite only. Keep it private and never deploy demo mode.
Run node smoke.mjs in a second terminal for a disposable two-partner test.

For an interactive preview with sample messages, run this in another terminal
and open http://127.0.0.1:3002/sample on this Mac.

    PORT=3002 node server.mjs --demo --sample

This uses a separate in-memory database. Restarting the sample resets its contents.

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
Upload the updated sketch to enable the OLED QR. In Chrome on Mac or Android,
open the receiver mailbox, tap **InfoTag → Scan & connect** and choose
**Ayzen-InfoTag** from the Bluetooth chooser. The OLED displays a QR and six digits
while it waits for the first sync. Allow camera access and center the QR in view.
The scanner reads only the current tag PIN, separate from the partner invite.
It runs locally using jsQR 1.4.0 (Apache 2.0, bundled in public/jsqr.js).
Use **Enter PIN instead** with older firmware or if scanning is difficult.
Camera and Bluetooth access require HTTPS or localhost.
If two units are nearby, connect one at a time. Sync now retries. Unplug and
restart to verify the last letter. Dates are snapshots until next sync. Quiet skips
the intro and typing. Set both time zones in the shared settings. Use ordinary
ASCII for names. New app replaces old battery/weather screens with couples pages.

## Long distance with Neon Postgres
1. Create a dedicated database in Neon. Get its pooled connection string from
   Connect. Keep TLS settings and credentials in the Node host's secret manager.
2. Deploy the project folder as a Node 24 web service with HTTPS. Build with
   npm install and run npm start. Set DATABASE_URL to that Neon connection string.
   Keep the connection string out of the tag, repository and public files.
   The server creates tables on startup. Use a dedicated database role. PORT defaults
   to 3000. A static-only host cannot run the API.
3. Anyone visiting the hosted URL can create a new invite. The previous seller
   workflow and CREATE_KEY check have been removed. Treat invite links as private.
   Only share them with your intended partner. Local demo data stays on this Mac.
   Existing paired accounts retain their letters.

## Before selling
This is a prototype. Test physical pairing, power cycles, dropped connections,
multi-tag isolation, OLED burn-in, flash wear, long messages and real Neon delivery.
Backup keys and session cookies grant mailbox access. Letters are stored in
plaintext and lack end-to-end encryption. Both partners can edit settings and delete the entire mailbox. Device
codes discourage accidental sync only. BLE transport is not authenticated or
encrypted by this sketch. Flash stores the last letter in plaintext. Never use
sensitive data in tests. Clear tag separately before deleting mailbox or transferring
a device. Cloud erase does not wipe disconnected hardware or provider backups.
Before a consumer pilot add authenticated BLE bonding, key recovery/revocation,
server-side abuse protection and quotas, protected storage and a retention policy.
Review consent, access controls and secure deletion. Refresh in the foreground
polls Neon even when idle, so measure costs and latency. Test on actual customer
browsers. Do not promise iPhone Safari BLE support or always-on delivery.
