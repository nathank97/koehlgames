# The computer countries

No paid service is involved. Everything runs in the game's own code, in well under a second a turn.

## Choosing orders
1. List sensible orders for every unit, for every country, from the public board.
2. Build complete sets of orders, with supports that fit the moves, and convoys.
3. Play many combinations through the real rules engine, and learn which set does best against what the others are likely to do.
4. Judge the outcome: centers held and threatened, next turn's chances, position, promises kept or broken.
5. Order the best set, with a little luck so it isn't predictable.

| Level | Plans per country | Rounds | Time limit per country |
|---|---|---|---|
| Easy | 6 | 10 | 0.12 s |
| Normal | 12 | 30 | 0.35 s |
| Hard | 18 | 60 | 0.8 s |

Hard thinks longer. It gets no extra information, units or centers.

## Personalities
Seven, dealt out at random and shown after the game: the Diplomat, Opportunist, General, Defender, Manipulator, Balancer and Outsider. They differ in how much a promise weighs, how often they lie, how bold they are, how well they guard, and how soon they gang up on a leader.

They also know what experienced players know: England and Turkey are hard to stop once they grow, and Austria and Germany are useful buffers. That only affects how computers judge each other.

## Memory
Each computer country keeps its own record of every other country: trust, promises made and by whom, and which were kept. After each turn it compares promises with what really happened. A betrayal costs trust for years and a kept promise earns some. It can't see what others say about it in private.

## Talking
- Before each season they approach each other and the people, with at most four messages to one person.
- They answer proposals with yes, no or a counteroffer, and keep or break their word depending on personality and the prize.
- They read ordinary typed messages by looking for requests about peace, alliances, support, attacks, provinces, plans, accusations and draws. Anything else gets a short general reply.
- They vote for a draw, and call for one themselves, when somebody is close to winning or nothing has moved for two years.

To use a language model later, replace `answerText` in `talk.ts`. It takes the same `View`, so it can't leak anything new.
