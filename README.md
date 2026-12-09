# Creative Snow by Cowbay — Vehicle Checklist

A mobile app for pre-season and pre-trip vehicle and equipment inspections. Drivers fill out the checklist on their phone and attach photos. When they submit, a **PDF inspection report** is created and emailed to the office.

It's a web app hosted on GitHub Pages, so there's nothing to download from an app store.

**Live at:** https://andrewmakosky.github.io/

## How it works for drivers

Opening the app first asks **"Is this for a Snow Inspection or a General Vehicle Inspection?"** Each one has its own checklist (`checklist` and `generalChecklist` in `config.js`) and its own policy text (`policy` and `generalPolicy`). The chosen type shows at the top of the form, and **Change** goes back to the choice. Answers aren't lost by changing. The report title, the email subject (e.g. "… general vehicle inspection …") and the PDF file name say which type it was. **Sent reports** keeps the two types apart (see below). Reports from before this change count as snow inspections.

Each checklist section opens and closes by tapping its heading. The heading shows how many of its items are done, with a green ✓ once they all are. Sections start closed, so the form opens as a short list of sections. If Submit finds something missed, that section opens to it, and the heading of any section with a missed item turns red until it's filled in.

The CB (Cow Bay) logo shows at the top while picking the inspection type and on general inspections. Snow inspections show the Creative Snow logo. On Sent reports, the logo follows the Snow / General switch. In `config.js`, a type's `logo` and `logoAlt` in `inspectionTypes` set this. The CB logo is the default for anything without its own.

A **General Vehicle Inspection** starts with **1. Vehicle information** instead of the Vehicle & operators card. It has these boxes: date (starts at today), work order #, customer, company, driver, driver phone, unit #, license plate, VIN, year / make / model, engine make, engine serial #, transmission serial #, mileage and engine hours. Each box must be filled in, or marked with its **N/A** button (the date just needs a date). Each box also has a 📷 button, for a photo of the VIN plate for example. On the report, these details go at the top, with their photos, and the time the report was sent is labelled **Submitted**. The company, unit #, year / make / model, driver and mileage are what the report lists, email subject and Excel report show.

**2. Vehicle condition** mixes notes boxes (exterior, interior, existing damage, tires, battery condition, battery voltage) with **Yes / No / N/A** checks (lights, wipers / washers, mirrors, horns, backup alarm, safety equipment, seat belt, fire extinguisher, safety decal). A notes box must be filled in or marked N/A. A **No** needs a short note saying what's wrong, and counts as a problem, like a Fail: it's listed under **Problems found** and in the failed-item count. **Vehicle condition photos** at the end is just a place for extra photos. On the report, each note is printed under its item.

**3. Fluids & levels** has **Pass / Fail / N/A** checks, like the snow checklist (a Fail needs a note). They cover engine oil, coolant, DEF, fuel, hydraulic oil, power steering fluid, differential oil, transfer case oil, brake fluid, windshield washer fluid, air dryer purge and air tanks drained. A **Leaks noted** notes box comes last.

**4. Safety inspection** has **Yes / No / N/A** checks for warning lights, brakes, suspension, steering, driveline, PTO / hydraulics, seat belts, fire extinguisher and safety decal. It also has an **Active fault codes** box and an **Air pressure (PSI)** box, each filled in or marked N/A. For the four warning-light questions (check engine, warning lights, ABS, DEF), **Yes** is the problem answer, because the light is on. It needs a note and counts as a failed item, and **No** is the good answer. Buttons and report pills are colored by meaning: green for the good answer, red for the problem one.

In `config.js`, an item's `input` makes it a fill-in box instead of a check (`"text"`, `"caps"`, `"number"`, `"phone"`, `"date"`, `"notes"`, or `"photos"` for a photos-only area), and a section's `answers: "Yes/No"` gives its checks Yes / No / N/A buttons. An item's `problem: "Yes"` makes Yes its problem answer. `info: true` makes a whole section of fill-in boxes that go at the top of the report, and each box's `role` says which of the listed details it is.

1. They enter the **company**, the **operators for this vehicle** with a 📷 photo of each operator's driver's license (**+ Add another operator** for more), the vehicle type (tap **Truck** or **Machine**, then pick from the list; **Other** asks what kind), the unit #, a 📷 **vehicle photo**, the odometer, and site/route.
2. They mark each item **Pass / Fail / N/A**. A **Fail** requires a short note.
3. The 📷 button on any item adds photos (camera or photo library). There's also a photo button under **Other notes / damage**.
4. They answer "Safe to operate?", read the Cow Bay policy, enter the **name of the inspector** (remembered for next time), confirm the inspection, and tap **Submit report**.

