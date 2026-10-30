# Contributing to Paid to Sort

Thanks for helping. Paid to Sort is alpha software, so bug reports from real sorting tables are especially useful.

## Report a bug
Open an issue with the **Bug report** form. Include what happened, what you expected, steps to reproduce, your device and browser, whether you used a phone camera or a webcam, the app version (shown in the app footer/help), and a screenshot if you can. Remove any customer or inventory data from screenshots.

## Propose a feature
Open an issue with the **Feature request** form, or start a thread in Discussions. Describe the sorting problem first, then your idea.

## Fork and run locally
1. Fork the repo on GitHub and clone your fork.
2. Follow "Run it yourself" in the [README](README.md) (`npx wrangler pages dev`, local D1, `.dev.vars`).
3. Set `IDENTIFY_MOCK=1` if you do not want to call the recognition service.

To test on a phone, open the local server from the phone over your network or use a tunnel (camera access needs HTTPS or localhost).

## Pull requests
- Keep PRs small and focused: one fix or feature per PR.
- Describe what you changed and **how you tested it**.
- **Phone camera testing matters most.** Say which phones and browsers you tried (for example iPhone Safari, Android Chrome) and whether you used the phone-link flow.
- Link the issue the PR fixes.
- A maintainer will review; please be patient, this is a small team.

## Code style
- Plain JavaScript, HTML, and CSS. No framework and no build step.
- Match the style of the file you are editing; keep dependencies to a minimum.
- New vendored libraries must have a compatible license, include their license file, and be added to THIRD_PARTY_NOTICES.md.

## Data
**Never include real customer data, store inventory, prices, sorter names, pay records, photos of real lots, or credentials in issues or PRs.** Use the fake sample data or invent your own. Do not commit `.dev.vars`, `.env`, or `wrangler.toml`.

## License
By contributing you agree your contribution is licensed under AGPL-3.0, the project license.

## Contact
chrisjames+github@mail.grokbot.com
