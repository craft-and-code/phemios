# Native credential storage

Aède account passwords use salted Argon2id verifiers; Phémios never persists a named account’s entered password. Application/provider credentials must be recoverable to authenticate provider requests, so they use encryption rather than password hashing. Runtime cleartext remains necessary for those requests and is not returned by status projections, included in portable backups or deliberately logged.

## Encrypted native documents

The shared native codec uses the existing ring AES-256-GCM implementation, an OS-random 96-bit nonce for each publication, and authenticated owning-namespace metadata. The versioned envelope rejects truncation, changed ciphertext, wrong keys and source/account substitution. The local desktop configuration (including Fanart.tv, both AcoustID keys, Discogs, JamBase, Ticketmaster and the generated bootstrap secret), ListenBrainz credentials/outbox and private calendar URLs use this envelope. Tidal and Qobuz retain their existing macOS Keychain grants.

A random 256-bit master key is retained in macOS Keychain. Windows protects it with DPAPI CurrentUser through the installed Windows PowerShell and stores only its protected bytes. Linux uses the desktop Secret Service through /usr/bin/secret-tool (libsecret-tools); an available unlocked service is required. These adapters introduce no new Cargo dependency or plaintext fallback. Master-key selection hashes exact native installation-path bytes, including non-Unicode names, and never uses a user-entered account name or provider token.

The master key is cached in native process memory. Exclusive first creation repeats the OS lookup under a private creation gate. An initialization marker refuses replacement when a previously initialized vault is missing/locked. Ambiguous publication keeps its gate and can recover only an existing key. Opening an encrypted document never generates a replacement key. A crash or unavailable vault preserves existing data; no automatic credential-store reset is provided. This is not a power-loss durability guarantee.

## Migration and limits

After rebuilding and launching the native App, the first admitted read of a valid legacy credential document encrypts it through atomic private-file replacement. Failed key lookup/encryption/publication retains the original and reports failure. New writes containing secrets require a native secure provider; private directories, file bounds, owner checks and Unix permissions remain enforced. Existing historical copies or backups of old plaintext files are not retroactively encrypted. No installed App, real keychain item or real private document is changed by source checks.

The JSON/SQLite catalogue, user notes, physical photo originals and portable personal backups are separate data, not automatically encrypted by this credential codec. The OS operator remains trusted; logical Aède accounts cannot defend against an operator reading the installation’s files or inspecting a running process. Account password verifiers and the trusted installation token retain the engine’s separate protection policy.

The host checks cover AEAD round-trip/randomization/tamper refusal, wrong-owner/key/truncation refusal, legacy desktop/ListenBrainz migration, no-vault refusal, master-key creation/recovery with fictional vaults and native compilation. The real OS credential stores, Windows/Linux execution and installed-App migration need their own acceptance; tests never access real provider credentials or the user’s Keychain.

## Sources

[security-framework Keychain API](https://docs.rs/security-framework/3.7.0/security_framework/passwords/index.html), [Microsoft DPAPI CurrentUser](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope), [GNOME secret-tool implementation](https://github.com/GNOME/libsecret/blob/main/tool/secret-tool.c).
