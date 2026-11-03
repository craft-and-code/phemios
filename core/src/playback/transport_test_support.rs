impl super::Transport {
    pub fn new(rate: u32, reset: std::sync::Arc<super::Reset>) -> Self {
        Self::with_ramp_ms(rate, reset, 5).expect("valid test transport")
    }
}
