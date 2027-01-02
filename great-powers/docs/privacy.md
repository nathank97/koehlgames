# Privacy and security

## Who can see what
| | You | Others in the match | The host | Computer countries | Other visitors |
|---|---|---|---|---|---|
| Your orders before the turn ends | Yes | No | No | No | No |
| A private talk you're in | Yes | Only its members | Only if a member | Only if a member | No |
| That a private group exists | Members | No | No | No | No |
| General Assembly | Yes | Yes | Yes | Yes | No |
| Your private plans | Yes | Only if you share one | No | No | No |
| The map and finished turns | Yes | Yes | Yes | Yes | No |

- The server builds a separate answer for each player. Another player's orders aren't even read from the database before the turn ends. Nothing is sent and then hidden on the page.
- Membership is checked on the server for every read and every message. Changing who is in a group makes a new one, so older talk stays with the people who had it.
- Messages can't be edited or deleted.
- Error messages about your orders only mention your own orders and the visible board.
- Notifications say who needs to act in which match. They never quote a message.
- Logs hold error texts only. No message, order or code is logged.
- Private matches aren't listed on the Koehl Games home page, and nobody can take over a computer player in one. This is an exception to the site's usual "anyone can join" rule, asked for in the brief.
- On the stats page a finished match adds only win, loss or draw and the number of people.

## After the game
Private talks open only if every person who played says yes, beaten players included. The host can't overrule a no. Once open, only those players can read them.

## How it's protected
| Risk | Protection |
|---|---|
| Somebody pretends to be a player | A random token per device, in a cookie scripts can't read. Only its fingerprint is stored |
| Guessing a code | 10 characters from a mixed alphabet, one use, 10 minutes, limited tries |
| Another website acting for you | The cookie is same-site, and every change needs a header other sites can't send |
| Script in a message or name | Text is always shown as text. Nothing a player writes becomes page code |
| Two people finishing at once, double clicks, several tabs | Version numbers, see [multiplayer](multiplayer.md) |
| A late order after the turn ended | Refused, because it names the phase it was for |
| Computers peeking | They get a `View` with the board, finished turns and their own memory. There is no field for anything else |
