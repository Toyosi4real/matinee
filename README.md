# Matinee

A film website. Free films play in full in its own player; new films and series get trailers, cast and a numbered list of the legal places to watch them. Everything is sorted into a deep category tree that can be combined and sorted any way you like.

- **3,214 free films, in full.** Every one is a film that is free to show: the copies are hosted by Wikimedia Commons, which checks the copyright of each.
- **New films and television** from TMDB: this week's films open the home page with their trailers, and every title has a Sources panel listing where it streams, rents or sells in your country.
- **19 genres, 130 kinds of film, 12 moods**, plus decade, country, language, length, studio, director and actor. Any choice combines with any other, each with a live count, nine sort orders and five ways to group the result.
- **Scene search.** Type something that is said in a film and jump to the second it is said. Works across 275 films with subtitles and inside a single film, with the matching words marked.
- **Watch together.** A room keeps everyone at the same moment of the film (within a few hundredths of a second), with chat, and waits when somebody's connection stalls.
- **Echoes.** Reactions in a room are remembered, without names, and rise over the film again at the same moments for whoever watches it next.
- **Tonight.** Say how long you have ("2h30", or "until 23:15") and what you are in the mood for, and Matinee plans the film night from the free films: a short to open, the main feature last, intermissions between, with the time each film starts and ends and a line on why it was picked. The films are chosen to fill the time as closely as they can without running over. Swap any film for another that still fits, lock one and plan again around it, reshuffle, share the night as a link, or press Start the night and it plays in order with a countdown between films.
- **Double bill.** Every new film is paired with a free classic to watch after it, with the reason for the pairing.
- **My sources.** Add a service you use once (a name and a search address) and it appears on every film. Or play a file from your own device.
- A feed of film moments and new trailers to flick through, voice search, watch history, watch later, lists, likes, and suggestions that say why each film was picked. All of it is kept in your browser; there are no accounts.
- A player with quality, speed, subtitles, picture in picture, keyboard control and resume.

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

## Keyboard

| Where | Key | Does |
| --- | --- | --- |
| Any page | `/` | Go to the search box. `↑` `↓` move through the suggestions, `Enter` opens one |
| Player | `Space` or `K` | Play or pause |
| | `←` `→` | Back or forward 5 seconds (`J` `L`: 10 seconds) |
| | `0` to `9` | Jump to that tenth of the film |
| | `↑` `↓` | Volume (`M`: mute) |
| | `C` | Subtitles on or off |
| | `<` `>` | Slower or faster, except in a room, where everyone plays at the same speed |
| | `F` | Full screen |
| Moments | `↓` or `J`, `↑` or `K` | Next or previous moment (`M`: sound) |

## How it is built

| Part | Language | Where |
| --- | --- | --- |
| Website, player, search, suggestions, night planner | TypeScript (Next.js, React) | `app/`, `components/`, `lib/` |
| Watch-together rooms and remembered reactions | Go | `rooms/` |
| Catalogue and subtitle collection | Python | `catalogue/` |

**The catalogue** (`catalogue/build.py`) asks Wikidata for every film that has a full video on Wikimedia Commons, checks each file's licence and playable versions, and sorts the films into the category tree in `catalogue/tree.py`. 327 candidates were left out: clips, files with no browser-playable version, and one with an unclear licence. Every answer is cached, so a second run asks the internet for nothing.

**Browsing** (`lib/browse.ts`) runs in the browser over the whole catalogue, so filters, counts and sorting answer instantly.

**Tonight** (`lib/tonight.ts`) is a packing problem: pick up to three features and a few shorts whose lengths, plus the pauses between them, come as near the time as possible and never past it. It is solved exactly, not by taking the first films that fit. For every count of features and shorts and every total length in seconds, a table keeps the best set of films that comes to exactly that; the answer is the best set within a minute or two of the tightest fit there is. "Best" means well known, right for the mood, and a little luck from a seed. The seed is in the link, so the same link always gives the same night, and the link also names the films, so a friend who has watched some of them still sees your programme. Films in your watch history are left out unless you ask for them. The order is fixed by rule: shorts first, shortest first, then the features with the best known last, and with two of each the second short goes between the features. An intermission follows each feature and a one-minute pause each short. The planner uses only the free catalogue and the ordinary player.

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

runs the type check, the tests (`test/`), the Go tests with the race detector, and a production build.

## Limits, honestly

- Categories are assigned automatically from Wikidata and each film's Wikipedia summary. Most are right; some films are filed too broadly, and about 240 have no genre at all.
- The free catalogue is what is free to show, which mostly means films before the 1960s plus later ones released under open licences.
- Scene search covers the 275 films that have subtitles on Wikimedia Commons (116,257 lines), which is every film that has any. Silent films are searched by their title cards. A film with no subtitles cannot be searched this way.
- Sources and availability come from JustWatch through TMDB and can be out of date. Matinee does not host or embed streams of films it has no right to show; outside sources, including the ones you add yourself, open on the service itself.
- Tonight plans from running times, moods and how well known a film is. It has not watched the films, so a pairing can be odd; that is what Swap is for. With narrow wishes (one mood, one language, one decade) there may be minutes to spare, and the page says how many. Watch together opens a room on the first film of the night: a room holds one film.
- Reactions and rooms live in the memory of one small server. It is built for a group of friends, not for a million viewers.
- Voice search depends on the browser (Chrome, Edge and Safari have it).

## Credits

- Films and stills: [Wikimedia Commons](https://commons.wikimedia.org). Each film page names its licence.
- Film facts: [Wikidata](https://www.wikidata.org) (CC0). Summaries: [Wikipedia](https://www.wikipedia.org) (CC BY-SA 4.0), some by way of [wikipedia-movie-data](https://github.com/prust/wikipedia-movie-data) (MIT).
- New films, series and people: [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB. Where-to-watch data is supplied by JustWatch.
- The project started from [oktay/movies](https://github.com/oktay/movies) (MIT) by Oktay Çolakoğlu; its TMDB client lives on in `tmdb/`. The interface, catalogue, player, rooms and everything else were written for Matinee.
- Type: [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).

MIT licence. See `LICENSE`.
