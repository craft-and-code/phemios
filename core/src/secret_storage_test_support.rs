//! Test-only fixed master key; no OS credential service or real secret is accessed.
use std::sync::Arc;
struct Key;
impl crate::secret_storage::KeyStore for Key {
    fn key(&self, _: bool) -> Result<[u8; 32], String> {
        Ok([19; 32])
    }
}
pub(crate) fn codec() -> Arc<crate::secret_storage::Codec> {
    Arc::new(crate::secret_storage::Codec::new(Arc::new(Key)))
}
