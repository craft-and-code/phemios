# Install and connect

## Prepare both applications

Use compatible Aède and Phémios sources. The companion must expose five tools, including `phemios_application`. Updating the relay requires a native Phémios rebuild; rebuilding only its interface is insufficient.

For development, keep the `aede` and `phemios` repositories side by side. `npm run tauri dev` uses the MCP contract from the neighbouring Aède repository. Configure the assistant with the companion built from that same repository.

Build the companion from Aède:

```sh
cargo build --release -p aede-mcp --locked
```

## Configure the assistant

Add a stdio server to your MCP client that starts the actual `aede-mcp` executable. Adapt the absolute paths:

```json
{
  "command": "/path/to/aede-mcp",
  "env": {
    "AEDE_MCP_CLI": "/path/to/aede",
    "AEDE_MCP_DATA": "/path/to/managed-engine-data",
    "AEDE_MCP_PHEMIOS": "/path/to/managed-engine-data/phemios-player.json"
  }
}
```

On macOS the managed directory is normally `~/Library/Application Support/fr.craftandcode.phemios/local-engine/engine`. Expand `~` in the configuration: these variables require absolute paths. Phémios publishes `phemios-player.json` automatically; do not create it or paste its token into a conversation.

## Claude and other MCP clients

The server uses standard MCP over **stdio**; it does not depend on Codex or the chosen model. A local client must support launching an executable, passing its environment and calling MCP tools. Approvals, enterprise policies and timeouts remain client-specific. The same tools do not guarantee identical decisions by different models.

For **Claude Desktop**, wrap the entry in the client’s MCP configuration under `mcpServers`:

```json
{
  "mcpServers": {
    "aede": {
      "command": "/path/to/aede-mcp",
      "env": {
        "AEDE_MCP_CLI": "/path/to/aede",
        "AEDE_MCP_DATA": "/path/to/managed-engine-data",
        "AEDE_MCP_PHEMIOS": "/path/to/managed-engine-data/phemios-player.json"
      }
    }
  }
}
```

For **Claude Code**, substitute the actual paths:

```sh
claude mcp add --scope user --env AEDE_MCP_CLI=/path/to/aede AEDE_MCP_DATA=/path/to/managed-engine-data AEDE_MCP_PHEMIOS=/path/to/managed-engine-data/phemios-player.json --transport stdio aede -- /path/to/aede-mcp
claude mcp get aede
```

Quote each complete argument if its path contains spaces. Restart or reconnect the server in the client. Phémios must be open with the intended account connected for its relay; standalone Aède can work without Phémios.

A Web connector that accepts only a **remote MCP URL** cannot directly launch this local executable. The `AEDE_MCP_URL` profile names the **upstream Aède HTTP server**: the companion still uses stdio, and that address is not an MCP URL for a remote connector.

Protocol fixtures cover `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25` and metadata-based `2026-07-28` requests, including tool discovery and invocation. These verify server interoperability; they do not qualify every real Claude or other client version.

References: [local MCP servers](https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers), [Claude Code configuration](https://code.claude.com/docs/en/mcp).

## Sign in to Phémios

On Home, the **Connect** dialog opens directly while disconnected; **Cancel** remains disabled in that state. Once signed in, **Local** or **Server** appears beneath the account name in **My space**. The **Sign out** icon at the widget’s top right retires the session and reopens sign-in to choose another account.

Without a session, the profile widget stays accessible even if its saved layout hid it. In **Settings → Libraries**, **Sign in to local Aède** also opens the dialog for an initialized account; normal password authentication starts the engine when needed.

Select the intended library and sign in with an account admitted for playback. Restart MCP in the assistant. Inspect player state and App capabilities before requesting changes.

## Automatic sign-out

Settings → Accounts provides this device’s inactivity delay: never, 5, 15, 30, 60 or 120 minutes, defaulting to 30 minutes. Active playback prevents this sign-out. Background reads do not count as user activity; Aède’s absolute session expiry and revocations remain authoritative.

## Troubleshooting

A locked account, old App, missing descriptor or different catalogue returns an error; no second player starts. After rebuilding, check the actual configured executable paths and reconnect MCP. A timeout means unknown completion: inspect state before repeating the action.

The relay stays on this computer. It exposes no public server, shell or arbitrary HTTP/IPC. Your assistant client may send results to its configured model according to its own settings.
