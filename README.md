# Restoration

A daily game for Reddit. Every day a famous old painting shows up with one square torn out: van Gogh's eye, Hokusai's
Mount Fuji, Friedrich's moon. You get twenty seconds to repaint the missing square with your finger or mouse, using
colours taken from the painting itself. Then the real patch fades in beside yours. Your repair goes on the day's wall,
players vote on which repairs came closest, and the next day's post shows where yours finished.

It runs inside a Reddit post, built on [Devvit Web](https://developers.reddit.com/docs/). The demo community is
[r/restoration_daily](https://www.reddit.com/r/restoration_daily/).

## How to play

1. **The card in the feed.** Today's painting, framed, with a torn hole where the patch used to be, and one button:
   **Repaint it!** Once others have played, the card says how many repairs are in so far.
2. **Twenty seconds.** The larger view zooms in on the hole and the painting around it. Pick a colour from the
   painting's own palette and one of two brushes. The clock starts on your first touch of the painting, not before,
   so choosing colours is free. Before you start, it says where your repair will go and under which name.
3. **The reveal.** When time is up, your repair sits alone for a beat, then the real patch fades in beside it: _Yours
   vs. van Gogh's_. There's no score from a formula. Other people's eyes decide.
4. **The result card.** If you're logged in, your repair is saved to today's wall under your Reddit name, and the card
   shows your streak (_Day 3 in a row_), **See the wall**, **Share**, and when the next painting arrives. You can
   delete your repair, or erase everything the game keeps about you, from small links underneath. If you're logged
   out, nothing is saved: the card offers **Log in to Reddit** and, when others have played, **See today's wall**.
5. **Today's wall.** Every repair of today's painting, each credited to its painter's u/ name. Open one to see it
   large and report it.
6. **Which is closer?** Once there are three repairs, logged-in players judge two at a time, beside the real patch.
   Names are hidden while judging, and you're never shown your own repair or a pair you've judged. **Skip** shows only
   when there's another pair to go to.
7. **The next day.** At 13:00 UTC the next painting is posted and the previous one closes: no new repairs or votes.
   Today's card links **Yesterday's wall**, with your place on it (_Yesterday: 5th of 37_). That wall shows the top
   three as the biggest prints, the real patch, where yours came, and the rest in order.
8. **Closed posts.** An older post's card says how it ended for you (_Yours finished 8th of 25_), links its final wall,
   and takes you to today's painting.

One repair per player per post. Deleting your repair doesn't give you a second go at that post, since you've seen the
real patch.

## The paintings

Every painting is in the public domain (CC0), from [The Metropolitan Museum of Art's Open Access
collection](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access). Each daily post shows the
painting that has never been posted, in the order below; once every painting has been posted, the one posted longest
ago comes back.

|   # | Painting                                          | Painter                  | Year          | The missing patch                                                            | Met object                                                       |
| --: | ------------------------------------------------- | ------------------------ | ------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
|   1 | _Under the Wave off Kanagawa_                     | Katsushika Hokusai       | about 1830–32 | Mount Fuji, between the waves                                                | [45434](https://www.metmuseum.org/art/collection/search/45434)   |
|   2 | _Self-Portrait with a Straw Hat_                  | Vincent van Gogh         | 1887          | The painter's eye, under the hat brim                                        | [436532](https://www.metmuseum.org/art/collection/search/436532) |
|   3 | _The Repast of the Lion_                          | Henri Rousseau           | about 1907    | The white sun above the jungle                                               | [438822](https://www.metmuseum.org/art/collection/search/438822) |
|   4 | _Two Men Contemplating the Moon_                  | Caspar David Friedrich   | about 1825–30 | The moon between the trees                                                   | [438417](https://www.metmuseum.org/art/collection/search/438417) |
|   5 | _Sudden Shower over Shin-Ōhashi Bridge and Atake_ | Utagawa Hiroshige        | 1857          | Three travellers under a straw umbrella and a rain cape, crossing the bridge | [55433](https://www.metmuseum.org/art/collection/search/55433)   |
|   6 | _Manuel Osorio Manrique de Zuñiga_                | Francisco de Goya        | 1787–88       | The calico cat's face and amber eyes                                         | [436545](https://www.metmuseum.org/art/collection/search/436545) |
|   7 | _Still Life with Apples and a Pot of Primroses_   | Paul Cézanne             | about 1890    | Three apples on the white cloth                                              | [435882](https://www.metmuseum.org/art/collection/search/435882) |
|   8 | _Madame X (Virginie Amélie Avegno Gautreau)_      | John Singer Sargent      | 1883–84       | Madame X's profile: white face, red lips, auburn hair                        | [12127](https://www.metmuseum.org/art/collection/search/12127)   |
|   9 | _The Gulf Stream_                                 | Winslow Homer            | 1899          | The shark's open jaws                                                        | [11122](https://www.metmuseum.org/art/collection/search/11122)   |
|  10 | _Young Woman with a Water Pitcher_                | Johannes Vermeer         | about 1662    | Her face inside the white linen hood                                         | [437881](https://www.metmuseum.org/art/collection/search/437881) |
|  11 | _Irises_                                          | Vincent van Gogh         | 1890          | A single blue iris, top of the bunch                                         | [436528](https://www.metmuseum.org/art/collection/search/436528) |
|  12 | _Fur Traders Descending the Missouri_             | George Caleb Bingham     | 1845          | The black cat (or bear cub) on the canoe                                     | [10159](https://www.metmuseum.org/art/collection/search/10159)   |
|  13 | _Boating_                                         | Édouard Manet            | 1874          | The straw boater and the moustache under it                                  | [436947](https://www.metmuseum.org/art/collection/search/436947) |
|  14 | _The Harvesters_                                  | Pieter Bruegel the Elder | 1565          | A harvester asleep under the tree                                            | [435809](https://www.metmuseum.org/art/collection/search/435809) |

Each patch is a square chosen by hand so it holds something with a shape to get right, and each palette is six to
eight colours picked by hand from the paint around that square, spread from light to dark so they're easy to tell
apart on a phone.

`tools/paintings.json` lists them: the Met's object number, the trim of the Met's photo, the square to repaint and the
palette. `python3 tools/cut.py` (needs `pillow`) checks each object is public domain on the Met's API, fetches its photo
and cuts the three pictures each painting uses in `public/art/`: the whole painting for the card, the close view for
painting, and the real patch.

## Built on Devvit

- **Five views of one post** (`devvit.json`): the feed card (`post.html`), and four expanded views opened with
  `requestExpandedMode`: painting (`paint.html`), today's wall (`wall.html`), judging (`judge.html`) and yesterday's or
  a closed post's wall (`yesterday.html`). `navigateToPost` takes a closed post's card to today's painting;
  `showShareSheet` and `showLoginPrompt` are on the result card.
- **A daily scheduler job** (`0 13 * * *`) posts the next painting with `submitCustomPost`. Each post carries its
  painting and the post before it, which is how today's card finds yesterday's wall and how a post knows it's closed.
  Moderators can also post the next painting from the subreddit menu.
- **Redis** holds everything: per post, the repairs, their painters' names, the votes and the reports; per player, their
  streak.
- **A repair is its strokes, not a picture** (`src/shared/repair.ts`): colour, brush and points on a 256×256 grid with a
  small margin. The server refuses anything outside those bounds, so no image can be uploaded, and every repair replays
  sharply at any size.
- **Judging and standings** (`src/server/wall.ts`): pairs favour the least-judged repairs; standings come from a
  Bradley–Terry fit of the votes, with ties shown as joint places. Repairs nobody judged are listed separately, with no
  place.

## Moderation, data and deletion

- **Reporting.** Logged-in players report a repair from its large view. Moderators see a **Reported (N)** badge on the
  wall's prints and can remove any repair on today's wall, yesterday's, or a closed post's.
- **Your own repair.** Delete it from the result card or from its large view on the wall. Its strokes and your name go;
  a marker that you've had your go on that post stays.
- **What's stored.** For each post: each repair's strokes keyed by the painter's Reddit id, the painter's name and when
  they painted, each vote (who voted, which pair, which won), and each report (which repair, who reported). For each
  player: their streak (the last post they repaired and the count).
- **How long.** All of a post's data expires together, 30 days after the post's first write: a vote or report made on
  day 29 goes on day 30 with the rest. A streak expires 30 days after the player's last repair. Deleting a post deletes
  all of its data at once, and ends any streak whose last day was that post (`onPostDelete`).
- **Erase all my data.** On the result card, and at the foot of today's and yesterday's walls, a logged-in player can
  erase everything the game keeps about them, whether they painted or only voted or reported: their repairs and name
  on every post the game made, the votes they cast and the votes on their repairs, the reports they made and the
  reports on their repairs, and their streak. The game keeps a list of the posts it made, and a post stays on it while
  any of its data does. Posts made before that list existed are found by reading the subreddit's new posts back 40
  days. If that read fails, erasing fails and says so, rather than reporting success. After erasing, the game no longer
  knows they've played today's painting.

## Limits

- Played on desktop web and in Reddit's Android app. Not tested on iOS.
- The clock runs in the player's browser; the server checks a repair's shape and bounds, not how long it took.
- No in-game commenting or subscribing: posting or subscribing as a player needs Reddit's approval of the app. The
  result card points to the post's own comments.
- Devvit Journeys aren't wired in.

## Running it yourself

- `npm test`: types, lint, unit tests and a production build.
- `npm run preview`: the game outside Reddit, at `http://127.0.0.1:8787/post.html`, with Redis and Reddit stood in by
  memory. Query parameters pick the painting, the player, made-up walls and votes, a moderator, a closed post or a
  streak; `src/test/preview.ts` lists them.
- `npm run playtest`: builds, uploads and installs on a test subreddit, and rebuilds as you save.
- `npm run format`: fixes lint and formatting.

Built from Reddit's [bare Devvit template](https://github.com/reddit/devvit-template-bare) during the hackathon.
