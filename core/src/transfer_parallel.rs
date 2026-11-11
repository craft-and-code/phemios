//! Bounded independent destination work; the caller owns admission and cancellation.
/// Run at most two destinations simultaneously, join in-flight work before returning,
/// and never start a later batch after a refusal. A single destination stays inline.
pub fn destinations(
    count: usize,
    work: impl Fn(usize) -> Result<(), String> + Sync,
) -> Result<(), String> {
    if count == 1 {
        return work(0);
    }
    for start in (0..count).step_by(2) {
        std::thread::scope(|scope| {
            let jobs: Vec<_> = (start..count.min(start + 2))
                .map(|index| {
                    let work = &work;
                    scope.spawn(move || work(index))
                })
                .collect();
            let mut failure = None;
            for job in jobs {
                let result = job
                    .join()
                    .unwrap_or_else(|_| Err("Le processus de transfert a été interrompu.".into()));
                if let Err(error) = result {
                    failure.get_or_insert(error);
                }
            }
            failure.map_or(Ok(()), Err)
        })?;
    }
    Ok(())
}
#[cfg(test)]
#[path = "transfer_parallel_tests.rs"]
mod tests;
