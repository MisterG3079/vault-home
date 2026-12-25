// The log that scheduled tasks keep: their questions for you, and what they changed.
// Vault Home reads it, and writes to it only when you answer a question.
//
// ## Questions for you
// - [ ] Add the topic "Beekeeping"?
//     - Why: [[Hive visit]] is about it, but it has no page yet.
//     - Options: Yes | No
//     - Answer: Yes (2026-01-31)            <- written here when you choose
//     - Done 2026-02-01: [[Beekeeping]] ... <- written by the task once it is carried out
//
// ## History
// ### 2026-01-31
// - Tagged 3 notes.

import { MarkdownRenderer, Notice } from 'obsidian';
import type { HomeView } from './home';
import { parts, plain } from './library';
import { moment } from './moment';
import type { Ask, Change } from './types';

const PICK = 'Pick a note';
const SHOW_DONE = 3; // days
const NOTHING = /^(no|leave|keep both|skip)\b/i; // answers that change nothing

/** Any other line under a question is shown as a detail. No options means Yes or No. */
function parseAsks(lines: string[]): Ask[] {
  const asks: Ask[] = [];
  let ask: Ask | null = null;
  for (const line of lines) {
    const head = line.match(/^- \[(.)\] (.+)/);
    if (head) {
      ask = {
        lines: [line], text: head[2].trim(), ticked: head[1] !== ' ', details: [], options: ['Yes', 'No'], answer: '', done: null,
      };
      asks.push(ask);
      continue;
    }
    if (!ask || !/^\s+\S/.test(line)) {
      ask = null;
      continue;
    }
    ask.lines.push(line);
    const text = line.trim().replace(/^- /, '');
    const options = text.match(/^Options:\s*(.+)/);
    const answer = text.match(/^Answer:\s*(.*?)(?:\s*\(\d{4}-\d\d-\d\d\))?$/);
    const done = text.match(/^Done (\d{4}-\d\d-\d\d):\s*(.*)/);
    if (options) ask.options = options[1].split(' | ').map((o) => o.trim()).filter(Boolean);
    else if (answer) [, ask.answer] = answer;
    else if (done) ask.done = { day: done[1], text: done[2] };
    else ask.details.push(text.replace(/^Why:\s*/, ''));
  }
  asks.filter((a) => a.ticked && !a.answer).forEach((a) => { a.answer = 'Yes'; }); // ticked by hand in the log
  return asks;
}

/** What the tasks changed, newest first, as the log lists it. */
function parseChanges(lines: string[]): Change[] {
  const changes: Change[] = [];
  let day = '';
  for (const line of lines) {
    const date = line.match(/^### (\d{4}-\d\d-\d\d)/);
    if (date) [, day] = date;
    else if (/^- \S/.test(line)) changes.push({ day, text: line.slice(2).trim() });
  }
  return changes;
}

export function readLog(text: string): { asks: Ask[]; changes: Change[] } {
  const page = parts(text);
  return { asks: parseAsks(page.get('Questions for you') || []), changes: parseChanges(page.get('History') || []) };
}

const isOpen = (ask: Ask) => !ask.answer && !ask.done;
const isShown = (ask: Ask) => !ask.done || moment().diff(moment(ask.done.day, 'YYYY-MM-DD'), 'days') < SHOW_DONE;

/** The same question with a new answer, or with none. */
function answered(ask: Ask, answer: string) {
  const [head, ...rest] = ask.lines.filter((l) => !/^\s+- Answer:/.test(l));
  const indent = (rest[0] || '    ').match(/^\s+/)[0];
  return [
    head.replace(/\[.\]/, answer ? '[x]' : '[ ]'), ...rest,
    ...(answer ? [`${indent}- Answer: ${answer} (${moment().format('YYYY-MM-DD')})`] : []),
  ];
}

/** The questions on the Study tab, with a button for each answer. */
export class Questions {
  view: HomeView;
  el: HTMLElement;
  pick: (done: (link: string) => void) => void;
  changed: () => void;
  asks: Ask[];
  shown: number;

  /** `pick` asks you for a note and hands back a link to it. `changed` runs after every redraw. */
  constructor(view: HomeView, el: HTMLElement, { pick, changed }: Pick<Questions, 'pick' | 'changed'>) {
    Object.assign(this, { view, el, pick, changed, asks: [], shown: 0 });
  }

  get waiting() { return this.asks.filter(isOpen).length; }

  draw(asks: Ask[]) {
    this.asks = asks;
    this.el.empty();
    const shown = asks.filter(isShown).sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)));
    shown.forEach((a) => this.drawAsk(a));
    this.shown = shown.length;
    this.changed();
  }

  render(parent: HTMLElement, markdown: string, cls: string) {
    void MarkdownRenderer.render(this.view.app, markdown, parent.createDiv(cls), this.view.lib.log.path, this.view);
  }

  drawAsk(ask: Ask) {
    const { view } = this;
    const card = this.el.createDiv('sh-askcard');
    this.render(card, ask.text, 'sh-asktitle');
    if (ask.done) {
      this.render(card, ask.done.text, 'sh-prose');
      return;
    }
    if (ask.details.length) {
      const why = card.createDiv('sh-why');
      ask.details.forEach((d) => this.render(why, d, 'sh-prose'));
    }
    const row = card.createDiv('sh-row');
    if (ask.answer) {
      const next = row.createEl('p', { cls: 'sh-soft' });
      next.createEl('strong', { text: plain(ask.answer) });
      next.appendText(NOTHING.test(ask.answer) ? '. Nothing will change.' : '. It happens in the next update.');
      view.button(row, 'Change', () => this.save(ask, ''), 'sh-link');
      return;
    }
    ask.options.forEach((option, i) => view.button(row, option === PICK ? `${PICK}…` : plain(option), () => {
      if (option === PICK) this.pick((link) => { void this.save(ask, link); });
      else void this.save(ask, option);
    }, i ? '' : 'sh-go'));
  }

  /** Changes only the lines of this one question, and only if they are still as they were read. */
  async save(ask: Ask, answer: string) {
    const { app, lib } = this.view;
    const next = answered(ask, answer);
    let found = false;
    try {
      await app.vault.process(lib.log, (text) => {
        const before = `\n${ask.lines.join('\n')}\n`;
        const at = `${text}\n`.indexOf(before);
        found = at >= 0;
        return found ? `${text.slice(0, at)}\n${next.join('\n')}${text.slice(at + before.length - 1)}` : text;
      });
    } catch (e) {
      console.error('Vault Home', e);
      new Notice(`Your answer could not be saved: ${(e as Error).message}`);
      return;
    }
    if (!found) {
      new Notice('The log changed, so your answer was not saved. Please try again.');
      void this.view.refresh();
      return;
    }
    const [fresh] = parseAsks(next);
    lib.asks = this.asks.map((a) => (a === ask ? fresh : a));
    this.draw(lib.asks);
  }
}
