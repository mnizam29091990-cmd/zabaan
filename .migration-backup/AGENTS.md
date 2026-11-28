<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## App architecture
- Keep Zabaan entirely client-side with a centralized React context and validated localStorage records; no server functions or external service credentials are needed for the requested offline-first flow.
- Separate domain types, demo scenarios, deterministic parsing, rules, hashing, audio and UI modules; keep authored files under 300 lines for inspectability.
- Treat the canonical locked payload as immutable and milestone tracking as mutable local metadata; payment updates must not invalidate the original agreement proof.
- Parse spoken terms with deterministic clause matching and gate locking through all three code-only audit checks; never infer missing materials or dates.

- Normalize spoken numbers before deterministic cue-based parsing; keep speech sessions and their interim text separate from committed deal terms so clarification never overwrites prior agreement fields.
- Keep native TTS text separate from display copy and use cancellable browser audio with optional local MP3 overrides, so language and playback stay consistent without services.
