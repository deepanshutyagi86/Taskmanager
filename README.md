# Empire HQ

Your own task manager for all your businesses. Tasks rank themselves by priority, every task shows its business, who is doing it, who asked, and the next step. Works on laptop and phone, syncs live, and lets you assign tasks to people.

## Folder layout

Put the files in exactly these places:

```
empire-hq/
├── index.html
├── api/
│   ├── mcp.js            (Claude connector)
│   └── _lib/tools.js
├── package.json
├── package-lock.json
├── vite.config.js
├── .env.example
├── README.md
├── public/
│   ├── icon.svg
│   └── manifest.webmanifest
├── src/
│   ├── main.jsx
│   ├── App.jsx
│   ├── views.jsx
│   ├── TaskCard.jsx
│   ├── NewTask.jsx
│   ├── store.js
│   ├── logic.js
│   ├── gst.js
│   ├── GstView.jsx
│   └── styles.css
└── supabase/
    ├── schema.sql
    └── connector.sql
```

## Two modes (check which one you're in)

If the app shows a yellow **"Sync is off"** bar, or a new browser asks you to "Create my HQ" again, you are in "this device only" mode: the Supabase keys didn't reach the build. Add them in Vercel and redeploy (steps below). With sync on, a new browser shows the **Sign in / Create account** screen instead.

Accepted variable names: `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_ANON_KEY`), or the `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` that Vercel's Supabase integration creates.


- **This device only** (no setup): leave the Supabase keys empty. Everything is saved in the browser. Good for trying it out.
- **Synced** (recommended): add Supabase keys. You get login, phone + laptop sync, live updates and team members.

## Setup (about 20 minutes, all free)

### 1. Database (Supabase)
1. Create a free project at supabase.com.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, press **Run**.
3. Open **Authentication → URL Configuration**:
   - Site URL: your app address, e.g. `https://hq.deepanshutyagi.live`
   - Redirect URLs: add the same address, plus `http://localhost:5173` for testing.
4. Sign-in uses email + password (with "Forgot password"), plus optional email links and Google. By default Supabase asks new users to confirm their email once. Email sign-in links work straight away. Supabase's built-in email service only sends a small number of emails per hour, which is fine for a small team. For more, connect your own SMTP in Authentication settings.
5. Optional, "Continue with Google": **Authentication → Sign In / Providers → Google**, then follow the steps there (it needs a Google Cloud OAuth client).
6. Open **Project Settings → API Keys** and copy the **Project URL** and the **publishable key**. Never use the secret / service_role key in this app.

### 2. Run it on your laptop (optional)
```
npm install
cp .env.example .env.local     # then paste the URL and publishable key
npm run dev                    # open http://localhost:5173
```

### 3. Put it on your domain (Vercel)
1. Push this folder to a GitHub repo.
2. On vercel.com: **Add New → Project → import the repo**. Framework: Vite (auto-detected).
3. Under **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Deploy.
4. **Project → Settings → Domains**: add e.g. `hq.deepanshutyagi.live`. Vercel shows a DNS record (usually a CNAME for `hq`). Add it in your domain's DNS panel (e.g. Hostinger → DNS / Nameservers).
5. Put that final address in Supabase's Site URL (step 1.3).

### 4. Phone
Open the address in Chrome (Android) or Safari (iPhone) → **Add to Home screen**. It opens like an app.

### 5. Your team
Settings → People → add their name and email. Send them the link. When they sign in with that email, they join automatically. Only the owner can add or remove businesses and people. Everyone can create, edit and finish tasks.

## How the priority score works

Score = due date + priority + status. Overdue +13, today +11, tomorrow +9, within 3 days +6, within a week +3. P1 +6, P2 +3.9, P3 +1.8. In progress +4, waiting on others −5. Every open task shows its score and the reason ("today +11 · P1 +6").

## Quick add

Type in the task box or press **Ctrl K**:
`Send invoice fri p1 @vipul #loud` → due Friday, priority P1, assigned to Vipul, under Loud Cousin.
Words: `today`, `tomorrow`, `next week`, weekday names, `p1`–`p4`, `@name`, `#business`.

## Claude

"Write it in Claude" opens your own Claude account with the whole task filled in (business, people, steps, notes, updates), so there is no API cost. Paste the draft back, then "Open in Gmail" / "Open WhatsApp" fills in the message for you, and "Save to thread" keeps a record on the task.

## Connect Claude (Empire HQ connector)

`api/mcp.js` is a small connector (an MCP server) that runs on Vercel next to the app at `https://hq.deepanshutyagi.live/api/mcp`. Added to your Claude account as a custom connector, it lets Claude (in chat, on your phone, or in Duet) read and change your HQ:

- **Tasks:** next move, list and filter, open a task with its thread, create, update (business, person, due, priority, status, next step, notes, steps), tick a step, post an update, delete (asks you first), recent activity, businesses and people.
- **GST (owner):** period summary and cash to pay, list entries, add a bill or invoice, due dates, mark a return filed.

