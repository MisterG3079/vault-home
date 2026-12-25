# Vault Home

A home screen for [Obsidian](https://obsidian.md) that turns your notes into a small library.

It works on computers, phones and tablets, and takes its fonts and colors from your theme.

![The Today tab](images/today.png)

**On this page:** [Install](#1-install) · [Set up your bookshelf](#2-set-up-your-bookshelf) · [Set up the rest](#3-set-up-the-rest-optional) · [How each tab works](#how-each-tab-works) · [Topic pages](#topic-pages) · [Common questions](#common-questions) · [Privacy](#privacy-and-network-use)

---

# Setup

It takes about five minutes. Only step 1 is required.

## 1. Install

You need Obsidian 1.11.4 or later.

**From Obsidian**, once Vault Home is in the plugin store:

1. Open **Settings → Community plugins**. If asked, turn on community plugins.
2. Press **Browse** and search for **Vault Home**.
3. Press **Install**, then **Enable**.

**By hand**, on a computer:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release on this page.
2. In your vault's folder, open `.obsidian/plugins/`. The `.obsidian` folder is hidden. On a Mac, press **Command + Shift + .** in Finder to see it. If there is no `plugins` folder, make one.
3. Make a folder there called `shelf-home` and put the three files in it.
4. Restart Obsidian, then turn on **Vault Home** in **Settings → Community plugins**.

**To open it:** press the books icon in the left ribbon, or run the command **Vault Home: Open home**. It also opens each time Obsidian starts, unless you turn that off.

## 2. Set up your bookshelf

Each topic in your vault becomes a book. You choose what counts as a topic.

1. Open **Settings → Vault Home**.
2. Under **Make books from**, pick the one that fits how you already work:

| If you… | Pick | What happens |
| --- | --- | --- |
| tag your notes | **Tags** | Each tag is a book. `#history/rome` stands on the History shelf. |
| sort notes into folders | **Folders** | Each folder with notes in it is a book. |
| keep a page for each topic | **Topic notes in one folder** | Each page is a book. It holds the notes that link to that page, or that have a tag with the same name. |

Not sure? Start with **Tags**, or **Folders** if you don't use tags. You can switch at any time, and your notes are not changed.

![The settings](images/settings.png)

Two more settings keep the shelf tidy:

- **Folders to leave out:** notes in these folders don't count. `Templates` is left out already.
- **Books to hide:** topics you don't want to see on the shelf.

## 3. Set up the rest (optional)

**Today's note.** Vault Home uses Obsidian's own **Daily notes** plugin. Turn it on in **Settings → Core plugins**, and set its folder, date format and template there.

**A study list.** Make a note called `Study ideas` with one idea on each line:

```markdown
- How did lighthouse keepers record the weather?
- Compare two ways to store seeds
```

Home shows one a day. If you already have a list, enter its name under **Study list** in the settings.

**Pins.** Press **Add a pin** in the settings to keep a note or folder on top of the bookcase.

**The assistant.** It answers questions from your notes, using Claude. You need your own Claude API key, and Anthropic charges your account for each question.

1. Create a key in the [Claude Console](https://platform.claude.com/) and add credit to your account there.
2. In **Settings → Vault Home**, find **Claude API key** and press **Link…**
3. Enter any name for the **ID**, such as `claude-key`. Paste your key under **Secret**, then press **Save**.
4. Under **Model**, choose which Claude to use. Smarter models cost more per question.

Do this once on each device. If you don't want an assistant, turn off **Show the assistant** and its tab goes away.

![Adding a key](images/add-key.png)

---

# How each tab works

## Today

- **Today's note** shows how your daily note begins. Press the button to open it, or to start it.
- **From your notes** brings back a note at least two weeks old. You get a different one each day, or press **Show another**.
- **The moving map** shows the topics of today's note. If it has none, it shows the topics of the older note.

## Study

- **Topics to revisit** shows the topics you have left alone the longest.
- **Study next** shows one idea from your study list.
- **Recent notes** shows what you opened last on this device, then your newest notes.

## Library

Your topics as books. Thicker books have more notes.

Press a book and it comes off the shelf and opens. Click outside it to put it back.

![The bookshelf](images/library.png)

![An open book](images/book.png)

## Assistant

Type a question, or pick one of the suggestions. The small numbers in an answer link to the notes it came from.

- **Save as a note** keeps the answer in the `Answers` folder, apart from your own notes.
- **New conversation** starts over. Follow-up questions remember what came before.
- The cost under each answer is an estimate.

## At the top of every tab

- **Search** finds topics and notes by name. It can also hand your words to Obsidian's full search.
- **Quick thought** saves a passing thought to your `Quick thoughts` note as a checkbox. Tick it when you have dealt with it.
- **New note** starts today's note or a blank one.

![On a phone](images/phone.png)

---

# Topic pages

This part is only for **Topic notes in one folder**.

1. Make a folder called `Topics`, or choose another under **Topics folder** in the settings.
2. Add a note for each topic, such as `Topics/Compost.md`. To group them on shelves, use folders inside it, such as `Topics/Garden/Compost.md`.
3. In your other notes, link to the topic with `[[Compost]]` or tag them `#compost`.

Each topic now opens as a designed page. The file stays plain Markdown, and **Edit page** shows it as usual.

You can leave a topic note empty. To fill it in, copy this:

```markdown
> [!summary]
> One or two sentences about the topic.

## Main points
**Getting started**
- A point ([[The note it came from]])

## Key quotes
- **Who said it** The words.

## Related topics
- [[Another topic]]

## My thoughts
- 
```

Every part is optional. Headings of your own show up too.

---

# Common questions

**My bookshelf is empty.** Your notes may not have tags yet. Change **Make books from** to **Folders**.

**A note shows the wrong date.** Vault Home uses the note's `date` property, then a date in its file name, then the day the file last changed. To set the date yourself, add this to the top of the note:

```yaml
---
date: 2026-12-25
---
```

You can also add `title`, to show something other than the file name, and `author` or `speaker`, to show a name beside the note.

**New tabs still look the same.** Turn on **Show home in new tabs** in the settings.

**Can I save a thought from outside Obsidian?** Yes. Open the link `obsidian://shelf-home?thought=Your%20words`. It fills in the box, and you press **Save**.

**Does it change my notes?** Only when you press something: a new note, a quick thought, a saved answer, or a thought on a topic page.

---

# Privacy and network use

- Vault Home has no ads, tracking or analytics.
- **Only the assistant goes online**, and only when you ask a question. It does nothing until you add a key.
- **What is sent to Anthropic** (`api.anthropic.com`): your question, matching passages from your notes, those notes' names, paths, dates, authors and topics, and the names of up to 200 topics. Follow-up questions send the conversation again. See Anthropic's [privacy policy](https://www.anthropic.com/legal/privacy).
- Your key is kept in Obsidian's secret storage on your device, not in your vault. Other plugins on that device could read it.

# For developers

```bash
npm ci
npm run lint
npm run build
```

Then copy `main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/shelf-home/` in a test vault. Pushing a tag that matches the version in `manifest.json` makes a draft release.

# License

[MIT](LICENSE). The assistant uses the [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript), under the Apache License 2.0. It and the packages it brings along are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Vault Home is an independent project. It is not made or endorsed by Obsidian or Anthropic.
