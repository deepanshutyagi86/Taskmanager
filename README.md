# Empire HQ

Your own task manager for all your businesses. Tasks rank themselves by priority, every task shows its business, who is doing it, who asked, and the next step. Works on laptop and phone, syncs live, and lets you assign tasks to people.

## Folder layout

Put the files in exactly these places:

```
empire-hq/
├── index.html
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
│   ├── store.js
│   ├── logic.js
│   └── styles.css
└── supabase/
    └── schema.sql
```

## Two modes

- **This device only** (no setup): leave the Supabase keys empty. Everything is saved in the browser. Good for trying it out.
- **Synced** (recommended): add Supabase keys. You get login, phone + laptop sync, live updates and team members.

## Setup (about 20 minutes, all free)

### 1. Database (Supabase)
1. Create a free project at supabase.com.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, press **Run**.
3. Open **Authentication → URL Configuration**:
   - Site URL: your app address, e.g. `https://hq.deepanshutyagi.live`
   - Redirect URLs: add the same address, plus `http://localhost:5173` for testing.
4. Email sign-in links work straight away. Supabase's built-in email service only sends a small number of emails per hour, which is fine for a small team. For more, connect your own SMTP in Authentication settings.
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

Next phase: an HQ connector (a small MCP server on your domain) added to your Claude account as a custom connector, so Claude can read a task, do the step (e.g. draft the Gmail), tick it off and post an update here.

## Backup

Settings → Download backup gives you a JSON file of everything.
