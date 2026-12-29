# Gaming Treasure: design

Status: approved by the owner. Date: 28 December 2026.

Items marked **(my call)** are proposals made by Claude, not decisions by the owner. Change any of them.

## 1. What it is

A free website of card, board and puzzle games that open instantly in the browser, on a phone or a computer. No ads, download or account. People who enjoy it can buy the owner a coffee.

It is modelled on how mygamecloset.com works, including how it asks for support. It must look good, feel trustworthy and make sense to a first-time visitor.

**Still to come from the owner**
- Why they are making it (2 or 3 true sentences)
- Who they picture playing it. Until then: adults and families who want a quick, calm game **(my call)**
- A photo, and the first name to show
- Confirmation of the name "Gaming Treasure" (assumed from the repository)

## 2. Goals and limits

**The launch is a success if**
- A new visitor is playing within two taps of the homepage.
- All 12 games can be finished, follow their written rules and work on a phone.
- A visitor can tell who made the site, how to reach them and what is stored.
- The coffee request works from button to thank-you page.

**Not in the launch:** accounts, online rooms, leaderboards, phone apps, chat, other languages.

**Never**
- Ads, paywalls, selling data or guilt-based messages
- Invented player numbers, reviews or personal stories
- Copied artwork, code, wording or game names from My Game Closet
- Brand names for games (no "Connect 4", no "plays like" labels at launch)
- "Donate", "charity" or tax-deduction wording. This is a tip to a person.

## 3. Ways to build it

| Approach | Good | Bad |
|---|---|---|
| **A. Fast pages plus small game apps (chosen)** | Each game has a real page Google can read. Loads quickly. Cheap to host. | We build each game ourselves |
| B. One big app | Smooth movement between screens | Weaker for search, heavier first load |
| C. Website builder with embedded games | Quickest to put up | Generic look, other people's ads and rules, little control |

A was recommended in the plan the owner asked to have written up. It also suits adding many games later.

## 4. What visitors see

### Homepage

```
+------------------------------------------------------+
| [chest] GAMING TREASURE         [Coffee] [Settings]  |
|                                                      |
|  Dig up a good game.                 (treasure map   |
|  Free to play. No ads. No sign-up.    illustration)  |
|  [ Play today's word ]  [ Surprise me ]              |
+------------------------------------------------------+
| Search games...        [All][Cards][Board][Puzzles]  |
|                                                      |
| CONTINUE PLAYING   (only if a game is unfinished)    |
| ALL GAMES          12 illustrated tiles              |
+------------------------------------------------------+
| Made by <name>. About | Help | Privacy | Coffee      |
+------------------------------------------------------+
```

- "Surprise me" opens a random game.
- Each tile shows the name, its own drawing and "1 player" or "You vs bots".
- Search matches names and common alternatives ("Klondike" finds Solitaire). No match shows a clear message and a reset button.
- With 12 games, one grid is enough. Extra rows arrive when there are games to fill them.

### Look (my call)

- **Idea:** a treasure map laid out at night. Games are finds from a chest. The theme lives in the header, tiles and wins; game tables stay calm and readable.
- **Colours:** deep lagoon `#0E3B43`, sea glass `#8CC7B5`, sand `#F6E7C8`, coral `#E8604C`, gold `#F2B632`.
- **Type:** Caprasimo for headings, Atkinson Hyperlegible for everything else. Both are free fonts, stored on our site.
- **Art:** original vector drawings, no stock pirates.
- **Movement:** short card and piece motion, a chest opening on a win. Respects the device's reduced-motion setting.
- Must not resemble his wooden cupboard, cream striped wall or lettering.

### Game page

The game is at the top and plays immediately. Bar: Back, New game, Undo (where fair), Rules, Settings. Below it: how to play, options and three or four common questions, written by us.

After a game: result, Play again, Try another, and sometimes the coffee card (section 6).

### Other pages

- **About:** the owner's story, photo and contact address
- **Help:** common questions and how to report a problem by email
- **Privacy:** what is stored and why, in plain words
- **Thanks:** shown after a coffee, unlocks the card back
- **Not found:** links back to the games

## 5. The 13 games

| Game | Type | Players | Version at launch |
|---|---|---|---|
| Solitaire | Cards | 1 | Klondike, draw 1 or draw 3 |
| FreeCell | Cards | 1 | Standard, 4 cells |
| Spades | Cards | You + 3 bots | Partners, first to 500, nil and bags |
| Hearts | Cards | You + 3 bots | Pass cards, play to 100, shooting the moon |
| Crazy Eights | Cards | You + 1 to 3 bots | Eights wild, draw until you can play |
| Checkers | Board | Bot or same device | 8x8, forced captures |
| Chess | Board | Bot or same device | Full rules including castling, en passant, promotion and draws |
| Chinese Checkers | Board | Bots or same device | Six-pointed star, 2, 3, 4 or 6 players (added by the owner, 28 December 2026) |
| Four in a Row | Board | Bot or same device | 7x6 |
| Minesweeper | Puzzle | 1 | Three sizes, first tap always safe |
| Sudoku | Puzzle | 1 | Three levels, notes, one solution only |
| Hangman | Puzzle | 1 | Themed as a sinking raft, family-safe words |
| Treasure Word | Daily | 1 | Below |

