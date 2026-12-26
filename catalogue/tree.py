"""The category tree. `genre` is matched against genre names, `about` against subjects and the summary.

Each line: id | name | genre pattern | about pattern | TMDB keyword (used for new films)
A film that belongs to a branch also belongs to the genre above it.
"""
import json, re
from pathlib import Path

# name: (what it matches by itself, TMDB genre ids, branches)
TREE = {
"Drama": ("drama|melodrama|tragedy", [18], """
melodrama | Melodrama | melodrama | | melodrama
family-drama | Family drama | family drama | dysfunctional family|estranged (father|mother|son|daughter|wife|husband) | family drama
social-drama | Social issues | social (problem|issue|drama)|race film | \\b(poverty|racism|slum|unemploy|suffrag|child labou?r|immigrants?|segregation)\\b | social issues
courtroom | Courtroom | trial film|legal drama|courtroom | \\b(on trial|courtroom|murder trial|jury|defen[cs]e attorney)\\b | courtroom
psychological | Psychological drama | psychological drama | \\b(amnesia|insanity|madness|nervous breakdown|obsess\\w+)\\b | psychological drama
coming-of-age | Coming of age | coming-of-age|teen | coming[- ]of[- ]age|\\b(orphan|schoolboy|schoolgirl|adolescen\\w+)\\b | coming of age
prison | Prison | prison film | \\b(prison|penitentiary|convict|chain gang|death row)\\b | prison
show-business | Show business | backstage|showbiz | \\b(vaudeville|chorus girl|broadway|theatrical troupe|film star|movie star|actress who|ballet)\\b | show business
medical | Doctors and hospitals | medical drama | \\b(surgeon|hospital|epidemic|nurse)\\b | hospital
rags-to-riches | Rags to riches | | \\b(inherits?|heiress|millionaire|fortune|penniless)\\b | rags to riches"""),
"Comedy": ("comedy|farce|satir|parody|slapstick", [35], """
slapstick | Slapstick | slapstick|knockabout | slapstick|keystone|laurel and hardy|buster keaton|harold lloyd|charlie chaplin|mack sennett | slapstick comedy
screwball | Screwball | screwball | screwball | screwball comedy
romantic-comedy | Romantic comedy | romantic comedy|romcom | romantic comedy | romantic comedy
satire | Satire | satir|social comedy | satir\\w+ | satire
black-comedy | Black comedy | black comedy|dark comedy | black comedy|dark comedy | dark comedy
comedy-drama | Comedy drama | comedy[- ]drama|tragicomedy|dramedy | comedy[- ]drama | dramedy
parody | Parody | parody|spoof | \\b(parody|spoof|burlesque of)\\b | parody
buddy | Buddy comedy | buddy | | buddy comedy
farce | Farce | farce | \\b(farce|mistaken identity|mistaken for)\\b | farce
spooky-comedy | Spooky comedy | comedy horror|horror comedy | | horror comedy"""),
"Romance": ("roman(ce|tic)", [10749], """
period-romance | Period romance | historical romance|costume | | period romance
tragic-romance | Tragic romance | romantic tragedy|tragic | \\b(doomed love|tragic(ally)? (love|romance)|forbidden love)\\b | tragic romance
love-triangle | Love triangles | | love triangle|both (men )?(love|fall in love)|in love with the same | love triangle
marriage | Marriage and divorce | | \\b(divorce|newlywed|unhappy marriage|infidelity|adulter\\w+|elope\\w*)\\b | marriage
wartime-romance | Wartime romance | | | wartime romance"""),
"Crime": ("crime|gangster|noir|heist|detective|police", [80], """
film-noir | Film noir | noir | film noir | film noir
gangster | Gangsters | gangster|mafia|organized crime | \\b(gangsters?|mob boss|mobster|bootlegg\\w+|racketeer\\w*|underworld)\\b | gangster
heist | Heists and robberies | heist|caper | \\b(heist|bank robbe\\w+|jewel thie\\w+|safe-?cracker|train robbery)\\b | heist
detective | Detectives | detective|police procedural|whodunit | \\b(detective|sherlock holmes|private (eye|investigator)|scotland yard|charlie chan)\\b | detective
murder | Murder | murder | \\b(murder(ed|er|s)?|serial killer)\\b | murder
con-artists | Con artists | | \\b(con (man|artist|men)|swindl\\w+|impostor|blackmail\\w*|counterfeit\\w*)\\b | con artist
wrong-man | Wrongly accused | | \\b(falsely accused|wrongly (accused|convicted)|framed for|clear his name|innocent man)\\b | wrongful conviction
exploitation | Cult and exploitation | exploitation|b movie | exploitation film | exploitation"""),
"Mystery and thriller": ("mystery|thriller|suspense|spy", [9648, 53], """
whodunit | Whodunit | mystery|whodunit | whodunit|murder mystery | whodunit
spy | Spies | spy|espionage | \\b(spy|spies|espionage|secret agent)\\b | spy
psychological-thriller | Psychological thriller | psychological thriller | psychological thriller | psychological thriller
political-thriller | Political thriller | political thriller | \\b(conspiracy|assassinat\\w+|coup)\\b | political thriller
old-dark-house | Old dark houses | | old dark house|\\b(mansion|haunted house)\\b.*\\b(murder|will|guests|night)\\b | old dark house
kidnapping | Kidnapping | | \\b(kidnap\\w*|abduct\\w*|ransom|held hostage)\\b | kidnapping
manhunt | On the run | chase film | \\b(fugitive|manhunt|on the run|escaped (convict|prisoner|killer))\\b | on the run"""),
"Horror": ("horror|monster|vampire|zombie|ghost|satanic|slasher|kaiju", [27], """
vampires | Vampires | vampire | \\b(vampires?|dracula|nosferatu)\\b | vampire
zombies | Zombies | zombie | \\b(zombies?|undead|living dead)\\b | zombie
monsters | Monsters | monster|kaiju|creature | \\b(giant (monster|spider|ape|lizard|leech\\w*)|frankenstein|godzilla|werewol\\w+|creature)\\b | monster
ghosts | Ghosts and hauntings | ghost|haunted | \\b(ghosts?|haunted|s[eé]ance|poltergeist)\\b | ghost
mad-science | Mad scientists | | \\b(mad (scientist|doctor)|dr\\.? jekyll|deranged (scientist|doctor))\\b | mad scientist
occult | Witches and the occult | satanic|occult|folk horror | \\b(witch(es|craft)?|satan\\w*|voodoo|demon\\w*|devil worship\\w*)\\b | occult
gothic | Gothic horror | gothic | gothic | gothic horror
psychological-horror | Psychological horror | psychological horror | | psychological horror
giallo | Killers in the dark | slasher|giallo | giallo|slasher | slasher"""),
"Science fiction": ("science fiction|sci-fi|speculative|dystopia|post-apocalyptic|kaiju|space opera", [878], """
space | Space travel | space | \\b(outer space|rocket ?ship|spaceship|space travel|astronauts?|voyage to the moon|expedition to (mars|venus|the moon))\\b | space travel
aliens | Aliens | alien | \\b(aliens?|extraterrestrial\\w*|flying saucers?|martians?|ufos?)\\b | alien invasion
robots | Robots and machines | | \\b(robots?|android|automaton|computer)\\b | robot
time-travel | Time travel | time travel | \\btime[- ](travel\\w*|machine)\\b | time travel
dystopia | Dystopia and after | dystopia|post-apocalyptic | \\b(dystop\\w+|post-apocalyptic|last (man|people) on earth|nuclear war)\\b | dystopia
atomic-age | Atomic age | | \\b(atomic|radiation|radioactive|nuclear)\\b | atomic age
lost-worlds | Lost worlds and dinosaurs | lost world | \\b(dinosaurs?|prehistoric|lost (world|continent|city)|atlantis)\\b | dinosaur
inventions | Strange inventions | | \\b(invisib\\w+|death ray|(his|an|new) invention|inventor)\\b | invention"""),
"Fantasy": ("fantasy|fairy tale|mytholog|magic|sword and sorcery|trick film", [14], """
fairy-tales | Fairy tales | fairy tale | \\b(fairy tale|brothers grimm|hans christian andersen|cinderella|snow white|sleeping beauty)\\b | fairy tale
trick-films | Trick films | trick film | \\b(m[eé]li[eè]s|trick film|multiple exposures?|stop trick)\\b | trick film
mythology | Myths and legends | mytholog|sword-and-sandal | \\b(hercules|ulysses|odysseus|mytholog\\w+|legendary hero|folk ?tale|folklore)\\b | mythology
dreams | Dreams | dream | \\b(dreams? (that|of)|dream sequence|falls asleep|nightmare)\\b | dream
magic | Magic and wizards | magic | \\b(wizard|magician|sorcer\\w+|magic(al)? (lamp|carpet|ring|sword)|genie)\\b | magic
afterlife | Heaven, hell and angels | afterlife | \\b(angels?|purgatory|afterlife|the devil|mephisto\\w*|faust)\\b | afterlife"""),
"Adventure": ("adventure|swashbuckler|pirate|treasure|jungle|survival", [12], """
swashbucklers | Swashbucklers | swashbuckler | \\b(zorro|musketeers?|robin hood|swordsm[ae]n|duel(s|ing)?)\\b | swashbuckler
pirates | Pirates | pirate | \\b(pirates?|buccaneers?|treasure island)\\b | pirate
jungle | Jungle and safari | jungle | \\b(jungle|tarzan|safari|big game hunter)\\b | jungle
sea | At sea | sea | \\b(sea captain|sailors?|shipwreck\\w*|whal(ing|er)|submarine|aboard (a|the) ship|mutiny)\\b | ship
exploration | Expeditions | expedition | \\b(expedition|explorers?|arctic|antarctic|north pole)\\b | expedition
treasure | Treasure hunts | treasure | \\b(treasure|gold (mine|rush)|buried gold)\\b | treasure hunt
serials | Cliffhanger serials | serial film | \\b(chapter|film|movie) serial\\b|\\bserial film\\b | serial
aviation | Flying | aviation | \\b(aviators?|pilots?|airplane|air ?mail|aviation)\\b | aviation"""),
"Action": ("action|martial arts|stunt|superhero", [28], """
martial-arts | Martial arts | martial arts|kung fu|samurai | \\b(kung fu|karate|martial arts|samurai)\\b | martial arts
superheroes | Superheroes | superhero | \\b(superman|batman|superhero|captain marvel|masked (hero|crimefighter))\\b | superhero
disaster | Disasters | disaster | \\b(earthquake|volcan\\w+|flood(s|ed)?|sinking of|titanic|avalanche|tornado)\\b | disaster
car-chases | Fast cars | | \\b(race ?car|racing driver|auto(mobile)? race|car chase|motorcycl\\w+)\\b | car race
revenge | Revenge | revenge | \\b(reveng\\w*|avenge\\w*|vengeance|vendetta)\\b | revenge"""),
"Western": ("western", [37], """
outlaws | Outlaws | | \\b(outlaws?|jesse james|billy the kid|bandits?|gunfighter|gunslinger)\\b | outlaw
lawmen | Sheriffs and marshals | | \\b(sheriff|marshal|texas rangers?|wyatt earp|lawman)\\b | sheriff
cattle-ranches | Cattle and ranches | | \\b(cattle|ranch(er|ers)?|cowboys?|rustlers?)\\b | cowboy
frontier | Frontier life | | \\b(frontier|wagon train|pioneers?|settlers?|homestead\\w*|gold rush)\\b | frontier
singing-cowboys | Singing cowboys | singing cowboy | \\b(roy rogers|gene autry|tex ritter|singing cowboy)\\b | singing cowboy
spaghetti | Spaghetti western | spaghetti | spaghetti western | spaghetti western
native-american | Native American stories | | \\b(native americans?|apache|sioux|cheyenne|navajo)\\b | native american"""),
"War": ("\\bwar film|\\bwar\\b|propaganda|anti-war", [10752], """
ww1 | First World War | world war i\\b | \\bworld war i\\b|\\bfirst world war\\b|\\bwestern front\\b | world war i
ww2 | Second World War | world war ii | \\bworld war (ii|2)\\b|\\bsecond world war\\b|\\bpearl harbor\\b | world war ii
civil-war | American Civil War | | \\b(american )?civil war\\b.*\\b(union|confedera\\w+|american|southern|northern)\\b | american civil war
revolution | Revolutions | | \\b(revolution(ary|aries)?|bolshevik\\w*|uprising)\\b | revolution
anti-war | Anti-war | anti-war | anti-?war|pacifis\\w+ | anti war
home-front | Wartime messages | propaganda | \\b(propaganda film|war bonds?|home front|produced (by|for) the (u\\.?s\\.? )?(army|navy|office of war))\\b | home front
air-war | War in the air | | \\b(fighter pilots?|bomber|air force|flying ace|raf)\\b | fighter pilot"""),
"History and biography": ("historical|biograph|epic|period|medieval|costume|sword-and-sandal|biblical|peplum", [36], """
biography | True lives | biograph|biopic | \\b(biographical|biopic|life of)\\b | biography
ancient-world | Ancient world | sword-and-sandal|peplum | \\b(ancient (rome|greece|egypt)|roman empire|cleopatra|pompeii|gladiators?|carthage)\\b | ancient rome
bible | Bible stories | biblical|religious | \\b(jesus|christ|biblical|the bible|moses|ten commandments|passion play)\\b | bible
middle-ages | Middle Ages | medieval | \\b(medieval|middle ages|joan of arc|king arthur|knights?|crusades?)\\b | middle ages
royalty | Kings and queens | | \\b(king (louis|henry|charles|richard)|queen (elizabeth|victoria|of)|tsar|czar|emperor|marie antoinette|royal court)\\b | royalty
epic | Epics | epic | \\bepic\\b | epic
early-events | Moments in history | actualit | \\b(coronation|inauguration|funeral of|reenact\\w*|re-?creat\\w+ of the)\\b | historical event"""),
"Music and dance": ("musical|music|dance|opera|concert|jukebox", [10402], """
musical | Musicals | musical | \\bmusical\\b | musical
backstage | Backstage musicals | backstage | \\bbackstage\\b|\\bchorus (girl|line)\\b | backstage
jazz | Jazz and blues | jazz | \\b(jazz|blues singer|big band|bandleader|swing music)\\b | jazz
opera | Opera and classical | opera|classical | \\b(operas?|operetta|composer|symphony|violinist|pianist)\\b | opera
dance | Dance | dance|ballet | \\b(ballet|dancers?|tap danc\\w+|tango)\\b | dance
rock | Rock and pop | rock | \\brock (and|'n'|&) roll\\b | rock and roll"""),
"Animation": ("animat|cartoon|anime|stop[- ]motion|puppet|cutout", [16], """
classic-cartoons | Classic cartoons | cartoon | \\b(looney tunes|merrie melodies|popeye|betty boop|felix the cat|cartoon short|theatrical cartoon|mickey mouse|oswald the lucky rabbit|krazy kat|woody woodpecker|animated short)\\b | cartoon
animated-features | Animated features | | \\bfeature-length animated|animated feature\\b | animated feature
stop-motion | Stop motion and puppets | stop[- ]motion|puppet|claymation|cutout | \\b(stop[- ]motion|puppet (animation|film)|silhouette)\\b | stop motion
soviet-animation | Soviet animation | | \\bsoyuzmultfilm\\b | soviet animation
live-and-drawn | Live action meets animation | live-action/animated | | live action and animation
early-animation | Animation pioneers | | \\b([eé]mile cohl|winsor mccay|gertie the dinosaur|koko the clown|out of the inkwell|bray productions)\\b | early animation
open-animation | Open-source films | open-source | \\b(blender (foundation|institute|studio)|open[- ]source film)\\b | blender"""),
"Documentary": ("documentar|docufiction|newsreel|actualit|educational|travel|ethnograph|industrial film|film diary", [99], """
nature | Nature and animals | nature | \\b(wildlife|animals in|birds|undersea|natural history)\\b | nature
city-films | City symphonies | city symphony | city symphony|life in (a|the) (soviet )?cit(y|ies)|street scene | city
travel | Travel and places | travel|ethnograph | \\b(travelogue|travel film|inuit|expedition film|indigenous)\\b | travel
education | Classroom and public information | educational|social guidance|training | \\b(educational film|social guidance|instructional|public (service|information|safety)|civil defen[cs]e|training film)\\b | educational
first-films | The first films | actualit | \\b(lumi[eè]re|actuality|edison (studios|manufacturing)|kinetoscope|black maria|one of the (first|earliest))\\b | early cinema
industry | Work and industry | industrial | \\b(industrial film|factory|workers leaving|railroads?|steel)\\b | industry"""),
"Family": ("children|family film|christmas|kids", [10751], """
childrens | For children | children | \\b(children's (film|book|story))\\b | children
christmas | Christmas | christmas | \\b(christmas|santa claus|scrooge)\\b | christmas
animals | Animal stars | | \\b(dogs?|rin tin tin|lassie|horses?|cat|elephant|monkey|bear)\\b | animal
child-stars | Child stars and gangs | | \\b(our gang|little rascals|shirley temple|jackie coogan|child (star|actor|actress)|mary pickford)\\b | child star
storybook | Storybook classics | | \\b(alice('s adventures)? in wonderland|peter pan|heidi|pinocchio|wizard of oz|little women|tom sawyer|huckleberry|gulliver)\\b | based on children's book"""),
"Sport": ("sport|boxing|football film|baseball|racing", [], """
boxing | Boxing | boxing | \\b(box(er|ing)|prizefight\\w*|heavyweight)\\b | boxing
ball-games | Football and baseball | football|baseball|basketball | \\b(football|baseball|soccer)\\b | football
racing | Racing | racing | \\b(horse rac\\w+|jockey|racetrack|derby)\\b | horse race
wrestling | Wrestling | wrestl|lucha | \\b(wrestl\\w+|lucha libre|el santo)\\b | wrestling"""),
"Experimental": ("experimental|avant-garde|surreal|abstract|independent|arthouse|art film|underground", [], """
surrealism | Surrealism | surreal | \\b(surreal\\w*|dada\\w*)\\b | surrealism
abstract | Abstract and visual | abstract | \\b(abstract (film|animation)|visual music|avant-garde)\\b | abstract
expressionism | German Expressionism | expressionis | expressionis\\w+ | german expressionism
montage | Soviet montage | montage | \\b(soviet montage|sergei eisenstein|dziga vertov|pudovkin|kuleshov|dovzhenko)\\b | soviet montage
independent | Independent film | independent|micro-budget | \\bindependent film\\b | independent film"""),
}

