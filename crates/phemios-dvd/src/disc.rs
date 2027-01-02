//! Validated description of a Blu-ray folder: which clips to play, never how to decrypt them.
//!
//! The host reads the disc with Aède and hands this description to the reader process.
use crate::Choice;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Programmes in the disc's own order.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Disc {
    pub(crate) programmes: Vec<Programme>,
    /// Programmes left out because the disc describes them in an unreadable way.
    pub(crate) unreadable: u32,
}
/// Clips that follow each other on one timeline, in milliseconds.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Programme {
    pub clips: Vec<Clip>,
    pub chapters: Vec<i64>,
    pub audios: Vec<Choice>,
    pub subtitles: Vec<Choice>,
}
/// The played part of one `STREAM/<name>.m2ts`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Clip {
    pub name: String,
    pub start: i64,
    pub duration: i64,
    pub trimmed: bool,
}

impl Clip {
    /// Names are digits only, so that no description can leave the `STREAM` folder.
    pub fn path(&self, folder: &Path) -> PathBuf {
        let streams = folder.join("STREAM");
        let lower = streams.join(format!("{}.m2ts", self.name));
        if lower.is_file() {
            lower
        } else {
            streams.join(format!("{}.M2TS", self.name))
        }
    }
}
impl Programme {
    pub fn duration(&self) -> i64 {
        self.clips.iter().map(|clip| clip.duration).sum()
    }
    /// Clip and time within its file for a programme position.
    pub fn locate(&self, position: i64) -> (usize, i64) {
        let mut before = 0;
        let last = self.clips.len().saturating_sub(1);
        for (index, clip) in self.clips.iter().enumerate() {
            if index == last || position < before + clip.duration {
                return (
                    index,
                    clip.start + (position - before).clamp(0, clip.duration),
                );
            }
            before += clip.duration;
        }
        (0, 0)
    }
    /// Programme position for a time within one clip's file.
    pub fn position(&self, clip: usize, time: i64) -> i64 {
        let before: i64 = self.clips.iter().take(clip).map(|c| c.duration).sum();
        let within = self
            .clips
            .get(clip)
            .map_or(0, |c| (time - c.start).clamp(0, c.duration));
        before + within
    }
    pub fn chapter(&self, position: i64) -> i32 {
        let passed = self.chapters.iter().filter(|start| **start <= position);
        passed.count().saturating_sub(1) as i32
    }
}
impl Disc {
    /// The film or concert: discs state no main programme without running their own software.
    pub(crate) fn longest(&self) -> usize {
        let mut longest = 0;
        for (index, programme) in self.programmes.iter().enumerate() {
            if programme.duration() > self.programmes[longest].duration() {
                longest = index;
            }
        }
        longest
    }
    /// Refuse a description that could name another file or exceed the fixed bounds.
    pub fn validate(&self) -> Result<(), String> {
        let choices = |rows: &[Choice]| {
            rows.len() <= 64
                && rows.iter().all(|row| {
                    (0..0x2000).contains(&row.id)
                        && row.label.len() <= 32
                        && row.language.len() <= 3
                        && row.language.bytes().all(|b| b.is_ascii_lowercase())
                })
        };
        let clip = |clip: &Clip| {
            clip.name.len() == 5
                && clip.name.bytes().all(|b| b.is_ascii_digit())
                && clip.start >= 0
                && clip.duration > 0
                && clip.start.max(clip.duration) <= 48 * 3_600_000
        };
        let programme = |programme: &Programme| {
            (1..=1000).contains(&programme.clips.len())
                && programme.clips.iter().all(clip)
                && (1..=4096).contains(&programme.chapters.len())
                && programme.chapters.is_sorted()
                && programme.chapters[0] == 0
                && programme.chapters.last() < Some(&programme.duration())
                && choices(&programme.audios)
                && choices(&programme.subtitles)
        };
        if self.programmes.is_empty()
            || self.programmes.len() > 1024
            || !self.programmes.iter().all(programme)
        {
            return Err("Structure Blu-ray invalide.".into());
        }
        Ok(())
    }
    /// Read a folder with Aède's parser. The reader process never links it.
    #[cfg(feature = "bluray")]
    pub(crate) fn read(path: &Path) -> Result<(PathBuf, Self), String> {
        use aede_audio::bluray::{VideoDisc, VideoStream};
        use std::io::ErrorKind;
        let disc = VideoDisc::open(path).map_err(|error| match error.kind() {
            ErrorKind::Unsupported => {
                "Ce Blu-ray est chiffré. Phémios lit seulement les disques déjà déchiffrés."
            }
            ErrorKind::NotFound => "Ce dossier ne contient pas de structure BDMV valide.",
            ErrorKind::InvalidData => "Les programmes de ce Blu-ray sont illisibles.",
            _ => "Dossier Blu-ray inaccessible.",
        })?;
        let choices = |streams: &[VideoStream], subtitles: bool| {
            let rows = streams.iter().take(64).map(|stream| Choice {
                id: stream.pid.into(),
                label: stream.codec.into(),
                language: stream.language.clone(),
                multichannel: (!subtitles).then_some(stream.multichannel),
            });
            rows.collect::<Vec<_>>()
        };
        let number = |value: u64| i64::try_from(value).unwrap_or(i64::MAX);
        let description = Self {
            unreadable: u32::try_from(disc.unreadable).unwrap_or(u32::MAX),
            programmes: disc
                .programmes
                .iter()
                .map(|programme| Programme {
                    clips: programme
                        .clips
                        .iter()
                        .map(|clip| Clip {
                            name: clip.name.clone(),
                            start: number(clip.start),
                            duration: number(clip.duration),
                            trimmed: clip.trimmed,
                        })
                        .collect(),
                    chapters: programme.chapters.iter().copied().map(number).collect(),
                    audios: choices(&programme.audio, false),
                    subtitles: choices(&programme.subtitles, true),
                })
                .collect(),
        };
        description.validate()?;
        Ok((disc.folder, description))
    }
}
#[cfg(test)]
#[path = "disc_tests.rs"]
mod tests;