**Treasure Word (my call):** guess a six-letter word in seven tries. A coin marks a right letter in the right place, a compass a right letter elsewhere. One word per day, the same for everyone, changing at the player's local midnight. Results can be shared without spoilers. The length, marks and layout are deliberately our own, not Wordle's. English only.

**Bots:** easy, normal and hard for Spades, Hearts, Checkers, Chess and Four in a Row; one level for Crazy Eights. Bots see only what a human in their seat could see.

**Saving:** unfinished games, wins and settings stay on the player's device. If storage is blocked, games still work and Help explains that progress won't be kept.

## 6. Asking for support

The same friendly approach the owner liked at My Game Closet: a real person, a short story and no pressure. The words and layout are our own.

**Where**
1. A coffee button at the top of every page
2. A footer link
3. A card after a win

**Rules for the card after a win (my call on the numbers)**
- Only after a win, never after a loss or during play
- First after 3 finished games, then at most once every 3 games
- "Maybe later" is the same size as the main button and hides it for 7 days
- Hidden for 30 days after reaching the Thanks page

**The popup** (the owner chose Stripe and a gift on 28 December 2026)

Opens from every coffee button: at the top, in the footer and on the card after a win. The photo, first name and story are the owner's, in words they write themselves. Our words for the rest:

```
  [photo]   <name> makes Gaming Treasure                [x]
            <why I made this, in my own words>

  The games are free, and they stay free. If one of them
  made your day a little better, a coffee is a lovely way
  to say so.

  [ Espresso          EUR 3 ]
  [ Cappuccino        EUR 5 ]
  [ Coffee and cake  EUR 10 ]
  [ Choose your own amount  ]

  Every coffee comes with the Golden Chest card back.
  You pay once, on Stripe's secure page.
```

- No amount is highlighted.
- Each button opens a Stripe Payment Link in the same tab. Our site never handles card details, and nothing from Stripe loads until someone presses a button. A game in progress is already saved.
- Stripe returns the visitor to the Thanks page, which unlocks the Golden Chest card back on that device and links back to the last game.
- The unlock changes appearance only. Someone could reach that page without paying. That is acceptable for a card back, so the page says "Thank you" and never claims a payment was received.
- All wording is our own. Nothing is taken from My Game Closet.

**Switch:** the coffee button, popup and card stay hidden until the payment links, name, photo and story are all filled in, and that waits for:
- a real story, name and photo; no placeholder ever goes live
- if the owner is in Finland, an answer from the Finnish police's money collection advice on whether this set-up needs a permit or notification, or counts as a sale
- tax treatment checked with the tax authority or an accountant

The site can go online before any of this is settled, without the coffee parts.

## 7. How it is made (my call)

- **Astro** for pages, **TypeScript** for games, **Preact** for controls
- **Cloudflare** for hosting, starting on the free plan
- No database or server code at launch
- Cookie-free visitor counting, described on the Privacy page

Every game has the same four parts:
1. **Rules engine:** what moves are legal and what happens next, with no screen code
2. **Bot:** picks a move from what its seat can see; runs in the background so the page never freezes
3. **Table:** what the player sees and taps
4. **Info:** name, search terms, player count, rules and questions

This lets each game be tested alone, and lets online rooms reuse the same engines later. A saved game from an incompatible older version is dropped with a short message, never a crash.

## 8. Quality bar

- Works from 360 px phones up to desktops, in current Chrome, Safari, Firefox and Edge
- Full keyboard play, visible focus, readable contrast; colour is never the only signal
- Homepage main content visible within 2.5 seconds on a typical phone connection
- Automatic tests for every rules engine, including thousands of bot-only games that must finish legally
- Browser tests for start, finish, save and resume, and the coffee button, popup and win card with made-up payment links
- Each game played through by hand on a phone before launch

## 9. Order of work

1. **First look:** homepage and Solitaire, fully styled. The owner approves the look before more is built.
2. **Puzzles:** FreeCell, Minesweeper, Sudoku, Hangman, Treasure Word
3. **Board games:** Four in a Row, Checkers, Chess
4. **Card games with bots:** Crazy Eights, Hearts, Spades
5. **Trust and support:** About, Help, Privacy, Thanks, coffee popup and win card
6. **Launch:** domain, search listing, final checks

**Afterwards, each designed separately:** friends online, then more games, then leaderboards and accounts.

## 10. Before launch, from the owner

Domain, Cloudflare account, contact email, story and photo, Stripe account and payment links, and the money collection answer if in Finland. The site can launch without the coffee buttons if the last two take longer.
