//! Native consumed-frame PCM client for Aède's authenticated playback contract.
mod actor;
mod cd;
mod cd_authority;
mod cd_reader;
mod cd_stream;
mod cd_waveform;
mod chain;
mod chain_benchmark;
mod crossfade;
mod crossfade_feedback;
mod crossfade_integrity;
mod crossfade_mix;
mod crossfade_source;
mod device_volume;
mod dop_protocol;
mod dop_stream;
mod dsp_settings;
mod media;
mod media_input;
pub use aede_audio::dsp::{ChannelLayout, PcmFormat};
pub use media::{MediaFormat, MediaSource, MediaStatus};
pub use media_input::{MediaCapture, MediaInput, MediaPacket, MediaRoute};
mod impulse;
mod integer_stream;
mod music_clock;
mod output;
mod post_processing;
mod processing;
mod protocol;
mod queue;
mod removal;
mod resume;
pub use resume::ResumeStart;
mod sleep;
mod socket;
mod spectrum;
mod stream;
mod transport;
mod voice;
use crate::network::Client;
pub use aede_audio::playback::PresetStore;
use output::Signals;
use serde_json::{Value, json};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, Ordering},
    mpsc::{self, SyncSender},
};
use std::thread::JoinHandle;
#[derive(Clone)]
enum Command {
    Policy(Policy),
    Crossfade(u64),
    Jump(usize),
    Remove(usize, SyncSender<Result<(), String>>),
    Pause,
    Resume,
    Next,
    Previous,
    Seek(u64, u64),
    Stop,
    Output(String),
}
#[derive(Clone, Copy, Default, PartialEq, Eq)]
pub(super) enum Policy {
    #[default]
    WithoutEffects,
    Dsp,
    Dop,
    Integer,
}
impl Policy {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "without-effects" => Ok(Self::WithoutEffects),
            "dsp" => Ok(Self::Dsp),
            "dop" => Ok(Self::Dop),
            "bit-perfect" => Ok(Self::Integer),
            _ => Err("Le flux PCM ne prend pas en charge ce mode de lecture.".into()),
        }
    }
    fn original(self) -> bool {
        matches!(self, Self::Dop | Self::Integer)
    }
    fn name(self) -> &'static str {
        match self {
            Self::WithoutEffects => "without-effects",
            Self::Dsp => "dsp",
            Self::Dop => "dop",
            Self::Integer => "bit-perfect",
        }
    }
}
struct Worker {
    commands: SyncSender<Command>,
    handle: JoinHandle<()>,
}
#[derive(Default)]
struct State {
    chain_open: bool,
    chain: Option<chain::Observed>,
    original_chain: Option<Value>,
    dsd: Option<dop_stream::Position>,
    local_cd: bool,
    cd_disc: Option<String>,
    cd_waveform: Option<cd_waveform::Envelope>,
    preparation: Option<&'static str>,
    status: &'static str,
    reference: String,
    index: usize,
    total: usize,
    position: u64,
    duration: Option<u64>,
    seek_id: u64,
    queue_id: u64,
    rate: u32,
    error: String,
    confirmed: bool,
    history_revision: Option<u64>,
    retirement_confirmed: bool,
    device: String,
    policy: Policy,
    shuffled: bool,
    repeat: &'static str,
    crossfade_ms: u64,
    dsp: dsp_settings::DspSettings,
    dsp_token: Arc<()>,
    assume_alac_layout: bool,
    measure_album_normalization: bool,
    dsd_pcm_rate: Option<u32>,
    pending_impulse: Option<u64>,
    impulse_name: Option<String>,
    guarded_samples: u64,
    protection: Option<aede_audio::dsp::effects::LimiterStats>,
    diagnostics: Option<aede_audio::dsp::effects::DspDiagnostics>,
    playback_evidence: Option<Value>,
    preventive: Option<aede_audio::dsp::effects::Headroom>,
    queue: Vec<usize>,
    tracks: Vec<String>,
    protected: Vec<usize>,
}
impl State {
    fn invalidate_dsp(&mut self) {
        self.dsp_token = Arc::new(());
    }
    fn clear_selection(&mut self) {
        *self = State {
            status: "idle",
            device: std::mem::take(&mut self.device),
            policy: self.policy,
            repeat: self.repeat,
            crossfade_ms: self.crossfade_ms,
            dsp: self.dsp.clone(),
            impulse_name: self.impulse_name.clone(),
            dsp_token: self.dsp_token.clone(),
            assume_alac_layout: self.assume_alac_layout,
            measure_album_normalization: self.measure_album_normalization,
            dsd_pcm_rate: self.dsd_pcm_rate,
            error: std::mem::take(&mut self.error),
            ..State::default()
        };
    }
}
/// Explicit transport commands precede the completed transient callback envelope.
fn next_command(
    commands: &mpsc::Receiver<Command>,
    signals: &Signals,
) -> Result<Command, mpsc::TryRecvError> {
    match commands.try_recv() {
        Err(mpsc::TryRecvError::Empty) if signals.sleep.take_completed() => Ok(Command::Pause),
        other => other,
    }
}
/// One bounded actor owns the socket and device; no credential enters the UI or audio callback.
pub struct Player {
    chain_job: Mutex<Option<(String, Arc<std::sync::atomic::AtomicBool>)>>,
    media: Mutex<Option<media::MediaWorker>>,
    media_revision: AtomicU64,
    worker: Mutex<Option<Worker>>,
    next_seek: AtomicU64,
    next_queue: AtomicU64,
    state: Arc<Mutex<State>>,
    signals: Arc<Signals>,
}
impl Default for Player {
    fn default() -> Self {
        Self {
            worker: Mutex::new(None),
            chain_job: Mutex::new(None),
            media: Mutex::new(None),
            media_revision: AtomicU64::new(1),
            next_seek: AtomicU64::new(1),
            next_queue: AtomicU64::new(1),
            state: Arc::new(Mutex::new(State {
                status: "idle",
                ..State::default()
            })),
            signals: Arc::new(Signals::default()),
        }
    }
}
impl Player {
    fn original_active(&self) -> Result<bool, String> {
        let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        Ok(worker
            .as_ref()
            .is_some_and(|worker| !worker.handle.is_finished())
            && self
                .state
                .lock()
                .map_err(|_| "État audio indisponible.")?
                .policy
                .original())
    }
    /// Own a direct post-DSP PCM destination, excluding original-word protocols.
    #[cfg(target_os = "macos")]
    pub fn begin_airplay_pcm(
        &self,
        client: Client,
        scope: String,
    ) -> Result<crate::airplay_pcm::Lease, String> {
        self.begin_presentation_pcm(client, scope, crate::airplay_pcm::Target::AirPlay)
    }
    /// Own one account-bound post-DSP output for AirPlay or Chromecast TV.
    #[cfg(target_os = "macos")]
    pub fn begin_presentation_pcm(
        &self,
        client: Client,
        scope: String,
        target: crate::airplay_pcm::Target,
    ) -> Result<crate::airplay_pcm::Lease, String> {
        if self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .policy
            .original()
        {
            return Err("AirPlay PCM n’est pas une sortie bit-perfect ou DoP.".into());
        }
        let lease =
            crate::airplay_pcm::Lease::begin_owned(&self.signals.airplay, client, scope, target)?;
        self.refresh_presentation_output()?;
        Ok(lease)
    }
    /// Reopen existing actors without changing persisted device preferences or queue positions.
    #[cfg(target_os = "macos")]
    pub fn refresh_presentation_output(&self) -> Result<(), String> {
        {
            let slot = self
                .media
                .lock()
                .map_err(|_| "DSP des médias indisponible.")?;
            if let Some(worker) = slot.as_ref() {
                worker.refresh_presentation();
            }
        }
        let slot = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        if let Some(worker) = slot.as_ref().filter(|w| !w.handle.is_finished()) {
            let device = self
                .state
                .lock()
                .map_err(|_| "État audio indisponible.")?
                .device
                .clone();
            worker
                .commands
                .try_send(Command::Output(device))
                .map_err(|_| "Lecteur occupé, réessayez.")?;
        }
        Ok(())
    }
    /// Discover current native outputs only on an explicit client request.
    pub fn devices(&self) -> Result<Value, String> {
        self.devices_for("without-effects")
    }
    /// DoP discovery remains separate from PCM so no guessed/default DAC is selected.
    pub fn devices_for(&self, policy: &str) -> Result<Value, String> {
        let selected = Policy::parse(policy)?;
        if selected == Policy::Integer {
            return aede_audio::integer_output::devices().map(|rows|Value::Array(rows.into_iter().map(|(id,name)|json!({"id":format!("{}{}",integer_stream::PREFIX,id),"name":name,"default":false,"integer":true})).collect()));
        }
        if selected != Policy::Dop {
            return output::devices();
        }
        let devices = aede_audio::dop::output::devices()?;
        if devices.len() > 64 {
            return Err("Trop de sorties audio annoncées.".into());
        }
        Ok(Value::Array(devices.into_iter().map(|(id,name)|json!({"id":format!("{}{}",dop_protocol::PREFIX,id),"name":name,"default":false,"dop":true})).collect()))
    }
    /// Return public player state, never source paths, session credentials or buffered PCM.
    pub fn snapshot(&self) -> Result<Value, String> {
        let s = self.state.lock().map_err(|_| "État audio indisponible.")?;
        let levels = if !s.policy.original()
            && s.status == "playing"
            && !self.signals.paused.load(Ordering::Relaxed)
        {
            self.signals
                .levels
                .each_ref()
                .map(|v| f64::from_bits(v.load(Ordering::Relaxed)))
        } else {
            [0.; 4]
        };
        let level = if !s.policy.original()
            && s.status == "playing"
            && !self.signals.paused.load(Ordering::Relaxed)
        {
            f64::from_bits(self.signals.level.load(Ordering::Relaxed))
        } else {
            0.
        };
        let spectrum = if !s.policy.original()
            && s.status == "playing"
            && !self.signals.paused.load(Ordering::Relaxed)
        {
            self.signals
                .spectrum
                .each_ref()
                .map(|v| f64::from_bits(v.load(Ordering::Relaxed)))
        } else {
            [0.; 24]
        };
        let mut value = json!({"playback_evidence":if s.policy!=Policy::Dop && matches!(s.status,"playing"|"paused") {s.playback_evidence.as_ref()}else{None},"dsp_feedback":s.diagnostics.as_ref().filter(|_|!s.policy.original() && self.signals.processed.load(Ordering::Acquire) && matches!(s.status,"playing"|"paused")).map(aede_audio::playback::diagnostics_json),"preventive_headroom":s.preventive.map(|h|json!({"gain_db":h.gain_db,"measured":h.measured})),"dsp_guarded_samples":s.guarded_samples,"protection":s.protection.map(|p|json!({"reduction_db":p.reduction_db,"maximum_reduction_db":p.maximum_reduction_db,"input_peak_dbtp":p.input_peak_dbtp,"output_peak_dbtp":p.output_peak_dbtp,"headroom_db":s.preventive.map(|h|h.gain_db),"measured":s.preventive.is_some_and(|h|h.measured),"reserve_db":aede_audio::dsp::effects::RESERVE_DB})),"convolution":s.dsp.effects.impulse.as_ref().map(|p|json!({"sample_rate":p.sample_rate(),"channels":p.channels(),"frames":p.frames(),"name":s.impulse_name})),"dsp_processing_active":!s.policy.original() && self.signals.processed.load(Ordering::Acquire) && matches!(s.status,"playing"|"paused"|"connecting"),"dsp_settings":s.dsp.value(),"assume_alac_layout":s.assume_alac_layout,"dsd_pcm_rate":s.dsd_pcm_rate.unwrap_or(88200),"ramp_ms":self.signals.ramp_ms.load(Ordering::Acquire),"transport":if s.policy==Policy::Dop { "dop" } else if s.policy==Policy::Integer{"integer"}else{ "pcm" },"source_rate":s.dsd.as_ref().filter(|p|p.occurrence==s.index && p.reference==s.reference).map(|p|p.rate),"dop_muted":self.signals.dop_muted.load(Ordering::Acquire),"source":if s.local_cd { "cd" } else { "aede" },"cd_disc":s.cd_disc,"cd_waveform":if s.local_cd { s.cd_waveform.as_ref().filter(|wave| wave.reference == s.reference).map(|wave| wave.snapshot()) } else { None },"underrun_frames":if s.policy==Policy::Dop {0} else {self.signals.underrun_frames.load(Ordering::Relaxed)},"spectrum":spectrum,"spectrum_hz":spectrum::frequencies(),"crossfade_ms":s.crossfade_ms,"repeat":if s.repeat.is_empty() { "off" } else { s.repeat },"queue_id":s.queue_id,"shuffled":s.shuffled,"queue":s.queue,"protected_occurrences":s.protected,"seek_id":s.seek_id,"level":level,"levels":levels,"status":s.status,"reference":s.reference,"index":s.index,"total":s.total,"position_ms":s.position,"duration_ms":s.duration,"sample_rate":s.rate,"error":s.error,"history_confirmed":s.confirmed,"device":s.device,"policy":s.policy.name(),"volume":f64::from_bits(self.signals.volume.load(Ordering::Relaxed))});
        if !s.policy.original() && matches!(s.status, "playing" | "paused") {
            value["ppm_levels"] = json!(
                self.signals
                    .ppm_levels
                    .each_ref()
                    .map(|level| f64::from_bits(level.load(Ordering::Relaxed)))
            );
        }
        // Report configured intent alongside the separately observed DSP and output evidence.
        let eq = &s.dsp.effects.equalizer;
        value["dsp_configuration"] = json!({
            "buffer_ms": s.dsp.render.buffer_ms,
            "requested_rate": s.dsp.render.output_rate,
            "eq_mode": eq.mode.as_str(),
            "channels_linked": eq.channels_linked,
        });
        if let Some(revision) = s.history_revision {
            value["history_revision"] = revision.into();
        }
        value["preparation"] = json!(s.preparation.filter(|_| s.status == "connecting"));
        value["sleep_fading"] = self.signals.sleep.active.load(Ordering::Acquire).into();
        value["sleep_token"] = self.signals.sleep.revision.load(Ordering::Acquire).into();
        Ok(value)
    }
    /// Replace an explicit ordered selection after stopping its previous stream and device.
    pub fn start(
        &self,
        client: Client,
        tracks: Vec<String>,
        device: String,
        index: usize,
        policy: &str,
    ) -> Result<(), String> {
        self.start_resuming(client, tracks, device, index, policy, None)
    }
    /// Reopen a saved queue at its retained offset before any PCM is consumed.
    pub fn start_resuming(
        &self,
        client: Client,
        tracks: Vec<String>,
        device: String,
        index: usize,
        policy: &str,
        resume: Option<ResumeStart>,
    ) -> Result<(), String> {
        self.start_with_fade(client, tracks, device, index, policy, resume, false)
    }

