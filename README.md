# Automatio Sidebar for Firefox and Opera

Ask an AI agent, search the web and read pages as clean text, in the sidebar of the browser, next to the page you are on.

![An answer next to the page it is about](store/1-ask.png)

* **Ask**: an AI agent looks things up on the web and answers. You go on browsing while it works.
* **Search**: the pages found for your words. Read one in the sidebar with one click.
* **Read page**: the text of a page, without menus and ads.

Open the sidebar with the button in the toolbar, or with the right mouse button:

| On | Menu entry | What happens |
|---|---|---|
| a selected text | Ask Automatio about this text | the text waits under the question box until you ask |
| a page | Ask Automatio about this page | the address of the page waits under the question box |
| a link | Read this link in Automatio | the page behind the link opens as text in the sidebar |

In Opera the sidebar opens with the Automatio button in the bar on the left. Opera lets no add-on open it, so an entry of the menu shows the same panel under the toolbar button, unless the sidebar is pinned and in view.

Example: select a paragraph, choose **Ask Automatio about this text**, type `Is this still true in 2026?` and press Enter.

## What you need

An account at [automatio.ai](https://automatio.ai). It is a paid service. A new account has free credits and needs no card. A search or a page costs 1 credit, the price of a question depends on the work. Make an API key at [automatio.ai/integrations](https://automatio.ai/integrations?tab=api-keys) and paste it in the sidebar.

## Your data

The add-on sends nothing while you browse. It has no access to the pages you open: its only permissions are the menu entries and `storage`, and in Opera the address of the service. What you type goes to automatio.ai with your key. A selected text or the address of a page goes with it only when you chose it in the menu, and you can take it off again before you ask. The key is saved in the browser on your computer, not encrypted; **API key**, **Delete key** removes it. Terms of the service: [terms](https://automatio.ai/terms-of-service), [privacy](https://automatio.ai/privacy).

An AI agent can be wrong. Check an answer before you use it.

## Work on it

The add-on for Firefox is the folder `addon/`: plain files, no build step, no libraries. Opera gets the same panel with the two files of `opera/`.

```sh
npm ci
npm run lint           # Mozilla's own checker
npm test               # how an answer becomes a page
npm run test:firefox   # works the add-on in a real Firefox, with a stand-in for the service
npm run build          # dist/automatio_sidebar-<version>.zip
npm run build:opera    # dist/automatio_sidebar_opera-<version>.zip
npm run test:opera     # works it in a real Opera, see .github/workflows/test.yml
```

MIT license. Help: support@automatio.ai
