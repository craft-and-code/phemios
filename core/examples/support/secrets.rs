//! Isolated example engines use an ephemeral in-memory key and delete their temporary data.
use phemios_core::secret_storage::{Codec, KeyStore, generate_key};
use std::sync::Arc;
struct Key([u8; 32]);
impl KeyStore for Key {
    fn key(&self, _: bool) -> Result<[u8; 32], String> {
        Ok(self.0)
    }
}
pub(super) fn codec() -> Result<Arc<Codec>, String> {
    Ok(Arc::new(Codec::new(Arc::new(Key(generate_key()?)))))
}
