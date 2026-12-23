# Markdown rendering screenshots

Captured from the running `cams-h5` H5 app in mock chat mode using headless Chromium at a mobile viewport of `390 × 844` (`deviceScaleFactor: 2`, output `780 × 1688` px).

Sample markdown messages were seeded into the mock chat state so the new rendering path is visible in the real chat UI components.

| Screenshot | What it shows |
| --- | --- |
| `01-group-chat-markdown.png` | Group chat: human markdown message (bold, list, inline code, internal link pill, `@assistant` mention highlight) and assistant markdown reply (bold, list, blockquote, internal link pill, suggestion chip, source pill). |
| `03-personal-assistant-markdown.png` | Personal Assistant DM: viewer's own markdown bubble (bold + internal link pill on the red “mine” bubble) and assistant reply with heading, ordered list, blockquote, and internal link pill. |

Markdown links use the existing app pill + chevron design (`#eef2ff` background, `#dbe4ff` border, `#4338ca` label, `›`) rather than plain underlined text.

Link behavior was also verified in headless Chromium: tapping the rendered `Open Code Sprint Finals` markdown link navigated inside the H5 app to `#/modules/chat/pages/room?conversationId=g-finals`.