Everything Claude changes leaves a line in the task's thread starting with **✦ Claude**, posted under your name, and shows up live in the app.

### Set it up (once, about 10 minutes)

1. **Supabase → SQL Editor → New query:** paste `supabase/connector.sql`, press **Run**.
2. **Supabase → Project Settings → API Keys → Secret keys:** create (or reveal) a secret key `sb_secret_…` and copy it. This key can read everything, so it only ever goes into Vercel, never into the app or a VITE_ variable.
3. **Make a connector password** in Terminal: `openssl rand -hex 32`, then copy the result.
4. **Vercel → taskmanager → Settings → Environment Variables**, add for Production:
   - `SUPABASE_SECRET_KEY` = the secret key (tick **Sensitive**)
   - `HQ_MCP_TOKEN` = the password from step 3 (tick **Sensitive**)
   - `HQ_OWNER_EMAIL` = the email you sign in to HQ with
5. **Push and redeploy** (`git add . && git commit -m "Claude connector" && git push`).
6. **Claude → Settings (Customize) → Connectors → Add custom connector:**
   - Name: `Empire HQ`
   - URL: `https://hq.deepanshutyagi.live/api/mcp?key=YOUR_HQ_MCP_TOKEN`
   - (If the form has a "Request headers" option you can instead use the plain URL and add the header `Authorization: Bearer YOUR_HQ_MCP_TOKEN`.)
7. In a chat, open the **+** / tools menu and make sure **Empire HQ** is on. Try: *"What's my next move?"*

**Keep the URL with the key private**: anyone with it can change your HQ. If it leaks, change `HQ_MCP_TOKEN` in Vercel, redeploy, and update the connector URL.

The connector only works on the HQ owned by `HQ_OWNER_EMAIL`, and dates use India time.

## Boards (canvas for every task and business)

Every task and every business has its own board: boxes joined by arrows. A "Board" box opens a board of its own, so you can go as deep as you need (business → Instagram → a campaign → a task).

**One-time setup:** Supabase → SQL Editor → New query → paste `supabase/boards.sql` → Run. Until then the app shows a reminder when you open a board. (Sync-off mode needs nothing.)

Open a board from:
- **Board page:** the layers icon on a business column, or on a task card
- **Tasks page:** "Board" next to a business name, or "Open board" inside an open task
- **Now:** "Board" on the focus card, or "Open board" in the Change panel
- **Search (Ctrl K):** type "board"

Box kinds: Note (`# heading`, `- bullet`, `[ ] to-do`, `**bold**`, links), Checklist, Task (link a real task or make one), Board (opens its own board), Chart (bars or line from your numbers), Number (against a target), Link, Live stats (counts tasks by itself).

Using it:
- **Laptop:** drag empty space to move around, Ctrl + scroll to zoom. Drag a box to move it, and drag its arrow dot onto another box to connect them. Double-click a Board or Task box to open it. Delete removes the selected box or arrow.
- **Phone:** opens in **Page** view (every box as a readable list, with "Leads to" links). Switch to **Canvas** to pinch-zoom. Tap a box to edit it; "Draw arrow to another box" then tap the target.
- With a box selected, **Add box** puts the new one right next to it, with an arrow already drawn.
- Your phone's Back button steps back through boards, and the path at the top jumps up levels.

Claude can use boards too (connector tools `hq_board` and `hq_board_add`), e.g. *"Lay out the Slightly launch on its business board: a big-picture note and one board per official channel."*

## GST manager (owner only)

Left sidebar → **Money → Deepanshu Empire · GST**. Only the workspace owner can see it. Team members never see your bills or tax numbers.

- **Setup:** GSTIN, Regular/QRMP, liable-from date, Udyam, LUT, and which businesses are under this GSTIN. Never put your GST portal password here.
- **Bills & invoices:** add sale invoices, purchase bills, expenses without GST, foreign software (reverse charge), credit/debit notes and marketplace TCS. Attach the photo/PDF of each bill. Tax is split automatically (same state → CGST + SGST, other state → IGST). "Read with Claude" fills the form from a bill photo using your own Claude account.
- **Overview:** GST on sales, input credit, reverse charge, estimated cash to pay (credit used in the legal order), upcoming due dates and risk checks.
- **Returns:** GSTR-1 and GSTR-3B figures for the quarter or month, plus "Mark as filed" with the ARN.
- **Due dates:** PMT-06, IFF, GSTR-1, GSTR-3B, GSTR-9 and LUT for your state, each with a "+ Task" button.
- **Rules:** plain-language do's and don'ts.
- **Download CSV for CA** from Bills & invoices.

The schema creates a private storage bucket `gst-bills` for the bill files. Figures are estimates from what you enter; the GST portal and your CA are the final word.

## Backup

Settings → Download backup gives you a JSON file of everything.