    /// Start an admitted queue with a transient ten-second wake envelope for PCM.
    #[allow(clippy::too_many_arguments)]
    pub fn start_with_fade(
        &self,
        client: Client,
        tracks: Vec<String>,
        device: String,
        index: usize,
        policy: &str,
        resume: Option<ResumeStart>,
        fade_in: bool,
    ) -> Result<(), String> {
        if let Some(resume) = &resume {
            resume.validate(tracks.len(), index)?;
        }
        aede_audio::room_capture::admit_playback()?;
        let policy = Policy::parse(policy)?;
        if fade_in && policy.original() {
            return Err("Le fondu de réveil nécessite une sortie avec volume logiciel.".into());
        }
        if tracks.is_empty()
            || tracks.len() > 4096
            || index >= tracks.len()
            || !valid_device(policy, &device)
            || tracks.iter().any(|r| {
                if policy == Policy::Integer {
                    aede_audio::integer_transport::start_request(r, true, 1000).is_err()
                } else {
                    protocol::start(r, 48000, policy).is_err()
                }
            })
        {
            return Err(
                "Sélection audio invalide ou trop volumineuse (4096 pistes maximum).".into(),
            );
        }
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("Votre compte ne permet pas la lecture.".into());
        }
        self.launch(
            actor::Source::Remote(client),
            tracks,
            device,
            index,
            policy,
            None,
            resume,
            fade_in,
        )
    }
    #[allow(clippy::too_many_arguments)]
    fn launch(
        &self,
        source: actor::Source,
        tracks: Vec<String>,
        device: String,
        index: usize,
        policy: Policy,
        permission: Option<cd_authority::Check>,
        resume: Option<ResumeStart>,
        fade_in: bool,
    ) -> Result<(), String> {
        #[cfg(target_os = "macos")]
        if policy.original() && crate::airplay_pcm::current(&self.signals.airplay).is_some() {
            return Err(
                "Arrêtez le partage TV avant de sélectionner le bit-perfect ou le DoP.".into(),
            );
        }
        #[cfg(target_os = "macos")]
        if let (Some(destination), actor::Source::Remote(client)) =
            (crate::airplay_pcm::current(&self.signals.airplay), &source)
        {
            destination.admit_client(client)?;
        }
        self.suspend_media()?;
        let local_cd = matches!(source, actor::Source::Disc(..));
        let cd_disc = match &source {
            actor::Source::Disc(disc, ..) => Some(disc.token.clone()),
            actor::Source::Remote(_) => None,
        };
        let mut slot =
            worker_admission::lock(&self.worker, aede_audio::room_capture::admit_playback)?;
        self.signals.paused.store(true, Ordering::Relaxed);
        if let Some(old) = slot.take() {
            let _ = old.commands.send(Command::Stop);
            self.join_retired(old.handle, "Arrêt du lecteur interrompu.")?;
        }
        self.signals.sleep.cancel();
        if fade_in {
            self.signals.sleep.start_wake();
        }
        let (tx, rx) = mpsc::sync_channel(32);
        let state = self.state.clone();
        let signals = self.signals.clone();
        let dsp = match &source {
            actor::Source::Disc(_, _, settings) => (**settings).clone(),
            actor::Source::Remote(_) => self
                .state
                .lock()
                .map_err(|_| "État audio indisponible.")?
                .dsp
                .clone(),
        };
        let assume_alac_layout = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .assume_alac_layout;
        let measure_album_normalization = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .measure_album_normalization;
        let dsd_pcm_rate = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .dsd_pcm_rate;
        let crossfade_ms = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .crossfade_ms;
        let repeat = self
            .state
            .lock()
            .map_err(|_| "État audio indisponible.")?
            .repeat;
        *self.state.lock().map_err(|_| "État audio indisponible.")? = State {
            local_cd,
            cd_disc,
            repeat,
            crossfade_ms,
            dsp,
            assume_alac_layout,
            measure_album_normalization,
            dsd_pcm_rate,
            status: "connecting",
            reference: tracks[index].clone(),
            total: tracks.len(),
            index,
            position: resume.as_ref().map_or(0, |value| value.position_ms),
            queue: resume
                .as_ref()
                .map_or_else(|| (0..tracks.len()).collect(), |value| value.order.clone()),
            shuffled: resume.as_ref().is_some_and(|value| value.shuffled),
            tracks,
            queue_id: self.next_queue.fetch_add(1, Ordering::Relaxed),
            device: device.clone(),
            policy,
            ..State::default()
        };
        let handle = std::thread::spawn(move || {
            let _authority = cd_authority::Guard::new(permission, source.failure());
            let began = std::time::Instant::now();
            crate::diagnostics::ipc("playback_worker", "started", 0);
            let result = actor::run(source, index, (device, policy), rx, &state, &signals);
            crate::diagnostics::ipc(
                "playback_worker",
                if result.is_ok() { "ok" } else { "error" },
                began.elapsed().as_millis().min(u128::from(u64::MAX)) as u64,
            );
            if let Err(error) = result {
                #[cfg(target_os = "macos")]
                if let Some(destination) = crate::airplay_pcm::current(&signals.airplay) {
                    destination.fail(&error);
                }
                signals.paused.store(true, Ordering::Relaxed);
                if let Ok(mut s) = state.lock() {
                    s.status = "error";
                    s.error = error;
                }
            }
        });
        *slot = Some(Worker {
            commands: tx,
            handle,
        });
        Ok(())
    }
    /// Append occurrences without touching the device, PCM buffers, consumption or visit.
    /// Both queue identity and expected size refuse delayed or repeated submissions.
    pub fn append(
        &self,
        id: u64,
        expected_total: usize,
        tracks: Vec<String>,
    ) -> Result<(), String> {
        if tracks.is_empty()
            || tracks.len() > 4096
            || tracks
                .iter()
                .any(|r| protocol::start(r, 48000, Policy::WithoutEffects).is_err())
        {
            return Err(
                "Sélection audio invalide ou trop volumineuse (4096 pistes maximum).".into(),
            );
        }
        let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        if worker.as_ref().is_none_or(|w| w.handle.is_finished()) {
            return Err("Aucune lecture active.".into());
        }
        let mut state = self.state.lock().map_err(|_| "État audio indisponible.")?;
        if state.local_cd {
            return Err("Une file CD ne peut pas recevoir de pistes du catalogue.".into());
        }
        if state.queue_id != id
            || state.total != expected_total
            || state.total == 0
            || state.tracks.len() != state.total
        {
            return Err("La liste de lecture a changé.".into());
        }
        let total = state
            .total
            .checked_add(tracks.len())
            .filter(|n| *n <= 4096)
            .ok_or("Sélection limitée à 4096 pistes.")?;
        let previous = state.total;
        state.tracks.extend(tracks);
        state.queue.extend(previous..total);
        state.total = total;
        Ok(())
    }
    /// Stop and join the native worker before revoking its authentication session.
    pub fn halt(&self) -> Result<(), String> {
        self.stop(false)
    }
    /// Stop the worker and forget its selection, retaining device and audio configuration.
    pub fn clear(&self) -> Result<(), String> {
        self.stop(true)
    }
    fn stop(&self, clear: bool) -> Result<(), String> {
        self.signals.sleep.cancel();
        let mut slot = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        self.signals.paused.store(true, Ordering::Relaxed);
        if let Some(worker) = slot.as_ref()
            && !worker.handle.is_finished()
        {
            worker
                .commands
                .try_send(Command::Stop)
                .map_err(|_| "Lecteur occupé, réessayez.")?;
        }
        if let Some(worker) = slot.take() {
            self.join_retired(worker.handle, "Arrêt audio interrompu.")?;
        }
        update(&self.state, |s| {
            if clear {
                s.clear_selection();
            } else {
                s.status = "idle";
                s.tracks.clear();
                s.protected.clear();
            }
        })
    }
    // The actor publishes cleanup failures before its thread exits. A successful
    // join only retires that worker; it does not certify native restoration or
    // history. Report its error before any replacement/clear can reset State.
    // Taking the worker first lets a later explicit retry acknowledge the error.
    // A confirmed PCM cleanup or failure before device preparation can be replaced
    // without reporting the already-published source error a second time.
    fn join_retired(&self, handle: JoinHandle<()>, interrupted: &str) -> Result<(), String> {
        if handle.join().is_err() {
            update(&self.state, |state| {
                state.status = "error";
                state.error = interrupted.into();
                state.retirement_confirmed = false;
            })?;
        }
        let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
        if state.status == "error" && !state.error.is_empty() && !state.retirement_confirmed {
            Err(state.error.clone())
        } else {
            Ok(())
        }
    }
    /// Queue a seek and return its ticket; snapshots acknowledge it only after the actor applies it.
    pub fn seek(&self, position: u64) -> Result<u64, String> {
        if position > 86_400_000 {
            return Err("Position invalide.".into());
        }
        let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        let worker = worker
            .as_ref()
            .filter(|w| !w.handle.is_finished())
            .ok_or("Aucune lecture active.")?;
        let ticket = self.next_seek.fetch_add(1, Ordering::Relaxed);
        worker
            .commands
            .try_send(Command::Seek(position, ticket))
            .map_err(|_| "Lecteur occupé, réessayez.")?;
        self.signals.sleep.cancel();
        self.signals.paused.store(true, Ordering::Relaxed);
        Ok(ticket)
    }
    /// Validate an opaque portable document, or export current intent; no device is opened.
    pub fn profile_document(&self, text: Option<&str>) -> Result<String, String> {
        let profile = if let Some(text) = text {
            dsp_settings::DspSettings::from_json(text)?
        } else {
            self.state
                .lock()
                .map_err(|_| "État audio indisponible.")?
                .dsp
                .clone()
        };
        profile.document().map(|value| value.to_string())
    }
    /// Validate a whole-profile patch without touching a player or copying DSP rules.
    pub fn merged_profile_document(&self, base: &str, patch: &str) -> Result<String, String> {
        dsp_settings::DspSettings::from_json(base)?
            .merge_json(patch)?
            .document()
            .map(|value| value.to_string())
    }

    /// Narrow transport controls; unsupported values are explicit errors.
    pub fn control(&self, action: &str, value: Value) -> Result<(), String> {
        if action == "resume" {
            self.suspend_media()?;
        }
        if action == "sleep_fade" {
            if value.as_u64() != Some(10_000)
                || self.original_active()?
                || self
                    .state
                    .lock()
                    .map_err(|_| "État audio indisponible.")?
                    .status
                    != "playing"
            {
                return Err("Fondu de minuterie indisponible pour cette lecture.".into());
            }
            self.signals.sleep.start();
            return Ok(());
        }
        if action == "sleep_cancel" {
            let token = value.as_u64().ok_or("Minuterie invalide.")?;
            if token == self.signals.sleep.revision.load(Ordering::Acquire) {
                self.signals.sleep.cancel();
            }
            return Ok(());
        }
        if matches!(
            action,
            "pause"
                | "resume"
                | "seek"
                | "jump"
                | "next"
                | "previous"
                | "volume"
                | "output"
                | "policy"
                | "stop"
                | "clear"
        ) {
            self.signals.sleep.cancel();
        }
        if action == "convolution_clear" {
            if !value.is_null() {
                return Err("Commande de convolution invalide.".into());
            }
            return update(&self.state, |s| {
                s.pending_impulse = None;
                s.dsp.effects.impulse = None;
                s.impulse_name = None;
                s.invalidate_dsp();
            });
        }
        if action == "ramp_ms" {
            let ms = value
                .as_u64()
                .filter(|ms| *ms <= 100)
                .ok_or("Durée de rampe PCM invalide.")?;
            if self.original_active()? {
                return Err("La rampe PCM est indisponible en DoP ou PCM entier.".into());
            }
            self.signals.ramp_ms.store(ms as u32, Ordering::Release);
            return Ok(());
        }
        if action == "dsd_pcm_rate" {
            let rate = value
                .as_u64()
                .and_then(|v| u32::try_from(v).ok())
                .filter(|v| matches!(v, 88200 | 176400 | 352800))
                .ok_or("Fréquence PCM DSD invalide.")?;
            if self.original_active()? {
                return Err("Le profil PCM DSD est indisponible en DoP ou PCM entier.".into());
            }
            return update(&self.state, |s| s.dsd_pcm_rate = Some(rate));
        }
        if action == "measure_album_normalization" {
            let enabled = value
                .as_bool()
                .ok_or("Option de calcul du niveau album invalide.")?;
            return update(&self.state, |s| s.measure_album_normalization = enabled);
        }
        if action == "assume_alac_layout" {
            let enabled = value
                .as_bool()
                .ok_or("Option de disposition ALAC invalide.")?;
            return update(&self.state, |s| s.assume_alac_layout = enabled);
        }
        if matches!(action, "dsp_settings" | "dsp_profile") {
            if self.original_active()? {
                return Err("Le DSP PCM est indisponible en DoP ou PCM entier.".into());
            }
            let mut state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            let profile = if action == "dsp_settings" {
                state.dsp.merge(&value)?
            } else if let Some(text) = value.as_str() {
                dsp_settings::DspSettings::from_json(text)?
            } else {
                dsp_settings::DspSettings::parse(&value)?
            };
            if state.local_cd {
                cd_stream::profile(Policy::Dsp, &profile)?;
            }
            if let Some(observation) = state.diagnostics
                && profile
                    .render
                    .output_rate
                    .is_none_or(|rate| rate == observation.sample_rate)
            {
                profile
                    .effects
                    .filter_bound(observation.sample_rate)
                    .map_err(|e| e.to_string())?;
            }
            if action == "dsp_profile" {
                state.impulse_name = None;
            }
            state.dsp = profile;
            state.invalidate_dsp();
            return Ok(());
        }
        if action == "mute" {
            let direct = {
                self.state
                    .lock()
                    .map_err(|_| "État audio indisponible.")?
                    .policy
                    == Policy::Dop
            };
            let allowed = direct
                || self
                    .worker
                    .lock()
                    .map_err(|_| "Lecteur indisponible.")?
                    .as_ref()
                    .is_none_or(|worker| worker.handle.is_finished());
            if !allowed {
                return Err("Le silence DoP nécessite le mode DSD via DoP.".into());
            }
            let muted = if value.is_null() {
                !self.signals.dop_muted.load(Ordering::Acquire)
            } else {
                value.as_bool().ok_or("Silence DoP invalide.")?
            };
            self.signals.dop_muted.store(muted, Ordering::Release);
            return Ok(());
        }
        if action == "crossfade" {
            let ms = value
                .as_u64()
                .filter(|ms| *ms <= 10000)
                .ok_or("Durée du fondu invalide.")?;
            if ms > 0 && self.original_active()? {
                return Err("Le fondu n’est pas disponible en DoP ou PCM entier.".into());
            }
            let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
            if let Some(worker) = worker
                .as_ref()
                .filter(|worker| !worker.handle.is_finished())
            {
                worker
                    .commands
                    .try_send(Command::Crossfade(ms))
                    .map_err(|_| "Lecteur occupé, réessayez.".to_owned())?;
                // This hot policy command neither resets nor suspends consumed output.
                return Ok(());
            }
            return update(&self.state, |state| state.crossfade_ms = ms);
        }
        if action == "repeat" {
            let repeat = match value.as_str() {
                Some("off") => "off",
                Some("one") => "one",
                Some("all") => "all",
                _ => return Err("Répétition invalide.".into()),
            };
            return update(&self.state, |s| s.repeat = repeat);
        }
        if action == "volume" {
            if self.original_active()? {
                return Err(
                    "Le volume logiciel est indisponible en DoP ou PCM entier ; utilisez le DAC."
                        .into(),
                );
            }
            let volume = value
                .as_f64()
                .filter(|v| v.is_finite() && (0.0..=1.0).contains(v))
                .ok_or("Volume invalide.")?;
            self.signals
                .volume
                .store(volume.to_bits(), Ordering::Relaxed);
            return Ok(());
        }
        if action == "seek" {
            return self
                .seek(value.as_u64().ok_or("Position invalide.")?)
                .map(|_| ());
        }
        if action == "queue" {
            let id = value["queue_id"]
                .as_u64()
                .ok_or("File de lecture invalide.")?;
            let order = value["order"]
                .as_array()
                .filter(|order| !order.is_empty() && order.len() <= 4096)
                .ok_or("File de lecture invalide.")?
                .iter()
                .map(|index| {
                    index
                        .as_u64()
                        .filter(|index| *index < 4096)
                        .map(|index| index as usize)
                        .ok_or("File de lecture invalide.")
                })
                .collect::<Result<Vec<_>, _>>()?;
            let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
            if worker
                .as_ref()
                .is_none_or(|worker| worker.handle.is_finished())
            {
                return Err("Aucune lecture active.".into());
            }
            let mut state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            if state.queue_id != id
                || order.len() != state.queue.len()
                || {
                    let mut requested = order.clone();
                    requested.sort_unstable();
                    let mut retained = state.queue.clone();
                    retained.sort_unstable();
                    requested != retained
                }
                || state.total == 0
                || state.index >= state.total
            {
                return Err("La liste de lecture a changé.".into());
            }
            let mut queue = queue::Queue::new(state.total, state.index);
            queue.synchronize(&order, false, state.total)?;
            state.queue = queue.order().to_vec();
            state.shuffled = false;
            return Ok(());
        }
        if action == "shuffle" {
            let enabled = value.as_bool().ok_or("Lecture aléatoire invalide.")?;
            let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
            if worker
                .as_ref()
                .is_none_or(|worker| worker.handle.is_finished())
            {
                return Err("Aucune lecture active.".into());
            }
            let mut state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            if state.queue.is_empty() {
                return Err("Aucune lecture active.".into());
            }
            let mut queue = queue::Queue::new(state.total, state.index);
            queue.synchronize(&state.queue, state.shuffled, state.total)?;
            queue.shuffle(enabled)?;
            state.queue = queue.order().to_vec();
            state.shuffled = queue.shuffled();
            return Ok(());
        }
        if action == "policy" && self.is_cd()? {
            let requested = Policy::parse(value.as_str().ok_or("Mode invalide.")?)?;
            if requested.original() {
                return Err("Le CD-DA nécessite une sortie PCM compatible, sans DoP.".into());
            }
            let state = self.state.lock().map_err(|_| "État audio indisponible.")?;
            cd_stream::profile(requested, &state.dsp)?;
            if requested == state.policy {
                return Ok(());
            }
        }
        if action == "policy" {
            let requested = Policy::parse(value.as_str().ok_or("Mode invalide.")?)?;
            let retained = self
                .state
                .lock()
                .map_err(|_| "État audio indisponible.")?
                .policy;
            if requested != retained && (requested.original() || retained.original()) {
                return Err("Arrêtez la lecture avant de changer le transport DSD/PCM.".into());
            }
        }
        #[cfg(target_os = "macos")]
        if action == "policy"
            && matches!(value.as_str(), Some("bit-perfect" | "dop"))
            && crate::airplay_pcm::current(&self.signals.airplay).is_some()
        {
            return Err(
                "Arrêtez le partage TV avant de sélectionner le bit-perfect ou le DoP.".into(),
            );
        }
        let command = match action {
            "policy" => Command::Policy(Policy::parse(value.as_str().ok_or("Mode invalide.")?)?),
            "pause" => Command::Pause,
            "resume" => Command::Resume,
            "jump" => Command::Jump(
                value
                    .as_u64()
                    .filter(|index| {
                        self.state
                            .lock()
                            .is_ok_and(|state| state.queue.contains(&(*index as usize)))
                    })
                    .ok_or("Position de file invalide.")? as usize,
            ),
            "next" => Command::Next,
            "previous" => Command::Previous,
            "stop" => Command::Stop,
            "output" => Command::Output(
                value
                    .as_str()
                    .filter(|v| {
                        self.state
                            .lock()
                            .is_ok_and(|state| valid_device(state.policy, v))
                    })
                    .ok_or("Sortie invalide.")?
                    .into(),
            ),
            _ => return Err("Commande audio non prise en charge.".into()),
        };
        let worker = self.worker.lock().map_err(|_| "Lecteur indisponible.")?;
        if matches!(command, Command::Stop) && worker.is_none() {
            return Ok(());
        }
        let worker = worker
            .as_ref()
            .filter(|w| !w.handle.is_finished())
            .ok_or("Aucune lecture active.")?;
        worker
            .commands
            .try_send(command)
            .map_err(|_| "Lecteur occupé, réessayez.")?;
        if action != "resume" && action != "policy" {
            self.signals.paused.store(true, Ordering::Relaxed);
        }
        Ok(())
    }
}
fn valid_device(policy: Policy, value: &str) -> bool {
    if policy == Policy::Integer {
        integer_stream::device(value).is_ok()
    } else if policy == Policy::Dop {
        dop_protocol::device(value).is_ok()
    } else {
        value.len() <= 2048
            && !value.starts_with(dop_protocol::PREFIX)
            && !value.starts_with(integer_stream::PREFIX)
    }
}
impl Drop for Player {
    fn drop(&mut self) {
        if let Ok(slot) = self.media.get_mut()
            && let Some(worker) = slot.take()
        {
            let _ = worker.retire();
        }
        self.signals.paused.store(true, Ordering::Relaxed);
        if let Ok(slot) = self.worker.get_mut()
            && let Some(worker) = slot.take()
        {
            let _ = worker.commands.try_send(Command::Stop);
        }
    }
}
fn update(state: &Mutex<State>, work: impl FnOnce(&mut State)) -> Result<(), String> {
    let mut s = state.lock().map_err(|_| "État audio indisponible.")?;
    work(&mut s);
    Ok(())
}

