//! Isolated synthetic AirPlay check; no account, catalogue or arbitrary capture selection.
#[cfg(target_os = "macos")]
mod native {
    use phemios_core::presentation_server::PresentationServer;
    use std::{
        ffi::{CString, c_char, c_void},
        net::{Ipv4Addr, UdpSocket},
        sync::Arc,
    };
    unsafe extern "C" {
        fn phemios_tv_check_run(url: *const c_char);
        fn phemios_presentation_read(id: u64, name: *const c_char, length: *mut usize) -> *mut u8;
        fn phemios_presentation_free(bytes: *mut c_void);
    }
    pub fn run() -> Result<(), String> {
        let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
        socket
            .connect((Ipv4Addr::new(224, 0, 0, 251), 5353))
            .map_err(|e| e.to_string())?;
        let std::net::IpAddr::V4(bind) = socket.local_addr().map_err(|e| e.to_string())?.ip()
        else {
            return Err("Local IPv4 required".into());
        };
        let server = PresentationServer::start(
            bind,
            Arc::new(|name| {
                let name = CString::new(name).ok()?;
                let mut length = 0;
                // SAFETY: production capture returns one bounded malloc-owned immutable copy.
                let bytes = unsafe { phemios_presentation_read(1, name.as_ptr(), &mut length) };
                if bytes.is_null() {
                    return None;
                }
                let data = unsafe { std::slice::from_raw_parts(bytes, length) }.to_vec();
                unsafe { phemios_presentation_free(bytes.cast()) };
                Some(data)
            }),
        )?;
        let url = CString::new(server.url()).map_err(|e| e.to_string())?;
        unsafe { phemios_tv_check_run(url.as_ptr()) };
        Ok(())
    }
}
#[cfg(target_os = "macos")]
fn main() -> Result<(), String> {
    native::run()
}
#[cfg(not(target_os = "macos"))]
fn main() {
    eprintln!("TV Check requires macOS 14.2 or later.");
}
