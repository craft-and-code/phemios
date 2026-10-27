//! Bounded optional system-information lookup; retired children are killed/reaped.
use std::{
    io::Read,
    process::{Child, Command, Stdio},
    sync::mpsc::{self, Receiver},
    thread,
    time::Duration,
};
pub(super) struct Process {
    child: Child,
    receive: Receiver<Result<Vec<u8>, String>>,
}
impl Process {
    pub fn spawn(mut command: Command, block: usize) -> Result<Self, String> {
        command.stdout(Stdio::piped()).stderr(Stdio::null());
        let mut child = command.spawn().map_err(|_| "Outil système indisponible.")?;
        let mut pipe = child
            .stdout
            .take()
            .ok_or("Sortie de l’outil système indisponible.")?;
        let (send, receive) = mpsc::sync_channel(2);
        if let Err(error) = thread::Builder::new()
            .name("cd-system-info".into())
            .spawn(move || {
                loop {
                    let mut bytes = vec![0; block];
                    match pipe.read(&mut bytes) {
                        Ok(0) => break,
                        Ok(n) => {
                            bytes.truncate(n);
                            if send.send(Ok(bytes)).is_err() {
                                break;
                            }
                        }
                        Err(_) => {
                            let _ = send
                                .send(Err("Lecture des informations système interrompue.".into()));
                            break;
                        }
                    }
                }
            })
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("Impossible de démarrer l’outil système : {error}"));
        }
        Ok(Self { child, receive })
    }
    pub fn text(&mut self) -> Result<String, String> {
        let mut bytes = Vec::new();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        loop {
            match self
                .receive
                .recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
            {
                Ok(data) => {
                    bytes.extend_from_slice(&data?);
                    if bytes.len() > 8192 {
                        return Err("Informations système trop volumineuses.".into());
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err("L’inspection système a expiré.".into());
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        let status = self
            .child
            .try_wait()
            .map_err(|_| "Inspection système impossible.")?;
        // EOF can precede process termination by a scheduler tick. Bounded wait, never wait() on a live child.
        let deadline = std::time::Instant::now() + Duration::from_secs(1);
        let mut status = status;
        while status.is_none() && std::time::Instant::now() < deadline {
            thread::sleep(Duration::from_millis(5));
            status = self
                .child
                .try_wait()
                .map_err(|_| "Inspection système impossible.")?;
        }
        if !status.is_some_and(|s| s.success()) {
            return Err("Inspection système impossible.".into());
        }
        String::from_utf8(bytes).map_err(|_| "Informations système invalides.".into())
    }
}
impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(test)]
#[path = "process_tests.rs"]
mod tests;
