# Matinee

A film website. Free films play in full in its own player; new films and series get trailers, cast and a numbered list of the legal places to watch them. Everything is sorted into a deep category tree that can be combined and sorted any way you like.

- **3,214 free films, in full.** Every one is a film that is free to show: the copies are hosted by Wikimedia Commons, which checks the copyright of each.
- **New films and television** from TMDB: this week's films open the home page with their trailers, and every title has a Sources panel listing where it streams, rents or sells in your country.
- **19 genres, 130 kinds of film, 12 moods**, plus decade, country, language, length, studio, director and actor. Any choice combines with any other, each with a live count, nine sort orders and five ways to group the result.
- **Scene search.** Type something that is said in a film and jump to the second it is said. Works across 275 films with subtitles and inside a single film, with the matching words marked.
- **Watch together.** A room keeps everyone in step, moving anyone who drifts more than 0.8 seconds from the room back into place, with chat, and waits when somebody's connection stalls. Share its link, or read out its six-letter code and let the others type it at `/room`.
- **Echoes.** Reactions in a room are remembered, without names, and rise over the film again at the same moments for whoever watches it next.
- **Tonight.** Say how long you have ("2h30", or "until 23:15") and what you are in the mood for, and Matinee plans the film night from the free films: a short to open, the main feature last, intermissions between, with the time each film starts and ends and a line on why it was picked. The films are chosen to fill the time as closely as they can without running over. Swap any film for another that still fits, lock one and plan again around it, reshuffle, share the night as a link, or press Start the night and it plays in order with a countdown between films.
- **Double bill.** Every new film is paired with a free classic to watch after it, with the reason for the pairing.
- **My sources.** Add a service you use once (a name and a search address) and it appears on every film. Or play a file from your own device.
- A feed of film moments and new trailers to flick through, voice search, watch history, watch later, lists, likes, and suggestions that say why each film was picked. Without an account all of it is kept in your browser. My library can save it all to a file and bring it back, in this browser or another.
- **Accounts, if you want one.** Sign up with a name, an email address and a password, and your library and the place you stopped in each film are there on every device you sign in on. Watching, searching and everything else stays open without an account.
- A player with quality, speed, subtitles, picture in picture, keyboard control, media keys and the lock screen, and resume.

## Run it

Needs Node 24 or newer. Go is needed only for watch together; without it everything else works.

```bash
npm install
npm start
```

Then open http://localhost:4800. `npm start` builds the site, builds the room server and runs both. `npm run dev` does the same with live reload.

The site listens on port 4800 and the room server on 4810. To use other ports, set `PORT` and `ROOMS_PORT`:

```bash
PORT=5000 ROOMS_PORT=5010 npm start
```

### New films (optional, free)

