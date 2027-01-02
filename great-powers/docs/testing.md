# Testing

Results as of 2027-01-02.

| Check | Result |
|---|---|
| `npm test`: rulebook diagrams and cases, map, online play, computers, clocks, lessons, replays | 170 of 170 passed |
| Online tests on a real Postgres with simultaneous requests | all passed |
| Borders against an independent rules library | no differences |
| About 163,000 random turns against that library | every difference explained, see below |
| 121 complete games between computers (40 mixed, 27 each at easy, normal and hard) | 0 illegal orders in 147,082, slowest whole turn 1.3 s |
| Browser checks in Chrome, by mouse and touch (`scripts/screens`) | all passed |
| Koehl Games' own tests | 21 of 21 passed |
| Real hosting: three people, secrecy, turns played once with 12 simultaneous visitors | passed |
| Real hosting: a match left alone with 30-second clocks | went from 1901 to 1905 by itself, and computers took over the absent players |

## The computer games
| | Easy | Normal | Hard |
|---|---|---|---|
| Average centers in mixed games | 2.2 | 6.0 | 6.3 |
| Wins outright in mixed games | 0 | 7 | 6 |

Average centers per country over the 121 games: England 8.7, France 4.1, Germany 3.3, Austria 4.1, Italy 4.5, Russia 2.8, Turkey 6.6. Most games ran to 1919 or 1921, much longer than people usually play.

## Differences with the other rules library
- It counts a country's help against its own unit in some convoys. The rulebook doesn't allow that.
- It leaves out some units that have nowhere to retreat.
- After an attack by sea it allows a retreat to the attacker's province. We follow the rulebook's words.
- It counts an opponent's own support in some head-on fights.

## Not tested yet
- **A notification arriving on a real phone.** Signing and encrypting are tested. Delivery needs a real phone.
- **A real Android phone.** Phone screens were tested in Chrome's phone mode: 412×870 upright and 870×400 sideways, with real touch events. Tablets were looked at, at 820×1180.
- **iPhone and Safari, Firefox.** Not tried.
- **The address koehlgames.vercel.app/great-powers.** It starts working when this is merged.
- **Waits of more than a few minutes on the real queue,** and waits over 6 days that are passed along.
- **The daily check** on the real host.
- **Seven real people for a whole evening.** Seven players are tested on the server, three in browsers.

## Known limits
- Message search looks through the messages already loaded.
- Computers understand simple requests in English. They don't hold a real conversation.
- England and Turkey still do best when only computers play, and Russia worst.
- The notification and message limits are kept per server, so they are a brake and not a hard limit.