# Moods pull from branches, wherever they sit in the tree.
MOODS = [
    ("laugh", "Make me laugh", "Quick jokes and pratfalls", "slapstick screwball farce parody buddy satire romantic-comedy", ""),
    ("scare", "Scare me", "Best with the lights off", "vampires zombies monsters ghosts occult gothic psychological-horror giallo", "spooky-comedy christmas"),
    ("edge", "Edge of the seat", "Chases, traps and close calls", "manhunt kidnapping spy heist psychological-thriller wrong-man political-thriller disaster", ""),
    ("cry", "A good cry", "Bring tissues", "tragic-romance melodrama family-drama anti-war", "slapstick parody"),
    ("love", "In love", "Romance, happy or not", "romantic-comedy period-romance love-triangle wartime-romance tragic-romance", ""),
    ("wonder", "Take me somewhere else", "Magic, moons and lost worlds", "trick-films fairy-tales space lost-worlds magic mythology time-travel exploration", ""),
    ("dark", "Dark and stylish", "Shadows, rain and bad choices", "film-noir gangster con-artists expressionism black-comedy", ""),
    ("cosy", "Cosy", "Warm films for a slow evening", "christmas animals storybook childrens comedy-drama child-stars", "murder zombies"),
    ("strange", "Something strange", "You have not seen this before", "surrealism abstract trick-films exploitation dreams early-animation", ""),
    ("think", "Make me think", "Films that stay with you", "social-drama satire dystopia revolution courtroom biography anti-war", ""),
    ("sing", "Sing along", "Songs, dancers and bands", "musical backstage jazz dance rock opera", ""),
    ("ride", "Ride out", "Horses, swords and open sea", "outlaws lawmen frontier swashbucklers pirates sea treasure cattle-ranches", ""),
]