The free films need no key. For new films, series, trailers and sources, get a free key from [TMDB](https://www.themoviedb.org/settings/api), then:

```bash
cp .env.example .env.local
```

and put the key after `TMDB_KEY=`. The file is ignored by git.

## Accounts

Press **Sign in** at the top of any page, then **Sign up**. There is no email to confirm: you are signed in at once. The same button then shows your initial and opens your account, where you can change your name or password, sign out here or everywhere, and delete the account with everything in it.

**What an account keeps.** Likes, “Not for me”, watch later, lists, watch history and the place you stopped in each film. Each account sees only its own. Volume, picture quality and the light or dark theme belong to the device and stay there. So do sources you added yourself: they stay in the browser you added them in, and each account on that browser has its own list.

**What happens to what you had before.** Nothing is lost and nothing becomes visible to others. Everything saved without an account stays in your browser and keeps working there. When you sign up or sign in, what that browser holds is added to your account, and it is removed from the browser only once the server has it. So on a shared computer, what was saved there without an account goes to whoever signs in there first.

**In a watch-together room** the name of your account is shown. The room server takes it only from the website, on a signed pass that is good for one room and two minutes. Anybody else can still join under any name, and is marked as a guest.

**How it is protected.** Passwords are kept only as salted scrypt hashes. The browser holds a random key that scripts cannot read and that lasts thirty days from the last visit; the server stores only a hash of it. Wrong passwords are slowed down by address and by account, and every change must come from a page of the site itself. On a public server, run the site behind HTTPS.

Accounts are in one SQLite file, `data/accounts/accounts.db`, made the first time somebody signs up. It is not in git: back it up, and keep it private. Set `ACCOUNTS_DATA` to keep the folder somewhere else.

**A forgotten password.** Matinee sends no email, so whoever runs the site gives the account a new one:

```bash
npm run password -- ann@example.com
```

It asks for the new password without showing it, and signs the account out everywhere.

`npm start` makes the key for the room passes by itself. If you run the two servers separately, give both the same `ROOMS_KEY`, at least 32 random characters; without it everybody in a room is a guest.

## The control room

`/admin` is for whoever runs the site. It is switched off until the server is given a key, and there is no link to it anywhere on the site.

```bash
ADMIN_KEY=put-a-long-random-key-here npm start
```

or add the same line to `.env.local`. The key must be at least 16 characters; a password manager can make one. Then open http://localhost:4800/admin and sign in with it.

- **Home page.** Choose whether the page opens with this week's new films or with free ones, feature up to twelve films (they lead the opening screen and the row "Free to watch in full"), rename the rows, reorder them, switch them off, and add collections picked by hand.
- **Catalogue.** How many films there are by decade, genre and language, and which entries have a gap: no poster, a summary of one line, no genre, no director, no language, no country, a poor picture. Search the whole catalogue and hide or feature any film from the list.
- **Hidden.** A hidden film is gone from browse, search, scene search, Tonight, the categories and suggestions, and its own page says "not found". Hiding asks for a reason. Restoring puts the film back everywhere at once.
- **Rooms.** The watch-together rooms that are open now: how many people are in each, their names, the film and where it has got to. A room can be closed, which ends it for everybody in it.
- **Site.** Whether a TMDB key is set (yes or no, never the key), the version and build that are running, and the size of each data file.
- **Activity.** Every change made in the panel, and every sign-in, with the time.

What is decided here is kept in `data/admin/curation.json`, and the activity log beside it. The folder is not in git, so it stays on the server. A change is written to a new file that then replaces the old one, so a crash cannot leave half a file. The file is checked every time it is read: anything in it that makes no sense is ignored, and if it cannot be read at all nothing is hidden and the panel says so. Set `ADMIN_DATA` to keep the folder somewhere else.

**Who gets in.** Signing in compares the key in a way that takes the same time whether it is right or wrong, and five wrong tries from one address (forty from everybody together) mean a wait of up to fifteen minutes. The right key gives the browser a signed cookie that lasts twelve hours, that scripts cannot read (`HttpOnly`) and that other websites cannot send (`SameSite=Strict`). Every admin address checks that cookie on the server, and anything that changes something must also come from a page of the site itself. Changing the key signs everybody out. On a public server, run the site behind HTTPS.

The room server takes part too. `npm start` hands it the same key, and it lists and closes rooms only for a caller that proves it has that key; it refuses any request that comes from a browser. The key itself is not sent between the two: each makes the same token from it. Without a key the room server has no admin part at all.

## Keyboard

| Where | Key | Does |
| --- | --- | --- |
| Any page | `/` | Go to the search box. `↑` `↓` move through the suggestions, `Enter` opens one |
| Player | `Space` or `K` | Play or pause |
| | `←` `→` | Back or forward 5 seconds (`J` `L`: 10 seconds) |
| | `0` to `9` | Jump to that tenth of the film |
| | `Home` `End`, `Page Up` `Page Down` | On the film's bar: to the beginning or the end, or a minute on or back |
| | `↑` `↓` | Volume (`M`: mute) |
| | `C` | Subtitles on or off |
| | `<` `>` | Slower or faster, except in a room, where everyone plays at the same speed |
| | `F` | Full screen |
| Moments | `↓` or `J`, `↑` or `K` | Next or previous moment (`M`: sound, `Space`: pause) |

## How it is built

| Part | Language | Where |
| --- | --- | --- |
| Website, player, search, suggestions, night planner, accounts, control room | TypeScript (Next.js, React) | `app/`, `components/`, `lib/` |
| Watch-together rooms and remembered reactions | Go | `rooms/` |
| Catalogue and subtitle collection | Python | `catalogue/` |

**The catalogue** (`catalogue/build.py`) asks Wikidata for every film that has a full video on Wikimedia Commons, checks each file's licence and playable versions, and sorts the films into the category tree in `catalogue/tree.py`. 327 candidates were left out: clips, files with no browser-playable version, and one with an unclear licence. Every answer is cached, so a second run asks the internet for nothing.

**Browsing** (`lib/browse.ts`) runs in the browser over the whole catalogue, so filters, counts and sorting answer instantly. A search that finds nothing is compared with every word in the catalogue (`lib/spelling.ts`), and the closest one that does find something is offered: "charly chaplin" asks whether you meant charlie chaplin.

**Tonight** (`lib/tonight.ts`) is a packing problem: pick up to three features and a few shorts whose lengths, plus the pauses between them, come as near the time as possible and never past it. It is solved exactly, not by taking the first films that fit. For every count of features and shorts and every total length in seconds, a table keeps the best set of films that comes to exactly that; the answer is the best set within a minute or two of the tightest fit there is. "Best" means well known, right for the mood, and a little luck from a seed. The seed is in the link, so the same link always gives the same night, and the link also names the films, so a friend who has watched some of them still sees your programme. Films in your watch history are left out unless you ask for them, and films marked “Not for me” always are. The order is fixed by rule: shorts first, shortest first, then the features with the best known last, and with two of each the second short goes between the features. An intermission follows each feature and a one-minute pause each short. The planner uses only the free catalogue and the ordinary player.

**Rooms** (`rooms/`) keep one clock per room: the server stores where the film was and when, each browser measures how far its own clock is from the server's, and everybody works out the current moment for themself. Pausing, seeking and a stalled viewer change that one record. Only the website's own address may connect.

**Stills** are frames from the films themselves. Wikimedia makes them on request and limits how fast, so `/api/still` fetches them one at a time in the background and keeps them; cards show a drawn poster until theirs arrives. A starter pack for the best-known films is in `data/stills`.

### Rebuilding the data

The catalogue, the subtitles and the starter stills are in `data/`, so none of this is needed to run the site. To collect them again:

| Command | Writes |
| --- | --- |
| `npm run catalogue` | `data/films.json` and `data/tree.json` |
| `npm run scenes` | `data/scenes.json`, the lines for scene search |
| `npm run stills` | `data/stills`, pictures for the best-known films |

The first two need Python 3 and no packages; the third runs on Node. They fetch from Wikimedia and wait when it asks them to slow down, so a first run takes a while. The Python scripts keep every answer in `catalogue/.cache`.

## Checks

```bash
npm run check
```

runs the type check, the tests (`test/`), the Go tests with the race detector, a production build, and then the account tests against that build (`test/site/`).

## Limits, honestly

- Categories are assigned automatically from Wikidata and each film's Wikipedia summary. Most are right; some films are filed too broadly, and about 240 have no genre at all.
- The free catalogue is what is free to show, which mostly means films before the 1960s plus later ones released under open licences.
- Scene search covers the 275 films that have subtitles on Wikimedia Commons (116,257 lines), which is every film that has any. Silent films are searched by their title cards. A film with no subtitles cannot be searched this way.
- Sources and availability come from JustWatch through TMDB and can be out of date. Matinee does not host or embed streams of films it has no right to show; outside sources, including the ones you add yourself, open on the service itself.
- Tonight plans from running times, moods and how well known a film is. It has not watched the films, so a pairing can be odd; that is what Swap is for. With narrow wishes (one mood, one language, one decade) there may be minutes to spare, and the page says how many. Watch together opens a room on the first film of the night: a room holds one film.
- Reactions and rooms live in the memory of one small server. It is built for a group of friends, not for a million viewers.
- There is no “forgot password” by email, and an email address is not checked to be yours. Somebody who forgets their password needs whoever runs the site.
- Wrong passwords are counted in the memory of the server, so the count starts again when it restarts. Behind more than one proxy, everybody who comes through the last one counts as one address.
- Changes made while the server cannot be reached wait in the open page. They are lost if the page is closed before the connection comes back.
- The control room has one key and has nothing to do with the accounts people sign up for: everyone who has the key can do everything, and the activity log cannot say who did what. Wrong tries are counted in the memory of the server, so the count starts again when it restarts.
- Voice search depends on the browser (Chrome, Edge and Safari have it).

## Credits

- Films and stills: [Wikimedia Commons](https://commons.wikimedia.org). Each film page names its licence.
- Film facts: [Wikidata](https://www.wikidata.org) (CC0). Summaries: [Wikipedia](https://www.wikipedia.org) (CC BY-SA 4.0), some by way of [wikipedia-movie-data](https://github.com/prust/wikipedia-movie-data) (MIT).
- New films, series and people: [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB. Where-to-watch data is supplied by JustWatch.
- The project started from [oktay/movies](https://github.com/oktay/movies) (MIT) by Oktay Çolakoğlu; its TMDB client lives on in `tmdb/`. The interface, catalogue, player, rooms and everything else were written for Matinee.
- Type: [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).

MIT licence. See `LICENSE`.
