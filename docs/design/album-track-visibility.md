# Personal album track visibility

Aède owns the optional track annotation `album_hidden` and the indexed `AlbumSelection` policy. Phémios renders that private value; it never filters an album's queue or playlist expansion itself.

Each album row begins with an inclusion checkbox, checked by default. Unchecking stores the existing omission flag and reduces row opacity after a successful write; rechecking restores inclusion. The checkbox restores its last confirmed state while saving or after an error. Play on that row remains enabled. Whole-album playback and whole-album additions to queues and playlists resolve through Aède's private selection projection. Direct track selection, existing queues and retained lists remain explicit. No audio, tag, shared catalogue or analysis is modified. An all-hidden album produces the existing empty-selection feedback.

Capability discovery is cached for the immutable login instance. Only engines advertising `album_track_visibility` receive the new private route and `track` exception; older engines retain their existing playback contract and do not display the new control. Account changes retire pending reads and writes. The native bridge admits only GET for the new route and unwraps the already supported `ref`/`track` identities, rejecting mixed-source selectors.

The connected adapter uses the existing serialized annotation writer and shared annotation store. `AlbumTrackCheckbox` is presentation-only; its interactive component story verifies reversible checked state and an enabled explicit Play action.
