@AGENTS.md

## Hard rule: no gaps between things you can click

When clickable things sit next to each other (lists, navs, footers, menus), there must never be a dead spot between them. Moving the mouse from one to the next must always be hovering one of them.

- Space them with padding on the link or button itself. Never use margin, `gap` or `space-*` between them.
- The whole padded area is the click target, but the visible hover and focus style must not fill it. Put that on a small element inside, like the label.
- Use `row` and `rowLabel` from `src/ui.ts` for this.
