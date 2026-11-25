# WhatsApp in Yood

Yood sends email and WhatsApp from one place. Everything WhatsApp lives under **WhatsApp** in the top menu.

| Section | What it does |
|---|---|
| Overview | Contacts, messages sent, read rate, replies, series and bots at a glance |
| Inbox | Every WhatsApp chat, shared by the team. Labels show bot, bulk, series and reminder messages. Free replies within 24 h of the person's last message (WhatsApp's rule) |
| Bulk messages | An approved template to everyone or to tags, personalised per person, sent now or scheduled. Live sent / delivered / read / replied numbers, CSV export |
| Weekly series | Message 1 when someone joins, message 2 a week later, and so on (e.g. a weekly book chapter). Joining = having the series tag |
| Auto-reply bots | Visual builder: messages, buttons/menus, questions saved to the contact, tags, hand-off to a person. Triggered by keywords or any message |
| Templates | Create templates with a live phone preview and submit them to Meta |
| Contacts | Import CSV/Excel (any phone format; US by default), tags, opt-out status |
| Settings | Connected number, webhook values, meeting reminders |

**Meeting reminders.** When WhatsApp is connected, the booking page asks for an optional WhatsApp number. Yood then sends a reminder (default 24 h before) with the time and the Zoom link, using the template chosen in WhatsApp → Settings (`{{1}}` first name, `{{2}}` date and time, `{{3}}` link).

**STOP / START.** Anyone who replies STOP is unsubscribed from bulk messages and series, and gets a confirmation. START subscribes them again.

## Practice number

"Start with a practice number" works instantly without Meta: templates are approved at once, sends are simulated (delivered / read ticks included), and the inbox has a "Send as them" box to test bots. Nothing reaches real phones and nothing is charged. Connecting the real number later keeps contacts, chats, bots and series.

## Connecting the real number (about 10 minutes, once)

WhatsApp → Connect your real number walks through it:

1. Create a free Meta app (type: Connect with customers through WhatsApp) at developers.facebook.com.
2. Create a System User token that never expires with `whatsapp_business_messaging` and `whatsapp_business_management`, and paste it. Yood finds the numbers it can use.
3. Choose the number (a 6-digit PIN registers a number Meta shows as Pending).
4. In Meta → WhatsApp → Configuration → Webhook, paste the Callback URL and Verify token shown in Yood, subscribe to **messages**, and paste the App secret into Yood.

Tokens and the app secret are stored encrypted in the database; no environment variables are required. Optional: `WHATSAPP_VERIFY_TOKEN` (otherwise derived from the encryption key), `WA_DEFAULT_COUNTRY` (default `1`), `META_GRAPH_VERSION` (default `v23.0`).

## Sending

Bulk messages start immediately and continue in the background through the same sender that sends email (GitHub Actions calling `/api/cron/tick`), which also sends due series messages and meeting reminders. Big lists go out 10 at a time.

## WhatsApp's rules, in short

- Only message people who agreed to hear from you. Cold outreach stays on email.
- The first message to someone, and anything after 24 h of silence, must be an approved template.
- New numbers can start about 250 different people per day; Meta raises the limit as quality stays high.
- Meta bills marketing templates per message to your Meta account (around 2.5¢ in the US). Replies within 24 h are free.
