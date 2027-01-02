//! Minimal audited libVLC 3 ABI. Library lifetime covers every function pointer and native object.
use libloading::Library;
use std::{
    ffi::{CStr, c_char, c_int, c_uint, c_void},
    path::Path,
};
pub(crate) type Ptr = *mut c_void;
#[repr(C)]
pub(crate) struct Track {
    pub id: c_int,
    pub name: *mut c_char,
    pub next: *mut Track,
}
#[repr(C)]
#[derive(Default)]
pub(crate) struct Stats {
    pub read_bytes: i32,
    pub input_bitrate: f32,
    pub demux_read_bytes: i32,
    pub demux_bitrate: f32,
    pub demux_corrupted: i32,
    pub demux_discontinuity: i32,
    pub decoded_video: i32,
    pub decoded_audio: i32,
    pub displayed_pictures: i32,
    pub lost_pictures: i32,
    pub played_abuffers: i32,
    pub lost_abuffers: i32,
    pub sent_packets: i32,
    pub sent_bytes: i32,
    pub send_bitrate: f32,
}
type AudioPlay = unsafe extern "C" fn(Ptr, *const c_void, c_uint, i64);
type AudioTime = unsafe extern "C" fn(Ptr, i64);
type AudioSetup = unsafe extern "C" fn(*mut Ptr, *mut c_char, *mut c_uint, *mut c_uint) -> c_int;
type AudioDrain = unsafe extern "C" fn(Ptr);
macro_rules! api {
    ($($name:ident : $ty:ty),+ $(,)?) => {
        pub(crate) struct Api { $(pub $name: $ty,)+ _library: Library, _core: Option<Library> }
        impl Api {
            pub fn load(path: &Path) -> Result<Self, String> {
                // SAFETY: only a native-owned absolute runtime path is admitted by the host.
                // All symbols below have the documented libVLC 3 C ABI; no variadic function is used.
                #[cfg(target_os = "macos")]
                let core_name = "libvlccore.dylib";
                #[cfg(target_os = "linux")]
                let core_name = "libvlccore.so.9";
                #[cfg(target_os = "windows")]
                let core_name = "libvlccore.dll";
                let core_path = path.parent().ok_or("Chemin libVLC invalide.")?.join(core_name);
                #[cfg(target_os = "windows")]
                let core = unsafe { libloading::os::windows::Library::load_with_flags(&core_path, 0x00001100) }.map(Library::from);
                #[cfg(not(target_os = "windows"))]
                let core = unsafe { Library::new(core_path) };
                let core = Some(core.map_err(|_| "Cœur libVLC absent ou incompatible.")?);
                #[cfg(target_os = "windows")]
                let library = unsafe { libloading::os::windows::Library::load_with_flags(path, 0x00001100) }.map(Library::from);
                #[cfg(not(target_os = "windows"))]
                let library = unsafe { Library::new(path) };
                let library = library.map_err(|_| "libVLC est absent ou incompatible avec cette architecture.".to_string())?;
                let api = unsafe { Self { $($name: *library.get::<$ty>(concat!("libvlc_", stringify!($name), "\0").as_bytes())
                    .map_err(|_| "Le runtime libVLC 3 est incomplet.")?,)+ _library: library, _core: core } };
                // SAFETY: libVLC returns a non-owning static, NUL-terminated version string.
                let version = unsafe { (api.get_version)() };
                if version.is_null() || !unsafe { CStr::from_ptr(version) }.to_bytes().starts_with(b"3.0.24 ") {
                    return Err("La lecture DVD nécessite libVLC 3.0.24 et son module PCM64.".into());
                }
                Ok(api)
            }
        }
    }
}
api! {
    clock: unsafe extern "C" fn() -> i64,
    get_version: unsafe extern "C" fn() -> *const c_char,
    new: unsafe extern "C" fn(c_int, *const *const c_char) -> Ptr,
    release: unsafe extern "C" fn(Ptr),
    media_new_location: unsafe extern "C" fn(Ptr, *const c_char) -> Ptr,
    media_add_option: unsafe extern "C" fn(Ptr, *const c_char),
    media_get_stats: unsafe extern "C" fn(Ptr, *mut Stats) -> bool,
    media_release: unsafe extern "C" fn(Ptr),
    media_player_new: unsafe extern "C" fn(Ptr) -> Ptr,
    media_player_release: unsafe extern "C" fn(Ptr),
    media_player_set_media: unsafe extern "C" fn(Ptr, Ptr),
    media_player_play: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_set_pause: unsafe extern "C" fn(Ptr, c_int),
    media_player_stop: unsafe extern "C" fn(Ptr),
    media_player_get_state: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_get_time: unsafe extern "C" fn(Ptr) -> i64,
    media_player_get_length: unsafe extern "C" fn(Ptr) -> i64,
    media_player_set_time: unsafe extern "C" fn(Ptr, i64),
    media_player_get_title_count: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_get_title: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_set_title: unsafe extern "C" fn(Ptr, c_int),
    media_player_get_chapter_count: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_get_chapter: unsafe extern "C" fn(Ptr) -> c_int,
    media_player_set_chapter: unsafe extern "C" fn(Ptr, c_int),
    media_player_navigate: unsafe extern "C" fn(Ptr, c_uint),
    audio_set_callbacks: unsafe extern "C" fn(Ptr, Option<AudioPlay>, Option<AudioTime>, Option<AudioTime>, Option<AudioTime>, Option<AudioDrain>, Ptr),
    audio_set_format_callbacks: unsafe extern "C" fn(Ptr, Option<AudioSetup>, Option<AudioDrain>),
    audio_set_format: unsafe extern "C" fn(Ptr, *const c_char, c_uint, c_uint),
    audio_get_track: unsafe extern "C" fn(Ptr) -> c_int,
    audio_get_track_description: unsafe extern "C" fn(Ptr) -> *mut Track,
    audio_set_track: unsafe extern "C" fn(Ptr, c_int) -> c_int,
    video_get_spu: unsafe extern "C" fn(Ptr) -> c_int,
    video_get_spu_description: unsafe extern "C" fn(Ptr) -> *mut Track,
    video_set_spu: unsafe extern "C" fn(Ptr, c_int) -> c_int,
    track_description_list_release: unsafe extern "C" fn(*mut Track),
    video_set_key_input: unsafe extern "C" fn(Ptr, c_uint),
}
impl Api {
    /// Bind only the host's retained native window; the renderer never supplies an address.
    pub unsafe fn drawable(&self, player: Ptr, handle: usize) -> Result<(), String> {
        #[cfg(target_os = "macos")]
        {
            let f = unsafe {
                self._library
                    .get::<unsafe extern "C" fn(Ptr, Ptr)>(b"libvlc_media_player_set_nsobject\0")
            }
            .map_err(|_| "Sortie vidéo macOS absente.")?;
            unsafe { f(player, handle as Ptr) };
        }
        #[cfg(target_os = "windows")]
        {
            let f = unsafe {
                self._library
                    .get::<unsafe extern "C" fn(Ptr, Ptr)>(b"libvlc_media_player_set_hwnd\0")
            }
            .map_err(|_| "Sortie vidéo Windows absente.")?;
            unsafe { f(player, handle as Ptr) };
        }
        #[cfg(target_os = "linux")]
        {
            let f = unsafe {
                self._library
                    .get::<unsafe extern "C" fn(Ptr, u32)>(b"libvlc_media_player_set_xwindow\0")
            }
            .map_err(|_| "Sortie vidéo X11 absente.")?;
            unsafe {
                f(
                    player,
                    u32::try_from(handle).map_err(|_| "Fenêtre X11 invalide.")?,
                )
            };
        }
        Ok(())
    }
}
