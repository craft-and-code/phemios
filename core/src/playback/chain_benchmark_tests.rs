use super::*;
#[test]
fn benchmark_reuses_the_captured_pcm_format_without_opening_output() {
    let observed = super::super::chain::tests::observed();
    let result = run(&observed, &|| Ok(())).unwrap();
    assert_eq!(result["chainId"], "fixture/1/p1");
    assert_eq!(result["scope"], "synthetic_observed_profile");
    assert_eq!(result["stages"][0]["inputFrames"], 6000);
    assert_eq!(result["stages"][0]["outputFrames"], 6000);
    assert!(result["stages"][0]["processingMs"].as_f64().unwrap() >= 0.);
}
#[test]
fn retired_benchmark_stops_before_dsp_preparation() {
    assert!(
        run(&super::super::chain::tests::observed(), &|| Err(
            "cancelled".into()
        ))
        .is_err()
    );
}
#[test]
fn cancellation_is_exact_request_scoped_and_cannot_cancel_a_successor() {
    let player = Player::default();
    let cancelled = Arc::new(AtomicBool::new(false));
    *player.chain_job.lock().unwrap() = Some(("a".repeat(32), cancelled.clone()));
    player.cancel_chain_benchmark(&"b".repeat(32)).unwrap();
    assert!(!cancelled.load(Ordering::Acquire));
    player.cancel_chain_benchmark(&"a".repeat(32)).unwrap();
    assert!(cancelled.load(Ordering::Acquire));
}
#[test]
fn profile_change_during_profiling_retires_the_job_and_releases_its_slot() {
    let player = Player::default();
    let captured = super::super::chain::tests::observed();
    let id = captured.value["id"].as_str().unwrap().to_owned();
    {
        let mut s = player.state.lock().unwrap();
        s.status = "paused";
        s.chain = Some(captured);
    }
    let calls = std::cell::Cell::new(0);
    let result = player.benchmark_chain(&id, &"a".repeat(32), || {
        calls.set(calls.get() + 1);
        if calls.get() == 3 {
            player
                .state
                .lock()
                .unwrap()
                .chain
                .as_mut()
                .unwrap()
                .profile
                .preamp = -3.;
        }
        Ok(())
    });
    assert!(result.unwrap_err().contains("profil audio"));
    assert!(player.chain_job.lock().unwrap().is_none());
}
#[test]
fn multichannel_bench_keeps_the_captured_clock_and_complete_speaker_bus() {
    let mut captured = super::super::chain::tests::observed();
    captured.input = aede_audio::dsp::PcmFormat::with_layout(
        96000,
        aede_audio::dsp::ChannelLayout::from_mask(0x3f).unwrap(),
    )
    .unwrap();
    captured.output_rate = 96000;
    captured.output_channels = 6;
    let result = run(&captured, &|| Ok(())).unwrap();
    assert_eq!(result["stages"][0]["inputFrames"], 12000);
    assert_eq!(result["stages"][0]["outputFrames"], 12000);
    assert_eq!(result["stages"][0]["inputBufferBytes"], 256 * 6 * 8);
}

#[test]
fn full_software_chain_uses_the_captured_native_output_representation() {
    let captured = super::super::chain::tests::observed();
    let result = run(&captured, &|| Ok(())).unwrap();
    assert_eq!(
        result["softwareChain"]["scope"],
        "decode_dsp_queue_conversion"
    );
    assert_eq!(result["softwareChain"]["input"]["rate"], 48000);
    assert_eq!(result["softwareChain"]["output"]["rate"], 48000);
    assert_eq!(result["softwareChain"]["inputFrames"], 48000);
    assert_eq!(result["softwareChain"]["outputFrames"], 48000);
    assert_eq!(result["softwareChain"]["output"]["sampleFormat"], "i24");
}

#[test]
fn mono_device_final_adapter_is_observed_without_claiming_stereo_output() {
    let mut captured = super::super::chain::tests::observed();
    captured.input = aede_audio::dsp::PcmFormat::new(48000, 1).unwrap();
    captured.output_channels = 1;
    let result = run(&captured, &|| Ok(())).unwrap();
    assert_eq!(result["softwareChain"]["input"]["channels"], 1);
    assert_eq!(result["softwareChain"]["output"]["channels"], 1);
    assert_eq!(result["softwareChain"]["outputFrames"], 48000);
}
