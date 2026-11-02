//! Native suspension over the shared SDK host-tail observation.
pub(super) use aede_audio::output_tail::{Quiescence, Rendered};
pub(super) fn suspend(
    mut ready: impl FnMut() -> Result<bool, String>,
    mut wait: impl FnMut(),
    pause: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    while !ready()? {
        wait();
    }
    pause()
}
#[cfg(test)]
#[path = "output_transition_tests.rs"]
mod tests;
