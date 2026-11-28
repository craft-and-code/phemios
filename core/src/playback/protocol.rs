pub(super) const FORMAT_MESSAGE_BYTES: usize =
    aede_audio::playback::MAX_ALBUM_PROFILE_BYTES * 2 + 4096;
/// Advertise processing intent only to engines that supplied the login capability.
pub(super) fn album_profiles_request(
    text: String,
    supported: bool,
    policy: super::Policy,
) -> Result<String, String> {
    if policy != super::Policy::Dsp || !supported {
        return Ok(text);
    }
    let mut request: serde_json::Value =
        serde_json::from_str(&text).map_err(|_| "Lancement audio invalide.")?;
    request["album_dsp"] = serde_json::json!(if request.get("sample_rate").is_none() {
        "client"
    } else {
        "server"
    });
    Ok(request.to_string())
}
use serde_json::{Value, json};
pub(super) fn start(reference: &str, rate: u32, policy: super::Policy) -> Result<String, String> {
    if policy == super::Policy::Integer {
        return Err("Le PCM entier utilise le transport partagé dédié.".into());
    }
    if policy == super::Policy::Dop {
        return super::dop_protocol::start(reference);
    }
    if !reference
        .strip_prefix("track:")
        .is_some_and(|key| !key.is_empty())
        || !(8000..=192000).contains(&rate)
    {
        return Err("Sélection audio invalide.".into());
    }
    let value=json!({"type":"start","track":reference,"interactive":true,"pcm_encoding":"f64le","normalize":match policy { super::Policy::WithoutEffects => "off", super::Policy::Dsp => "album", super::Policy::Dop|super::Policy::Integer => "off" },"sample_rate":rate,"bass":0,"treble":0}).to_string();
    if value.len() > 4096 {
        return Err("Référence audio trop longue pour Aède.".into());
    }
    Ok(value)
}
/// Let the engine negotiate its original decoded PCM clock; device adaptation stays continuous locally.
#[cfg(test)]
pub(super) fn start_native(
    reference: &str,
    policy: super::Policy,
    settings: super::dsp_settings::DspSettings,
    assume_alac_layout: bool,
) -> Result<String, String> {
    start_native_with_rate(reference, policy, settings, assume_alac_layout, 88200)
}
pub(super) fn start_native_with_rate(
    reference: &str,
    policy: super::Policy,
    settings: super::dsp_settings::DspSettings,
    assume_alac_layout: bool,
    dsd_pcm_rate: u32,
) -> Result<String, String> {
    if !matches!(dsd_pcm_rate, 88200 | 176400 | 352800) || policy == super::Policy::Dop {
        return Err("Profil PCM DSD invalide.".into());
    }
    let mut value: Value = serde_json::from_str(&start(reference, 48000, policy)?)
        .map_err(|_| "Lancement PCM invalide.")?;
    let object = value.as_object_mut().ok_or("Lancement PCM invalide.")?;
    object.remove("sample_rate");
    if dsd_pcm_rate != 88200 {
        object.insert("dsd_pcm_rate".into(), json!(dsd_pcm_rate));
    }
    if assume_alac_layout {
        object.insert("assume_alac_layout".into(), json!(true));
    }
    if policy == super::Policy::Dsp {
        settings.validate()?;
        if let Some(pre) = settings.pre_downmix.as_deref().filter(|p| p.enabled) {
            object.insert(
                "pre_downmix".into(),
                aede_audio::playback::pre_downmix_value(pre)?,
            );
        }
        let window = settings.render.transport_window_ms();
        if window > 1000 {
            object.insert("pcm_window_ms".into(), json!(window));
        }
        if settings.normalize != aede_audio::playback::Normalization::Off
            && settings.render.target_lufs != aede_audio::playback::TARGET_LUFS
        {
            object.insert("target_lufs".into(), json!(settings.render.target_lufs));
        }
    }
    if policy == super::Policy::Dsp && settings.requires_post() {
        object.insert("client_dsp".into(), json!(true));
    }
    object.insert(
        "normalize".into(),
        json!(if policy == super::Policy::Dsp {
            settings.normalize.as_str()
        } else {
            "off"
        }),
    );
    Ok(value.to_string())
}
pub(super) fn pcm(bytes: &[u8], channels: usize) -> Result<Vec<[f64; 2]>, String> {
    pcm_with_headroom(bytes, channels, false)
}
pub(super) fn pcm_with_headroom(
    bytes: &[u8],
    channels: usize,
    unclipped: bool,
) -> Result<Vec<[f64; 2]>, String> {
    if !(1..=2).contains(&channels)
        || bytes.is_empty()
        || bytes.len() > 32768
        || !bytes.len().is_multiple_of(8 * channels)
    {
        return Err("Trame PCM Aède invalide.".into());
    }
    let mut frames = Vec::with_capacity(bytes.len() / (8 * channels));
    for frame in bytes.chunks_exact(8 * channels) {
        let left = f64::from_le_bytes(frame[..8].try_into().map_err(|_| "Invalid float64 PCM")?);
        let right = if channels == 2 {
            f64::from_le_bytes(frame[8..16].try_into().map_err(|_| "Invalid float64 PCM")?)
        } else {
            left
        };
        if !left.is_finite()
            || !right.is_finite()
            || left.abs() > if unclipped { 1e6 } else { 1.000001 }
            || right.abs() > if unclipped { 1e6 } else { 1.000001 }
        {
            return Err("Échantillon PCM Aède invalide.".into());
        }
        frames.push(if unclipped {
            [left, right]
        } else {
            [left.clamp(-1., 1.), right.clamp(-1., 1.)]
        });
    }
    Ok(frames)
}
pub(super) fn unsigned(value: &Value, key: &str) -> Result<u64, String> {
    value[key]
        .as_u64()
        .ok_or_else(|| "Réponse de lecture Aède invalide.".into())
}
/// Remote timing must fit the frame conversion at the negotiated output rate.
/// Epochs and frame counters use `unsigned` instead; they are not milliseconds.
pub(super) fn milliseconds(value: &Value, key: &str, rate: u32) -> Result<u64, String> {
    let ms = unsigned(value, key)?;
    if rate == 0 || ms.checked_mul(u64::from(rate)).is_none() {
        return Err("Position ou durée audio Aède trop grande.".into());
    }
    Ok(ms)
}
#[cfg(test)]
#[path = "protocol_tests.rs"]
mod tests;
pub(super) struct Format {
    pub source_precision: Option<Value>,
    pub album_dsp: Option<std::sync::Arc<aede_audio::playback::AlbumProfile>>,
    pub normalization_reference_lufs: Option<f64>,
    pub sha256: bool,
    pub pcm_peak: Option<f64>,
    pub client_dsp: bool,
    pub rate: u32,
    pub channels: usize,
    pub layout: aede_audio::dsp::ChannelLayout,
    pub epoch: u64,
    pub position: u64,
    pub duration: Option<u64>,
}
impl Format {
    pub(super) fn source_bits(&self) -> Option<u16> {
        self.source_precision
            .as_ref()
            .and_then(|p| p["bit_depth"].as_u64())
            .and_then(|n| u16::try_from(n).ok())
    }
}
pub(super) fn format(value: &Value, reference: &str, rate: u32) -> Result<Format, String> {
    let source_precision = value.get("source_precision").cloned();
    if source_precision.as_ref().is_some_and(|p| {
        !p.is_object()
            || p["floating"].as_bool().is_none()
            || p.get("lossless").is_some_and(|value| !value.is_boolean())
            || (!p["bit_depth"].is_null()
                && !p["bit_depth"]
                    .as_u64()
                    .is_some_and(|n| (1..=64).contains(&n)))
    }) {
        return Err("Précision de la source PCM invalide.".into());
    }
    let channels = unsigned(value, "channels")?;
    if value["encoding"] != "f64le"
        || value.get("integer_pcm").is_some()
        || value["track"] != reference
        || unsigned(value, "sample_rate")? != u64::from(rate)
        || !(1..=8).contains(&channels)
    {
        return Err("Format PCM Aède incompatible avec la sélection ou la sortie.".into());
    }
    let layout = if let Some(value) = value.get("channel_mask") {
        let mask = value
            .as_u64()
            .and_then(|n| u32::try_from(n).ok())
            .ok_or("Invalid PCM speaker positions.")?;
        let layout = aede_audio::dsp::ChannelLayout::from_mask(mask).map_err(|e| e.to_string())?;
        if u64::from(layout.channels()) != channels || layout.ffmpeg_name().is_none() {
            return Err("Invalid PCM speaker positions.".into());
        }
        layout
    } else if channels == 1 {
        aede_audio::dsp::ChannelLayout::MONO
    } else if channels == 2 {
        aede_audio::dsp::ChannelLayout::STEREO
    } else {
        return Err("Missing PCM speaker positions.".into());
    };
    let duration = if value["duration_ms"].is_null() {
        None
    } else {
        Some(milliseconds(value, "duration_ms", rate)?)
    };
    let pcm_peak = value
        .get("pcm_peak")
        .map(|v| {
            v.as_f64()
                .filter(|v| v.is_finite() && *v >= 0. && *v <= 1e6)
                .ok_or("Crête source PCM invalide.")
        })
        .transpose()?;
    let client_dsp = value
        .get("client_dsp")
        .map(|v| v.as_bool().ok_or("Profil source PCM invalide."))
        .transpose()?
        .unwrap_or(false);
    let album_dsp = value
        .get("album_dsp")
        .map(|v| {
            if !client_dsp {
                return Err("Album correction requires a client DSP renderer.".to_string());
            }
            let document = v.as_str().ok_or("Invalid album DSP document.")?;
            let profile = aede_audio::playback::AlbumProfile::parse(document)?;
            profile.validate_source(
                aede_audio::dsp::PcmFormat::with_layout(rate, layout).map_err(|e| e.to_string())?,
            )?;
            Ok(std::sync::Arc::new(profile))
        })
        .transpose()?;
    let normalization_reference_lufs = value
        .get("normalization_reference_lufs")
        .map(|v| {
            v.as_f64()
                .filter(|v| v.is_finite())
                .ok_or("Invalid normalization reference.")
        })
        .transpose()?;
    let sha256 = match value.get("pcm_integrity") {
        None => false,
        Some(v) if v == "sha256" => true,
        _ => return Err("Unsupported PCM integrity algorithm.".into()),
    };
    Ok(Format {
        source_precision,
        album_dsp,
        layout,
        normalization_reference_lufs,
        sha256,
        pcm_peak,
        client_dsp,
        rate,
        channels: channels as usize,
        epoch: unsigned(value, "epoch")?,
        position: milliseconds(value, "position_ms", rate)?,
        duration,
    })
}

