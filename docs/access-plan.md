# Access plan: least privilege

Goal: Claude can do what the work needs without anyone pasting secrets anywhere. Least privilege first, widen only when a real step is blocked. Nothing here asks for a token in chat. Labels: Verified, Documented, Assumption.

## GitHub

What a cloud project thread cannot do: create repos, change repo settings (Actions access, branch rules, labels beyond issues), create cross-repo Projects. Options:

| Option | How it works | Cost and catch |
| --- | --- | --- |
| A. The owner does the rare admin clicks | Creating a repo or flipping a setting takes about a minute each; Claude gives click by click steps | Zero setup, zero risk. Slower for each such step. Recommended. |
| B. Fine-grained personal access token held by an automation | Token limited to chosen repos with only the needed rights, stored as a secret, never in a file | Powerful, a leaked token can do real damage. Only worth it if admin steps become frequent. |
| C. GitHub App owned by the maintainer | Installed only on chosen repos, short-lived tokens, limited to the needed rights | Most secure and scalable, but several setup steps. Prefer C over B if tokens become necessary. |

## Other services (DNS, hosting)

Any later service account follows the same pattern:

1. Use a connector with OAuth first, because there is nothing to leak.
2. If a token is needed, make it narrow (one zone or one project), set an expiry, and store it as a secret.
3. Treat changes to live DNS or hosting as ask-first.

## Rules for any access

- Least privilege and an expiry date on every token.
- Secrets live in a secret store (GitHub Actions secrets or an environment secret). Never in a repo, a thread, a screenshot or memory.
- Each new account or token is ask-first and recorded as a decision with its scope.
- If a token may have leaked, revoke it in the provider's dashboard first, then tell Claude.
