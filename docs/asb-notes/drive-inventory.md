# ASB Google Drive — Ground Truth

What's actually in the ASB Google Drive, as found via the Google Drive connector during
research. This is the inventory the Drive-sync dashboard (build plan Phase D) is meant to
mirror into the app, and the source of the real data used to seed/import the paperwork
pipeline described in `paperwork-workflows.md`.

See also: [`what-asb-does.md`](./what-asb-does.md) · [`pham-needs.md`](./pham-needs.md) ·
[`paperwork-workflows.md`](./paperwork-workflows.md)

## Year-folder layout

The Drive is organized by school year. The **current-year folder** id is:

```
1y_TFxMJ20dZjFUjOB12XJUTyzzYMlliT
```

Templates, per-request copies, minutes docs, and the tracker sheet all live under this kind
of year-scoped structure — each school year gets its own folder.

## The Paperwork Tracker sheet

**"ASB Paperwork Tracker: 2026-2027"**

- Sheet id: `1ISvQzuU8YpiSeLewx8TNuXueh3tr7XmOus0Hguat4Zg`
- Status: active, currently in use
- Volume: roughly **50 live RPOs** on file, through **Meeting #4, dated 8/19/26**
- Four tabs: **RPO**, **Fundraising**, **Club Activation**, **Transfer** — column layouts for
  each are documented in `paperwork-workflows.md`
- Club Activation tab shows roughly **36 clubs activated**, with tabled reasons recorded
  where applicable

This sheet is, functionally, the manual version of the product being built — it's the primary
real-data source for the CSV import feature (build plan Phase P1) and the reference schema
for the RPO/fundraiser form fields.

## RPO template docs and per-purpose copies

The RPO form exists as a Drive Doc template, copied per request. Its field layout (payment
type, vendor block, ASBWorks account #, encumbered/projected balance, line items, tax/
shipping/not-to-exceed, delivery, signatures, attached minutes, admin approval block) is
detailed in `paperwork-workflows.md`. The account-number lookup is via the shortlink
`bit.ly/sthsaccounts`.

## Fundraising request template + how-to video

A separate Drive template covers fundraising requests (details/location/dates, merchandise +
price + vendor, webstore yes/no, cash box + float, revenue/budget/actual, 1-business-day
inventory count-in — see `paperwork-workflows.md` for the full field list). This template is
paired with a **how-to video** walking officers through filling it out — found alongside the
template in the Drive during research, but the dossier doesn't record its exact link or id.

## Pham's Hours Tracking sheet

Mac Pham maintains a separate **"Hours Tracking"** sheet — the current, real source of hours
data, including **Period 5/6 rosters** (his hand-kept leadership-class period sheets) and
bare hour-count totals per student. This predates and currently runs in parallel with the
app's own hours tracking; the build plan's Phase P5 keeps a one-way mirror out to Sheets so
Pham's spreadsheet world stays alive rather than being replaced outright.

## Open item: Ms. Lopez's sheet

Ms. Lopez (bank clerk, `lopezm@esuhsd.org`) is understood to write PO/check-status updates
into her own Google Sheet. **As of this research pass, no sheet owned by Lopez is visible or
locatable from Josh's Drive access.** This is a genuinely open item, not a placeholder to fill
in later from assumption:

- **Action needed:** ask Pham or Lopez directly for the sheet link/share.
- **Why it matters:** once shared, it becomes a read source that could auto-advance the
  `po_issued` / `check_cut` statuses in the paperwork pipeline (build plan Phase P7) instead
  of those being hand-advanced. Until then, those transitions stay manual.

This is tracked as a non-blocking open item in the build plan alongside the Telegram bot
username, the Discord invite URL, and the Google service-account/Drive-sharing setup needed
for Phase D.
