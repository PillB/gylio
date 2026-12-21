# Legal pages: source, license and edits

## Current text (11 Dec 2026)

The Terms of Service and Privacy Policy under `src/features/legal/content/` were rewritten as short pages at the
owner's request ("minimal, written to protect the company first"). They describe what Gylio actually does: the
data the Worker stores, the processors (Cloudflare, Clerk, Zoho, a payment provider if one is used), the 365-day
analytics retention that `worker/src/retention.ts` enforces (`legalDocs.test.ts` checks the two match), and the
in-app export and deletion. They are not lawyer-reviewed. The data holder is still "Pablo Illescas", the text the
deploy's sign-up gate looks for.

The history below describes the earlier text, built from a CC0 template by `transform.py`. That script no longer
produces the current pages and is kept only as a record.

## Earlier text (28 Oct 2026)

The Terms of Service and Privacy Policy under `src/features/legal/content/` are
the CC0 1.0 boilerplate from
[Tupperbox/Policy-Templates](https://github.com/Tupperbox/Policy-Templates)
(`policies/terms-of-service.md`, `policies/privacy-policy.md`), fetched from `main` on
2026-10-28. CC0 needs no attribution; the license text is kept in
`LICENSE-tupperbox-policy-templates.txt`. The template is not legal advice.

The English edits are applied by `transform.py` (run on the two upstream files) and
each was approved by the owner one at a time:

1. `{{CompanyLegalName}}`, `{{CompanyName}}`, `{{AppName}}`, `{{WebsiteName}}` become "Gylio".
2. Postal-address lines removed; contact is email only.
3. Governing law: Peru; courts of Lima, Peru (Dispute Resolution and Governing Law).
4. "Support server" references replaced by support@gylio.app; Discord contact heading and
   the "#announcements channel" phrase dropped; the update notice no longer mentions an announcement.
5. Tupperbox example data lists, Discord sentences and sections removed (data lists stay empty).
6. Payment: Stripe becomes "Paddle and Mercado Pago"; Patreon, Discord and the FAQ-link paragraph removed.
7. `{{CopyrightEmail}}` becomes support@gylio.app; the "send a letter" sentence is removed.
8. Spanish (es-PE) is a sentence-for-sentence translation, not an official or lawyer-reviewed text.
9. All `<!-- ... -->` template comments removed.
10. Counter-notice court wording: "the courts of Lima, Peru" in place of the US court / "District of {{YourState}}".

11. The data holder named in the first sentence of the Privacy Policy (English and Spanish) is "Pablo Illescas",
    the exact text of the deploy holder file, so the sign-up gate can match it. The Terms still say "Gylio".

12. The three empty "Information Collected" lists (User Content, Third-Party Account Identifiers,
    Diagnostic Information) each got one generic line, as instructed by the owner on 2026-11-02:
    content you create; account identifiers from sign-in and payment providers; technical and usage
    information. The Terms still name "Gylio" as provider.

Smallest consequential edits, also listed for review: "Discord bot" became "app"; "bot and website"
and "bot or website" lost the word "bot"; one clause about posting to "a public Discord server" was removed.
Upstream has an unclosed comment in the counter-notice clause, which the script repairs.

The page shows "Last updated" from `LEGAL_LAST_UPDATED` in `legalDocs.ts`.