/// Preserve server confirmation semantics while making known storage failures actionable.
pub(super) fn failure(value: &Value) -> String {
    crate::diagnostics::http(
        "WS",
        "/api/me/v1/playback",
        None,
        value["code"].as_str(),
        std::time::Duration::ZERO,
    );
    let known = match value["code"].as_str() {
        Some("unsupported_dsd_output") => Some(
            "Le mode DoP exige un fichier DSD non compressé et un DAC compatible. Pour ce fichier, choisissez DSP ou Sans DSP.",
        ),
        Some("source_changed") => Some("Le fichier audio a changé. Rescannez la bibliothèque."),
        Some("source_unavailable" | "track_not_found") => Some(
            "Le fichier audio est indisponible. Vérifiez le disque et actualisez la bibliothèque.",
        ),
        Some("decode_failed") => Some(
            "Aède ne peut pas décoder le fichier audio avec ce mode de lecture. Vérifiez son format et son intégrité.",
        ),
        Some("enrichment_playback_busy") => Some(
            "Un enrichissement est en cours sur cette bibliothèque. Attendez sa fin avant de relancer la lecture.",
        ),
        Some("album_profile_busy") => {
            Some("Profils DSP occupés. Patientez un instant puis réessayez.")
        }
        Some("album_normalization_busy") => {
            Some("Préparation du niveau album occupée. Patientez un instant puis réessayez.")
        }
        Some("album_normalization_failed") => Some(
            "Impossible de préparer le niveau album. Vérifiez la bibliothèque et les journaux Aède.",
        ),
        Some("album_profile_unavailable") => Some(
            "Impossible de lire les profils DSP. Vérifiez les permissions et les journaux Aède.",
        ),
        Some("state_failed") => {
            Some("Les données privées de lecture sont indisponibles. Consultez les journaux Aède.")
        }
        Some("state_conflict") => Some("Une autre session utilise cette reprise de lecture."),
        _ => None,
    };
    if let Some(detail) = known {
        return format!("Lecture Aède refusée : {detail}");
    }
    let message = value["message"].as_str().unwrap_or("erreur du serveur");
    let detail = match message {
        "history source changed or became unavailable; rescan the library" => {
            "Le fichier a changé ou est indisponible. Rescannez la bibliothèque."
        }
        "history storage remained busy; saving was not confirmed" => {
            "L’historique est occupé. L’écoute n’a pas été confirmée ; réessayez."
        }
        "private history storage could not be read; retain the file and check the server log" => {
            "L’historique est illisible. Aède conserve le fichier ; consultez ses journaux."
        }
        "private history storage could not be written; check disk space and permissions" => {
            "Impossible d’écrire l’historique. Vérifiez l’espace disque et les permissions."
        }
        "history saving timed out; its final status is uncertain" => {
            "La confirmation de l’historique a expiré. Vérifiez l’historique avant de relancer."
        }
        "the listening history could not be saved" => {
            "L’historique n’a pas pu être enregistré. Consultez les journaux Aède pour la cause."
        }
        _ => message,
    };
    format!("Lecture Aède refusée : {detail}")
}

