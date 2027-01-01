# Hire Eve

A visitor says what they want, sets their spend policies and hires Eve, a shopping agent. She searches a shop of about 1,300 products, buys review scores for a shortlist, buys the pick and then gets paid her $0.50 fee, with real payments in test money on Tempo's test network, over MPP. It is a demo: the shop, its products and ratings are made up.

## Run it

You need Node 22.18 or newer.

    npm install
    npm start

Then open http://localhost:8787. No accounts or keys are needed to try it: each visitor gets a throwaway wallet with free test money.

## While you change it

    npm run dev

Open the same address. The page updates as you save, and the app restarts when a server file changes. A restart forgets every visit, so a job that was under way stops and needs starting over. After changing `.env`, stop and run it again. A kept wallet comes back when you reload. This uses port 8788 too. `npm start` is still how to run what visitors get, including its security headers, which the development server does not send.

## What the visitor can set

- **The request:** a template (birthday, anniversary, Christmas) or their own words, up to 200 characters.
- **Budget:** $10, $40, $100 or $200, fee included. $10 is too little for anything in the shop, which shows what happens then.
- **Ask me before buying:** every time, only above an amount, or never.

- **Light or dark:** in the wallet menu. It follows the device until picked, and the pick is remembered in the browser.

The budget and the asking rule are remembered in the browser, and are locked while the agent works. The request only steers which present is picked: it can't change a policy, the approval or who gets paid. It reaches Claude as data, apart from its instructions, and Claude's reason is shown only if it is one plain line without links.

## Let Claude read the request and pick the present

Add a line to `.env` with a key from the Claude Console, then restart:

    ANTHROPIC_API_KEY=your key

Claude Haiku then turns the request into up to three of the shop's categories, and later picks one present from the shortlist and says why. Its answers are limited to those lists, and it never sees a wallet or a spend policy. Each use is billed to your key. A job makes two, and they are capped at 20 a day per address and 100 a day in all (`JUDGINGS_PER_DAY` changes the total, and `0` turns Claude off). An answer can be at most 1,000 tokens, so at Haiku 5.5's list price the worst day costs about 6 cents. For a limit that holds whatever the app does, set a monthly spend limit on the key's workspace in the Claude Console. Without a key, past the cap or if Claude doesn't answer, the app matches words in the request and takes the best review score. `JUDGE_MODEL` picks a different Claude model. The startup line in the terminal says which is in use.

## Use Privy wallets instead

Copy `.env.example` to `.env` and add your app ID and secret from the Privy dashboard. Then run this once, paste the four values it prints into `.env`, and run `npm start` again:

    npm run setup:privy

Privy then holds each visitor's key and refuses payments outside the rules in `server/policy.ts`. If you change prices or tips, run `npm run setup:privy` again and save the new values.

## Let visitors keep their wallet

With Privy set up, run this once:

    npm run setup:keep

It makes a signing key for the agent and saves it in `.env`. Visitors then see "Keep this wallet" behind the wallet at the top right: they sign in with an email code, and Privy makes them the wallet's owner. From then on the app can't change the wallet or take it back, and the agent can only pay itself and the sellers in `server/policy.ts`. The rules themselves have no owner at Privy, so anyone with the app secret could still edit them. Lock them before using real money. Signing in later brings the same wallet back. Email login has to be on in the Privy dashboard.

Keep `AGENT_SIGNER_KEY` secret and don't lose it: without it, the agent can no longer pay from kept wallets.

## Keep your keys in Proton Pass

`.env` can hold [Proton Pass references](https://protonpass.github.io/pass-cli/commands/contents/secret-references) instead of keys:

    ANTHROPIC_API_KEY="pass://Vault/Item/field"

The commands stay the same. With the Proton Pass CLI installed and signed in, `npm start`, `npm run dev` and the two setup commands fetch the real keys, and only the server or setup script gets them, not the build. `npm run setup:keep` then saves the key it makes in the vault that `PRIVY_APP_SECRET` is in. When you put the app online, set the keys in your host's own settings.

## How it fits together

- `web/` has the screens: what you want, guardrails and receipt on the left (`Intent.tsx`, `Guardrails.tsx`, `Receipt.tsx`), the agent on the right (`Copilot.tsx`). `web/src/engines.ts` makes the payment steps; another way to pay would be another engine there.
- `server/visitor.ts` is one visitor's job: the budget, the approval rule, the payments, and letting the agent go.
- `server/judge.ts` asks Claude to read and to pick, and falls back to fixed rules.
- `server/wallets.ts` creates wallets and hands them over to visitors.
- `server/vendors.ts` is the agent's fee and tips, the review service and the shop, which ask for payment over MPP.
- `shared/catalog.ts` is the shop's catalogue. The products and brands are made up, and the list is the same on every run. No product costs more than $129, which is what the wallet rules allow the shop to take.
- `shared/shop.ts` has the templates, the agent's reading, search and choice rules, prices, budgets, tips and the agent's fee.

## The agent's wallet

Every visitor pays the same agent wallet. The fee is paid last, and only if a present was bought. The app holds it back from the budget, so it can't be spent on anything else. With Privy it is `TIPS_ADDRESS`, a name from before the agent charged a fee. The balance on screen is read from the test network. The job count is saved in `data/agent.json`, so keep that file if you move the app. It also holds the last ten jobs of each wallet (what was liked, what was bought and what it cost, not the typed request), which the wallet menu lists. Set `AGENT_FILE` to save it somewhere else.

Letting the agent go is enforced by this app: it stops asking the wallet to pay. A kept wallet still lists the agent as a signer with Privy, so she can be hired again.

If the reply to a payment goes missing, the app looks for the payment on the network before it says anything, and does not pay twice. A wallet has one job at a time, so a second tab says one is already running.

Visits, policies in use and limits are kept in memory, so they are forgotten when the server stops. Kept wallets are not. A visitor can start 5 wallets an hour. That matters when you put it online, not on your own computer.

`npm test` and `npm run typecheck` check the code.

## Dependencies

Versions in `package.json` are exact and `package-lock.json` pins the rest, so install with `npm ci`. `.npmrc` stops install scripts from running and, with npm 11.10 or newer, skips versions published in the last 7 days. To take an urgent fix sooner, add `--min-release-age=0` to that one `npm install`.

Every pull request is checked for known vulnerabilities, package signatures and committed secrets.