Under **Also send to (optional)** they can add up to 3 one-time email addresses. The office still gets every report. Extra contacts get their own copy, and the office copy lists who else it went to. This needs the latest `email-sender.gs` deployed; with an older one, the app says the extra contacts were not sent the report.

Progress and photos are saved on the phone as they go, so closing the app doesn't lose anything.

### The PDF report

- A status badge: **ALL PASS**, **N FAILED ITEMS** or **OUT OF SERVICE**
- Company, vehicle, operators, inspector, date, odometer and site details, plus the vehicle photo
- A red **Problems found** box listing every failed item with its note
- The full checklist with Pass/Fail/N/A (Yes/No/N/A where a section uses it) for every item, any notes typed in, and photos under the item they belong to
- An **Operators & licenses** section with each operator's license photo
- Notes, the Cow Bay policy text, and the inspector's certification

The email subject shows the same status, e.g. `[1 FAILED ITEM] Unit P-12 inspection - <inspector> - 10/12/2026`.

### Notes typed in Spanish

Drivers can type notes in Spanish, or any other language. This covers failed-item notes, notes boxes (like **Leaks noted**) and **Notes** at the bottom. When the driver taps **Submit report**, the button shows **Translating notes…** while the Google email sender translates them. The PDF, the email and the Excel report then show the notes in English. In the PDF and the email, the driver's own words follow as **Translated from: …** (on a smaller grey line in the PDF). Notes already in English stay as typed, with no extra line. The checklist itself is always in English.

