//! Fictional key material for isolated native host fixtures; never access the OS Keychain.
use phemios_core::{
    local::Engine,
    secret_storage::{Codec, KeyStore},
};
use std::{
    path::{Path, PathBuf},
    sync::Arc,
};
struct Key;
impl KeyStore for Key {
    fn key(&self, _: bool) -> Result<[u8; 32], String> {
        Ok([23; 32])
    }
}
fn codec() -> Arc<Codec> {
    Arc::new(Codec::new(Arc::new(Key)))
}
pub(super) fn test_engine(root: PathBuf, executable: PathBuf) -> Engine {
    Engine::new(root, executable).with_secret_storage(codec())
}
pub(super) fn read_config(path: &Path) -> serde_json::Value {
    let bytes = std::fs::read(path).unwrap();
    let bytes = if Codec::is_sealed(&bytes) {
        codec().open("local-engine", &bytes).unwrap()
    } else {
        bytes
    };
    serde_json::from_slice(&bytes).unwrap()
}
