pub(super) fn stereo(frame: [f32; 2]) -> [f32; 8] {
    [frame[0], frame[1], 0., 0., 0., 0., 0., 0.]
}
