# BrewPage for Joplin

Publish the selected note to [BrewPage](https://brewpage.app) as a web page and get a link to share. Publish the same note again and the same page is updated, so the link stays the same.

For Joplin on the desktop, version 3.7 or newer. No BrewPage account is needed.

## Install

In Joplin open Tools -> Options -> Plugins (on a Mac: Joplin -> Preferences -> Plugins), search for "BrewPage", install the plugin and restart Joplin.

Or take the `.jpl` file from the npm package [`joplin-plugin-brewpage`](https://www.npmjs.com/package/joplin-plugin-brewpage) (`publish` folder) and choose "Install from file" in the same settings screen.

## Use

Select one note and run **Publish note to BrewPage** from the Note menu, the right-click menu of the note list or the command palette. The link is copied to the clipboard and shown in a message.

- The note title becomes the page heading, unless the note already starts with a `# heading`.
- **Images and attachments are not uploaded.** Images stored in Joplin are left out of the page. Links to attachments and to other notes become plain text. Images that already have a web address stay.
- Notes saved as HTML (some web clips) are not published. Convert them to Markdown first.
- **Pages expire** after the BrewPage default storage time. If the page is gone, the next publish creates a new page with a new link.

## What is sent and where

The plugin talks only to `https://brewpage.app`, and only when you run the command. It sends:

- the title and the full Markdown text of the selected note, including HTML comments that Joplin does not show;
- a file name made from the title, and the namespace from the settings;
- your owner token, once you have one;
- a fixed label with the plugin version: `X-BrewPage-Client: joplin/<version>`.

There is no telemetry and no background traffic. [Privacy policy](https://brewpage.app/privacy) · [Terms](https://brewpage.app/terms)

## Settings

- **Namespace**: `my` by default. Its pages are not listed anywhere, but anyone who has the link can open them. `public` lists your pages in the BrewPage gallery and in search engines, so do not use it for private notes. After a change the next publish creates a new page.
- **Owner token**: saved after the first publish. It lets the plugin update your pages and lets you manage or delete them on brewpage.app. Treat it like a password.

Joplin encrypts the token with the system keychain. If your system has no keychain, Joplin keeps the token unencrypted in its local database. The token does not sync to your other devices. The plugin never logs it, but Joplin itself writes plugin calls to its log when you switch on debug logging, so do not share such a log.

## Development

Node 24.15.0:

```bash
npm ci
npm test
npm run build
```

The build writes `publish/app.brewpage.joplin.jpl` and `publish/app.brewpage.joplin.json`. The tests use a local server and never contact brewpage.app.

Questions and problems: [info@brewpage.app](mailto:info@brewpage.app)

## Links

- [brewpage.app](https://brewpage.app): free hosting for HTML, Markdown, files and small sites
- [Templates](https://brewpage.app/templates): games, forms, polls and planners that save what visitors enter ([source code](https://github.com/kochetkov-ma/brewpage-templates))
- [All integrations](https://brewpage.app/integrations): AI clients over MCP, editors, CI, command line
- [API docs](https://kochetkov-ma.github.io/brewpage-openapi/), [help](https://brewpage.app/help)

## License

[MIT](LICENSE)

---

Also by the author: [Yasna](https://yasna.bot) - a personal AI assistant for work and family in Telegram and MAX.
