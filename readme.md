# Restoration

A daily game for Reddit. A famous old painting shows up with a patch missing. You get twenty seconds to repaint the
patch with your finger, in colours taken from the painting itself. Then the real patch fades in beside yours.

It runs inside a Reddit post, on [Devvit Web](https://developers.reddit.com/docs/).

## How it works

- **In the feed** (`public/post.html`): the whole painting with its hole, and one button. Nothing here needs a drag.
- **The larger view** (`public/paint.html`): the close view of the patch, the palette, two brushes and the clock. When
  the time is up it shows your repair beside the real patch.
- **A repair is its strokes**, not a picture (`src/shared/repair.ts`): which colour, which brush, which points. The
  server only accepts strokes the brush could have made, and it keeps one repair per player per painting.
- A player can delete their own repair, and a moderator can delete anyone's. Deleting does not give a second go.
- What the game stores about a player goes after 30 days, and when its post is deleted.

## Paintings

Every painting is in the public domain, from [The Metropolitan Museum of Art's Open Access
collection](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access).

`tools/paintings.json` lists them in the order they are posted: the Met's object number, the square to repaint, and
six to eight colours picked from that square's own paint. `python3 tools/cut.py` (needs `pillow`) fetches each
painting from the Met and cuts the pictures in `public/art/`.

## Commands

- `npm test`: types, lint, unit tests and a build.
- `npm run preview`: the game on your own computer, outside Reddit, at `http://127.0.0.1:8787/post.html`. See
  `src/test/preview.ts` for how to pick a painting and a player.
- `npm run playtest`: builds, uploads and installs on a test subreddit, and rebuilds as you save.
- `npm run format`: fixes lint and formatting.

Built from Reddit's [bare Devvit template](https://github.com/reddit/devvit-template-bare).
