## Flow

Desktop-only client app for tracking income, debt, balance, and investments in four independent, scrollable columns.

All data is stored locally in the browser using IndexedDB under the current origin and does not expire.

### Running

- Open `index.html` directly in a modern browser, or
- Serve the directory with a simple static server (for example, `npx serve .`) and visit the URL in a desktop-width window.

### Sections

- **Income**: Single per-month income input with **confirm (✓)** to save and **clear (✕)** to reset and remove from storage.
- **Debt / Balance**: Each has an **Add** input to create entries; every entry has its own numeric input plus **confirm (✓)** and **delete (✕)**.
- **Investment**: Entries have two inputs: **Current value** and **Total invested**, with **confirm (✓)** and **delete (✕)** per entry.

All inputs only accept digits and an optional decimal point; values are displayed as dollar amounts.

