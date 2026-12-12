# Your assistant, your player

MCP lets a compatible assistant query Aède and control the running Phémios App on your computer. The `aede-mcp` companion belongs to Aède; Phémios supplies the relay to its own controllers.

## Two complementary paths

`aede_command`, `aede_job` and `aede_stop` expose the configured Aède CLI and its jobs. CLI authority remains that of a local operator; it does not automatically become the account displayed by Phémios.

`phemios_control` commands the Phémios player. `phemios_application` controls navigation, filters, non-secret preferences, the queue, media and the selected account’s annotations. It reuses the App’s existing controllers; Aède retains catalogue and personal-data rules.

## One playback authority

In Phémios mode, the relay uses the existing player, waveform, queue and listening history. The companion refuses autonomous CLI playback to prevent an independent second output. Disconnecting the assistant does not stop Phémios playback; request Pause or Stop explicitly.

## Account and permissions

The relay requires a connected local or server account admitted for playback. Each command belongs to that session and its parental admission. Replacing an account or policy retires previous requests. No Aède password or account token reaches the model.

Favourites, ratings, notes and tags written through the relay belong to the selected account and directly update the interface. CLI annotations retain their historical local owner.

File tags require an administrator account. Confirm each batch in Phémios. A secondary administrator enters the primary administrator’s password in that dialog.

## Start here

Read [configuration](configuration.md), then [commands and examples](commands.md). CLI-job contracts and the separate HTTP read-only profile remain documented in the [Aède MCP section](https://craft-and-code.github.io/aede/docs/en/server/mcp.html).