#[cfg(test)]
#[path = "player_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "append_tests.rs"]
mod append_tests;

#[cfg(test)]
#[path = "clear_tests.rs"]
mod clear_tests;

#[cfg(test)]
#[path = "cd_tests.rs"]
mod cd_tests;

#[cfg(test)]
#[path = "alac_layout_tests.rs"]
mod alac_layout_tests;
#[cfg(test)]
#[path = "transport_settings_tests.rs"]
mod transport_settings_tests;

/// Device-free shared equalizer inspection for the existing opaque profile bridge.
pub fn inspect_equalizer(document: &str, rate: u32) -> Result<String, String> {
    profile_reply(document, Some(rate), None)
}

/// Shared profile editing and explicit catalogue operations through the existing bridge.
pub fn profile_reply(
    document: &str,
    rate: Option<u32>,
    operation: Option<&str>,
) -> Result<String, String> {
    profile_reply_with_quiet(document, rate, operation, || Ok(()))
}

/// Identify an explicit microphone job before retiring this host's current playback.
pub fn capture_requested(request: Option<&str>) -> Result<bool, String> {
    aede_audio::room_capture::capture_requested(request)
}

/// Shared services with host retirement performed only for an admitted capture job.
pub fn profile_reply_with_quiet(
    document: &str,
    rate: Option<u32>,
    operation: Option<&str>,
    quiet: impl FnOnce() -> Result<(), String>,
) -> Result<String, String> {
    let profile = dsp_settings::DspSettings::from_json(document)?;
    if let Some(reply) =
        aede_audio::room_capture::editor_reply_with_quiet(&profile, rate, operation, quiet)?
    {
        return Ok(reply);
    }
    aede_autoeq::editor_reply(&profile, rate, operation)
}

mod worker_admission;

#[cfg(test)]
#[path = "bus_test_support.rs"]
mod bus_test_support;