def branches(text: str) -> list[dict]:
    # Patterns contain "|", so fields are split on " | " only.
    rows = []
    for line in text.strip().splitlines():
        id_, name, genre, about, keyword = (x.strip() for x in re.split(r"\s\|(?=\s)", line))
        rows.append({"id": id_, "name": name, "genre": genre, "about": about, "keyword": keyword})
    return rows


def slug(name: str) -> str:
    return re.sub(r"[^a-z]+", "-", name.lower()).strip("-")


GENRES = [{"id": slug(n), "name": n, "genre": g, "tmdb": t, "branches": branches(b)} for n, (g, t, b) in TREE.items()]


def classify(genres: list[str], subjects: list[str], summary: str) -> tuple[list[str], list[str]]:
    """The genres and branches a film belongs to."""
    named = " ; ".join(genres).lower()
    text = (" ; ".join(subjects) + " ; " + summary).lower()
    main, sub = [], []
    for g in GENRES:
        own = bool(re.search(g["genre"], named))
        found = []
        for b in g["branches"]:
            by_genre = b["genre"] and re.search(b["genre"], named)
            # A word in the summary only counts inside a genre the film already has. "Horses" alone is not a family film.
            if by_genre or (own and b["about"] and re.search(b["about"], text)):
                found.append(b["id"])
        if own or found:
            main.append(g["id"])
            sub += found
    return main, list(dict.fromkeys(sub))


def moods(sub: list[str]) -> list[str]:
    return [id_ for id_, _, _, yes, no in MOODS if set(sub) & set(yes.split()) and not set(sub) & set(no.split())]


def write(file: Path) -> None:
    public = [{"id": g["id"], "name": g["name"], "tmdb": g["tmdb"], "branches": [{k: b[k] for k in ("id", "name", "keyword")} for b in g["branches"]]} for g in GENRES]
    file.write_text(json.dumps({"genres": public, "moods": [{"id": i, "name": n, "line": l, "branches": y.split()} for i, n, l, y, _ in MOODS]}, indent=1) + "\n")


if __name__ == "__main__":
    ids = [b["id"] for g in GENRES for b in g["branches"]]
    assert len(ids) == len(set(ids)), "branch ids must be unique"
    for _, _, _, yes, no in MOODS:
        assert set((yes + " " + no).split()) <= set(ids), set((yes + " " + no).split()) - set(ids)
    print(len(GENRES), "genres,", len(ids), "branches,", len(MOODS), "moods")
