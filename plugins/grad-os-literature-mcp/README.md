# Literature MCP (local fallback)

A zero-dependency MCP server for DeepSeek Harness.

It exists because this machine currently cannot reach PyPI/GitHub and has no `uvx`. It connects to:

- **Zotero 10 local API** at `http://127.0.0.1:23119/api/users/0` for reading/searching the local Zotero library.
- **A local project literature library** at `.grad-os/literature/library.json` for adding, searching, tagging, noting, exporting BibTeX, and deleting references.
- **Crossref** via HTTPS for external metadata search when the network is available.

## Tools

- `mcp__literature__zotero_status`
- `mcp__literature__zotero_search`
- `mcp__literature__zotero_item`
- `mcp__literature__zotero_collections`
- `mcp__literature__literature_list`
- `mcp__literature__literature_search`
- `mcp__literature__literature_add`
- `mcp__literature__literature_import_zotero`
- `mcp__literature__literature_remove`
- `mcp__literature__literature_export_bibtex`
- `mcp__literature__external_search`

## Requirements

- Zotero desktop running, with **Settings → Advanced → Allow other applications on this computer to communicate with Zotero** enabled.
- No Python/uv dependency. The server runs with the local Electron binary in Node mode.

## Note

The local project library is not a replacement for Zotero write access. Writing new items into Zotero requires the Zotero Web API and a write-capable key; this server deliberately keeps Zotero access read-only.