- Translation needs email sender version 7 or later (see [Updating the email sender](#updating-the-email-sender)). With an older one, notes go in as typed.
- It also needs signal when the driver taps Submit. With no signal, or if Google doesn't answer within 15 seconds, the report goes ahead with the notes as typed.
- The saved form keeps what the driver typed, so **Edit** shows their own words, and submitting the edit translates again.
- Names, numbers and the other boxes are never translated.

## Save for later

**Save for later** (under Submit) stores the inspection on the phone, photos included, and clears the form. Saved inspections are listed at the top of **New inspection**; **Continue** reopens one exactly where it was left. Saved-for-later inspections stay on the phone that saved them.

## Sent reports tab

A **Snow | General** switch at the top shows one type of report at a time. Each side shows how many reports it has, and the phone remembers which one was picked. The search, filters and Excel report all apply to the type shown.

The list shows every report of that type submitted from any device. The Google email sender saves each PDF and its form answers in a Drive folder called **Inspection Reports**, and logs it in a Google Sheet called **Inspection Reports Log**. Viewing the list needs the passcode set in `VIEW_PASSCODE` in `email-sender.gs`; each device asks for it once.

Every report has these buttons, on any device:
- **Open PDF**
- **Share** (on phones)
- **Resend**, which re-emails it to the office list
- **Edit**, which reopens the full inspection. The inspector must tick the confirmation box again. Submitting sends an email marked **[UPDATED]**, and the list shows the newest version.
- **Delete**, which removes it from the list everywhere. Its files stay in the Drive folder.

Reports logged before script version 4 can't be edited, because their answers weren't saved.

If a report couldn't be emailed (no signal), it's shown under **Not sent yet** on the device that made it, with **Resend** to send it when there's a connection.

A search box filters by unit, company or inspector.

### Filter & export to Excel

At the top of **Sent reports**, filter by **Submitted from / to** dates and **Inspection result**. The list follows the filters. **Download Excel report** creates an `.xlsx` with one row per matching report. Columns:
- date submitted and last updated
- company, vehicle type, unit #, operators, odometer, site / route assigned
- inspector and GPS ID
- status (inspection result), number of failed items, and every failed item's note

A General report uses its own column names (year / make / model, driver, mileage), and leaves out the snow-only site / route and GPS ID columns.

With script version 5 or later (version 6 adds the inspection type), these details are also logged in the Google Sheet, which makes exports faster. For reports logged earlier, the app reads them from each report's saved answers. Reports from before answers were saved show "Details not available".

### Turning on the shared list (one time)
1. Paste the latest `email-sender.gs` into the Apps Script project, replacing everything.
2. Set `VIEW_PASSCODE` to a passcode of your choice and save.
3. Pick **setup** in the function dropdown and click **Run**. Allow the new Google Drive and Sheets permissions when asked. The log shows links to the new folder and sheet.
4. Click **Deploy**, then **Manage deployments**, then the ✏️ pencil, then **Version: New version**, then **Deploy**.

## How reports get emailed

There are two modes:

**Without setup (default):** after Submit, the driver taps **Email PDF report**, picks their email app (Mail, Gmail, Outlook…), and sends it to the address shown on screen. The PDF is already attached. There's also **Save PDF to phone**, plus **Email without PDF** for a text-only backup.

**With automatic emailing (recommended):** the report and PDF are emailed straight to the office as soon as the driver taps Submit. The driver doesn't need to do anything else. If the phone has no signal, the app falls back to the manual buttons so the report is never lost.

### Automatic emailing setup (one time, about 10 minutes, free)

This uses a free Google Apps Script that sends the email from a Google account. Any Gmail or Google Workspace account works. Reports come **from** that account and go **to** the address in `email-sender.gs`.

1. Sign in to the Google account that should send the reports, and go to **https://script.google.com**.
2. Click **New project**. Name it "Inspection Email Sender" (click "Untitled project" at the top).
3. Delete the sample code, then paste in everything from [`email-sender.gs`](email-sender.gs) in this repo. Check that `REPORT_TO` is the address that should receive reports. Click 💾 **Save**.
4. Click **Deploy**, then **New deployment**.
   - Click the ⚙️ next to "Select type" and choose **Web app**.
   - **Execute as:** *Me*
   - **Who has access:** *Anyone*. This is required so drivers' phones can reach it; the script can only email the `REPORT_TO` address.
   - Click **Deploy**.
5. Google asks you to **Authorize access**. Pick your account. If you see "Google hasn't verified this app", click **Advanced**, then **Go to Inspection Email Sender**, then **Allow**. This is expected, because it's your own script.
6. Copy the **Web app URL**. It looks like `https://script.google.com/macros/s/…/exec`.
7. Paste it into `emailServiceUrl` in `config.js` (or send it to whoever maintains the app).

Limits: Google counts every address on every email, not each email. A free Gmail account can email about 100 addresses a day, and a Google Workspace account about 1,500. With 5 addresses in `REPORT_TO`, a free Gmail account covers about 20 reports a day.

If you later change `email-sender.gs`, use **Deploy**, then **Manage deployments**, then ✏️, then **Version: New version**, then **Deploy**. That keeps the same URL.

### Updating the email sender

Version 7 adds translating notes typed in Spanish. To update:

1. Open the **Inspection Email Sender** project at **https://script.google.com**.
2. Copy your `REPORT_TO`, `VIEW_PASSCODE` and `SENDER_NAME` lines somewhere safe. The new code replaces them.
3. Select all the code, and paste in everything from [`email-sender.gs`](email-sender.gs) in its place.
4. Put your three lines back, replacing the ones in the pasted code. Click 💾 **Save**.
5. Pick **testTranslate** in the function dropdown and click **Run**. Allow access if Google asks. The log should show the sample note in English.
6. Click **Deploy**, then **Manage deployments**, then ✏️, then **Version: New version**, then **Deploy**. Don't pick **New deployment**, because that creates a new URL.

## Settings — `config.js`

- **`companyName`**: the name shown in the app and on the PDF
- **`reportEmail`**: where reports go
- **`emailServiceUrl`**: the Apps Script URL for automatic emailing (blank = manual)
- **`vehicleTypes`**: the Truck and Machine lists drivers pick from
- **`inspectionTypes`**: the button names and titles for the Snow and General inspections
- **`checklist`** / **`generalChecklist`**: sections and items for each type. Add, remove or rename freely. The comment above `generalChecklist` lists the kinds of fill-in boxes.
- **`policy`** / **`generalPolicy`**: the paragraphs shown before sign-off and printed on the report, for each type

After changing any file, bump `APP_VERSION` in `version.js` (e.g. `v9` to `v10`) so phones pick up the new version. The version shows at the bottom of the form, which is a quick way to check a phone is up to date.

## Installing on a phone

Open the link on the phone, then:

- **iPhone (Safari):** tap Share, then **Add to Home Screen**.
- **Android (Chrome):** tap the ⋮ menu, then **Add to Home screen** / **Install app**.

The app gets its own icon and opens full screen. After the first load it also works offline.

## Files

- `index.html`, `styles.css`, `app.js`: the app
- `report.js`: builds the PDF (uses [jsPDF](https://github.com/parallax/jsPDF) 2.5.2, MIT licence, in `vendor/`)
- `config.js`: settings and checklist
- `email-sender.gs`: the Google Apps Script for automatic emailing
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and home-screen install
