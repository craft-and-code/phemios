//! Native optical decoder only: no Aède/account/keychain/HTTP/webview or audio device code.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[cfg(target_os = "macos")]
mod controls;
#[cfg(target_os = "macos")]
use phemios_dvd::controls::{Controls, Presentation};
use phemios_dvd::{
    NativeSession, Source, SourceKind,
    wire::{self, Input, Output},
};
use std::{
    io::{self, BufReader, BufWriter},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};
fn send(output: &Arc<Mutex<BufWriter<io::Stdout>>>, message: &Output) -> Result<(), String> {
    wire::write_output(
        &mut *output.lock().map_err(|_| "Canal DVD indisponible.")?,
        message,
    )
}
fn main() {
    if let Err(error) = run() {
        let _ = wire::write_output(
            &mut io::stdout().lock(),
            &Output::Failure {
                message: error.to_string(),
            },
        );
        std::process::exit(1);
    }
}
fn run() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().nth(1).as_deref() != Some("--stdio") {
        return Err("Start this private reader from Phémios.".into());
    }
    let mut input = BufReader::new(io::stdin());
    let Some(Input::Open {
        source,
        runtime,
        disc,
    }) = wire::read(&mut input)?
    else {
        return Err("Missing native DVD admission.".into());
    };
    let title = if disc.is_some() {
        "Phémios · Blu-ray"
    } else {
        "Phémios · DVD"
    };
    let source = match disc {
        Some(disc) => Source::described(&source, disc)?,
        None if source.is_file() => Source::open(&source, SourceKind::Iso)?,
        None => Source::open(&source, SourceKind::Folder)?,
    };
    let output = Arc::new(Mutex::new(BufWriter::new(io::stdout())));
    let quit = Arc::new(AtomicBool::new(false));
    let (commands, incoming) = mpsc::sync_channel(8);
    let closed = quit.clone();
    std::thread::spawn(move || {
        while let Ok(Some(
            message @ (Input::Control { .. } | Input::Drained { .. } | Input::Present { .. }),
        )) = wire::read::<Input>(&mut input)
        {
            if commands.send(message).is_err() {
                break;
            }
        }
        closed.store(true, Ordering::Release);
        // An optical driver may ignore decoder Stop; never orphan a reader after its parent exits.
        std::thread::sleep(Duration::from_secs(3));
        std::process::exit(0);
    });
    tauri::Builder::default()
        .setup(move |app| {
            let window = tauri::window::WindowBuilder::new(app, "dvd-reader")
                .title(title)
                .inner_size(960., 600.)
                .min_inner_size(480., 300.)
                .build()?;
            #[cfg(target_os = "macos")]
            let drawable = window.ns_view()? as usize;
            #[cfg(target_os = "windows")]
            let drawable = window.hwnd()?.0 as usize;
            #[cfg(target_os = "linux")]
            let drawable = {
                use raw_window_handle::{HasWindowHandle, RawWindowHandle};
                match window.window_handle()?.as_raw() {
                    RawWindowHandle::Xlib(h) => h.window as usize,
                    _ => return Err("DVD playback needs X11/XWayland".into()),
                }
            };
            #[cfg(target_os = "macos")]
            let keys = controls::open(drawable);
            let closing = quit.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    closing.store(true, Ordering::Release);
                }
            });
            let app = app.handle().clone();
            std::thread::spawn(move || {
                let result = (|| -> Result<(), String> {
                    // SAFETY: this worker retains its drawable and active UI loop until close joins all native callbacks.
                    let mut dvd =
                        unsafe { NativeSession::open(runtime, source, drawable, || Ok(true)) }?;
                    send(
                        &output,
                        &Output::Ready {
                            state: dvd.snapshot()?,
                        },
                    )?;
                    let mut frames = vec![[0.; 8]; 512];
                    let mut observed = Instant::now();
                    let mut generation = 0;
                    let mut ending = None;
                    #[cfg(target_os = "macos")]
                    let mut asking = Controls::default();
                    #[cfg(target_os = "macos")]
                    let mut shown = Presentation::default();
                    while !quit.load(Ordering::Acquire) {
                        if let Ok(message) = incoming.try_recv() {
                            if let Input::Drained { epoch } = message {
                                dvd.pcm.drained(epoch)?;
                            } else if let Input::Present { presentation } = message {
                                #[cfg(target_os = "macos")]
                                {
                                    shown = presentation;
                                }
                                #[cfg(not(target_os = "macos"))]
                                let _ = presentation;
                            } else if let Input::Control { id, command } = message {
                                if matches!(command, phemios_dvd::Command::Play)
                                    || matches!(command, phemios_dvd::Command::Pause)
                                    || (generation > 0 && command.changes_audio())
                                {
                                    dvd.pcm.clear();
                                    generation = id;
                                }
                                if matches!(command, phemios_dvd::Command::Pause) {
                                    generation = 0;
                                }
                                let error = dvd.command(command).err();
                                send(&output, &Output::Reply { id, error })?;
                                send(
                                    &output,
                                    &Output::State {
                                        state: dvd.snapshot()?,
                                    },
                                )?;
                            }
                        }
                        // The window only asks; Phémios answers with an ordinary Control message.
                        #[cfg(target_os = "macos")]
                        while let Ok(event) = keys.try_recv() {
                            if let Some(request) =
                                asking.request(event, &dvd.snapshot()?, Instant::now())
                            {
                                send(&output, &Output::Request { request })?;
                            }
                        }
                        let format = dvd.pcm.format()?;
                        let count = if let Some(format) = format {
                            dvd.pcm.read_epoch(format.epoch, &mut frames)?
                        } else {
                            0
                        };
                        if count > 0 && generation > 0 {
                            send(
                                &output,
                                &Output::Frames {
                                    generation,
                                    format: format.ok_or("Format DVD absent.")?,
                                    frames: frames[..count].to_vec(),
                                },
                            )?;
                        }
                        if let Some(format) = format
                            && count == 0
                            && ending != Some(format.epoch)
                            && dvd.pcm.ending(format.epoch)?
                        {
                            send(
                                &output,
                                &Output::End {
                                    generation,
                                    epoch: format.epoch,
                                },
                            )?;
                            ending = Some(format.epoch);
                        }
                        if observed.elapsed() > Duration::from_millis(150) {
                            let state = dvd.snapshot()?;
                            #[cfg(target_os = "macos")]
                            controls::update(&state, shown);
                            send(&output, &Output::State { state })?;
                            observed = Instant::now();
                        }
                        if count == 0 {
                            std::thread::sleep(Duration::from_millis(2));
                        } else {
                            std::thread::yield_now();
                        }
                    }
                    #[cfg(target_os = "macos")]
                    controls::close();
                    send(&output, &Output::Closed)?;
                    dvd.close()?;
                    window.destroy().map_err(|_| "Fermeture DVD impossible.")?;
                    Ok(())
                })();
                if let Err(message) = result {
                    let _ = send(&output, &Output::Failure { message });
                    app.exit(1);
                } else {
                    app.exit(0);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())?
        .run(|_, _| {});
    Ok(())
}