/// Optional original programme end excludes causal source filters from the displayed cursor.
pub(super) fn programme_end(
    value: &Value,
    sent: u64,
    reference: &str,
) -> Result<Option<u64>, String> {
    let Some(v) = value.get("programme_end_frame") else {
        return Ok(None);
    };
    let end = unsigned(value, "end_frame")?;
    let programme = v
        .as_u64()
        .filter(|p| *p <= end)
        .ok_or("Invalid source programme boundary.")?;
    if end != sent || value["track"] != reference || value["index"] != 0 {
        return Err("Source programme boundary belongs to another visit.".into());
    }
    Ok(Some(programme))
}

/// Native channel-order PCM; unused bus slots are zero, never guessed speaker positions.
pub(super) fn pcm_bus(
    bytes: &[u8],
    channels: usize,
    unclipped: bool,
) -> Result<Vec<[f64; 8]>, String> {
    aede_audio::playback::decode_bus_frames(bytes, channels, unclipped)
}

pub(super) fn start_native_speakers(
    reference: &str,
    policy: super::Policy,
    settings: super::dsp_settings::DspSettings,
    assume_alac_layout: bool,
    dsd_pcm_rate: u32,
) -> Result<String, String> {
    let mut request: Value = serde_json::from_str(&start_native_with_rate(
        reference,
        policy,
        settings,
        assume_alac_layout,
        dsd_pcm_rate,
    )?)
    .map_err(|e| e.to_string())?;
    request["native_channels"] = json!(true);
    Ok(request.to_string())
}
